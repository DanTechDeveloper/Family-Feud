<?php

namespace Database\Factories;

use App\Models\Team;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Team>
 */
class TeamFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'name' => fake()->unique()->words(2, true),
        ];
    }

    public function configure(): static
    {
        return $this->afterCreating(function (Team $team): void {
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
        return $this->afterCreating(function (Team $team): void {
            $team->members()->delete();
        });
    }
}
