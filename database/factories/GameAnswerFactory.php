<?php

namespace Database\Factories;

use App\Models\GameAnswer;
use App\Models\GameQuestion;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<GameAnswer>
 */
class GameAnswerFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'game_question_id' => GameQuestion::factory(),
            'text' => fake()->words(2, true),
            'points' => 10,
            'position' => 1,
            'revealed_at' => null,
        ];
    }
}
