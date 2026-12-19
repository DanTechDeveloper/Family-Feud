<?php

namespace App\Models;

use Database\Factories\GameSessionFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'survey_id',
    'survey_title',
    'status',
    'current_question_index',
    'phase',
    'controlling_team_id',
    'steal_team_id',
    'bank',
    'strikes',
    'last_award_team_id',
    'last_award_amount',
    'last_award_reason',
    'version',
    'undo_state',
    'started_at',
    'completed_at',
])]
class GameSession extends Model
{
    /** @use HasFactory<GameSessionFactory> */
    use HasFactory;

    public const STATUS_PENDING = 'pending';

    public const STATUS_IN_PROGRESS = 'in_progress';

    public const STATUS_FINISHED = 'finished';

    public const PHASE_AWAITING_REVEAL = 'awaiting_reveal';

    public const PHASE_AWAITING_TEAM = 'awaiting_team';

    public const PHASE_AWAITING_PLAY = 'awaiting_play';

    public const PHASE_OPEN = 'open';

    public const PHASE_STEAL = 'steal';

    public const PHASE_QUESTION_OVER = 'question_over';

    public const MAX_STRIKES = 3;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'current_question_index' => 'integer',
            'bank' => 'integer',
            'strikes' => 'integer',
            'last_award_amount' => 'integer',
            'version' => 'integer',
            'undo_state' => 'array',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Survey, $this>
     */
    public function survey(): BelongsTo
    {
        return $this->belongsTo(Survey::class);
    }

    /**
     * @return HasMany<GameSessionTeam, $this>
     */
    public function teams(): HasMany
    {
        return $this->hasMany(GameSessionTeam::class)->orderBy('position');
    }

    /**
     * @return HasMany<GameQuestion, $this>
     */
    public function questions(): HasMany
    {
        return $this->hasMany(GameQuestion::class)->orderBy('position');
    }

    /**
     * @return BelongsTo<GameSessionTeam, $this>
     */
    public function controllingTeam(): BelongsTo
    {
        return $this->belongsTo(GameSessionTeam::class, 'controlling_team_id');
    }

    /**
     * @return BelongsTo<GameSessionTeam, $this>
     */
    public function stealTeam(): BelongsTo
    {
        return $this->belongsTo(GameSessionTeam::class, 'steal_team_id');
    }

    public function currentQuestion(): ?GameQuestion
    {
        if ($this->current_question_index === null) {
            return null;
        }

        return $this->questions
            ->firstWhere('position', $this->current_question_index + 1);
    }
}
