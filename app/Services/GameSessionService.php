<?php

namespace App\Services;

use App\Models\GameAnswer;
use App\Models\GameQuestion;
use App\Models\GameSession;
use App\Models\GameSessionTeam;
use App\Models\Survey;
use App\Models\Team;
use DomainException;
use Illuminate\Support\Facades\DB;

class GameSessionService
{
    public function create(Survey $survey, Team $firstTeam, Team $secondTeam): GameSession
    {
        if ($firstTeam->is($secondTeam)) {
            throw new DomainException('Choose two different teams.');
        }

        $firstTeam->load('members');
        $secondTeam->load('members');

        if ($firstTeam->members->isEmpty() || $secondTeam->members->isEmpty()) {
            throw new DomainException('Each team needs at least one member before starting a game.');
        }

        $survey->load('questions.answers');
        if ($survey->questions->isEmpty()) {
            throw new DomainException('Add at least one question to the survey before starting a game.');
        }

        foreach ($survey->questions as $question) {
            if ($question->answers->count() !== 6 || $question->answers->sum('points') !== 100) {
                throw new DomainException('Every question needs exactly six answers totaling 100 points before starting a game.');
            }
        }

        return DB::transaction(function () use ($survey, $firstTeam, $secondTeam): GameSession {
            Team::query()
                ->whereKey([$firstTeam->id, $secondTeam->id])
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            $usedGameTeam = GameSessionTeam::query()
                ->whereIn('team_id', [$firstTeam->id, $secondTeam->id])
                ->with('gameSession')
                ->first();

            if ($usedGameTeam) {
                $usedTeam = $usedGameTeam->team_id === $firstTeam->id ? $firstTeam : $secondTeam;
                $status = str_replace('_', ' ', $usedGameTeam->gameSession->status);

                throw new DomainException("{$usedTeam->name} is already used in a {$status} game session.");
            }

            $game = GameSession::create([
                'survey_id' => $survey->id,
                'survey_title' => $survey->title,
                'status' => GameSession::STATUS_PENDING,
                'version' => 1,
            ]);

            foreach ([$firstTeam, $secondTeam] as $index => $team) {
                $gameTeam = $game->teams()->create([
                    'team_id' => $team->id,
                    'name' => $team->name,
                    'score' => 0,
                    'position' => $index + 1,
                ]);

                foreach ($team->members->values() as $memberIndex => $member) {
                    $gameTeam->members()->create([
                        'name' => $member->name,
                        'position' => $memberIndex + 1,
                    ]);
                }
            }

            foreach ($survey->questions->values() as $questionIndex => $question) {
                $gameQuestion = $game->questions()->create([
                    'text' => $question->text,
                    'position' => $questionIndex + 1,
                ]);

                foreach ($question->answers->values() as $answerIndex => $answer) {
                    $gameQuestion->answers()->create([
                        'text' => $answer->text,
                        'points' => $answer->points,
                        'position' => $answerIndex + 1,
                    ]);
                }
            }

            return $this->loadGame($game);
        });
    }

    /**
     * @param  array<int, string>  $picksByTeamId
     */
    public function saveBuzzerPicks(GameSession $game, array $picksByTeamId, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $picksByTeamId, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            $question = $this->questionForBuzzerPicks($game);
            $this->ensureBuzzerPicksAreValid($game, $question, $picksByTeamId);

            foreach ($game->teams as $team) {
                $question->buzzerPicks()->updateOrCreate(
                    ['game_session_team_id' => $team->id],
                    ['member_name' => $picksByTeamId[$team->id]],
                );
            }

            $game->version++;
            $game->save();

            return $this->loadGame($game);
        });
    }

    public function start(GameSession $game, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            if ($game->status !== GameSession::STATUS_PENDING) {
                throw new DomainException('The game has already started.');
            }

            $firstTeam = $game->teams->first();
            $firstQuestion = $game->questions->first();

            if (! $firstTeam || ! $firstQuestion) {
                throw new DomainException('This game is missing teams or questions.');
            }

            foreach ($game->teams as $team) {
                if ($team->members->isEmpty()) {
                    throw new DomainException('Each team needs at least one member before starting a game.');
                }
            }

            $this->ensureBuzzerPicksSaved($game, $firstQuestion);

            $game->fill([
                'status' => GameSession::STATUS_IN_PROGRESS,
                'current_question_index' => 0,
                'phase' => GameSession::PHASE_AWAITING_REVEAL,
                'controlling_team_id' => null,
                'steal_team_id' => null,
                'bank' => 0,
                'strikes' => 0,
                'last_award_team_id' => null,
                'last_award_amount' => 0,
                'last_award_reason' => null,
                'started_at' => now(),
                'completed_at' => null,
            ]);

            return $this->commit($game);
        });
    }

    public function choosePlayOrPass(GameSession $game, bool $pass, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $pass, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensurePlayingPhase($game, GameSession::PHASE_AWAITING_PLAY, 'The play/pass decision is not open right now.');

            if ($pass) {
                $controllingTeam = $this->team($game, $game->controlling_team_id, 'There is no controlling team to pass from.');
                $game->controlling_team_id = $this->otherTeam($game, $controllingTeam->id)->id;
            }

            $game->phase = GameSession::PHASE_OPEN;

            return $this->commit($game);
        });
    }

    public function revealAnswer(GameSession $game, int $answerId, int $expectedVersion, ?int $teamId = null): GameSession
    {
        return DB::transaction(function () use ($game, $answerId, $expectedVersion, $teamId): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || ! in_array($game->phase, [GameSession::PHASE_AWAITING_REVEAL, GameSession::PHASE_OPEN], true)) {
                throw new DomainException('Answers can only be revealed while answering.');
            }

            $question = $this->currentQuestion($game);
            $answer = $this->availableAnswer($question, $answerId);

            if ($game->phase === GameSession::PHASE_AWAITING_REVEAL) {
                if ($teamId === null) {
                    throw new DomainException('Choose which team got the answer.');
                }

                $game->controlling_team_id = $this->team($game, $teamId, 'That team is not in this game.')->id;
            }

            $answer->revealed_at = now();
            $answer->save();
            $game->bank += $answer->points;

            if ($this->allAnswersRevealed($question)) {
                $this->finishQuestion($game, $this->requiredTeamId($game->controlling_team_id), 'cleared');
            } else {
                if ($game->phase === GameSession::PHASE_AWAITING_REVEAL) {
                    $game->phase = GameSession::PHASE_AWAITING_PLAY;
                }

                $game->version++;
                $game->save();
            }

            return $this->loadGame($game);
        });
    }

    public function addStrike(GameSession $game, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensurePlayingPhase($game, GameSession::PHASE_OPEN, 'Strikes only apply during open play.');

            if ($game->strikes >= GameSession::MAX_STRIKES) {
                throw new DomainException('This question has already reached three strikes.');
            }

            $game->strikes++;

            if ($game->strikes >= GameSession::MAX_STRIKES) {
                $controllingTeam = $this->team($game, $game->controlling_team_id, 'There is no controlling team.');
                $game->phase = GameSession::PHASE_STEAL;
                $game->steal_team_id = $this->otherTeam($game, $controllingTeam->id)->id;
            }

            return $this->commit($game);
        });
    }

    public function resolveSteal(GameSession $game, string $outcome, ?int $answerId, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $outcome, $answerId, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensurePlayingPhase($game, GameSession::PHASE_STEAL, 'There is no steal in progress.');
            $stealTeamId = $this->requiredTeamId($game->steal_team_id);

            if ($outcome === 'fail') {
                $this->finishQuestion($game, $this->requiredTeamId($game->controlling_team_id), 'steal_failed');

                return $this->loadGame($game);
            }

            if ($outcome !== 'success') {
                throw new DomainException('Choose whether the steal succeeded or failed.');
            }

            if ($answerId === null) {
                throw new DomainException('Choose the answer that completes the steal.');
            }

            $question = $this->currentQuestion($game);
            $answer = $this->availableAnswer($question, $answerId);
            $answer->revealed_at = now();
            $answer->save();
            $game->bank += $answer->points;
            $this->finishQuestion($game, $stealTeamId, 'steal');

            return $this->loadGame($game);
        });
    }

    public function nextQuestion(GameSession $game, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || $game->phase !== GameSession::PHASE_QUESTION_OVER) {
                throw new DomainException('Finish the current question before moving on.');
            }

            $nextIndex = ($game->current_question_index ?? 0) + 1;
            $nextQuestion = $game->questions->firstWhere('position', $nextIndex + 1);
            if (! $nextQuestion) {
                throw new DomainException('That was the final question.');
            }

            $this->ensureBuzzerPicksSaved($game, $nextQuestion);

            $game->fill([
                'current_question_index' => $nextIndex,
                'phase' => GameSession::PHASE_AWAITING_REVEAL,
                'controlling_team_id' => null,
                'steal_team_id' => null,
                'bank' => 0,
                'strikes' => 0,
                'last_award_team_id' => null,
                'last_award_amount' => 0,
                'last_award_reason' => null,
            ]);

            return $this->commit($game);
        });
    }

    private function lockGame(GameSession $game, int $expectedVersion): GameSession
    {
        $locked = GameSession::query()->whereKey($game->id)->lockForUpdate()->firstOrFail();

        if ($locked->version !== $expectedVersion) {
            throw new DomainException('This game changed in another tab. Refresh and try again.');
        }

        $locked->load(['teams.members', 'questions.answers', 'questions.buzzerPicks']);

        return $locked;
    }

    private function loadGame(GameSession $game): GameSession
    {
        return $game->fresh(['teams.members', 'questions.answers', 'questions.buzzerPicks']);
    }

    private function commit(GameSession $game): GameSession
    {
        $game->version++;
        $game->save();

        return $this->loadGame($game);
    }

    private function ensurePlayingPhase(GameSession $game, string $phase, string $message): void
    {
        if ($game->status !== GameSession::STATUS_IN_PROGRESS || $game->phase !== $phase) {
            throw new DomainException($message);
        }
    }

    private function currentQuestion(GameSession $game): GameQuestion
    {
        $question = $game->currentQuestion();

        if (! $question) {
            throw new DomainException('There is no question in progress.');
        }

        return $question;
    }

    private function availableAnswer(GameQuestion $question, int $answerId): GameAnswer
    {
        $answer = $question->answers->firstWhere('id', $answerId);

        if (! $answer) {
            throw new DomainException('That answer does not belong to the current question.');
        }

        if ($answer->isRevealed()) {
            throw new DomainException('That answer is already revealed.');
        }

        return $answer;
    }

    private function allAnswersRevealed(GameQuestion $question): bool
    {
        return $question->answers->every(fn (GameAnswer $answer): bool => $answer->isRevealed());
    }

    private function team(GameSession $game, ?int $teamId, string $message): GameSessionTeam
    {
        $team = $teamId === null ? null : $game->teams->firstWhere('id', $teamId);

        if (! $team) {
            throw new DomainException($message);
        }

        return $team;
    }

    private function requiredTeamId(?int $teamId): int
    {
        if ($teamId === null) {
            throw new DomainException('This game has no active team.');
        }

        return $teamId;
    }

    private function otherTeam(GameSession $game, int $teamId): GameSessionTeam
    {
        $other = $game->teams->firstWhere('id', '!=', $teamId);

        if (! $other) {
            throw new DomainException('A second team is required for this action.');
        }

        return $other;
    }

    private function questionForBuzzerPicks(GameSession $game): GameQuestion
    {
        if ($game->status === GameSession::STATUS_PENDING) {
            $question = $game->questions->first();
        } elseif ($game->status === GameSession::STATUS_IN_PROGRESS && $game->phase === GameSession::PHASE_QUESTION_OVER) {
            $nextIndex = ($game->current_question_index ?? 0) + 1;
            $question = $game->questions->firstWhere('position', $nextIndex + 1);
        } elseif ($game->status === GameSession::STATUS_IN_PROGRESS && $game->phase === GameSession::PHASE_AWAITING_REVEAL) {
            $question = $this->currentQuestion($game);
        } else {
            $question = null;
        }

        if (! $question) {
            throw new DomainException('There is no question to save buzzer candidates for.');
        }

        return $question;
    }

    /**
     * @param  array<int, string>  $picksByTeamId
     */
    private function ensureBuzzerPicksAreValid(GameSession $game, GameQuestion $question, array $picksByTeamId): void
    {
        $teamIds = $game->teams->pluck('id')->all();
        foreach ($teamIds as $teamId) {
            if (! array_key_exists($teamId, $picksByTeamId) || ! is_string($picksByTeamId[$teamId]) || trim($picksByTeamId[$teamId]) === '') {
                throw new DomainException('Select a buzzer candidate for each team.');
            }
        }

        $selected = [];
        foreach ($game->teams as $team) {
            $name = trim($picksByTeamId[$team->id]);
            $member = $team->members->first(fn ($member): bool => $member->name === $name);
            if (! $member) {
                throw new DomainException("Selected candidate is not a member of {$team->name}.");
            }

            $used = $game->questions
                ->filter(fn (GameQuestion $q): bool => $q->id !== $question->id)
                ->flatMap(fn (GameQuestion $q) => $q->buzzerPicks)
                ->first(fn ($pick): bool => $pick->game_session_team_id === $team->id && $pick->member_name === $name);

            if ($used) {
                $cycleReset = $game->questions
                    ->filter(fn (GameQuestion $q): bool => $q->id !== $question->id)
                    ->flatMap(fn (GameQuestion $q) => $q->buzzerPicks)
                    ->where('game_session_team_id', $team->id)
                    ->pluck('member_name')
                    ->unique()
                    ->count() >= $team->members->count();

                if (! $cycleReset) {
                    throw new DomainException("{$name} already played 1v1 for {$team->name}. Pick another member.");
                }
            }

            $selected[] = $team->id.':'.$name;
        }

        if (count($selected) !== count(array_unique($selected))) {
            throw new DomainException('Choose one buzzer candidate per team.');
        }
    }

    private function ensureBuzzerPicksSaved(GameSession $game, GameQuestion $question): void
    {
        $question->loadMissing('buzzerPicks');
        $teamIds = $game->teams->pluck('id')->sort()->values()->all();
        $pickedTeamIds = $question->buzzerPicks->pluck('game_session_team_id')->sort()->values()->all();

        if ($teamIds !== $pickedTeamIds) {
            throw new DomainException('Save buzzer candidates before continuing.');
        }
    }

    private function finishQuestion(GameSession $game, int $awardTeamId, string $reason): void
    {
        $awardTeam = $this->team($game, $awardTeamId, 'The award team no longer exists.');
        $amount = $game->bank;

        $awardTeam->score += $amount;
        $awardTeam->save();

        $game->fill([
            'bank' => 0,
            'phase' => GameSession::PHASE_QUESTION_OVER,
            'steal_team_id' => null,
            'last_award_team_id' => $awardTeam->id,
            'last_award_amount' => $amount,
            'last_award_reason' => $reason,
        ]);

        if (($game->current_question_index ?? 0) >= $game->questions->count() - 1) {
            $game->status = GameSession::STATUS_FINISHED;
            $game->completed_at = now();
        }

        $game->version++;
        $game->save();
    }
}
