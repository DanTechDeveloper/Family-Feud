<?php

namespace Database\Factories;

use App\Models\GameSession;
use App\Models\GameSessionTeam;
use App\Models\Team;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<GameSessionTeam>
 */
class GameSessionTeamFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'game_session_id' => GameSession::factory(),
            'team_id' => Team::factory(),
            'name' => fake()->words(2, true),
            'score' => 0,
            'position' => 1,
        ];
    }

    public function configure(): static
    {
        return $this->afterCreating(function (GameSessionTeam $team): void {
            if ($team->members()->exists()) {
                return;
            }

            foreach (range(1, 4) as $position) {
                $team->members()->create([
                    'name' => "{$team->name} Member {$position}",
                    'position' => $position,
                ]);
            }
        });
    }

    public function withoutMembers(): static
    {
        return $this->afterCreating(function (GameSessionTeam $team): void {
            $team->members()->delete();
        });
    }
}
