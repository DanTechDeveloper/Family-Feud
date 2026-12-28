<?php

namespace Tests\Feature;

use App\Models\GameSession;
use App\Models\Question;
use App\Models\Survey;
use App\Models\Team;
use App\Models\User;
use App\Services\GameSessionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\CreatesGameData;
use Tests\TestCase;

class AdminManagementTest extends TestCase
{
    use CreatesGameData;
    use RefreshDatabase;

    public function test_team_crud_and_deleting_a_team_keeps_game_team_snapshot(): void
    {
        $fourMembers = ['Alice', 'Bob', 'Cara', 'Dan'];

        $guestResponse = $this->post('/admin/teams', [
            'name' => 'Nope',
            'members' => $fourMembers,
        ]);
        $guestResponse->assertRedirect('/login');
        $this->assertSame(0, Team::query()->count());

        $user = User::factory()->create();
        $this->actingAs($user)
            ->get('/admin/teams')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/TeamsIndex')
                ->where('teams', []));

        $this->actingAs($user)
            ->post('/admin/teams', [
                'name' => ' Team A ',
                'members' => [' Alice ', 'Bob', 'Cara', 'Dan'],
            ])
            ->assertRedirect(route('admin.teams.index'));
        $team = Team::query()->with('members')->firstOrFail();
        $this->assertSame('Team A', $team->name);
        $this->assertSame($fourMembers, $team->members->pluck('name')->all());
        $this->assertSame([1, 2, 3, 4], $team->members->pluck('position')->all());

        $this->actingAs($user)
            ->post('/admin/teams', [
                'name' => 'Team A',
                'members' => $fourMembers,
            ])
            ->assertSessionHasErrors('name');
        $this->actingAs($user)
            ->post('/admin/teams', [
                'name' => '',
                'members' => $fourMembers,
            ])
            ->assertSessionHasErrors('name');

        $this->actingAs($user)
            ->post('/admin/teams', ['name' => 'No Members Team', 'members' => []])
            ->assertSessionHasErrors('members');
        $this->actingAs($user)
            ->post('/admin/teams', [
                'name' => 'Blank Member Team',
                'members' => ['Alice', '', 'Cara', 'Dan'],
            ])
            ->assertSessionHasErrors('members.1');
        $this->actingAs($user)
            ->post('/admin/teams', ['name' => 'Missing Members Team'])
            ->assertSessionHasErrors('members');
        $this->assertSame(1, Team::query()->count());

        $sixMembers = ['Alice', 'Bob', 'Cara', 'Dan', 'Eve', 'Frank'];
        $this->actingAs($user)
            ->put("/admin/teams/{$team->id}", [
                'name' => 'Team Alpha',
                'members' => $sixMembers,
            ])
            ->assertRedirect(route('admin.teams.index'));
        $team->refresh();
        $this->assertSame('Team Alpha', $team->name);
        $this->assertSame($sixMembers, $team->members->pluck('name')->all());
        $this->assertSame([1, 2, 3, 4, 5, 6], $team->members->pluck('position')->all());

        $this->actingAs($user)
            ->put("/admin/teams/{$team->id}", [
                'name' => 'Team Alpha',
                'members' => $sixMembers,
            ])
            ->assertRedirect(route('admin.teams.index'));

        $secondTeam = Team::factory()->create(['name' => 'Team B']);
        $this->actingAs($user)
            ->put("/admin/teams/{$secondTeam->id}", [
                'name' => 'Team Alpha',
                'members' => ['Alice', 'Bob', 'Cara', 'Dan'],
            ])
            ->assertSessionHasErrors('name');

        $this->actingAs($user)
            ->get('/admin/teams')
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/TeamsIndex')
                ->has('teams', 2)
                ->where('teams.0.name', 'Team Alpha')
                ->where('teams.0.members', $sixMembers)
                ->where('teams.1.name', 'Team B')
                ->where('teams.1.members', [
                    'Team B Member 1',
                    'Team B Member 2',
                    'Team B Member 3',
                    'Team B Member 4',
                ]));

        $survey = $this->createSampleSurvey();
        $game = app(GameSessionService::class)->create($survey, $team->fresh(), $secondTeam);
        $this->assertSame('Team Alpha', $game->teams[0]->name);
        $this->assertSame($sixMembers, $game->teams[0]->members->pluck('name')->all());
        $this->assertSame(
            ['Team B Member 1', 'Team B Member 2', 'Team B Member 3', 'Team B Member 4'],
            $game->teams[1]->members->pluck('name')->all(),
        );

        $updatedMembers = ['Alice Updated', 'Bob', 'Cara', 'Dan', 'Eve', 'Frank', 'Grace'];
        $this->actingAs($user)
            ->put("/admin/teams/{$team->id}", [
                'name' => 'Team Alpha',
                'members' => $updatedMembers,
            ])
            ->assertRedirect(route('admin.teams.index'));
        $this->assertSame($updatedMembers, $team->fresh()->members->pluck('name')->all());

        $game = $game->fresh(['teams.members']);
        $this->assertSame($sixMembers, $game->teams[0]->members->pluck('name')->all());

        $thirdTeam = $this->createTeam('Team C');
        $fourthTeam = $this->createTeam('Team D');
        $otherGame = app(GameSessionService::class)->create($survey, $thirdTeam, $fourthTeam);
        $gameTeamIds = $game->teams->pluck('id')->all();
        $gameQuestion = $game->questions()->firstOrFail();
        $gameAnswer = $gameQuestion->answers()->firstOrFail();

        $this->actingAs($user)
            ->delete("/admin/teams/{$team->id}")
            ->assertRedirect(route('admin.teams.index'));

        $this->assertDatabaseMissing('teams', ['id' => $team->id]);
        $this->assertDatabaseMissing('team_members', ['team_id' => $team->id]);
        $this->assertDatabaseMissing('game_sessions', ['id' => $game->id]);
        $this->assertDatabaseMissing('game_session_teams', ['game_session_id' => $game->id]);
        foreach ($gameTeamIds as $gameTeamId) {
            $this->assertDatabaseMissing('game_session_team_members', ['game_session_team_id' => $gameTeamId]);
        }
        $this->assertDatabaseMissing('game_questions', ['game_session_id' => $game->id]);
        $this->assertDatabaseMissing('game_answers', ['game_question_id' => $gameQuestion->id]);
        $this->assertNull($game->fresh());
        $this->assertDatabaseHas('game_sessions', ['id' => $otherGame->id]);
        $this->assertDatabaseHas('game_session_teams', ['game_session_id' => $otherGame->id]);
    }

    public function test_survey_crud_question_reordering_and_snapshot_survives_survey_deletion(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->get('/admin/surveys')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/SurveysIndex')
                ->where('surveys', []));

        $this->actingAs($user)
            ->post('/admin/surveys', ['title' => ' School Survey '])
            ->assertRedirect(route('admin.surveys.index'));
        $survey = Survey::query()->firstOrFail();
        $this->assertSame('School Survey', $survey->title);
        $this->assertSame(0, $survey->fastMoneyQuestions()->count());

        $this->actingAs($user)
            ->post('/admin/surveys', ['title' => ''])
            ->assertSessionHasErrors('title');

        $firstQuestion = $this->addQuestion($survey, 'First question?');
        $secondQuestion = $this->addQuestion($survey, 'Second question?');

        $fmAnswers = [
            ['text' => 'Red', 'points' => 30],
            ['text' => 'Blue', 'points' => 20],
            ['text' => 'Green', 'points' => 15],
            ['text' => 'Yellow', 'points' => 10],
            ['text' => 'Black', 'points' => 8],
        ];
        $this->actingAs($user)
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'kind' => 'fast_money',
                'text' => 'Name a color.',
                'answers' => $fmAnswers,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));
        $this->assertSame(1, $survey->fastMoneyQuestions()->count());
        $this->assertSame([1], $survey->fastMoneyQuestions()->pluck('position')->all());
        $this->assertSame(5, $survey->fastMoneyQuestions()->firstOrFail()->answers()->count());

        $this->actingAs($user)
            ->get('/admin/surveys')
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/SurveysIndex')
                ->has('surveys', 1)
                ->where('surveys.0.title', 'School Survey')
                ->where('surveys.0.main_questions_count', 2)
                ->where('surveys.0.fast_money_questions_count', 1));

        $this->actingAs($user)
            ->get("/admin/surveys/{$survey->id}/edit")
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));

        $this->actingAs($user)
            ->get(route('admin.questions.index', ['survey' => $survey->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionsIndex')
                ->where('survey.id', $survey->id)
                ->where('survey.title', 'School Survey')
                ->has('survey.main_questions', 2)
                ->where('survey.main_questions.0.id', $firstQuestion->id)
                ->where('survey.main_questions.0.text', 'First question?')
                ->has('survey.main_questions.0.answers', 6)
                ->where('survey.main_questions.1.id', $secondQuestion->id)
                ->has('survey.fast_money_questions', 1)
                ->where('survey.fast_money_questions.0.kind', 'fast_money')
                ->where('survey.fast_money_questions.0.text', 'Name a color.'));

        $this->actingAs($user)
            ->put("/admin/surveys/{$survey->id}", ['title' => 'Updated Survey'])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));
        $this->assertSame('Updated Survey', $survey->fresh()->title);

        $this->actingAs($user)
            ->from(route('admin.questions.index', ['survey' => $survey->id]))
            ->put("/admin/surveys/{$survey->id}", ['title' => ''])
            ->assertSessionHasErrors('title');

        $editUrl = route('admin.questions.index', ['survey' => $survey->id]);
        $this->actingAs($user)
            ->from($editUrl)
            ->post(route('admin.surveys.questions.move', [$survey, $secondQuestion]), ['direction' => 'up'])
            ->assertRedirect($editUrl);

        $questions = $survey->fresh()->mainQuestions;
        $this->assertSame([$secondQuestion->id, $firstQuestion->id], $questions->pluck('id')->all());
        $this->assertSame([1, 2], $questions->pluck('position')->all());

        $this->actingAs($user)
            ->post(route('admin.surveys.questions.move', [$survey, $secondQuestion]), ['direction' => 'up'])
            ->assertRedirect($editUrl);
        $this->assertSame([$secondQuestion->id, $firstQuestion->id], $survey->fresh()->mainQuestions->pluck('id')->all());
        $this->assertSame([1, 2], $survey->fresh()->mainQuestions->pluck('position')->all());

        $this->actingAs($user)
            ->from($editUrl)
            ->post(route('admin.surveys.questions.move', [$survey, $secondQuestion]), ['direction' => 'sideways'])
            ->assertSessionHasErrors('direction');

        $otherSurvey = Survey::factory()->create(['title' => 'Other Survey']);
        $foreignQuestion = $this->addQuestion($otherSurvey, 'Foreign question?');
        $this->actingAs($user)
            ->post(route('admin.surveys.questions.move', [$survey, $foreignQuestion]), ['direction' => 'up'])
            ->assertNotFound();

        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $service = app(GameSessionService::class);
        $game = $service->create($survey->fresh(), $firstTeam, $secondTeam);
        $this->assertSame('Updated Survey', $game->survey_title);
        $this->assertSame(
            ['Second question?', 'First question?'],
            $game->questions->pluck('text')->all(),
        );

        $this->actingAs($user)
            ->delete("/admin/surveys/{$survey->id}")
            ->assertRedirect(route('admin.surveys.index'));

        $this->assertDatabaseMissing('surveys', ['id' => $survey->id]);
        $this->assertDatabaseMissing('questions', ['survey_id' => $survey->id]);
        $this->assertDatabaseMissing('answers', ['question_id' => $firstQuestion->id]);

        $game = $game->fresh(['questions.answers']);
        $this->assertNotNull($game);
        $this->assertNull($game->survey_id);
        $this->assertSame('Updated Survey', $game->survey_title);
        $this->assertSame(
            ['Second question?', 'First question?'],
            $game->questions->pluck('text')->all(),
        );
        $this->assertSame(6, $game->questions->first()->answers->count());
    }

    public function test_fast_money_questions_can_be_created_up_to_five_and_removed_without_affecting_snapshots(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post('/admin/surveys', ['title' => 'Optional FM Survey'])
            ->assertRedirect(route('admin.surveys.index'));
        $survey = Survey::query()->firstOrFail();
        $this->assertSame(0, $survey->fastMoneyQuestions()->count());

        $this->actingAs($user)
            ->get(route('admin.questions.index', ['survey' => $survey->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionsIndex')
                ->has('survey.fast_money_questions', 0));
        $this->assertSame(0, $survey->fastMoneyQuestions()->count());

        $fmAnswers = fn (): array => array_map(
            fn (int $position): array => ['text' => "FM Answer {$position}", 'points' => 10],
            range(1, 5),
        );

        for ($position = 1; $position <= 5; $position++) {
            $this->actingAs($user)
                ->post('/admin/questions', [
                    'survey_id' => $survey->id,
                    'kind' => 'fast_money',
                    'text' => "Fast Money Question {$position}",
                    'answers' => $fmAnswers(),
                ])
                ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));
        }

        $this->assertSame(5, $survey->fastMoneyQuestions()->count());
        $this->assertSame(range(1, 5), $survey->fastMoneyQuestions()->pluck('position')->all());
        $this->assertSame(25, $survey->fastMoneyQuestions()->withCount('answers')->get()->sum('answers_count'));

        $this->actingAs($user)
            ->get(route('admin.questions.index', ['survey' => $survey->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionsIndex')
                ->has('survey.fast_money_questions', 5));

        $this->actingAs($user)
            ->from('/admin/questions/create?survey='.$survey->id.'&kind=fast_money')
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'kind' => 'fast_money',
                'text' => 'One Fast Money question too many?',
                'answers' => $fmAnswers(),
            ])
            ->assertSessionHasErrors('kind');
        $this->assertSame(5, $survey->fastMoneyQuestions()->count());

        $otherSurvey = Survey::factory()->create(['title' => 'Other FM Survey']);
        $this->addFastMoneySegment($otherSurvey);
        $gameSurvey = Survey::factory()->create(['title' => 'Snapshot FM Survey']);
        $this->addQuestion($gameSurvey);
        $this->addFastMoneySegment($gameSurvey);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = app(GameSessionService::class)->create($gameSurvey->fresh(['questions.answers']), $firstTeam, $secondTeam);
        $this->assertCount(5, $game->questions->where('kind', Question::KIND_FAST_MONEY));

        $this->actingAs($user)
            ->delete(route('admin.surveys.fast-money.destroy', $gameSurvey))
            ->assertRedirect(route('admin.questions.index', ['survey' => $gameSurvey->id]));
        $this->assertSame(0, $gameSurvey->fastMoneyQuestions()->count());
        $this->assertSame(5, $otherSurvey->fastMoneyQuestions()->count());
        $this->assertCount(5, $game->fresh(['questions'])->questions->where('kind', Question::KIND_FAST_MONEY));

        $this->actingAs($user)
            ->delete(route('admin.surveys.fast-money.destroy', $survey))
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));
        $this->assertSame(0, $survey->fastMoneyQuestions()->count());
    }

    public function test_question_crud_enforces_six_answers_totaling_100_and_keeps_live_snapshots(): void
    {
        $user = User::factory()->create();
        $survey = Survey::factory()->create(['title' => 'School Survey']);
        $otherSurvey = Survey::factory()->create(['title' => 'Other Survey']);

        $this->actingAs($user)
            ->get('/admin/questions')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionsIndex')
                ->has('surveys', 2)
                ->where('survey.title', 'Other Survey')
                ->has('survey.main_questions', 0));

        $this->actingAs($user)
            ->get('/admin/questions/create')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionForm')
                ->where('question', null)
                ->where('initialSurveyId', null)
                ->where('initialKind', 'main')
                ->has('surveys', 2));

        $this->actingAs($user)
            ->get('/admin/questions/create?survey='.$survey->id.'&kind=fast_money')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionForm')
                ->where('initialSurveyId', $survey->id)
                ->where('initialKind', 'fast_money')
                ->has('surveys', 2));

        $validAnswers = [
            ['text' => 'School Bag', 'points' => '35'],
            ['text' => 'Notebook', 'points' => '25'],
            ['text' => 'Ballpen', 'points' => '20'],
            ['text' => 'Lunch Box', 'points' => '10'],
            ['text' => 'Water Bottle', 'points' => '7'],
            ['text' => 'Books', 'points' => '3'],
        ];

        $this->actingAs($user)
            ->from('/admin/questions/create')
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => 'Bad total?',
                'answers' => array_slice($validAnswers, 0, 5),
            ])
            ->assertSessionHasErrors('answers');
        $this->assertSame(0, Question::query()->count());

        $badTotal = $validAnswers;
        $badTotal[5]['points'] = '2';
        $this->actingAs($user)
            ->from('/admin/questions/create')
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => 'Bad total?',
                'answers' => $badTotal,
            ])
            ->assertSessionHasErrors('answers');
        $this->assertSame(0, Question::query()->count());

        $sevenAnswers = [...$validAnswers, ['text' => 'Extra', 'points' => '0']];
        $this->actingAs($user)
            ->from('/admin/questions/create')
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => 'Too many answers?',
                'answers' => $sevenAnswers,
            ])
            ->assertSessionHasErrors('answers');

        $invalidAnswers = $validAnswers;
        $invalidAnswers[0]['text'] = '';
        $invalidAnswers[1]['points'] = 'abc';
        $this->actingAs($user)
            ->from('/admin/questions/create')
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => 'Invalid fields?',
                'answers' => $invalidAnswers,
            ])
            ->assertSessionHasErrors(['answers.0.text', 'answers.1.points']);

        $this->actingAs($user)
            ->from('/admin/questions/create')
            ->post('/admin/questions', [
                'survey_id' => 999999,
                'text' => 'Missing survey?',
                'answers' => $validAnswers,
            ])
            ->assertSessionHasErrors('survey_id');

        $this->actingAs($user)
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => ' Name something people bring to school. ',
                'answers' => $validAnswers,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));

        $question = Question::query()->with('answers')->firstOrFail();
        $this->assertSame($survey->id, $question->survey_id);
        $this->assertSame('Name something people bring to school.', $question->text);
        $this->assertSame(1, $question->position);
        $this->assertSame(
            [
                'School Bag' => 35,
                'Notebook' => 25,
                'Ballpen' => 20,
                'Lunch Box' => 10,
                'Water Bottle' => 7,
                'Books' => 3,
            ],
            $question->answers->pluck('points', 'text')->all(),
        );
        $this->assertSame([1, 2, 3, 4, 5, 6], $question->answers->pluck('position')->all());

        $this->actingAs($user)
            ->get(route('admin.questions.index', ['survey' => $survey->id]))
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionsIndex')
                ->where('survey.title', 'School Survey')
                ->has('survey.main_questions', 1)
                ->where('survey.main_questions.0.text', 'Name something people bring to school.')
                ->has('survey.main_questions.0.answers', 6));

        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = app(GameSessionService::class)->create($survey->fresh(['questions.answers']), $firstTeam, $secondTeam);

        $this->actingAs($user)
            ->get("/admin/questions/{$question->id}/edit")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Admin/QuestionForm')
                ->where('question.id', $question->id)
                ->where('question.survey_id', $survey->id)
                ->where('question.kind', 'main')
                ->has('question.answers', 6)
                ->where('question.answers.0.text', 'School Bag'));

        $updatedAnswers = [
            ['text' => 'Edited One', 'points' => 40],
            ['text' => 'Edited Two', 'points' => 20],
            ['text' => 'Edited Three', 'points' => 15],
            ['text' => 'Edited Four', 'points' => 10],
            ['text' => 'Edited Five', 'points' => 10],
            ['text' => 'Edited Six', 'points' => 5],
        ];

        $this->actingAs($user)
            ->put("/admin/questions/{$question->id}", [
                'survey_id' => $otherSurvey->id,
                'text' => 'Edited question?',
                'answers' => $updatedAnswers,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $otherSurvey->id]));

        $question = $question->fresh(['answers']);
        $this->assertSame($otherSurvey->id, $question->survey_id);
        $this->assertSame('Edited question?', $question->text);
        $this->assertSame(1, $question->position);
        $this->assertCount(6, $question->answers);
        $this->assertSame('Edited One', $question->answers[0]->text);
        $this->assertSame(40, $question->answers[0]->points);

        $game = $game->fresh(['questions.answers']);
        $this->assertSame('Name something people bring to school.', $game->questions[0]->text);
        $this->assertSame('School Bag', $game->questions[0]->answers[0]->text);
        $this->assertSame(35, $game->questions[0]->answers[0]->points);

        $this->actingAs($user)
            ->from("/admin/questions/{$question->id}/edit")
            ->put("/admin/questions/{$question->id}", [
                'survey_id' => $otherSurvey->id,
                'text' => 'Should fail?',
                'answers' => $badTotal,
            ])
            ->assertSessionHasErrors('answers');

        $this->actingAs($user)
            ->delete("/admin/questions/{$question->id}")
            ->assertRedirect(route('admin.questions.index', ['survey' => $otherSurvey->id]));

        $this->assertDatabaseMissing('questions', ['id' => $question->id]);
        $this->assertDatabaseMissing('answers', ['question_id' => $question->id]);
        $this->assertSame(1, GameSession::query()->count());
        $this->assertSame(6, $game->fresh()->questions->first()->answers->count());
    }

    public function test_question_answers_must_be_ordered_from_highest_to_lowest_points(): void
    {
        $user = User::factory()->create();
        $survey = Survey::factory()->create(['title' => 'Order Survey']);

        $unsortedMain = [
            ['text' => 'Dog', 'points' => 5],
            ['text' => 'Cat', 'points' => 30],
            ['text' => 'Bird', 'points' => 25],
            ['text' => 'Fish', 'points' => 20],
            ['text' => 'Hamster', 'points' => 15],
            ['text' => 'Turtle', 'points' => 5],
        ];

        $this->actingAs($user)
            ->from('/admin/questions/create')
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => 'Name a pet.',
                'answers' => $unsortedMain,
            ])
            ->assertSessionHasErrors('answers');
        $this->assertSame(0, Question::query()->count());

        $orderedMain = [
            ['text' => 'Dog', 'points' => 30],
            ['text' => 'Cat', 'points' => 25],
            ['text' => 'Bird', 'points' => 20],
            ['text' => 'Fish', 'points' => 15],
            ['text' => 'Hamster', 'points' => 5],
            ['text' => 'Turtle', 'points' => 5],
        ];

        $this->actingAs($user)
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => 'Name a pet.',
                'answers' => $orderedMain,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));

        $mainQuestion = $survey->mainQuestions()->firstOrFail();
        $this->assertSame([30, 25, 20, 15, 5, 5], $mainQuestion->answers()->pluck('points')->all());

        $unsortedMainEdit = $orderedMain;
        $unsortedMainEdit[0]['points'] = 25;
        $unsortedMainEdit[1]['points'] = 30;

        $this->actingAs($user)
            ->from("/admin/questions/{$mainQuestion->id}/edit")
            ->put("/admin/questions/{$mainQuestion->id}", [
                'survey_id' => $survey->id,
                'text' => 'Should fail.',
                'answers' => $unsortedMainEdit,
            ])
            ->assertSessionHasErrors('answers');
        $this->assertSame('Name a pet.', $mainQuestion->fresh()->text);

        $unsortedFastMoney = [
            ['text' => 'Red', 'points' => 5],
            ['text' => 'Blue', 'points' => 30],
            ['text' => 'Green', 'points' => 20],
            ['text' => 'Yellow', 'points' => 10],
            ['text' => 'Black', 'points' => 5],
        ];

        $this->actingAs($user)
            ->from('/admin/questions/create?kind=fast_money')
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'kind' => 'fast_money',
                'text' => 'Name a color.',
                'answers' => $unsortedFastMoney,
            ])
            ->assertSessionHasErrors('answers');
        $this->assertSame(0, $survey->fastMoneyQuestions()->count());

        $orderedFastMoney = [
            ['text' => 'Red', 'points' => 30],
            ['text' => 'Blue', 'points' => 20],
            ['text' => 'Green', 'points' => 15],
            ['text' => 'Yellow', 'points' => 10],
            ['text' => 'Black', 'points' => 10],
        ];

        $this->actingAs($user)
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'kind' => 'fast_money',
                'text' => 'Name a color.',
                'answers' => $orderedFastMoney,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));

        $fastMoneyQuestion = $survey->fastMoneyQuestions()->firstOrFail();
        $this->assertSame([30, 20, 15, 10, 10], $fastMoneyQuestion->answers()->pluck('points')->all());

        $unsortedFastMoneyEdit = $orderedFastMoney;
        $unsortedFastMoneyEdit[0]['points'] = 20;
        $unsortedFastMoneyEdit[1]['points'] = 30;

        $this->actingAs($user)
            ->from("/admin/questions/{$fastMoneyQuestion->id}/edit")
            ->put("/admin/questions/{$fastMoneyQuestion->id}", [
                'survey_id' => $survey->id,
                'text' => 'Should fail.',
                'answers' => $unsortedFastMoneyEdit,
            ])
            ->assertSessionHasErrors('answers');
        $this->assertSame('Name a color.', $fastMoneyQuestion->fresh()->text);
    }

    public function test_fast_money_questions_require_exactly_five_answers_and_cannot_be_deleted_moved_or_reassigned(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post('/admin/surveys', ['title' => 'Survey With FM'])
            ->assertRedirect(route('admin.surveys.index'));

        $survey = Survey::query()->firstOrFail();
        $otherSurvey = Survey::factory()->create(['title' => 'Other Survey']);

        $answersFor = fn (int $count): array => $count === 0 ? [] : array_map(
            fn (int $position): array => ['text' => "FM Answer {$position}", 'points' => 10],
            range(1, $count),
        );
        $fiveAnswers = $answersFor(5);

        $this->actingAs($user)
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'kind' => 'fast_money',
                'text' => 'Name a color.',
                'answers' => $fiveAnswers,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));
        $fastMoneyQuestion = $survey->fastMoneyQuestions()->firstOrFail();
        $editUrl = "/admin/questions/{$fastMoneyQuestion->id}/edit";

        foreach ([0, 4, 6, 11] as $invalidCount) {
            $this->actingAs($user)
                ->from($editUrl)
                ->put("/admin/questions/{$fastMoneyQuestion->id}", [
                    'survey_id' => $survey->id,
                    'text' => 'Fast Money Question 1',
                    'answers' => $answersFor($invalidCount),
                ])
                ->assertSessionHasErrors('answers');
        }

        $this->actingAs($user)
            ->put("/admin/questions/{$fastMoneyQuestion->id}", [
                'survey_id' => $survey->id,
                'text' => 'Name a color.',
                'answers' => $fiveAnswers,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));

        $fastMoneyQuestion = $fastMoneyQuestion->fresh(['answers']);
        $this->assertSame('fast_money', $fastMoneyQuestion->kind);
        $this->assertSame('Name a color.', $fastMoneyQuestion->text);
        $this->assertCount(5, $fastMoneyQuestion->answers);
        $this->assertSame([1, 2, 3, 4, 5], $fastMoneyQuestion->answers->pluck('position')->all());

        $this->actingAs($user)
            ->from($editUrl)
            ->put("/admin/questions/{$fastMoneyQuestion->id}", [
                'survey_id' => $otherSurvey->id,
                'text' => 'Should not move',
                'answers' => $fiveAnswers,
            ])
            ->assertSessionHasErrors('survey_id');
        $this->assertSame($survey->id, $fastMoneyQuestion->fresh()->survey_id);

        $this->actingAs($user)
            ->from(route('admin.questions.index', ['survey' => $survey->id]))
            ->post(route('admin.surveys.questions.move', [$survey, $fastMoneyQuestion]), ['direction' => 'up'])
            ->assertSessionHasErrors('direction');

        $this->actingAs($user)
            ->delete("/admin/questions/{$fastMoneyQuestion->id}")
            ->assertSessionHasErrors('question');
        $this->assertDatabaseHas('questions', ['id' => $fastMoneyQuestion->id]);

        $mainAnswers = [
            ['text' => 'One', 'points' => 30],
            ['text' => 'Two', 'points' => 25],
            ['text' => 'Three', 'points' => 20],
            ['text' => 'Four', 'points' => 15],
            ['text' => 'Five', 'points' => 10],
            ['text' => 'Six', 'points' => 0],
        ];

        $this->actingAs($user)
            ->post('/admin/questions', [
                'survey_id' => $survey->id,
                'text' => 'New main question?',
                'answers' => $mainAnswers,
            ])
            ->assertRedirect(route('admin.questions.index', ['survey' => $survey->id]));

        $this->assertSame(1, $survey->mainQuestions()->count());
        $this->assertSame(1, $survey->fastMoneyQuestions()->count());
    }
}
