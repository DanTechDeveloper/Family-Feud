<?php

namespace App\Support;

use App\Models\GameAnswer;
use App\Models\GameFastMoneyAnswer;
use App\Models\GameQuestion;
use App\Models\GameSession;
use App\Models\GameSessionTeam;

class GameProjection
{
    /**
     * @return array<string, mixed>
     */
    public function host(GameSession $game): array
    {
        $game->loadMissing(['teams.members', 'questions.answers', 'fastMoneyAnswers']);
        $question = $game->currentQuestion();
        $base = $this->base($game);

        $base['question'] = $question ? [
            'id' => $question->id,
            'kind' => $question->kind,
            'text' => $question->text,
            'number' => ($game->current_question_index ?? 0) + 1,
            'total' => $game->segmentQuestions()->count(),
        ] : null;

        $base['answers'] = $question ? $question->answers->values()->map(function ($answer, int $index): array {
            return [
                'id' => $answer->id,
                'index' => $index,
                'text' => $answer->text,
                'points' => $answer->points,
                'revealed' => $answer->isRevealed(),
                'available' => ! $answer->isRevealed(),
            ];
        })->all() : [];

        $base['can_undo'] = $game->undo_state !== null;
        $base['undo_label'] = $game->undo_state['undo_label'] ?? null;
        $base['has_fast_money'] = $game->hasFastMoney();

        if ($game->round === GameSession::ROUND_FAST_MONEY) {
            $base['fast_money'] = $this->fastMoney($game, true);
        }

        return $base;
    }

    /**
     * Audience props never contain unrevealed survey key-answer text or points,
     * host controls, frequency rankings, or survey response data. Submitted Fast
     * Money player answers are shown by text before judgment, but their points
     * stay hidden until judged.
     *
     * @return array<string, mixed>
     */
    public function audience(GameSession $game): array
    {
        $game->loadMissing(['teams.members', 'questions.answers', 'fastMoneyAnswers']);
        $question = $game->currentQuestion();
        $base = $this->base($game);

        $base['question'] = $question ? [
            'kind' => $question->kind,
            'number' => ($game->current_question_index ?? 0) + 1,
            'total' => $game->segmentQuestions()->count(),
        ] : null;

        $base['answers'] = $question ? $question->answers->values()->map(function ($answer, int $index): array {
            $slot = [
                'index' => $index,
                'revealed' => $answer->isRevealed(),
            ];

            if ($answer->isRevealed()) {
                $slot['text'] = $answer->text;
                $slot['points'] = $answer->points;
            }

            return $slot;
        })->all() : [];

        if ($game->round === GameSession::ROUND_FAST_MONEY) {
            $base['fast_money'] = $this->fastMoney($game, false);
        }

        return $base;
    }

    /**
     * @return array<string, mixed>
     */
    public function summary(GameSession $game): array
    {
        $game->loadMissing('teams.members');

        return [
            'id' => $game->id,
            'title' => $game->survey_title,
            'status' => $game->status,
            'phase' => $game->phase,
            'teams' => $game->teams->map(fn (GameSessionTeam $team): array => [
                'id' => $team->id,
                'name' => $team->name,
                'members' => $team->members->pluck('name')->all(),
                'score' => $team->score,
            ])->all(),
            'created_at' => $game->created_at?->toIso8601String(),
            'started_at' => $game->started_at?->toIso8601String(),
            'completed_at' => $game->completed_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * @return array<string, mixed>
     */
    private function fastMoney(GameSession $game, bool $forHost): array
    {
        $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();
        $team = $game->fast_money_team_id === null
            ? null
            : $game->teams->firstWhere('id', $game->fast_money_team_id);
        $answersByQuestion = $game->fastMoneyAnswers->groupBy('game_question_id');

        $formatAnswer = function (?GameFastMoneyAnswer $answer, GameQuestion $question): ?array {
            if (! $answer) {
                return null;
            }

            $judged = $answer->judged_at !== null;
            $matched = $judged && $answer->matched_game_answer_id !== null
                ? $question->answers->firstWhere('id', $answer->matched_game_answer_id)
                : null;

            return [
                'text' => $answer->text,
                'judged' => $judged,
                'no_match' => $judged && $matched === null,
                'matched_answer' => $matched ? [
                    'index' => $matched->position - 1,
                    'text' => $matched->text,
                    'points' => $matched->points,
                    'top_answer' => $matched->position === 1,
                ] : null,
                'points' => $matched?->points ?? 0,
            ];
        };

        $questionList = [];
        $playerOneTotal = 0;
        $playerTwoTotal = 0;

        $hidePlayerOneFromAudience = ! $forHost && $game->phase === GameSession::PHASE_FAST_MONEY_P2_ANSWERS;
        $p2StrikeCounts = array_fill(0, $questions->count(), 0);

        if ($game->phase === GameSession::PHASE_FAST_MONEY_P2_ANSWERS) {
            $storedStrikeCounts = is_array($game->fast_money_p2_strikes) ? $game->fast_money_p2_strikes : [];
            foreach ($p2StrikeCounts as $index => $zero) {
                $p2StrikeCounts[$index] = max(0, (int) ($storedStrikeCounts[$index] ?? 0));
            }
        }

        foreach ($questions as $index => $question) {
            $rows = $answersByQuestion->get($question->id, collect());
            $playerOne = $formatAnswer($rows->firstWhere('player_number', 1), $question);
            $playerTwo = $formatAnswer($rows->firstWhere('player_number', 2), $question);

            $playerOneTotal += $playerOne['points'] ?? 0;
            $playerTwoTotal += $playerTwo['points'] ?? 0;

            if ($hidePlayerOneFromAudience && $playerOne !== null) {
                $playerOne = [
                    'text' => null,
                    'judged' => false,
                    'no_match' => false,
                    'matched_answer' => null,
                    'points' => 0,
                ];
            }

            $item = [
                'number' => $index + 1,
                'player_one' => $playerOne,
                'player_two' => $playerTwo,
            ];

            if ($forHost) {
                $item['id'] = $question->id;
                $item['text'] = $question->text;
                $item['answers'] = $question->answers->values()->map(fn (GameAnswer $answer, int $answerIndex): array => [
                    'id' => $answer->id,
                    'index' => $answerIndex,
                    'text' => $answer->text,
                    'points' => $answer->points,
                    'top_answer' => $answerIndex === 0,
                ])->all();
            }

            $questionList[] = $item;
        }

        $payload = [
            'team_id' => $game->fast_money_team_id,
            'team_name' => $team?->name,
            'player_one_name' => $game->fast_money_player_one_name,
            'player_two_name' => $game->fast_money_player_two_name,
            'questions' => $questionList,
            'player_one_total' => $playerOneTotal,
            'player_two_total' => $playerTwoTotal,
            'combined_total' => $playerOneTotal + $playerTwoTotal,
            'p2_strike_counts' => $p2StrikeCounts,
        ];

        if ($forHost) {
            $payload['team_members'] = $team?->members->pluck('name')->all() ?? [];
        }

        return $payload;
    }

    /**
     * @return array<string, mixed>
     */
    private function base(GameSession $game): array
    {
        $winnerTeamIds = [];

        if ($game->status === GameSession::STATUS_FINISHED
            && $game->round === GameSession::ROUND_MAIN
            && $game->teams->isNotEmpty()) {
            $topScore = $game->teams->max('score');
            $winnerTeamIds = $game->teams
                ->filter(fn (GameSessionTeam $team): bool => $team->score === $topScore)
                ->pluck('id')
                ->values()
                ->all();
        }

        return [
            'id' => $game->id,
            'title' => $game->survey_title,
            'status' => $game->status,
            'round' => $game->round,
            'version' => $game->version,
            'phase' => $game->phase,
            'current_question_index' => $game->current_question_index,
            'question_count' => $game->questions->count(),
            'controlling_team_id' => $game->controlling_team_id,
            'steal_team_id' => $game->steal_team_id,
            'strikes' => $game->strikes,
            'max_strikes' => GameSession::MAX_STRIKES,
            'bank' => $game->bank,
            'teams' => $game->teams->map(fn (GameSessionTeam $team): array => [
                'id' => $team->id,
                'name' => $team->name,
                'members' => $team->members->pluck('name')->all(),
                'score' => $team->score,
                'position' => $team->position,
            ])->all(),
            'last_award' => $game->last_award_reason === null ? null : [
                'team_id' => $game->last_award_team_id,
                'amount' => $game->last_award_amount,
                'reason' => $game->last_award_reason,
            ],
            'winner_team_ids' => $winnerTeamIds,
            'started_at' => $game->started_at?->toIso8601String(),
            'completed_at' => $game->completed_at?->toIso8601String(),
            'updated_at' => $game->updated_at?->toIso8601String(),
        ];
    }
}
