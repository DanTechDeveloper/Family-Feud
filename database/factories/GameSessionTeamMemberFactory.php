<?php

namespace Database\Factories;

use App\Models\GameSessionTeam;
use App\Models\GameSessionTeamMember;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<GameSessionTeamMember>
 */
class GameSessionTeamMemberFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'game_session_team_id' => GameSessionTeam::factory(),
            'name' => fake()->name(),
            'position' => 1,
        ];
    }
}
