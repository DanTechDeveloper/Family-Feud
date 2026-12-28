<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'game_session_id',
    'game_question_id',
    'player_number',
    'text',
    'matched_game_answer_id',
    'judged_at',
])]
class GameFastMoneyAnswer extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'player_number' => 'integer',
            'matched_game_answer_id' => 'integer',
            'judged_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<GameSession, $this>
     */
    public function gameSession(): BelongsTo
    {
        return $this->belongsTo(GameSession::class);
    }

    /**
     * @return BelongsTo<GameQuestion, $this>
     */
    public function gameQuestion(): BelongsTo
    {
        return $this->belongsTo(GameQuestion::class);
    }

    /**
     * @return BelongsTo<GameAnswer, $this>
     */
    public function matchedAnswer(): BelongsTo
    {
        return $this->belongsTo(GameAnswer::class, 'matched_game_answer_id');
    }
}
