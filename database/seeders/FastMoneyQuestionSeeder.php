<?php

namespace Database\Seeders;

use App\Models\Answer;
use App\Models\Question;
use App\Models\Survey;
use Illuminate\Database\Seeder;

class FastMoneyQuestionSeeder extends Seeder
{
    /**
     * Seed a complete, deterministic Fast Money segment on the sample survey.
     */
    public function run(): void
    {
        $survey = Survey::query()->firstOrCreate(['title' => 'School Survey']);
        $questions = [
            [
                'text' => 'Name a color.',
                'answers' => [
                    ['text' => 'Red', 'points' => 30],
                    ['text' => 'Blue', 'points' => 20],
                    ['text' => 'Green', 'points' => 15],
                    ['text' => 'Yellow', 'points' => 10],
                    ['text' => 'Black', 'points' => 8],
                ],
            ],
            [
                'text' => 'Name a fruit.',
                'answers' => [
                    ['text' => 'Apple', 'points' => 30],
                    ['text' => 'Banana', 'points' => 20],
                    ['text' => 'Mango', 'points' => 15],
                    ['text' => 'Orange', 'points' => 10],
                    ['text' => 'Grapes', 'points' => 8],
                ],
            ],
            [
                'text' => 'Name an animal.',
                'answers' => [
                    ['text' => 'Dog', 'points' => 30],
                    ['text' => 'Cat', 'points' => 20],
                    ['text' => 'Elephant', 'points' => 15],
                    ['text' => 'Lion', 'points' => 10],
                    ['text' => 'Bird', 'points' => 8],
                ],
            ],
            [
                'text' => 'Name a school subject.',
                'answers' => [
                    ['text' => 'Math', 'points' => 30],
                    ['text' => 'Science', 'points' => 20],
                    ['text' => 'English', 'points' => 15],
                    ['text' => 'History', 'points' => 10],
                    ['text' => 'PE', 'points' => 8],
                ],
            ],
            [
                'text' => 'Name a food people eat for breakfast.',
                'answers' => [
                    ['text' => 'Egg', 'points' => 30],
                    ['text' => 'Bread', 'points' => 20],
                    ['text' => 'Rice', 'points' => 15],
                    ['text' => 'Cereal', 'points' => 10],
                    ['text' => 'Milk', 'points' => 8],
                ],
            ],
        ];

        Question::query()
            ->where('survey_id', $survey->id)
            ->where('kind', Question::KIND_FAST_MONEY)
            ->where('position', '>', count($questions))
            ->delete();

        foreach (array_values($questions) as $questionIndex => $questionData) {
            $position = $questionIndex + 1;
            $question = Question::query()->updateOrCreate(
                [
                    'survey_id' => $survey->id,
                    'kind' => Question::KIND_FAST_MONEY,
                    'position' => $position,
                ],
                ['text' => $questionData['text']],
            );

            Answer::query()
                ->where('question_id', $question->id)
                ->where('position', '>', count($questionData['answers']))
                ->delete();

            foreach ($questionData['answers'] as $answerIndex => $answer) {
                $question->answers()->updateOrCreate(
                    ['position' => $answerIndex + 1],
                    ['text' => $answer['text'], 'points' => $answer['points']],
                );
            }
        }
    }
}
