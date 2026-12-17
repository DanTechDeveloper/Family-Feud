<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['game_question_id', 'game_session_team_id', 'member_name'])]
class GameQuestionBuzzerPick extends Model
{
    /**
     * @return BelongsTo<GameQuestion, $this>
     */
    public function gameQuestion(): BelongsTo
    {
        return $this->belongsTo(GameQuestion::class);
    }

    /**
     * @return BelongsTo<GameSessionTeam, $this>
     */
    public function gameSessionTeam(): BelongsTo
    {
        return $this->belongsTo(GameSessionTeam::class);
    }
}
