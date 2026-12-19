<?php

namespace Tests\Feature;

use App\Models\GameSession;
use App\Models\GameSessionTeam;
use App\Models\Survey;
use App\Models\Team;
use App\Models\User;
use App\Services\GameSessionService;
use App\Support\GameProjection;
use Database\Seeders\DatabaseSeeder;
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
            'while answering',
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
        $this->assertSame(1, $audience['question']['number']);
        $this->assertSame(1, $audience['question']['total']);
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
        $this->assertCount(5, $survey->questions);
        $question = $survey->questions->firstWhere('text', 'Name something people bring to school.');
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
        $this->assertSame(5, $survey->questions->count());
        $this->assertTrue($survey->questions->every(fn ($q) => $q->answers->count() === 6 && $q->answers->sum('points') === 100));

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
