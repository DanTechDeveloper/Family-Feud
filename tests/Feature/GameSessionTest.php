<?php

namespace Tests\Feature;

use App\Models\GameSession;
use App\Models\GameSessionTeam;
use App\Models\Question;
use App\Models\Survey;
use App\Models\Team;
use App\Models\User;
use App\Services\GameSessionService;
use App\Support\GameProjection;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\FastMoneyQuestionSeeder;
use DomainException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\Support\CreatesGameData;
use Tests\TestCase;

class GameSessionTest extends TestCase
{
    use CreatesGameData;
    use RefreshDatabase;

    private GameSessionService $service;

    private GameProjection $projection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->service = app(GameSessionService::class);
        $this->projection = app(GameProjection::class);
    }

    public function test_create_snapshots_survey_questions_answers_team_names_and_members(): void
    {
        $survey = $this->createSampleSurvey();
        $firstMembers = ['Alice', 'Bob', 'Cara', 'Dan', 'Eve'];
        $secondMembers = ['Frank', 'Grace', 'Heidi', 'Ivan', 'Judy', 'Karl', 'Leo'];
        $firstTeam = $this->createTeam('Team A', $firstMembers);
        $secondTeam = $this->createTeam('Team B', $secondMembers);

        $game = $this->service->create($survey, $firstTeam, $secondTeam);

        $this->assertSame($survey->id, $game->survey_id);
        $this->assertSame('School Survey', $game->survey_title);
        $this->assertSame(GameSession::STATUS_PENDING, $game->status);
        $this->assertSame(1, $game->version);
        $this->assertCount(2, $game->teams);
        $this->assertSame(['Team A', 'Team B'], $game->teams->pluck('name')->all());
        $this->assertSame($firstMembers, $game->teams[0]->members->pluck('name')->all());
        $this->assertSame($secondMembers, $game->teams[1]->members->pluck('name')->all());
        $this->assertCount(1, $game->questions);
        $this->assertSame('Name something people bring to school.', $game->questions->first()->text);
        $this->assertSame(6, $game->questions->first()->answers->count());
        $this->assertSame(100, $game->questions->first()->answers->sum('points'));
        $this->assertNull($game->started_at);

        $survey->update(['title' => 'Renamed Survey']);
        $question = $survey->questions()->firstOrFail();
        $question->update(['text' => 'Changed question?']);
        $question->answers()->firstOrFail()->update(['text' => 'Changed Answer', 'points' => 1]);
        $firstTeam->update(['name' => 'Renamed Team']);
        $firstTeam->members()->delete();
        $firstTeam->members()->create(['name' => 'Replacement', 'position' => 1]);

        $game = $game->fresh(['teams.members', 'questions.answers']);

        $this->assertSame('School Survey', $game->survey_title);
        $this->assertSame('Name something people bring to school.', $game->questions->first()->text);
        $this->assertSame('School Bag', $game->questions->first()->answers->first()->text);
        $this->assertSame(35, $game->questions->first()->answers->first()->points);
        $this->assertSame('Team A', $game->teams->first()->name);
        $this->assertSame($firstMembers, $game->teams[0]->members->pluck('name')->all());
        $this->assertSame($secondMembers, $game->teams[1]->members->pluck('name')->all());

        $survey->delete();

        $game = $game->fresh(['teams.members', 'questions.answers']);

        $this->assertNotNull($game);
        $this->assertNull($game->survey_id);
        $this->assertSame('School Survey', $game->survey_title);
        $this->assertSame('Team A', $game->teams->first()->name);
        $this->assertSame($firstMembers, $game->teams->first()->members->pluck('name')->all());
        $this->assertSame(6, $game->questions->first()->answers->count());
    }

    public function test_create_rejects_same_team_and_incomplete_surveys(): void
    {
        [$firstTeam, $secondTeam] = $this->createTwoTeams();

        $emptySurvey = Survey::factory()->create();
        $this->assertDomainError(
            fn () => $this->service->create($emptySurvey, $firstTeam, $secondTeam),
            'Add at least one question',
        );

        $fiveAnswerSurvey = Survey::factory()->create();
        $this->addQuestion(
            $fiveAnswerSurvey,
            answerTexts: ['One', 'Two', 'Three', 'Four', 'Five'],
            points: [35, 25, 20, 10, 5],
        );
        $this->assertDomainError(
            fn () => $this->service->create($fiveAnswerSurvey, $firstTeam, $secondTeam),
            'six answers totaling 100 points',
        );

        $badTotalSurvey = Survey::factory()->create();
        $this->addQuestion($badTotalSurvey, points: [35, 25, 20, 10, 7, 2]);
        $this->assertDomainError(
            fn () => $this->service->create($badTotalSurvey, $firstTeam, $secondTeam),
            'six answers totaling 100 points',
        );

        $survey = $this->createSampleSurvey();
        $this->assertDomainError(
            fn () => $this->service->create($survey, $firstTeam, $firstTeam),
            'two different teams',
        );
        $this->assertSame(0, GameSession::query()->count());
    }

    public function test_create_and_start_require_at_least_one_member_per_team(): void
    {
        $survey = $this->createSampleSurvey();
        $emptyTeam = Team::factory()->withoutMembers()->create(['name' => 'Empty Team']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();

        $this->assertDomainError(
            fn () => $this->service->create($survey, $emptyTeam, $firstTeam),
            'at least one member',
        );
        $this->assertDomainError(
            fn () => $this->service->create($survey, $firstTeam, $emptyTeam),
            'at least one member',
        );
        $this->assertSame(0, GameSession::query()->count());

        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game->teams[0]->members()->delete();

        $this->assertDomainError(
            fn () => $this->service->start($game, $game->version),
            'at least one member',
        );
        $this->assertSame(GameSession::STATUS_PENDING, $game->fresh()->status);
    }

    public function test_create_rejects_teams_that_already_have_a_game_session_in_any_status(): void
    {
        $survey = $this->createSampleSurvey();

        foreach ([GameSession::STATUS_PENDING, GameSession::STATUS_IN_PROGRESS, GameSession::STATUS_FINISHED] as $status) {
            [$usedTeam, $otherUsedTeam] = $this->createTwoTeams("Used Team {$status}", "Other Used Team {$status}");
            $game = $this->service->create($survey, $usedTeam, $otherUsedTeam);
            $game->update(['status' => $status]);

            [$freshFirstTeam, $freshSecondTeam] = $this->createTwoTeams("Fresh A {$status}", "Fresh B {$status}");
            $sessionCount = GameSession::query()->count();
            $snapshotCount = GameSessionTeam::query()->count();
            $expectedMessage = 'already used in a '.str_replace('_', ' ', $status).' game session';

            $this->assertDomainError(
                fn () => $this->service->create($survey, $usedTeam, $freshFirstTeam),
                $expectedMessage,
            );
            $this->assertDomainError(
                fn () => $this->service->create($survey, $freshFirstTeam, $usedTeam),
                $expectedMessage,
            );
            $this->assertSame($sessionCount, GameSession::query()->count());
            $this->assertSame($snapshotCount, GameSessionTeam::query()->count());

            $nextGame = $this->service->create($survey, $freshFirstTeam, $freshSecondTeam);
            $this->assertSame($freshFirstTeam->id, $nextGame->teams[0]->team_id);
        }
    }

    public function test_start_and_play_pass_flow_with_invalid_actions(): void
    {
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $firstGameTeam = $game->teams[0];
        $firstAnswer = $game->questions[0]->answers[0];

        $this->assertDomainError(
            fn () => $this->service->choosePlayOrPass($game, false, $game->version),
            'play/pass decision is not open',
        );
        $this->assertDomainError(
            fn () => $this->service->addStrike($game, $game->version),
            'during open play',
        );
        $this->assertDomainError(
            fn () => $this->service->resolveSteal($game, 'fail', null, $game->version),
            'no steal in progress',
        );
        $this->assertDomainError(
            fn () => $this->service->nextQuestion($game, $game->version),
            'Finish the current question',
        );

        $game = $this->service->start($game, $game->version);

        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(0, $game->current_question_index);
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertNull($game->controlling_team_id);
        $this->assertNull($game->steal_team_id);
        $this->assertNotNull($game->started_at);
        $this->assertNull($game->completed_at);
        $this->assertSame(2, $game->version);

        $this->assertDomainError(
            fn () => $this->service->start($game, $game->version),
            'already started',
        );
        $this->assertDomainError(
            fn () => $this->service->choosePlayOrPass($game, false, $game->version),
            'play/pass decision is not open',
        );
        $this->assertDomainError(
            fn () => $this->service->addStrike($game, $game->version),
            'during open play',
        );

        $game = $this->service->revealAnswer($game, $firstAnswer->id, $game->version);

        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $game->phase);
        $this->assertNull($game->controlling_team_id);
        $this->assertSame(35, $game->bank);
        $this->assertSame(3, $game->version);
        $this->assertTrue($game->questions[0]->answers->firstWhere('id', $firstAnswer->id)->isRevealed());

        $this->assertDomainError(
            fn () => $this->service->choosePlayOrPass($game, false, $game->version),
            'play/pass decision is not open',
        );
        $this->assertDomainError(
            fn () => $this->service->addStrike($game, $game->version),
            'during open play',
        );
        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $game->questions[0]->answers[1]->id, $game->version),
            'while answering',
        );
        $this->assertDomainError(
            fn () => $this->service->nextQuestion($game, $game->version),
            'Finish the current question',
        );
        $this->assertDomainError(
            fn () => $this->service->assignTeam($game, 999999, $game->version),
            'not in this game',
        );

        $game = $this->service->assignTeam($game, $firstGameTeam->id, $game->version);

        $this->assertSame(GameSession::PHASE_AWAITING_PLAY, $game->phase);
        $this->assertSame($firstGameTeam->id, $game->controlling_team_id);
        $this->assertSame(4, $game->version);

        $this->assertDomainError(
            fn () => $this->service->assignTeam($game, $firstGameTeam->id, $game->version),
            'No revealed answer is waiting for a team',
        );

        $game = $this->service->choosePlayOrPass($game, false, $game->version);

        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertSame($firstGameTeam->id, $game->controlling_team_id);
        $this->assertSame(5, $game->version);

        $this->assertDomainError(
            fn () => $this->service->choosePlayOrPass($game, true, $game->version),
            'play/pass decision is not open',
        );

        [$passFirstTeam, $passSecondTeam] = $this->createTwoTeams('Pass Team A', 'Pass Team B');
        $passGame = $this->service->create($survey, $passFirstTeam, $passSecondTeam);
        $passGame = $this->service->start($passGame, $passGame->version);
        $passGame = $this->service->revealAnswer($passGame, $passGame->questions[0]->answers[0]->id, $passGame->version);
        $passGame = $this->service->assignTeam($passGame, $passGame->teams[0]->id, $passGame->version);
        $passGame = $this->service->choosePlayOrPass($passGame, true, $passGame->version);

        $this->assertSame(GameSession::PHASE_OPEN, $passGame->phase);
        $this->assertSame($passGame->teams[1]->id, $passGame->controlling_team_id);
    }

    public function test_reveal_answer_updates_bank_scores_and_advances_question(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name a school supply.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $question = $game->questions[0];
        $otherQuestion = $game->questions[1];
        $firstAnswer = $question->answers[0];

        $game = $this->service->revealAnswer($game, $firstAnswer->id, $game->version);

        $this->assertSame(35, $game->bank);
        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $game->phase);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $this->assertSame(GameSession::PHASE_AWAITING_PLAY, $game->phase);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $revealed = $game->questions[0]->answers->firstWhere('id', $firstAnswer->id);
        $this->assertNotNull($revealed->revealed_at);
        $this->assertTrue($revealed->isRevealed());

        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $firstAnswer->id, $game->version),
            'already revealed',
        );
        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $otherQuestion->answers[0]->id, $game->version),
            'does not belong to the current question',
        );
        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, 999999, $game->version),
            'does not belong to the current question',
        );

        $game = $this->service->revealAnswer($game, $game->questions[0]->answers[1]->id, $game->version);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);

        foreach ($game->questions[0]->answers->slice(2) as $answer) {
            $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        }

        $controllingTeam = $game->teams->firstWhere('id', $game->teams[0]->id);
        $this->assertSame(100, $controllingTeam->score);
        $this->assertSame(0, $game->bank);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame($game->teams[0]->id, $game->last_award_team_id);
        $this->assertSame(100, $game->last_award_amount);
        $this->assertSame('cleared', $game->last_award_reason);
        $this->assertSame($game->teams[0]->id, $game->controlling_team_id);
        $this->assertCount(6, $game->questions[0]->answers->filter->isRevealed());

        $game = $this->service->nextQuestion($game, $game->version);

        $this->assertSame(1, $game->current_question_index);
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertNull($game->controlling_team_id);
        $this->assertSame(0, $game->bank);
        $this->assertSame(0, $game->strikes);
        $this->assertNull($game->last_award_reason);
        $this->assertNull($game->steal_team_id);

        $this->assertDomainError(
            fn () => $this->service->nextQuestion($game, $game->version),
            'Finish the current question',
        );
    }

    public function test_clearing_final_question_finishes_game_and_exposes_winners(): void
    {
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $game = $this->service->revealAnswer($game, $game->questions[0]->answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);

        foreach ($game->questions[0]->answers->slice(1) as $answer) {
            $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        }

        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertNotNull($game->completed_at);
        $teamOneId = $game->teams[0]->id;

        $host = $this->projection->host($game);
        $audience = $this->projection->audience($game);

        $teamOneMembers = ['Team A Member 1', 'Team A Member 2', 'Team A Member 3', 'Team A Member 4'];
        $this->assertSame([$teamOneId], $host['winner_team_ids']);
        $this->assertSame([$teamOneId], $audience['winner_team_ids']);
        $this->assertSame(100, $host['teams'][0]['score']);
        $this->assertSame($teamOneMembers, $host['teams'][0]['members']);
        $this->assertSame($teamOneMembers, $audience['teams'][0]['members']);
        $this->assertSame('cleared', $audience['last_award']['reason']);

        $this->assertDomainError(
            fn () => $this->service->nextQuestion($game, $game->version),
            'Finish the current question',
        );
        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $game->questions[0]->answers[0]->id, $game->version),
            'already revealed',
        );
        $this->assertDomainError(
            fn () => $this->service->addStrike($game, $game->version),
            'during open play',
        );
    }

    public function test_three_strikes_open_steal_and_successful_steal_awards_bank_and_answer(): void
    {
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answers = $game->questions[0]->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);

        $this->assertSame(2, $game->strikes);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);

        $game = $this->service->addStrike($game, $game->version);

        $this->assertSame(3, $game->strikes);
        $this->assertSame(GameSession::PHASE_STEAL, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->steal_team_id);

        $this->assertDomainError(
            fn () => $this->service->addStrike($game, $game->version),
            'during open play',
        );
        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $answers[1]->id, $game->version),
            'while answering',
        );
        $this->assertDomainError(
            fn () => $this->service->resolveSteal($game, 'success', null, $game->version),
            'Choose the answer',
        );
        $this->assertDomainError(
            fn () => $this->service->resolveSteal($game, 'maybe', $answers[1]->id, $game->version),
            'succeeded or failed',
        );
        $this->assertDomainError(
            fn () => $this->service->resolveSteal($game, 'success', $answers[0]->id, $game->version),
            'already revealed',
        );

        $game = $this->service->resolveSteal($game, 'success', $answers[1]->id, $game->version);

        $stealAnswer = $game->questions[0]->answers->firstWhere('id', $answers[1]->id);
        $this->assertNotNull($stealAnswer->revealed_at);
        $this->assertSame(60, $game->teams[1]->score);
        $this->assertSame(0, $game->teams[0]->score);
        $this->assertSame(0, $game->bank);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertNull($game->steal_team_id);
        $this->assertSame($game->teams[1]->id, $game->last_award_team_id);
        $this->assertSame(60, $game->last_award_amount);
        $this->assertSame('steal', $game->last_award_reason);
        // The final question was resolved, so the session is finished.
        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertNotNull($game->completed_at);
    }

    public function test_failed_steal_awards_bank_to_controlling_team_without_revealing(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answers = $game->questions[0]->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->resolveSteal($game, 'fail', null, $game->version);

        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame(35, $game->teams[0]->score);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertSame(0, $game->bank);
        $this->assertNull($game->steal_team_id);
        $this->assertSame('steal_failed', $game->last_award_reason);
        $this->assertSame(35, $game->last_award_amount);
        $this->assertSame($game->teams[0]->id, $game->last_award_team_id);
        $this->assertSame(1, $game->questions[0]->answers->filter->isRevealed()->count());
    }

    public function test_stale_version_and_invalid_steal_answers_are_rejected_without_mutation(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $staleVersion = $game->version - 1;

        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $game->questions[0]->answers[0]->id, $staleVersion),
            'changed in another tab',
        );

        $game->refresh();
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertSame(2, $game->version);

        $game->load(['teams', 'questions.answers']);
        $game = $this->service->revealAnswer($game, $game->questions[0]->answers[0]->id, $game->version);
        $staleAssignVersion = $game->version - 1;
        $this->assertDomainError(
            fn () => $this->service->assignTeam($game, $game->teams[0]->id, $staleAssignVersion),
            'changed in another tab',
        );
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);

        $otherQuestionAnswerId = $game->questions[1]->answers[0]->id;
        $this->assertDomainError(
            fn () => $this->service->resolveSteal($game, 'success', $otherQuestionAnswerId, $game->version),
            'does not belong to the current question',
        );

        $game->refresh()->load(['teams', 'questions.answers']);
        $this->assertSame(GameSession::PHASE_STEAL, $game->phase);
        $this->assertSame(0, $game->teams[0]->score);
        $this->assertSame(0, $game->teams[1]->score);
    }

    public function test_host_and_audience_projections_keep_unrevealed_audience_data_hidden(): void
    {
        $survey = Survey::factory()->create(['title' => 'Audience Safe Survey']);
        $this->addQuestion(
            $survey,
            'What is in the mystery box?',
            ['Revealed Answer', 'Secret Hidden Answer', 'Third Secret', 'Fourth Secret', 'Fifth Secret', 'Sixth Secret'],
        );
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams('Alpha', 'Beta');
        $game = $this->service->create($survey, $firstTeam, $secondTeam);

        $pendingAudience = $this->projection->audience($game);
        $this->assertNull($pendingAudience['question']);
        $this->assertSame([], $pendingAudience['answers']);

        $game = $this->service->start($game, $game->version);
        $firstAnswer = $game->questions[0]->answers[0];
        $game = $this->service->revealAnswer($game, $firstAnswer->id, $game->version);
        $awaitingTeamAudience = $this->projection->audience($game);
        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $awaitingTeamAudience['phase']);
        $this->assertNull($awaitingTeamAudience['controlling_team_id']);
        $this->assertSame('Revealed Answer', $awaitingTeamAudience['answers'][0]['text']);
        $this->assertSame(35, $awaitingTeamAudience['answers'][0]['points']);
        $this->assertFalse($awaitingTeamAudience['answers'][1]['revealed']);
        $this->assertArrayNotHasKey('text', $awaitingTeamAudience['answers'][1]);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);

        $host = $this->projection->host($game);
        $audience = $this->projection->audience($game);

        $this->assertSame($game->id, $host['id']);
        $this->assertSame('Audience Safe Survey', $host['title']);
        $this->assertSame(
            ['Alpha Member 1', 'Alpha Member 2', 'Alpha Member 3', 'Alpha Member 4'],
            $host['teams'][0]['members'],
        );
        $this->assertSame($host['teams'][0]['members'], $audience['teams'][0]['members']);
        $this->assertArrayNotHasKey('buzzer', $host);
        $this->assertArrayHasKey('id', $host['question']);
        $this->assertCount(6, $host['answers']);
        $this->assertSame('Secret Hidden Answer', $host['answers'][1]['text']);
        $this->assertSame(25, $host['answers'][1]['points']);
        $this->assertFalse($host['answers'][1]['revealed']);
        $this->assertTrue($host['answers'][1]['available']);
        $this->assertTrue($host['answers'][0]['revealed']);

        $this->assertArrayNotHasKey('id', $audience['question']);
        $this->assertArrayNotHasKey('text', $audience['question']);
        $this->assertSame('main', $audience['question']['kind']);
        $this->assertSame(1, $audience['question']['number']);
        $this->assertSame(1, $audience['question']['total']);
        $this->assertTrue($host['has_fast_money'] === false);
        $this->assertArrayNotHasKey('has_fast_money', $audience);
        $this->assertCount(6, $audience['answers']);
        $this->assertSame(['index', 'revealed'], array_keys($audience['answers'][1]));
        $this->assertSame(1, $audience['answers'][1]['index']);
        $this->assertFalse($audience['answers'][1]['revealed']);
        $this->assertArrayNotHasKey('text', $audience['answers'][1]);
        $this->assertArrayNotHasKey('points', $audience['answers'][1]);
        $this->assertArrayNotHasKey('id', $audience['answers'][1]);
        $this->assertSame('Revealed Answer', $audience['answers'][0]['text']);
        $this->assertSame(35, $audience['answers'][0]['points']);

        $audienceJson = json_encode($audience, JSON_THROW_ON_ERROR);

        foreach (['Secret Hidden Answer', 'Third Secret', 'Fourth Secret', 'Fifth Secret', 'Sixth Secret', 'What is in the mystery box?', 'available', 'actionsUrl'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $audienceJson);
        }
    }

    public function test_undo_reverts_start_reveal_team_assignment_play_and_pass(): void
    {
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $answer = $game->questions[0]->answers[0];

        $hostBefore = $this->projection->host($game);
        $this->assertFalse($hostBefore['can_undo']);
        $this->assertNull($hostBefore['undo_label']);

        $startedVersion = $game->version + 1;
        $game = $this->service->start($game, $game->version);
        $this->assertSame($startedVersion, $game->version);
        $this->assertSame('Start game', $this->projection->host($game)['undo_label']);

        $game = $this->service->undo($game, $game->version);
        $this->assertSame($startedVersion + 1, $game->version);
        $this->assertSame(GameSession::STATUS_PENDING, $game->status);
        $this->assertNull($game->current_question_index);
        $this->assertNull($game->phase);
        $this->assertNull($game->started_at);
        $this->assertNull($game->completed_at);
        $this->assertSame(0, $game->bank);
        $this->assertSame(0, $game->strikes);
        $this->assertNull($game->undo_state);
        $this->assertFalse($this->projection->host($game)['can_undo']);

        $game = $this->service->start($game, $game->version);
        $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        $this->assertSame('Reveal #1', $this->projection->host($game)['undo_label']);
        $revealedVersion = $game->version;
        $game = $this->service->undo($game, $game->version);
        $this->assertSame($revealedVersion + 1, $game->version);
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertSame(0, $game->bank);
        $this->assertFalse($game->questions[0]->answers->firstWhere('id', $answer->id)->isRevealed());
        $this->assertNull($this->projection->host($game)['undo_label']);

        $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $this->assertSame('Team assignment', $this->projection->host($game)['undo_label']);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $game->phase);
        $this->assertNull($game->controlling_team_id);
        $this->assertSame(35, $game->bank);
        $this->assertTrue($game->questions[0]->answers->firstWhere('id', $answer->id)->isRevealed());

        $game = $this->service->assignTeam($game, $game->teams[1]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $this->assertSame('Play', $this->projection->host($game)['undo_label']);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_AWAITING_PLAY, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->controlling_team_id);

        $game = $this->service->choosePlayOrPass($game, true, $game->version);
        $this->assertSame('Pass', $this->projection->host($game)['undo_label']);
        $this->assertSame($game->teams[0]->id, $game->controlling_team_id);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_AWAITING_PLAY, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->controlling_team_id);
    }

    public function test_undo_reverts_strikes_and_failed_or_successful_steals(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $answers = $game->questions[0]->answers;
        $game = $this->service->start($game, $game->version);
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);

        $game = $this->service->addStrike($game, $game->version);
        $this->assertSame('Add strike', $this->projection->host($game)['undo_label']);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(0, $game->strikes);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);

        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $this->assertSame(GameSession::PHASE_STEAL, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->steal_team_id);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(2, $game->strikes);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertNull($game->steal_team_id);

        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->resolveSteal($game, 'fail', null, $game->version);
        $this->assertSame('steal_failed', $game->last_award_reason);
        $this->assertSame(35, $game->teams[0]->score);
        $this->assertSame('Steal failed', $this->projection->host($game)['undo_label']);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_STEAL, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->steal_team_id);
        $this->assertSame(3, $game->strikes);
        $this->assertSame(35, $game->bank);
        $this->assertSame(0, $game->teams[0]->score);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertNull($game->last_award_team_id);
        $this->assertSame(0, $game->last_award_amount);
        $this->assertNull($game->last_award_reason);

        $game = $this->service->resolveSteal($game, 'success', $answers[1]->id, $game->version);
        $this->assertSame(60, $game->teams[1]->score);
        $this->assertSame('Steal success', $this->projection->host($game)['undo_label']);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_STEAL, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->steal_team_id);
        $this->assertSame(35, $game->bank);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertNull($game->last_award_reason);
        $this->assertFalse($game->questions[0]->answers->firstWhere('id', $answers[1]->id)->isRevealed());
    }

    public function test_undo_reverts_next_question_and_final_question_finish(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answers = $game->questions[0]->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);

        foreach ($answers->slice(1) as $answer) {
            $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        }

        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame(100, $game->teams[0]->score);
        $versionBeforeNext = $game->version;
        $game = $this->service->nextQuestion($game, $game->version);
        $this->assertSame($versionBeforeNext + 1, $game->version);
        $this->assertSame(1, $game->current_question_index);
        $this->assertSame('Next question', $this->projection->host($game)['undo_label']);

        $game = $this->service->undo($game, $game->version);
        $this->assertSame(0, $game->current_question_index);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame($game->teams[0]->id, $game->controlling_team_id);
        $this->assertSame(100, $game->teams[0]->score);
        $this->assertSame('cleared', $game->last_award_reason);
        $this->assertSame(100, $game->last_award_amount);
        $this->assertSame(6, $game->questions[0]->answers->filter->isRevealed()->count());

        $game = $this->service->nextQuestion($game, $game->version);
        $nextAnswers = $game->questions[1]->answers;
        $game = $this->service->revealAnswer($game, $nextAnswers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[1]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);

        foreach ($nextAnswers->slice(1, 4) as $answer) {
            $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        }

        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertSame(97, $game->bank);
        $this->assertFalse($nextAnswers[5]->fresh()->isRevealed());

        $game = $this->service->revealAnswer($game, $nextAnswers[5]->id, $game->version);
        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertNotNull($game->completed_at);
        $this->assertSame(100, $game->teams[1]->score);
        $this->assertSame('Reveal #6', $this->projection->host($game)['undo_label']);

        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertNull($game->completed_at);
        $this->assertSame(97, $game->bank);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertNull($game->last_award_reason);
        $this->assertSame($game->teams[1]->id, $game->controlling_team_id);
        $this->assertFalse($game->questions[1]->answers->firstWhere('id', $nextAnswers[5]->id)->isRevealed());
    }

    public function test_undo_is_single_step_version_checked_and_failed_actions_keep_the_snapshot(): void
    {
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answer = $game->questions[0]->answers[0];
        $game = $this->service->revealAnswer($game, $answer->id, $game->version);

        $this->assertSame('Reveal #1', $this->projection->host($game)['undo_label']);
        $this->assertDomainError(
            fn () => $this->service->assignTeam($game, 999999, $game->version),
            'not in this game',
        );
        $this->assertSame('Reveal #1', $this->projection->host($game->fresh())['undo_label']);

        $this->assertDomainError(
            fn () => $this->service->undo($game, $game->version - 1),
            'changed in another tab',
        );
        $game->refresh();
        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $game->phase);
        $this->assertTrue($game->questions[0]->answers->firstWhere('id', $answer->id)->isRevealed());
        $this->assertSame('Reveal #1', $this->projection->host($game)['undo_label']);

        $versionBeforeUndo = $game->version;
        $game = $this->service->undo($game, $game->version);
        $this->assertSame($versionBeforeUndo + 1, $game->version);
        $this->assertNull($game->undo_state);
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertFalse($game->questions[0]->answers->firstWhere('id', $answer->id)->isRevealed());
        $this->assertFalse($this->projection->host($game)['can_undo']);
        $this->assertDomainError(
            fn () => $this->service->undo($game, $game->version),
            'nothing to undo',
        );
    }

    public function test_host_projection_exposes_undo_metadata_only_to_host(): void
    {
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);

        $hostBefore = $this->projection->host($game);
        $audienceBefore = $this->projection->audience($game);
        $this->assertFalse($hostBefore['can_undo']);
        $this->assertNull($hostBefore['undo_label']);
        $this->assertArrayNotHasKey('undo_state', $hostBefore);

        foreach (['can_undo', 'undo_label', 'undo_state'] as $key) {
            $this->assertArrayNotHasKey($key, $audienceBefore);
        }

        $game = $this->service->start($game, $game->version);
        $hostAfterStart = $this->projection->host($game);
        $audienceAfterStart = $this->projection->audience($game);
        $this->assertTrue($hostAfterStart['can_undo']);
        $this->assertSame('Start game', $hostAfterStart['undo_label']);

        foreach (['can_undo', 'undo_label', 'undo_state'] as $key) {
            $this->assertArrayNotHasKey($key, $audienceAfterStart);
        }

        $audienceJson = json_encode($audienceAfterStart, JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('Start game', $audienceJson);
        $this->assertStringNotContainsString('undo_label', $audienceJson);

        $answer = $game->questions[0]->answers[0];
        $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        $game = $this->service->undo($game, $game->version);

        $hostAfterUndo = $this->projection->host($game);
        $audienceAfterUndo = $this->projection->audience($game);
        $this->assertFalse($hostAfterUndo['can_undo']);
        $this->assertNull($hostAfterUndo['undo_label']);
        $this->assertFalse($audienceAfterUndo['answers'][0]['revealed']);
        $this->assertArrayNotHasKey('text', $audienceAfterUndo['answers'][0]);
        $this->assertArrayNotHasKey('points', $audienceAfterUndo['answers'][0]);
    }

    public function test_create_excludes_incomplete_fast_money_and_snapshots_complete_segment(): void
    {
        [$firstTeam, $secondTeam] = $this->createTwoTeams();

        $incompleteSurvey = $this->createSampleSurvey('Incomplete FM Survey');
        $this->addFastMoneySegment($incompleteSurvey, 4, 5);
        $incompleteGame = $this->service->create($incompleteSurvey->fresh(['questions.answers']), $firstTeam, $secondTeam);

        $this->assertCount(1, $incompleteGame->questions);
        $this->assertSame([Question::KIND_MAIN], $incompleteGame->questions->pluck('kind')->all());
        $this->assertFalse($this->projection->host($incompleteGame)['has_fast_money']);
        $this->assertArrayNotHasKey('has_fast_money', $this->projection->audience($incompleteGame));

        [$thirdTeam, $fourthTeam] = $this->createTwoTeams('Team C', 'Team D');
        $missingAnswersSurvey = $this->createSampleSurvey('Missing FM Answers Survey');
        $this->addFastMoneySegment($missingAnswersSurvey, 5, [5, 4, 0, 6, 5]);
        $missingAnswersGame = $this->service->create($missingAnswersSurvey->fresh(['questions.answers']), $thirdTeam, $fourthTeam);

        $this->assertCount(1, $missingAnswersGame->questions);
        $this->assertSame([Question::KIND_MAIN], $missingAnswersGame->questions->pluck('kind')->all());
        $this->assertFalse($this->projection->host($missingAnswersGame)['has_fast_money']);
        $this->assertArrayNotHasKey('has_fast_money', $this->projection->audience($missingAnswersGame));

        [$fifthTeam, $sixthTeam] = $this->createTwoTeams('Team E', 'Team F');
        $legacySurvey = $this->createSampleSurvey('Legacy FM Survey');
        $this->addFastMoneySegment($legacySurvey, 10, 5);
        $legacyGame = $this->service->create($legacySurvey->fresh(['questions.answers']), $fifthTeam, $sixthTeam);

        $this->assertCount(1, $legacyGame->questions);
        $this->assertSame([Question::KIND_MAIN], $legacyGame->questions->pluck('kind')->all());
        $this->assertFalse($this->projection->host($legacyGame)['has_fast_money']);
        $this->assertArrayNotHasKey('has_fast_money', $this->projection->audience($legacyGame));

        [$seventhTeam, $eighthTeam] = $this->createTwoTeams('Team G', 'Team H');
        $completeSurvey = $this->createSampleSurvey('Complete FM Survey');
        $completeSurvey = $this->addFastMoneySegment($completeSurvey);
        $game = $this->service->create($completeSurvey, $seventhTeam, $eighthTeam);

        $this->assertCount(6, $game->questions);
        $this->assertSame(
            [...array_fill(0, 1, Question::KIND_MAIN), ...array_fill(0, 5, Question::KIND_FAST_MONEY)],
            $game->questions->pluck('kind')->all(),
        );
        $this->assertSame(range(1, 6), $game->questions->pluck('position')->all());
        $this->assertSame(
            [5, 5, 5, 5, 5],
            $game->questions
                ->where('kind', Question::KIND_FAST_MONEY)
                ->values()
                ->map(fn ($question): int => $question->answers->count())
                ->all(),
        );
        $this->assertTrue($this->projection->host($game)['has_fast_money']);
        $this->assertArrayNotHasKey('has_fast_money', $this->projection->audience($game));
    }

    public function test_fast_money_switch_requires_main_exhaustion_and_selects_top_team_or_tie_choice(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addFastMoneySegment($survey);
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);

        $this->assertDomainError(
            fn () => $this->service->setRound($game, GameSession::ROUND_FAST_MONEY, $game->version),
            'Finish the current question',
        );
        $this->assertDomainError(
            fn () => $this->service->setRound($game, GameSession::ROUND_MAIN, $game->version),
            'Only switching from Main Game to Fast Money',
        );

        $game = $this->clearCurrentQuestion($game);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertDomainError(
            fn () => $this->service->setRound(
                $game,
                GameSession::ROUND_FAST_MONEY,
                $game->version,
                $game->teams[1]->id,
            ),
            'Only the highest-scoring team can play Fast Money',
        );

        $game = $this->service->setRound($game, GameSession::ROUND_FAST_MONEY, $game->version);
        $this->assertSame(GameSession::ROUND_FAST_MONEY, $game->round);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_SETUP, $game->phase);
        $this->assertSame($game->teams[0]->id, $game->fast_money_team_id);
        $this->assertSame(100, $game->teams[0]->score);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertNull($game->controlling_team_id);
        $this->assertNull($game->steal_team_id);
        $this->assertSame(0, $game->bank);
        $this->assertSame(0, $game->strikes);
        $this->assertNull($game->last_award_reason);
        $this->assertSame('Switch to Fast Money', $this->projection->host($game)['undo_label']);
        $this->assertDomainError(
            fn () => $this->service->setRound($game, GameSession::ROUND_MAIN, $game->version),
            'Only switching from Main Game to Fast Money',
        );

        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::ROUND_MAIN, $game->round);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertNull($game->fast_money_team_id);

        $game->teams()->whereKey($game->teams[1]->id)->update(['score' => 100]);
        $game = $game->fresh(['teams.members', 'questions.answers', 'fastMoneyAnswers']);
        $this->assertDomainError(
            fn () => $this->service->setRound($game, GameSession::ROUND_FAST_MONEY, $game->version),
            'tied top team',
        );
        $this->assertDomainError(
            fn () => $this->service->setRound($game, GameSession::ROUND_FAST_MONEY, $game->version, 999999),
            'one of the tied top teams',
        );

        $game = $this->service->setRound(
            $game,
            GameSession::ROUND_FAST_MONEY,
            $game->version,
            $game->teams[1]->id,
        );
        $this->assertSame($game->teams[1]->id, $game->fast_money_team_id);
    }

    public function test_main_game_actions_are_rejected_during_fast_money(): void
    {
        $game = $this->fastMoneyGame();
        $version = $game->version;
        $mainAnswerId = $game->segmentQuestions(GameSession::ROUND_MAIN)->first()->answers[0]->id;

        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $mainAnswerId, $version),
            'only available during Main Game',
        );
        $this->assertDomainError(
            fn () => $this->service->assignTeam($game, $game->teams[0]->id, $version),
            'only available during Main Game',
        );
        $this->assertDomainError(
            fn () => $this->service->choosePlayOrPass($game, false, $version),
            'only available during Main Game',
        );
        $this->assertDomainError(
            fn () => $this->service->addStrike($game, $version),
            'only available during Main Game',
        );
        $this->assertDomainError(
            fn () => $this->service->resolveSteal($game, 'fail', null, $version),
            'only available during Main Game',
        );
        $this->assertDomainError(
            fn () => $this->service->nextQuestion($game, $version),
            'only available during Main Game',
        );

        $game->refresh();
        $this->assertSame(GameSession::PHASE_FAST_MONEY_SETUP, $game->phase);
        $this->assertSame(GameSession::ROUND_FAST_MONEY, $game->round);
        $this->assertSame($version, $game->version);
    }

    public function test_fast_money_runs_with_human_judging_duplicate_guard_and_combined_total(): void
    {
        $game = $this->fastMoneyGame();
        $host = $this->projection->host($game);
        $audience = $this->projection->audience($game);

        $this->assertSame('Team A', $host['fast_money']['team_name']);
        $this->assertSame($game->teams[0]->id, $host['fast_money']['team_id']);
        $this->assertCount(5, $host['fast_money']['questions']);
        $this->assertSame('Fast Money Question 1', $host['fast_money']['questions'][0]['text']);
        $this->assertCount(5, $host['fast_money']['questions'][0]['answers']);
        $this->assertTrue($host['fast_money']['questions'][0]['answers'][0]['top_answer']);
        $this->assertSame(
            $game->teams[0]->members->pluck('name')->all(),
            $host['fast_money']['team_members'],
        );

        $this->assertCount(5, $audience['fast_money']['questions']);
        $this->assertSame('Team A', $audience['fast_money']['team_name']);
        $this->assertArrayNotHasKey('team_members', $audience['fast_money']);
        $this->assertArrayNotHasKey('text', $audience['fast_money']['questions'][0]);
        $this->assertArrayNotHasKey('answers', $audience['fast_money']['questions'][0]);
        $this->assertArrayNotHasKey('can_undo', $audience);
        $this->assertArrayNotHasKey('undo_label', $audience);
        $this->assertArrayNotHasKey('undo_state', $audience);
        $audienceJson = json_encode($audience, JSON_THROW_ON_ERROR);
        foreach (['Fast Money Question 1', 'Fast Money 1 Answer 1', 'Fast Money 1 Answer 5'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $audienceJson);
        }

        $this->assertDomainError(
            fn () => $this->service->setupFastMoney($game, 'Team A Member 1', 'Team A Member 2', $game->version - 1),
            'changed in another tab',
        );
        $this->assertDomainError(
            fn () => $this->service->setupFastMoney($game, '  ', 'Team A Member 2', $game->version),
            'Enter both Fast Money player names',
        );

        $game = $this->service->setupFastMoney($game, 'Team A Member 1', 'Team A Member 2', $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_ANSWERS, $game->phase);
        $this->assertSame('Team A Member 1', $game->fast_money_player_one_name);
        $this->assertSame('Team A Member 2', $game->fast_money_player_two_name);
        $this->assertSame('Fast Money setup', $this->projection->host($game)['undo_label']);

        $this->assertDomainError(
            fn () => $this->service->submitFastMoneyAnswers($game, ['one', 'two'], $game->version),
            'all five Fast Money answers',
        );
        $this->assertDomainError(
            fn () => $this->service->submitFastMoneyAnswers($game, ['one', '', 'three', 'four', 'five'], $game->version),
            'Fast Money question 2',
        );

        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry'],
            $game->version,
        );
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);
        $this->assertSame(0, $game->current_question_index);
        $this->assertSame(5, $game->fastMoneyAnswers()->where('player_number', 1)->count());
        $this->assertDomainError(
            fn () => $this->service->continueFastMoney($game, $game->version),
            'Judge all Fast Money answers before continuing',
        );
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertSame('Apple', $hostFastMoney['questions'][0]['player_one']['text']);
        $this->assertFalse($hostFastMoney['questions'][0]['player_one']['judged']);
        $this->assertSame(0, $hostFastMoney['player_one_total']);
        $audienceFastMoney = $this->projection->audience($game)['fast_money'];
        $this->assertSame('Apple', $audienceFastMoney['questions'][0]['player_one']['text']);
        $this->assertFalse($audienceFastMoney['questions'][0]['player_one']['judged']);
        $this->assertNull($audienceFastMoney['questions'][0]['player_one']['matched_answer']);
        $this->assertSame(0, $audienceFastMoney['questions'][0]['player_one']['points']);
        $audienceJson = json_encode($this->projection->audience($game), JSON_THROW_ON_ERROR);
        foreach (['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry'] as $visible) {
            $this->assertStringContainsString($visible, $audienceJson);
        }
        foreach (['Fast Money Question 1', 'Fast Money 1 Answer 1', 'Fast Money 1 Answer 5'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $audienceJson);
        }

        $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();
        $this->assertDomainError(
            fn () => $this->service->judgeFastMoneyAnswer($game, $questions[1]->answers[0]->id, $game->version),
            'does not belong to the current Fast Money question',
        );

        $game = $this->service->judgeFastMoneyAnswer($game, $questions[0]->answers[0]->id, $game->version);
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertTrue($hostFastMoney['questions'][0]['player_one']['judged']);
        $this->assertTrue($hostFastMoney['questions'][0]['player_one']['matched_answer']['top_answer']);
        $this->assertSame(30, $hostFastMoney['questions'][0]['player_one']['points']);
        $this->assertSame(30, $hostFastMoney['player_one_total']);
        $this->assertSame(1, $game->current_question_index);
        $audience = $this->projection->audience($game);
        $this->assertSame('Apple', $audience['fast_money']['questions'][0]['player_one']['text']);
        $this->assertSame(30, $audience['fast_money']['questions'][0]['player_one']['points']);
        $this->assertSame(
            'Fast Money 1 Answer 1',
            $audience['fast_money']['questions'][0]['player_one']['matched_answer']['text'],
        );
        $this->assertSame('Banana', $audience['fast_money']['questions'][1]['player_one']['text']);
        $this->assertFalse($audience['fast_money']['questions'][1]['player_one']['judged']);
        $audienceJson = json_encode($audience, JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('Fast Money 1 Answer 2', $audienceJson);

        $game = $this->service->judgeFastMoneyAnswer($game, $questions[1]->answers[2]->id, $game->version);
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertFalse($hostFastMoney['questions'][1]['player_one']['matched_answer']['top_answer']);
        $this->assertSame(15, $hostFastMoney['questions'][1]['player_one']['points']);

        $game = $this->service->judgeFastMoneyAnswer($game, null, $game->version);
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertTrue($hostFastMoney['questions'][2]['player_one']['no_match']);
        $this->assertSame(0, $hostFastMoney['questions'][2]['player_one']['points']);

        $game = $this->service->judgeFastMoneyAnswer($game, $questions[3]->answers[1]->id, $game->version);
        $this->assertDomainError(
            fn () => $this->service->continueFastMoney($game, $game->version),
            'Judge all Fast Money answers before continuing',
        );
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[4]->answers[4]->id, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(4, $game->current_question_index);
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertTrue($hostFastMoney['questions'][4]['player_one']['judged']);
        $this->assertSame(8, $hostFastMoney['questions'][4]['player_one']['points']);
        $this->assertSame(73, $hostFastMoney['player_one_total']);
        $audiencePaused = $this->projection->audience($game);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $audiencePaused['phase']);
        $this->assertSame('Elderberry', $audiencePaused['fast_money']['questions'][4]['player_one']['text']);
        $this->assertTrue($audiencePaused['fast_money']['questions'][4]['player_one']['judged']);
        $this->assertSame(8, $audiencePaused['fast_money']['questions'][4]['player_one']['points']);
        $this->assertSame(73, $audiencePaused['fast_money']['player_one_total']);

        $this->assertDomainError(
            fn () => $this->service->continueFastMoney($game, $game->version - 1),
            'changed in another tab',
        );
        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);
        $this->assertSame(0, $game->current_question_index);
        $this->assertSame([0, 0, 0, 0, 0], $game->fast_money_p2_strikes);
        $this->assertDomainError(
            fn () => $this->service->continueFastMoney($game, $game->version),
            'Fast Money is not waiting to continue',
        );

        $versionBeforeDuplicate = $game->version;
        $undoBeforeDuplicate = $this->projection->host($game)['undo_label'];
        $this->assertDomainError(
            fn () => $this->service->submitFastMoneyAnswers(
                $game,
                ['  APPLE ', 'Grape', 'Honeydew', 'Ice', 'Jam'],
                $game->version,
            ),
            'Nakuha na ang sagot, ano pa?',
        );
        $game->refresh();
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);
        $this->assertSame($versionBeforeDuplicate, $game->version);
        $this->assertSame($undoBeforeDuplicate, $this->projection->host($game)['undo_label']);
        $this->assertSame(5, $game->fastMoneyAnswers()->count());

        $audienceDuringP2Answers = $this->projection->audience($game);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);
        $this->assertNull($audienceDuringP2Answers['fast_money']['questions'][0]['player_one']['text']);
        $this->assertFalse($audienceDuringP2Answers['fast_money']['questions'][0]['player_one']['judged']);
        $this->assertNull($audienceDuringP2Answers['fast_money']['questions'][0]['player_one']['matched_answer']);
        $this->assertSame(0, $audienceDuringP2Answers['fast_money']['questions'][0]['player_one']['points']);
        $this->assertSame(73, $audienceDuringP2Answers['fast_money']['player_one_total']);
        $this->assertStringNotContainsString('Apple', json_encode($audienceDuringP2Answers, JSON_THROW_ON_ERROR));

        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Fig', 'Grape', 'Honeydew', 'Ice', 'Jam'],
            $game->version,
        );
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_REVEAL, $game->phase);
        $this->assertSame(10, $game->fastMoneyAnswers()->count());
        $audienceAfterP2Submit = $this->projection->audience($game);
        $this->assertSame('Apple', $audienceAfterP2Submit['fast_money']['questions'][0]['player_one']['text']);
        $this->assertSame('Fig', $audienceAfterP2Submit['fast_money']['questions'][0]['player_two']['text']);
        $this->assertFalse($audienceAfterP2Submit['fast_money']['questions'][0]['player_two']['judged']);
        $this->assertNull($audienceAfterP2Submit['fast_money']['questions'][0]['player_two']['matched_answer']);
        $this->assertSame(0, $audienceAfterP2Submit['fast_money']['questions'][0]['player_two']['points']);
        $audienceJson = json_encode($audienceAfterP2Submit, JSON_THROW_ON_ERROR);
        foreach (['Fig', 'Grape', 'Honeydew', 'Ice', 'Jam'] as $visible) {
            $this->assertStringContainsString($visible, $audienceJson);
        }
        foreach (['Fast Money Question 1', 'Fast Money 1 Answer 2'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $audienceJson);
        }

        $game = $this->service->judgeFastMoneyAnswer($game, $questions[0]->answers[3]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, null, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[2]->answers[1]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[3]->answers[2]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[4]->answers[0]->id, $game->version);

        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_REVEAL, $game->phase);
        $this->assertNull($game->completed_at);
        $this->assertSame(4, $game->current_question_index);
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertTrue($hostFastMoney['questions'][4]['player_two']['judged']);
        $this->assertSame(30, $hostFastMoney['questions'][4]['player_two']['points']);
        $this->assertSame(75, $hostFastMoney['player_two_total']);
        $this->assertSame(148, $hostFastMoney['combined_total']);
        $audiencePaused = $this->projection->audience($game);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_REVEAL, $audiencePaused['phase']);
        $this->assertSame('Jam', $audiencePaused['fast_money']['questions'][4]['player_two']['text']);
        $this->assertTrue($audiencePaused['fast_money']['questions'][4]['player_two']['judged']);
        $this->assertSame(30, $audiencePaused['fast_money']['questions'][4]['player_two']['points']);
        $this->assertSame(148, $audiencePaused['fast_money']['combined_total']);

        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_RESULTS, $game->phase);
        $this->assertNotNull($game->completed_at);
        $this->assertSame(4, $game->current_question_index);

        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertSame(73, $hostFastMoney['player_one_total']);
        $this->assertSame(75, $hostFastMoney['player_two_total']);
        $this->assertSame(148, $hostFastMoney['combined_total']);
        $this->assertSame(100, $game->teams[0]->score);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertSame([], $this->projection->host($game)['winner_team_ids']);

        $audience = $this->projection->audience($game);
        $this->assertSame(148, $audience['fast_money']['combined_total']);
        $this->assertSame([], $audience['winner_team_ids']);
        $this->assertArrayNotHasKey('can_undo', $audience);
        $this->assertArrayNotHasKey('undo_label', $audience);
        $this->assertArrayNotHasKey('undo_state', $audience);
        $audienceJson = json_encode($audience, JSON_THROW_ON_ERROR);
        foreach (['Fast Money Question 1', 'Fast Money 1 Answer 5', 'can_undo', 'undo_label', 'team_members'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $audienceJson);
        }

        $this->assertDomainError(
            fn () => $this->service->judgeFastMoneyAnswer($game, null, $game->version),
            'No Fast Money answer is waiting for judgment',
        );
    }

    public function test_fast_money_holds_final_no_match_verdict_for_both_players_before_continue(): void
    {
        $game = $this->fastMoneyGame();
        $game = $this->service->setupFastMoney($game, 'Team A Member 1', 'Team A Member 2', $game->version);
        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry'],
            $game->version,
        );
        $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();

        foreach ([0, 1, 2, 3] as $index) {
            $game = $this->service->judgeFastMoneyAnswer($game, $questions[$index]->answers[0]->id, $game->version);
        }
        $game = $this->service->judgeFastMoneyAnswer($game, null, $game->version);

        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(4, $game->current_question_index);
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertTrue($hostFastMoney['questions'][4]['player_one']['judged']);
        $this->assertTrue($hostFastMoney['questions'][4]['player_one']['no_match']);
        $this->assertSame(0, $hostFastMoney['questions'][4]['player_one']['points']);
        $audiencePaused = $this->projection->audience($game);
        $this->assertSame('Elderberry', $audiencePaused['fast_money']['questions'][4]['player_one']['text']);
        $this->assertTrue($audiencePaused['fast_money']['questions'][4]['player_one']['no_match']);
        $this->assertSame(0, $audiencePaused['fast_money']['questions'][4]['player_one']['points']);

        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);
        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Fig', 'Grape', 'Honeydew', 'Ice', 'Jam'],
            $game->version,
        );

        foreach ([0, 1, 2, 3] as $index) {
            $game = $this->service->judgeFastMoneyAnswer($game, $questions[$index]->answers[0]->id, $game->version);
        }
        $game = $this->service->judgeFastMoneyAnswer($game, null, $game->version);

        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_REVEAL, $game->phase);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertNull($game->completed_at);
        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertTrue($hostFastMoney['questions'][4]['player_two']['judged']);
        $this->assertTrue($hostFastMoney['questions'][4]['player_two']['no_match']);
        $this->assertSame(0, $hostFastMoney['questions'][4]['player_two']['points']);
        $audiencePaused = $this->projection->audience($game);
        $this->assertSame('Jam', $audiencePaused['fast_money']['questions'][4]['player_two']['text']);
        $this->assertTrue($audiencePaused['fast_money']['questions'][4]['player_two']['no_match']);
        $this->assertSame(0, $audiencePaused['fast_money']['questions'][4]['player_two']['points']);

        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_RESULTS, $game->phase);
    }

    public function test_fast_money_undo_restores_each_step_and_returns_to_main_game(): void
    {
        $game = $this->fastMoneyGame();
        $this->assertSame(GameSession::PHASE_FAST_MONEY_SETUP, $game->phase);

        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::ROUND_MAIN, $game->round);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertNull($game->fast_money_team_id);
        $this->assertSame(0, $game->fastMoneyAnswers()->count());

        $game = $this->service->setRound($game, GameSession::ROUND_FAST_MONEY, $game->version);
        $game = $this->service->setupFastMoney($game, 'Team A Member 1', 'Team A Member 2', $game->version);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_SETUP, $game->phase);
        $this->assertNull($game->fast_money_player_one_name);
        $this->assertNull($game->fast_money_player_two_name);

        $game = $this->service->setupFastMoney($game, 'Team A Member 1', 'Team A Member 2', $game->version);
        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry'],
            $game->version,
        );
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_ANSWERS, $game->phase);
        $this->assertSame(0, $game->fastMoneyAnswers()->count());

        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry'],
            $game->version,
        );
        $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[0]->answers[0]->id, $game->version);
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);
        $this->assertSame(0, $game->current_question_index);
        $this->assertNull(
            $game->fastMoneyAnswers()
                ->where('game_question_id', $questions[0]->id)
                ->where('player_number', 1)
                ->firstOrFail()
                ->judged_at,
        );
        $this->assertSame(0, $this->projection->host($game)['fast_money']['player_one_total']);

        $game = $this->service->judgeFastMoneyAnswer($game, $questions[0]->answers[0]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[1]->answers[2]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, null, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[3]->answers[1]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[4]->answers[4]->id, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);

        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);
        $this->assertSame(4, $game->current_question_index);
        $this->assertNull(
            $game->fastMoneyAnswers()
                ->where('game_question_id', $questions[4]->id)
                ->where('player_number', 1)
                ->firstOrFail()
                ->judged_at,
        );

        $game = $this->service->judgeFastMoneyAnswer($game, $questions[4]->answers[4]->id, $game->version);
        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);

        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);
        $this->assertSame(4, $game->current_question_index);
        $this->assertNull(
            $game->fastMoneyAnswers()
                ->where('game_question_id', $questions[4]->id)
                ->where('player_number', 1)
                ->firstOrFail()
                ->judged_at,
        );

        $game = $this->service->judgeFastMoneyAnswer($game, $questions[4]->answers[4]->id, $game->version);
        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);

        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Fig', 'Grape', 'Honeydew', 'Ice', 'Jam'],
            $game->version,
        );
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);
        $this->assertSame(5, $game->fastMoneyAnswers()->count());

        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Fig', 'Grape', 'Honeydew', 'Ice', 'Jam'],
            $game->version,
        );
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[0]->answers[3]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, null, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[2]->answers[1]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[3]->answers[2]->id, $game->version);
        $game = $this->service->judgeFastMoneyAnswer($game, $questions[4]->answers[0]->id, $game->version);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_REVEAL, $game->phase);

        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_RESULTS, $game->phase);

        $finishedTotal = $this->projection->host($game)['fast_money']['combined_total'];
        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_REVEAL, $game->phase);
        $this->assertSame(4, $game->current_question_index);
        $this->assertNull($game->completed_at);
        $this->assertLessThan($finishedTotal, $this->projection->host($game)['fast_money']['combined_total']);
        $this->assertNull(
            $game->fastMoneyAnswers()
                ->where('game_question_id', $questions[4]->id)
                ->where('player_number', 2)
                ->firstOrFail()
                ->judged_at,
        );
    }

    public function test_fast_money_p2_strikes_are_counted_scoped_and_undoable(): void
    {
        $game = $this->fastMoneyGame();
        $game = $this->service->setupFastMoney($game, 'Team A Member 1', 'Team A Member 2', $game->version);

        $this->assertDomainError(
            fn () => $this->service->strikeFastMoneyAnswer($game, 0, $game->version),
            'only available while Player 2 is answering',
        );

        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry'],
            $game->version,
        );
        $questions = $game->segmentQuestions(GameSession::ROUND_FAST_MONEY)->values();
        foreach ($questions as $question) {
            $game = $this->service->judgeFastMoneyAnswer($game, $question->answers[0]->id, $game->version);
        }

        $this->assertSame(GameSession::PHASE_FAST_MONEY_P1_REVEAL, $game->phase);
        $game = $this->service->continueFastMoney($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);
        $this->assertSame([0, 0, 0, 0, 0], $game->fast_money_p2_strikes);
        $this->assertSame([0, 0, 0, 0, 0], $this->projection->host($game)['fast_money']['p2_strike_counts']);

        $this->assertDomainError(
            fn () => $this->service->strikeFastMoneyAnswer($game, 0, $game->version - 1),
            'changed in another tab',
        );
        $this->assertDomainError(
            fn () => $this->service->strikeFastMoneyAnswer($game, 5, $game->version),
            'does not exist',
        );
        $this->assertDomainError(
            fn () => $this->service->strikeFastMoneyAnswer($game, -1, $game->version),
            'does not exist',
        );

        $versionBeforeStrike = $game->version;
        $game = $this->service->strikeFastMoneyAnswer($game, 2, $game->version);
        $this->assertSame($versionBeforeStrike + 1, $game->version);
        $this->assertSame([0, 0, 1, 0, 0], $game->fast_money_p2_strikes);
        $this->assertSame('Strike Team A Member 2 Q3', $this->projection->host($game)['undo_label']);

        $game = $this->service->strikeFastMoneyAnswer($game, 2, $game->version);
        $this->assertSame([0, 0, 2, 0, 0], $game->fast_money_p2_strikes);

        $hostFastMoney = $this->projection->host($game)['fast_money'];
        $this->assertSame([0, 0, 2, 0, 0], $hostFastMoney['p2_strike_counts']);
        $this->assertSame('Apple', $hostFastMoney['questions'][0]['player_one']['text']);
        $audience = $this->projection->audience($game);
        $this->assertSame([0, 0, 2, 0, 0], $audience['fast_money']['p2_strike_counts']);
        $this->assertNull($audience['fast_money']['questions'][0]['player_one']['text']);
        $audienceJson = json_encode($audience, JSON_THROW_ON_ERROR);
        foreach (['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $audienceJson);
        }

        $game = $this->service->undo($game, $game->version);
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_ANSWERS, $game->phase);
        $this->assertSame([0, 0, 1, 0, 0], $game->fast_money_p2_strikes);
        $this->assertSame([0, 0, 1, 0, 0], $this->projection->host($game)['fast_money']['p2_strike_counts']);

        $game = $this->service->submitFastMoneyAnswers(
            $game,
            ['Fig', 'Grape', 'Honeydew', 'Ice', 'Jam'],
            $game->version,
        );
        $this->assertSame(GameSession::PHASE_FAST_MONEY_P2_REVEAL, $game->phase);
        $this->assertNull($game->fast_money_p2_strikes);
        $this->assertSame([0, 0, 0, 0, 0], $this->projection->host($game)['fast_money']['p2_strike_counts']);
        $this->assertDomainError(
            fn () => $this->service->strikeFastMoneyAnswer($game, 0, $game->version),
            'only available while Player 2 is answering',
        );
    }

    public function test_fast_money_seeder_trims_legacy_sample_questions_and_excess_answers(): void
    {
        $this->seed(DatabaseSeeder::class);
        $survey = Survey::query()->where('title', 'School Survey')->firstOrFail();
        $extraQuestion = Question::factory()->create([
            'survey_id' => $survey->id,
            'kind' => Question::KIND_FAST_MONEY,
            'text' => 'Legacy Fast Money Question 6',
            'position' => 6,
        ]);
        $failedQuestion = $survey->fastMoneyQuestions()->firstOrFail();
        $failedQuestion->answers()->create([
            'text' => 'Legacy Extra Answer 11',
            'points' => 1,
            'position' => 11,
        ]);

        $this->seed(FastMoneyQuestionSeeder::class);

        $this->assertDatabaseMissing('questions', ['id' => $extraQuestion->id]);
        $this->assertSame(
            [1, 2, 3, 4, 5],
            $survey->fresh()->fastMoneyQuestions()->pluck('position')->all(),
        );
        $this->assertSame(5, $failedQuestion->fresh(['answers'])->answers->count());
    }

    public function test_sample_seeder_is_idempotent_and_matches_the_required_spec(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(1, User::query()->count());
        $operator = User::query()->firstOrFail();
        $this->assertSame(env('ADMIN_EMAIL', 'operator@familyfeud.test'), $operator->email);
        $this->assertTrue(Hash::check(env('ADMIN_PASSWORD', 'password'), $operator->password));

        $this->assertSame(1, Survey::query()->count());
        $survey = Survey::query()->with('questions.answers')->firstOrFail();
        $this->assertSame('School Survey', $survey->title);
        $mainQuestions = $survey->questions->where('kind', Question::KIND_MAIN)->values();
        $fastMoneyQuestions = $survey->questions->where('kind', Question::KIND_FAST_MONEY)->values();
        $this->assertCount(5, $mainQuestions);
        $this->assertCount(5, $fastMoneyQuestions);
        $this->assertCount(10, $survey->questions);
        $question = $mainQuestions->firstWhere('text', 'Name something people bring to school.');
        $this->assertNotNull($question);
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
        $this->assertSame(100, $question->answers->sum('points'));
        $this->assertTrue($mainQuestions->every(fn ($q) => $q->answers->count() === 6 && $q->answers->sum('points') === 100));
        $this->assertSame(
            [5, 5, 5, 5, 5],
            $fastMoneyQuestions->map(fn ($q) => $q->answers->count())->all(),
        );

        $this->assertSame(['Team A', 'Team B'], Team::query()->orderBy('id')->pluck('name')->all());
        $teams = Team::query()->with('members')->orderBy('id')->get();
        $teamAMembers = ['Team A Member 1', 'Team A Member 2', 'Team A Member 3', 'Team A Member 4'];
        $teamBMembers = ['Team B Member 1', 'Team B Member 2', 'Team B Member 3', 'Team B Member 4'];
        $this->assertSame($teamAMembers, $teams[0]->members->pluck('name')->all());
        $this->assertSame($teamBMembers, $teams[1]->members->pluck('name')->all());
        $this->assertSame(1, GameSession::query()->count());
        $game = GameSession::query()->with(['teams.members', 'questions.answers'])->firstOrFail();
        $this->assertSame('School Survey', $game->survey_title);
        $this->assertSame('Team A', $game->teams[0]->name);
        $this->assertSame($teamAMembers, $game->teams[0]->members->pluck('name')->all());
        $this->assertSame($teamBMembers, $game->teams[1]->members->pluck('name')->all());
        $this->assertSame('School Bag', $game->questions[0]->answers[0]->text);
        $this->assertCount(10, $game->questions);
        $this->assertCount(5, $game->questions->where('kind', Question::KIND_FAST_MONEY));
    }

    public function test_sample_seeder_backfills_missing_game_member_snapshots(): void
    {
        $this->seed(DatabaseSeeder::class);

        $game = GameSession::query()->with('teams')->firstOrFail();
        $game->teams->each(fn ($team) => $team->members()->delete());

        $this->seed(DatabaseSeeder::class);

        $game = $game->fresh(['teams.members']);
        $this->assertSame(
            ['Team A Member 1', 'Team A Member 2', 'Team A Member 3', 'Team A Member 4'],
            $game->teams[0]->members->pluck('name')->all(),
        );
        $this->assertSame(
            ['Team B Member 1', 'Team B Member 2', 'Team B Member 3', 'Team B Member 4'],
            $game->teams[1]->members->pluck('name')->all(),
        );
    }

    public function test_failed_steal_allows_optional_cosmetic_reveal_without_changing_score(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answers = $game->questions[0]->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->resolveSteal($game, 'fail', null, $game->version);

        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame(35, $game->teams[0]->score);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertSame(0, $game->bank);
        $this->assertSame('steal_failed', $game->last_award_reason);
        $this->assertSame(1, $game->questions[0]->answers->filter->isRevealed()->count());

        $versionBeforeReveal = $game->version;
        $game = $this->service->revealAnswer($game, $answers[1]->id, $game->version);

        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(35, $game->teams[0]->score);
        $this->assertSame(0, $game->teams[1]->score);
        $this->assertSame(0, $game->bank);
        $this->assertSame('steal_failed', $game->last_award_reason);
        $this->assertSame($game->teams[0]->id, $game->last_award_team_id);
        $this->assertSame(35, $game->last_award_amount);
        $this->assertSame(2, $game->questions[0]->answers->filter->isRevealed()->count());
        $this->assertSame($versionBeforeReveal + 1, $game->version);

        $game = $this->service->nextQuestion($game, $game->version);

        $this->assertSame(1, $game->current_question_index);
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
    }

    public function test_successful_steal_allows_optional_cosmetic_reveal_without_changing_score(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answers = $game->questions[0]->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->resolveSteal($game, 'success', $answers[1]->id, $game->version);

        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame(60, $game->teams[1]->score);
        $this->assertSame(0, $game->teams[0]->score);
        $this->assertSame(0, $game->bank);
        $this->assertSame('steal', $game->last_award_reason);

        $game = $this->service->revealAnswer($game, $answers[2]->id, $game->version);

        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame(60, $game->teams[1]->score);
        $this->assertSame(0, $game->teams[0]->score);
        $this->assertSame(0, $game->bank);
        $this->assertSame('steal', $game->last_award_reason);
        $this->assertSame(60, $game->last_award_amount);
        $this->assertSame($game->teams[1]->id, $game->last_award_team_id);
        $this->assertTrue($game->questions[0]->answers->firstWhere('id', $answers[2]->id)->isRevealed());
    }

    public function test_cosmetic_reveal_after_final_question_steal_keeps_finished_state_and_undoes(): void
    {
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answers = $game->questions[0]->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->resolveSteal($game, 'fail', null, $game->version);

        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertNotNull($game->completed_at);

        $game = $this->service->revealAnswer($game, $answers[1]->id, $game->version);

        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertNotNull($game->completed_at);
        $this->assertSame(35, $game->teams[0]->score);
        $this->assertSame(0, $game->bank);
        $this->assertTrue($game->questions[0]->answers->firstWhere('id', $answers[1]->id)->isRevealed());

        $game = $this->service->undo($game, $game->version);

        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertFalse($game->fresh(['questions.answers'])->questions[0]->answers->firstWhere('id', $answers[1]->id)->isRevealed());
        $this->assertSame(35, $game->teams[0]->score);
    }

    public function test_cosmetic_question_over_reveal_rejects_stale_version_and_already_revealed_answer(): void
    {
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $answers = $game->questions[0]->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->addStrike($game, $game->version);
        $game = $this->service->resolveSteal($game, 'fail', null, $game->version);
        $version = $game->version;

        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $answers[1]->id, $version - 1),
            'This game changed in another tab. Refresh and try again.',
        );

        $game = $this->service->revealAnswer($game, $answers[1]->id, $version);

        $this->assertDomainError(
            fn () => $this->service->revealAnswer($game, $answers[1]->id, $game->version),
            'already revealed',
        );
    }

    private function fastMoneyGame(): GameSession
    {
        $survey = $this->createSampleSurvey();
        $this->addFastMoneySegment($survey);
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $game = $this->service->create($survey, $firstTeam, $secondTeam);
        $game = $this->service->start($game, $game->version);
        $game = $this->clearCurrentQuestion($game);

        return $this->service->setRound($game, GameSession::ROUND_FAST_MONEY, $game->version);
    }

    private function clearCurrentQuestion(GameSession $game): GameSession
    {
        $answers = $game->currentQuestion()->answers;
        $game = $this->service->revealAnswer($game, $answers[0]->id, $game->version);
        $game = $this->service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $this->service->choosePlayOrPass($game, false, $game->version);

        foreach ($answers->slice(1) as $answer) {
            $game = $this->service->revealAnswer($game, $answer->id, $game->version);
        }

        return $game;
    }

    private function assertDomainError(callable $callback, string $messagePart): void
    {
        try {
            $callback();
            $this->fail('Expected a DomainException to be thrown.');
        } catch (DomainException $exception) {
            $this->assertStringContainsString($messagePart, $exception->getMessage());
        }
    }
}
