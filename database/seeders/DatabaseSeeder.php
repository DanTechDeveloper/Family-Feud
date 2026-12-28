<?php

namespace Database\Seeders;

use App\Models\GameSession;
use App\Models\GameSessionTeam;
use App\Models\Question;
use App\Models\Survey;
use App\Models\Team;
use App\Models\User;
use App\Services\GameSessionService;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the local operator account and a deterministic sample game.
     */
    public function run(): void
    {
        User::query()->updateOrCreate(
            ['email' => config('app.admin.email')],
            [
                'name' => 'Operator',
                'password' => config('app.admin.password'),
            ],
        );

        if (app()->environment('production')) {
            return;
        }

        $survey = Survey::query()->firstOrCreate(['title' => 'School Survey']);

        $questions = [
            [
                'text' => 'Name something people bring to school.',
                'answers' => [
                    ['text' => 'School Bag', 'points' => 35],
                    ['text' => 'Notebook', 'points' => 25],
                    ['text' => 'Ballpen', 'points' => 20],
                    ['text' => 'Lunch Box', 'points' => 10],
                    ['text' => 'Water Bottle', 'points' => 7],
                    ['text' => 'Books', 'points' => 3],
                ],
            ],
            [
                'text' => 'Name a subject students complain about.',
                'answers' => [
                    ['text' => 'Math', 'points' => 40],
                    ['text' => 'Science', 'points' => 22],
                    ['text' => 'History', 'points' => 14],
                    ['text' => 'English', 'points' => 10],
                    ['text' => 'PE', 'points' => 8],
                    ['text' => 'Filipino', 'points' => 6],
                ],
            ],
            [
                'text' => 'Name something found in a classroom.',
                'answers' => [
                    ['text' => 'Blackboard', 'points' => 30],
                    ['text' => 'Desk', 'points' => 24],
                    ['text' => 'Chair', 'points' => 18],
                    ['text' => 'Books', 'points' => 12],
                    ['text' => 'Chalk', 'points' => 9],
                    ['text' => 'Teacher', 'points' => 7],
                ],
            ],
            [
                'text' => 'Name a reason a student is late.',
                'answers' => [
                    ['text' => 'Traffic', 'points' => 33],
                    ['text' => 'Overslept', 'points' => 27],
                    ['text' => 'Missed the Bus', 'points' => 15],
                    ['text' => 'Rain', 'points' => 11],
                    ['text' => 'Forgot Something', 'points' => 8],
                    ['text' => 'No Ride', 'points' => 6],
                ],
            ],
            [
                'text' => 'Name something students do during recess.',
                'answers' => [
                    ['text' => 'Eat', 'points' => 36],
                    ['text' => 'Play', 'points' => 24],
                    ['text' => 'Chat', 'points' => 16],
                    ['text' => 'Use Phone', 'points' => 10],
                    ['text' => 'Study', 'points' => 8],
                    ['text' => 'Sleep', 'points' => 6],
                ],
            ],
        ];

        foreach (array_values($questions) as $index => $questionData) {
            $question = Question::query()->firstOrCreate(
                [
                    'survey_id' => $survey->id,
                    'kind' => Question::KIND_MAIN,
                    'text' => $questionData['text'],
                ],
                ['position' => $index + 1],
            );

            if ($question->answers()->count() === 0) {
                foreach ($questionData['answers'] as $answerIndex => $answer) {
                    $question->answers()->create([
                        ...$answer,
                        'position' => $answerIndex + 1,
                    ]);
                }
            }
        }

        $this->call(FastMoneyQuestionSeeder::class);

        $firstTeam = Team::query()->firstOrCreate(['name' => 'Team A']);
        $secondTeam = Team::query()->firstOrCreate(['name' => 'Team B']);

        $this->seedMembers($firstTeam, ['Team A Member 1', 'Team A Member 2', 'Team A Member 3', 'Team A Member 4']);
        $this->seedMembers($secondTeam, ['Team B Member 1', 'Team B Member 2', 'Team B Member 3', 'Team B Member 4']);

        if (! GameSession::query()->exists()) {
            app(GameSessionService::class)->create($survey, $firstTeam, $secondTeam);
        }

        $this->backfillGameSessionMembers();
    }

    /**
     * @param  array<int, string>  $names
     */
    private function seedMembers(Team $team, array $names): void
    {
        if ($team->members()->exists()) {
            return;
        }

        foreach (array_values($names) as $index => $name) {
            $team->members()->create([
                'name' => $name,
                'position' => $index + 1,
            ]);
        }
    }

    private function backfillGameSessionMembers(): void
    {
        GameSessionTeam::query()
            ->whereDoesntHave('members')
            ->whereNotNull('team_id')
            ->with('team.members')
            ->get()
            ->each(function (GameSessionTeam $gameTeam): void {
                if (! $gameTeam->team) {
                    return;
                }

                foreach ($gameTeam->team->members->values() as $index => $member) {
                    $gameTeam->members()->create([
                        'name' => $member->name,
                        'position' => $index + 1,
                    ]);
                }
            });
    }
}
