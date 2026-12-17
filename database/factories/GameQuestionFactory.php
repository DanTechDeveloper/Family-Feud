<?php

namespace Database\Factories;

use App\Models\GameQuestion;
use App\Models\GameSession;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<GameQuestion>
 */
class GameQuestionFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'game_session_id' => GameSession::factory(),
            'text' => fake()->sentence(6).'?',
            'position' => 1,
        ];
    }
}
