<?php

namespace App\Services;

use App\Models\GameAnswer;
use App\Models\GameFastMoneyAnswer;
use App\Models\GameQuestion;
use App\Models\GameSession;
use App\Models\GameSessionTeam;
use App\Models\Question;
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
        $mainQuestions = $survey->questions
            ->filter(fn (Question $question): bool => $question->kind === Question::KIND_MAIN)
            ->values();

        if ($mainQuestions->isEmpty()) {
            throw new DomainException('Add at least one question to the survey before starting a game.');
        }

        foreach ($mainQuestions as $question) {
            if ($question->answers->count() !== 6 || $question->answers->sum('points') !== 100) {
                throw new DomainException('Every Main Game question needs exactly six answers totaling 100 points before starting a game.');
            }
        }

        $fastMoneyQuestions = $survey->questions
            ->filter(fn (Question $question): bool => $question->kind === Question::KIND_FAST_MONEY)
            ->values();

        $fastMoneyComplete = $fastMoneyQuestions->count() === Survey::FAST_MONEY_QUESTION_COUNT
            && $fastMoneyQuestions->every(fn (Question $question): bool => $question->answers->count() === Survey::FAST_MONEY_ANSWER_COUNT);

        $snapshotQuestions = $mainQuestions
            ->concat($fastMoneyComplete ? $fastMoneyQuestions : collect())
            ->values();

        return DB::transaction(function () use ($survey, $firstTeam, $secondTeam, $snapshotQuestions): GameSession {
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
                'round' => GameSession::ROUND_MAIN,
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

            foreach ($snapshotQuestions as $questionIndex => $question) {
                $gameQuestion = $game->questions()->create([
                    'kind' => $question->kind,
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

    public function start(GameSession $game, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            if ($game->status !== GameSession::STATUS_PENDING) {
                throw new DomainException('The game has already started.');
            }

            $firstTeam = $game->teams->first();
            $firstQuestion = $game->segmentQuestions(GameSession::ROUND_MAIN)->first();

            if (! $firstTeam || ! $firstQuestion) {
                throw new DomainException('This game is missing teams or questions.');
            }

            foreach ($game->teams as $team) {
                if ($team->members->isEmpty()) {
                    throw new DomainException('Each team needs at least one member before starting a game.');
                }
            }

            $this->captureUndo($game, 'Start game');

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
            $this->ensureMainRound($game);
            $this->ensurePlayingPhase($game, GameSession::PHASE_AWAITING_PLAY, 'The play/pass decision is not open right now.');

            $nextControllingTeamId = null;
            if ($pass) {
                $controllingTeam = $this->team($game, $game->controlling_team_id, 'There is no controlling team to pass from.');
                $nextControllingTeamId = $this->otherTeam($game, $controllingTeam->id)->id;
            }

            $this->captureUndo($game, $pass ? 'Pass' : 'Play');

            if ($nextControllingTeamId !== null) {
                $game->controlling_team_id = $nextControllingTeamId;
            }

            $game->phase = GameSession::PHASE_OPEN;

            return $this->commit($game);
        });
    }

    public function revealAnswer(GameSession $game, int $answerId, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $answerId, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensureMainRound($game);

            if ($game->phase === GameSession::PHASE_QUESTION_OVER) {
                if (! in_array($game->status, [GameSession::STATUS_IN_PROGRESS, GameSession::STATUS_FINISHED], true)) {
                    throw new DomainException('Answers can only be revealed while answering.');
                }

                $question = $this->currentQuestion($game);
                $answer = $this->availableAnswer($question, $answerId);

                $this->captureUndo($game, "Reveal #{$answer->position}");

                $answer->revealed_at = now();
                $answer->save();

                return $this->commit($game);
            }

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || ! in_array($game->phase, [GameSession::PHASE_AWAITING_REVEAL, GameSession::PHASE_OPEN], true)) {
                throw new DomainException('Answers can only be revealed while answering.');
            }

            $question = $this->currentQuestion($game);
            $answer = $this->availableAnswer($question, $answerId);

            $this->captureUndo($game, "Reveal #{$answer->position}");

            $answer->revealed_at = now();
            $answer->save();
            $game->bank += $answer->points;

            if ($this->allAnswersRevealed($question)) {
                $this->finishQuestion($game, $this->requiredTeamId($game->controlling_team_id), 'cleared');
            } else {
                if ($game->phase === GameSession::PHASE_AWAITING_REVEAL) {
                    $game->phase = GameSession::PHASE_AWAITING_TEAM;
                }

                $game->version++;
                $game->save();
            }

            return $this->loadGame($game);
        });
    }

    public function assignTeam(GameSession $game, int $teamId, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $teamId, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensureMainRound($game);

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || $game->phase !== GameSession::PHASE_AWAITING_TEAM) {
                throw new DomainException('No revealed answer is waiting for a team.');
            }

            $team = $this->team($game, $teamId, 'That team is not in this game.');
            $this->captureUndo($game, 'Team assignment');

            $game->controlling_team_id = $team->id;
            $game->phase = GameSession::PHASE_AWAITING_PLAY;

            return $this->commit($game);
        });
    }

    public function addStrike(GameSession $game, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensureMainRound($game);
            $this->ensurePlayingPhase($game, GameSession::PHASE_OPEN, 'Strikes only apply during open play.');

            if ($game->strikes >= GameSession::MAX_STRIKES) {
                throw new DomainException('This question has already reached three strikes.');
            }

            $this->captureUndo($game, 'Add strike');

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
            $this->ensureMainRound($game);
            $this->ensurePlayingPhase($game, GameSession::PHASE_STEAL, 'There is no steal in progress.');
            $stealTeamId = $this->requiredTeamId($game->steal_team_id);

            if ($outcome === 'fail') {
                $awardTeamId = $this->requiredTeamId($game->controlling_team_id);
                $this->captureUndo($game, 'Steal failed');
                $this->finishQuestion($game, $awardTeamId, 'steal_failed');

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
            $this->captureUndo($game, 'Steal success');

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
            $this->ensureMainRound($game);

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || $game->phase !== GameSession::PHASE_QUESTION_OVER) {
                throw new DomainException('Finish the current question before moving on.');
            }

            $nextIndex = ($game->current_question_index ?? 0) + 1;
            $nextQuestion = $game->segmentQuestions()->get($nextIndex);
            if (! $nextQuestion) {
                throw new DomainException('That was the final question.');
            }

            $this->captureUndo($game, 'Next question');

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

    public function setupFastMoney(
        GameSession $game,
        string $playerOneName,
        string $playerTwoName,
        int $expectedVersion,
    ): GameSession {
        return DB::transaction(function () use ($game, $playerOneName, $playerTwoName, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensureFastMoneyPhase(
                $game,
                GameSession::PHASE_FAST_MONEY_SETUP,
                'Fast Money player setup is not open right now.',
            );

            $playerOneName = trim($playerOneName);
            $playerTwoName = trim($playerTwoName);

            if ($playerOneName === '' || $playerTwoName === '') {
                throw new DomainException('Enter both Fast Money player names.');
            }

            if (mb_strlen($playerOneName) > 100 || mb_strlen($playerTwoName) > 100) {
                throw new DomainException('Fast Money player names must be 100 characters or fewer.');
            }

            if ($playerOneName === $playerTwoName) {
                throw new DomainException('Choose two different Fast Money players.');
            }

            $team = $this->team($game, $this->requiredTeamId($game->fast_money_team_id), 'The selected Fast Money team no longer exists.');
            $memberNames = $team->members->pluck('name')->all();
            if (count($memberNames) >= 2) {
                if (! in_array($playerOneName, $memberNames, true) || ! in_array($playerTwoName, $memberNames, true)) {
                    throw new DomainException('Fast Money players must be members of the selected team.');
                }
            } elseif (count($memberNames) === 1) {
                if ($playerOneName !== $memberNames[0] && $playerTwoName !== $memberNames[0]) {
                    throw new DomainException('At least one Fast Money player must be from the selected team.');
                }
            }

            $this->captureUndo($game, 'Fast Money setup');

            $game->fill([
                'fast_money_player_one_name' => $playerOneName,
                'fast_money_player_two_name' => $playerTwoName,
                'phase' => GameSession::PHASE_FAST_MONEY_P1_ANSWERS,
                'current_question_index' => 0,
            ]);

            return $this->commit($game);
        });
    }

    /**
     * @param  array<int, string>  $answers
     */
    public function submitFastMoneyAnswers(GameSession $game, array $answers, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $answers, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            $isPlayerOne = $game->phase === GameSession::PHASE_FAST_MONEY_P1_ANSWERS;
            $isPlayerTwo = $game->phase === GameSession::PHASE_FAST_MONEY_P2_ANSWERS;

            if ($game->status !== GameSession::STATUS_IN_PROGRESS
                || $game->round !== GameSession::ROUND_FAST_MONEY
                || (! $isPlayerOne && ! $isPlayerTwo)) {
                throw new DomainException('Fast Money answers are not open right now.');
            }

            $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();
            if ($questions->count() !== Survey::FAST_MONEY_QUESTION_COUNT) {
                throw new DomainException('This Fast Money segment is incomplete.');
            }

            $values = array_values($answers);
            if (count($values) !== Survey::FAST_MONEY_QUESTION_COUNT) {
                throw new DomainException('Enter all five Fast Money answers.');
            }

            $normalized = [];
            foreach ($questions as $index => $question) {
                $text = trim((string) ($values[$index] ?? ''));
                if ($text === '') {
                    throw new DomainException('Enter an answer for Fast Money question '.($index + 1).'.');
                }
                if (mb_strlen($text) > 150) {
                    throw new DomainException('Fast Money answers must be 150 characters or fewer.');
                }
                $normalized[$question->id] = $text;
            }

            $playerNumber = $isPlayerOne ? 1 : 2;
            $playerTwoName = $game->fast_money_player_two_name;

            if ($isPlayerTwo) {
                $playerOneAnswers = $game->fastMoneyAnswers
                    ->where('player_number', 1)
                    ->keyBy('game_question_id');
                $playerOneName = $game->fast_money_player_one_name ?? 'Player 1';

                foreach ($questions as $index => $question) {
                    $playerOneAnswer = $playerOneAnswers->get($question->id);
                    if ($playerOneAnswer && mb_strtolower(trim($playerOneAnswer->text)) === mb_strtolower($normalized[$question->id])) {
                        throw new DomainException(
                            'Nakuha na ang sagot, ano pa? Question '.($index + 1).' is already '.$playerOneName."'s answer.",
                        );
                    }
                }
            } else {
                $playerOneName = $game->fast_money_player_one_name;
            }

            $this->captureUndo(
                $game,
                'Submit '.($playerNumber === 1 ? $playerOneName : ($playerTwoName ?? 'Player 2'))."'s answers",
            );

            foreach ($questions as $question) {
                GameFastMoneyAnswer::query()->create([
                    'game_session_id' => $game->id,
                    'game_question_id' => $question->id,
                    'player_number' => $playerNumber,
                    'text' => $normalized[$question->id],
                ]);
            }

            $game->fill([
                'phase' => $isPlayerOne
                    ? GameSession::PHASE_FAST_MONEY_P1_REVEAL
                    : GameSession::PHASE_FAST_MONEY_P2_REVEAL,
                'current_question_index' => 0,
            ]);

            if ($isPlayerTwo) {
                $game->fast_money_p2_strikes = null;
            }

            return $this->commit($game);
        });
    }

    public function strikeFastMoneyAnswer(GameSession $game, int $questionIndex, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $questionIndex, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $this->ensureFastMoneyPhase(
                $game,
                GameSession::PHASE_FAST_MONEY_P2_ANSWERS,
                'Fast Money strikes are only available while Player 2 is answering.',
            );

            $questionCount = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->count();
            if ($questionCount !== Survey::FAST_MONEY_QUESTION_COUNT) {
                throw new DomainException('This Fast Money segment is incomplete.');
            }

            if ($questionIndex < 0 || $questionIndex >= $questionCount) {
                throw new DomainException('That Fast Money question does not exist.');
            }

            $playerTwoName = $game->fast_money_player_two_name ?? 'Player 2';
            $this->captureUndo($game, 'Strike '.$playerTwoName.' Q'.($questionIndex + 1));

            $counts = $this->fastMoneyP2StrikeCounts($game, $questionCount);
            $counts[$questionIndex]++;
            $game->fast_money_p2_strikes = $counts;

            return $this->commit($game);
        });
    }

    public function judgeFastMoneyAnswer(GameSession $game, ?int $gameAnswerId, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $gameAnswerId, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || $game->round !== GameSession::ROUND_FAST_MONEY) {
                throw new DomainException('No Fast Money answer is waiting for judgment.');
            }

            $playerNumber = match ($game->phase) {
                GameSession::PHASE_FAST_MONEY_P1_REVEAL => 1,
                GameSession::PHASE_FAST_MONEY_P2_REVEAL => 2,
                default => throw new DomainException('No Fast Money answer is waiting for judgment.'),
            };

            $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();
            $index = $game->current_question_index ?? 0;
            $question = $questions->get($index);

            if (! $question) {
                throw new DomainException('There is no Fast Money question to judge.');
            }

            $submittedAnswer = GameFastMoneyAnswer::query()
                ->where('game_session_id', $game->id)
                ->where('game_question_id', $question->id)
                ->where('player_number', $playerNumber)
                ->first();

            if (! $submittedAnswer || $submittedAnswer->judged_at !== null) {
                throw new DomainException('There is no Fast Money answer waiting for judgment.');
            }

            $matchedAnswer = null;
            if ($gameAnswerId !== null) {
                $matchedAnswer = $question->answers->firstWhere('id', $gameAnswerId);
                if (! $matchedAnswer) {
                    throw new DomainException('That answer does not belong to the current Fast Money question.');
                }
            }

            $playerName = $playerNumber === 1
                ? ($game->fast_money_player_one_name ?? 'Player 1')
                : ($game->fast_money_player_two_name ?? 'Player 2');

            $this->captureUndo($game, $playerName.' answer #'.($index + 1));

            $submittedAnswer->fill([
                'matched_game_answer_id' => $matchedAnswer?->id,
                'judged_at' => now(),
            ]);
            $submittedAnswer->save();

            if ($index < $questions->count() - 1) {
                $game->current_question_index = $index + 1;
            } elseif ($playerNumber === 2) {
                $game->fill([
                    'phase' => GameSession::PHASE_FAST_MONEY_RESULTS,
                    'status' => GameSession::STATUS_FINISHED,
                    'completed_at' => now(),
                ]);
            }

            return $this->commit($game);
        });
    }

    public function continueFastMoney(GameSession $game, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || $game->round !== GameSession::ROUND_FAST_MONEY) {
                throw new DomainException('Fast Money is not waiting to continue.');
            }

            $playerNumber = match ($game->phase) {
                GameSession::PHASE_FAST_MONEY_P1_REVEAL => 1,
                GameSession::PHASE_FAST_MONEY_P2_REVEAL => 2,
                default => throw new DomainException('Fast Money is not waiting to continue.'),
            };

            $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();
            if ($questions->isEmpty() || (int) $game->current_question_index !== $questions->count() - 1) {
                throw new DomainException('Judge all Fast Money answers before continuing.');
            }

            $judgedCount = GameFastMoneyAnswer::query()
                ->where('game_session_id', $game->id)
                ->where('player_number', $playerNumber)
                ->whereIn('game_question_id', $questions->pluck('id')->all())
                ->whereNotNull('judged_at')
                ->count();

            if ($judgedCount !== $questions->count()) {
                throw new DomainException('Judge all Fast Money answers before continuing.');
            }

            if ($playerNumber === 1) {
                $game->fill([
                    'phase' => GameSession::PHASE_FAST_MONEY_P2_ANSWERS,
                    'current_question_index' => 0,
                    'fast_money_p2_strikes' => array_fill(0, $questions->count(), 0),
                ]);
            } else {
                $game->fill([
                    'phase' => GameSession::PHASE_FAST_MONEY_RESULTS,
                    'status' => GameSession::STATUS_FINISHED,
                    'completed_at' => now(),
                ]);
            }

            return $this->commit($game);
        });
    }

    public function undo(GameSession $game, int $expectedVersion): GameSession
    {
        return DB::transaction(function () use ($game, $expectedVersion): GameSession {
            $game = $this->lockGame($game, $expectedVersion);
            $state = $game->undo_state;

            if (! is_array($state)) {
                throw new DomainException('There is nothing to undo.');
            }

            $game->fill($state['game']);

            if (! array_key_exists('fast_money_p2_strikes', $state['game'])) {
                $game->fast_money_p2_strikes = null;
            }

            foreach ($game->teams as $team) {
                $team->score = (int) $state['team_scores'][$team->id];
                $team->save();
            }

            foreach ($game->questions as $question) {
                foreach ($question->answers as $answer) {
                    $answer->revealed_at = $state['answer_revealed_at'][$answer->id];
                    $answer->save();
                }
            }

            DB::table('game_fast_money_answers')->where('game_session_id', $game->id)->delete();
            $fastMoneyAnswers = $state['fast_money_answers'] ?? [];
            if ($fastMoneyAnswers !== []) {
                DB::table('game_fast_money_answers')->insert($fastMoneyAnswers);
            }

            $game->undo_state = null;

            return $this->commit($game);
        });
    }

    public function setRound(
        GameSession $game,
        string $round,
        int $expectedVersion,
        ?int $teamId = null,
    ): GameSession {
        return DB::transaction(function () use ($game, $round, $expectedVersion, $teamId): GameSession {
            $game = $this->lockGame($game, $expectedVersion);

            if (! in_array($round, [GameSession::ROUND_MAIN, GameSession::ROUND_FAST_MONEY], true)) {
                throw new DomainException('Invalid round.');
            }

            if ($round !== GameSession::ROUND_FAST_MONEY || $game->round !== GameSession::ROUND_MAIN) {
                throw new DomainException('Only switching from Main Game to Fast Money is allowed.');
            }

            if ($game->status !== GameSession::STATUS_IN_PROGRESS || $game->phase !== GameSession::PHASE_QUESTION_OVER) {
                throw new DomainException('Finish the current question before switching to Fast Money.');
            }

            $mainQuestions = $game->segmentQuestions(GameSession::ROUND_MAIN);
            if (($game->current_question_index ?? -1) !== $mainQuestions->count() - 1) {
                throw new DomainException('Fast Money is only available after the final Main Game question.');
            }

            if (! $game->hasFastMoney()) {
                throw new DomainException('This game does not have a Fast Money segment.');
            }

            if ($game->teams->isEmpty()) {
                throw new DomainException('This game has no teams.');
            }

            $topScore = $game->teams->max('score');
            $topTeams = $game->teams
                ->filter(fn (GameSessionTeam $team): bool => $team->score === $topScore)
                ->values();

            if ($topTeams->count() === 1) {
                $winningTeam = $topTeams->first();
                if ($teamId !== null && $teamId !== $winningTeam->id) {
                    throw new DomainException('Only the highest-scoring team can play Fast Money.');
                }
            } else {
                if ($teamId === null) {
                    throw new DomainException('Choose which tied top team plays Fast Money.');
                }

                $winningTeam = $topTeams->firstWhere('id', $teamId);
                if (! $winningTeam) {
                    throw new DomainException('Choose one of the tied top teams to play Fast Money.');
                }
            }

            $this->captureUndo($game, 'Switch to Fast Money');

            $game->fill([
                'round' => GameSession::ROUND_FAST_MONEY,
                'current_question_index' => 0,
                'phase' => GameSession::PHASE_FAST_MONEY_SETUP,
                'fast_money_team_id' => $winningTeam->id,
                'fast_money_player_one_name' => null,
                'fast_money_player_two_name' => null,
                'fast_money_p2_strikes' => null,
                'controlling_team_id' => null,
                'steal_team_id' => null,
                'bank' => 0,
                'strikes' => 0,
                'last_award_team_id' => null,
                'last_award_amount' => 0,
                'last_award_reason' => null,
                'completed_at' => null,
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

        $locked->load(['teams.members', 'questions.answers', 'fastMoneyAnswers']);

        return $locked;
    }

    private function loadGame(GameSession $game): GameSession
    {
        return $game->fresh(['teams.members', 'questions.answers', 'fastMoneyAnswers']);
    }

    private function commit(GameSession $game): GameSession
    {
        $game->version++;
        $game->save();

        return $this->loadGame($game);
    }

    private function captureUndo(GameSession $game, string $label): void
    {
        $game->undo_state = [
            'undo_label' => $label,
            'game' => [
                'status' => $game->status,
                'round' => $game->round,
                'current_question_index' => $game->current_question_index,
                'phase' => $game->phase,
                'controlling_team_id' => $game->controlling_team_id,
                'steal_team_id' => $game->steal_team_id,
                'bank' => $game->bank,
                'strikes' => $game->strikes,
                'last_award_team_id' => $game->last_award_team_id,
                'last_award_amount' => $game->last_award_amount,
                'last_award_reason' => $game->last_award_reason,
                'started_at' => $game->started_at?->toIso8601String(),
                'completed_at' => $game->completed_at?->toIso8601String(),
                'fast_money_team_id' => $game->fast_money_team_id,
                'fast_money_player_one_name' => $game->fast_money_player_one_name,
                'fast_money_player_two_name' => $game->fast_money_player_two_name,
                'fast_money_p2_strikes' => $game->fast_money_p2_strikes,
            ],
            'team_scores' => $game->teams
                ->mapWithKeys(fn (GameSessionTeam $team): array => [$team->id => $team->score])
                ->all(),
            'answer_revealed_at' => $game->questions
                ->flatMap(fn (GameQuestion $question) => $question->answers)
                ->mapWithKeys(fn (GameAnswer $answer): array => [
                    $answer->id => $answer->revealed_at?->toIso8601String(),
                ])
                ->all(),
            'fast_money_answers' => DB::table('game_fast_money_answers')
                ->where('game_session_id', $game->id)
                ->orderBy('id')
                ->get()
                ->map(fn (object $row): array => (array) $row)
                ->all(),
        ];
    }

    /**
     * @return array<int, int>
     */
    private function fastMoneyP2StrikeCounts(GameSession $game, int $questionCount): array
    {
        $counts = is_array($game->fast_money_p2_strikes) ? $game->fast_money_p2_strikes : [];
        $counts = array_slice(array_values($counts), 0, $questionCount);
        $counts = array_map(fn ($count): int => max(0, (int) $count), $counts);

        return array_pad($counts, $questionCount, 0);
    }

    private function ensureMainRound(GameSession $game): void
    {
        if ($game->round !== GameSession::ROUND_MAIN) {
            throw new DomainException('That action is only available during Main Game.');
        }
    }

    private function ensureFastMoneyPhase(GameSession $game, string $phase, string $message): void
    {
        if ($game->status !== GameSession::STATUS_IN_PROGRESS
            || $game->round !== GameSession::ROUND_FAST_MONEY
            || $game->phase !== $phase) {
            throw new DomainException($message);
        }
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

        $isLastQuestion = ($game->current_question_index ?? 0) >= $game->segmentQuestions()->count() - 1;

        if ($isLastQuestion && ! ($game->round === GameSession::ROUND_MAIN && $game->hasFastMoney())) {
            $game->status = GameSession::STATUS_FINISHED;
            $game->completed_at = now();
        }

        $game->version++;
        $game->save();
    }
}
