<?php

namespace Tests\Support;

use App\Models\Answer;
use App\Models\Question;
use App\Models\Survey;
use App\Models\Team;

trait CreatesGameData
{
    protected function addQuestion(
        Survey $survey,
        string $text = 'Name something people bring to school.',
        array $answerTexts = ['School Bag', 'Notebook', 'Ballpen', 'Lunch Box', 'Water Bottle', 'Books'],
        array $points = [35, 25, 20, 10, 7, 3],
    ): Question {
        $position = (int) $survey->questions()->max('position') + 1;
        $question = Question::factory()->create([
            'survey_id' => $survey->id,
            'text' => $text,
            'position' => $position,
        ]);

        foreach (array_values($points) as $index => $score) {
            Answer::factory()->create([
                'question_id' => $question->id,
                'text' => $answerTexts[$index] ?? 'Answer '.($index + 1),
                'points' => $score,
                'position' => $index + 1,
            ]);
        }

        return $question->load('answers');
    }

    protected function createSampleSurvey(
        string $title = 'School Survey',
        string $questionText = 'Name something people bring to school.',
    ): Survey {
        $survey = Survey::factory()->create(['title' => $title]);
        $this->addQuestion($survey, $questionText);

        return $survey->fresh(['questions.answers']);
    }

    /**
     * @param  array<int, string>|null  $memberNames
     */
    protected function createTeam(string $name, ?array $memberNames = null): Team
    {
        $memberNames ??= array_map(
            fn (int $position): string => "{$name} Member {$position}",
            range(1, 4),
        );

        $team = Team::factory()->withoutMembers()->create(['name' => $name]);

        foreach (array_values($memberNames) as $index => $memberName) {
            $team->members()->create([
                'name' => $memberName,
                'position' => $index + 1,
            ]);
        }

        return $team->load('members');
    }

    /**
     * @return array{Team, Team}
     */
    protected function createTwoTeams(string $firstName = 'Team A', string $secondName = 'Team B'): array
    {
        return [
            $this->createTeam($firstName),
            $this->createTeam($secondName),
        ];
    }
}
