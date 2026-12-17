<?php

namespace App\Models;

use Database\Factories\GameAnswerFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['game_question_id', 'text', 'points', 'position', 'revealed_at'])]
class GameAnswer extends Model
{
    /** @use HasFactory<GameAnswerFactory> */
    use HasFactory;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'points' => 'integer',
            'position' => 'integer',
            'revealed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<GameQuestion, $this>
     */
    public function gameQuestion(): BelongsTo
    {
        return $this->belongsTo(GameQuestion::class);
    }

    public function isRevealed(): bool
    {
        return $this->revealed_at !== null;
    }
}
