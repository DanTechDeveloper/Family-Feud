<?php

namespace App\Models;

use Database\Factories\GameSessionTeamMemberFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['game_session_team_id', 'name', 'position'])]
class GameSessionTeamMember extends Model
{
    /** @use HasFactory<GameSessionTeamMemberFactory> */
    use HasFactory;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'position' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<GameSessionTeam, $this>
     */
    public function gameSessionTeam(): BelongsTo
    {
        return $this->belongsTo(GameSessionTeam::class);
    }
}
