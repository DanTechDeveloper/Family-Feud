<?php

namespace App\Models;

use Database\Factories\TeamFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name'])]
class Team extends Model
{
    /** @use HasFactory<TeamFactory> */
    use HasFactory;

    protected static function booted(): void
    {
        static::deleting(function (Team $team): void {
            GameSession::query()
                ->whereHas('teams', fn ($query) => $query->where('team_id', $team->id))
                ->delete();
        });
    }

    /**
     * @return HasMany<GameSessionTeam, $this>
     */
    public function gameSessionTeams(): HasMany
    {
        return $this->hasMany(GameSessionTeam::class);
    }

    /**
     * @return HasMany<TeamMember, $this>
     */
    public function members(): HasMany
    {
        return $this->hasMany(TeamMember::class)->orderBy('position');
    }
}
