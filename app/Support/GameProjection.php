<?php

namespace App\Support;

use App\Models\GameSession;
use App\Models\GameSessionTeam;

class GameProjection
{
    /**
     * @return array<string, mixed>
     */
    public function host(GameSession $game): array
    {
        $game->loadMissing(['teams.members', 'questions.answers', 'questions.buzzerPicks']);
        $question = $game->currentQuestion();
        $base = $this->base($game);

        $base['question'] = $question ? [
            'id' => $question->id,
            'text' => $question->text,
            'number' => ($game->current_question_index ?? 0) + 1,
            'total' => $game->questions->count(),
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

        $targetQuestion = $question;
        if (! $targetQuestion && $game->status === GameSession::STATUS_PENDING) {
            $targetQuestion = $game->questions->first();
        } elseif ($game->status === GameSession::STATUS_IN_PROGRESS && $game->phase === GameSession::PHASE_QUESTION_OVER) {
            $nextIndex = ($game->current_question_index ?? 0) + 1;
            $targetQuestion = $game->questions->firstWhere('position', $nextIndex + 1);
        }

        $base['buzzer'] = [
            'question_id' => $targetQuestion?->id,
            'picks' => $targetQuestion ? $targetQuestion->buzzerPicks
                ->map(fn ($pick): array => [
                    'team_id' => $pick->game_session_team_id,
                    'member_name' => $pick->member_name,
                ])->values()->all() : [],
            'used_by_team' => $game->teams->mapWithKeys(function ($team) use ($game, $targetQuestion): array {
                $used = $game->questions
                    ->filter(fn ($q) => $targetQuestion === null || $q->id !== $targetQuestion->id)
                    ->flatMap(fn ($q) => $q->buzzerPicks)
                    ->where('game_session_team_id', $team->id)
                    ->pluck('member_name')
                    ->unique()
                    ->values()
                    ->all();

                return [$team->id => $used];
            })->all(),
        ];

        return $base;
    }

    /**
     * Audience props never contain unrevealed answer text or points, host controls,
     * frequency rankings, or survey response data.
     *
     * @return array<string, mixed>
     */
    public function audience(GameSession $game): array
    {
        $game->loadMissing(['teams.members', 'questions.answers']);
        $question = $game->currentQuestion();
        $base = $this->base($game);

        $base['question'] = $question ? [
            'number' => ($game->current_question_index ?? 0) + 1,
            'total' => $game->questions->count(),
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
    private function base(GameSession $game): array
    {
        $winnerTeamIds = [];

        if ($game->status === GameSession::STATUS_FINISHED && $game->teams->isNotEmpty()) {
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
