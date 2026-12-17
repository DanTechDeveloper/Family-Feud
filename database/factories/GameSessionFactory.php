<?php

namespace Database\Factories;

use App\Models\GameSession;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<GameSession>
 */
class GameSessionFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'survey_id' => null,
            'survey_title' => fake()->sentence(3),
            'status' => GameSession::STATUS_PENDING,
            'current_question_index' => null,
            'phase' => null,
            'bank' => 0,
            'strikes' => 0,
            'last_award_amount' => 0,
            'version' => 1,
        ];
    }
}
