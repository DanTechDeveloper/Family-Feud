<?php

namespace App\Models;

use Database\Factories\GameQuestionFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['game_session_id', 'text', 'position'])]
class GameQuestion extends Model
{
    /** @use HasFactory<GameQuestionFactory> */
    use HasFactory;

    /**
     * @return BelongsTo<GameSession, $this>
     */
    public function gameSession(): BelongsTo
    {
        return $this->belongsTo(GameSession::class);
    }

    /**
     * @return HasMany<GameAnswer, $this>
     */
    public function answers(): HasMany
    {
        return $this->hasMany(GameAnswer::class)->orderBy('position');
    }

    /**
     * @return HasMany<GameQuestionBuzzerPick, $this>
     */
    public function buzzerPicks(): HasMany
    {
        return $this->hasMany(GameQuestionBuzzerPick::class);
    }
}
