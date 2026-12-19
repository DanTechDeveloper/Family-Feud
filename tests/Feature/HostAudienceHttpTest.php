<?php

namespace Tests\Feature;

use App\Models\GameSession;
use App\Models\Survey;
use App\Models\Team;
use App\Models\User;
use App\Services\GameSessionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\CreatesGameData;
use Tests\TestCase;

class HostAudienceHttpTest extends TestCase
{
    use CreatesGameData;
    use RefreshDatabase;

    public function test_guests_are_redirected_from_host_and_admin_pages_and_can_login_and_logout(): void
    {
        $this->get('/')->assertRedirect('/login');
        $this->get('/host/games')->assertRedirect('/login');
        $this->get('/host/games/1')->assertRedirect('/login');
        $this->get('/admin/teams')->assertRedirect('/login');
        $this->get('/admin/questions')->assertRedirect('/login');
        $this->get('/admin/surveys')->assertRedirect('/login');
        $this->post('/host/games', [])->assertRedirect('/login');
        $this->post('/logout')->assertRedirect('/login');

        $this->flushSession();

        $this->get('/login')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('Auth/Login'));

        $user = User::factory()->create(['email' => 'operator@example.test']);

        $this->post('/login', [
            'email' => 'operator@example.test',
            'password' => 'wrong-password',
        ])->assertSessionHasErrors('email');
        $this->assertGuest();

        $this->post('/login', [
            'email' => 'operator@example.test',
            'password' => 'password',
        ])->assertRedirect('/host/games');
        $this->assertAuthenticatedAs($user);

        $this->get('/')->assertRedirect('/host/games');

        $this->post('/logout')->assertRedirect('/login');
        $this->assertGuest();
    }

    public function test_host_can_create_a_game_session_and_validation_rejects_bad_input(): void
    {
        $user = User::factory()->create();
        $survey = $this->createSampleSurvey();
        $firstMembers = ['Alice', 'Bob', 'Cara', 'Dan', 'Eve'];
        $secondMembers = ['Frank', 'Grace', 'Heidi', 'Ivan', 'Judy', 'Karl', 'Leo'];
        $firstTeam = $this->createTeam('Team A', $firstMembers);
        $secondTeam = $this->createTeam('Team B', $secondMembers);

        $this->actingAs($user)
            ->get('/host/games')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Host/GamesIndex')
                ->has('surveys', 1)
                ->where('surveys.0.title', 'School Survey')
                ->where('surveys.0.questions_count', 1)
                ->has('teams', 2)
                ->where('teams.0.name', 'Team A')
                ->where('teams.0.members', $firstMembers)
                ->where('teams.0.used_in_session', false)
                ->where('teams.1.name', 'Team B')
                ->where('teams.1.members', $secondMembers)
                ->where('teams.1.used_in_session', false)
                ->where('games', []));

        $this->actingAs($user)
            ->post('/host/games', [
                'survey_id' => $survey->id,
                'team_ids' => [$firstTeam->id, $firstTeam->id],
            ])
            ->assertSessionHasErrors('team_ids.0');
        $this->assertSame(0, GameSession::query()->count());

        $emptySurvey = Survey::factory()->create(['title' => 'Empty Survey']);
        $this->actingAs($user)
            ->post('/host/games', [
                'survey_id' => $emptySurvey->id,
                'team_ids' => [$firstTeam->id, $secondTeam->id],
            ])
            ->assertSessionHasErrors('game');
        $this->assertSame(0, GameSession::query()->count());

        $response = $this->actingAs($user)->post('/host/games', [
            'survey_id' => $survey->id,
            'team_ids' => [$firstTeam->id, $secondTeam->id],
        ]);

        $game = GameSession::query()->with(['teams.members', 'questions.answers'])->firstOrFail();
        $response->assertRedirect(route('host.games.show', $game));
        $this->assertSame('School Survey', $game->survey_title);
        $this->assertSame(['Team A', 'Team B'], $game->teams->pluck('name')->all());
        $this->assertSame($firstMembers, $game->teams[0]->members->pluck('name')->all());
        $this->assertSame($secondMembers, $game->teams[1]->members->pluck('name')->all());
        $this->assertSame(6, $game->questions[0]->answers->count());

        $this->actingAs($user)
            ->get('/host/games')
            ->assertInertia(fn (Assert $page) => $page
                ->component('Host/GamesIndex')
                ->has('games', 1)
                ->where('games.0.title', 'School Survey')
                ->where('games.0.teams.0.members', $firstMembers)
                ->where('games.0.teams.1.members', $secondMembers)
                ->where('games.0.host_url', route('host.games.show', $game))
                ->where('games.0.audience_url', route('audience.games.show', $game)));

        $this->actingAs($user)
            ->get(route('host.games.show', $game))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Host/GameShow')
                ->where('game.id', $game->id)
                ->where('game.title', 'School Survey')
                ->where('game.status', GameSession::STATUS_PENDING)
                ->where('game.teams.0.members', $firstMembers)
                ->where('game.teams.1.members', $secondMembers)
                ->has('game.answers', 0)
                ->where('audienceUrl', route('audience.games.show', $game))
                ->where('actionsUrl', route('host.games.action', $game)));
    }

    public function test_host_cannot_reuse_teams_already_in_a_game_session(): void
    {
        $user = User::factory()->create();
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $freshTeam = $this->createTeam('Team C');

        $this->actingAs($user)
            ->post('/host/games', [
                'survey_id' => $survey->id,
                'team_ids' => [$firstTeam->id, $secondTeam->id],
            ])
            ->assertRedirect();

        $this->actingAs($user)
            ->get('/host/games')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Host/GamesIndex')
                ->where('teams.0.name', 'Team A')
                ->where('teams.0.used_in_session', true)
                ->where('teams.1.name', 'Team B')
                ->where('teams.1.used_in_session', true)
                ->where('teams.2.name', 'Team C')
                ->where('teams.2.used_in_session', false));

        $this->actingAs($user)
            ->from('/host/games')
            ->post('/host/games', [
                'survey_id' => $survey->id,
                'team_ids' => [$firstTeam->id, $freshTeam->id],
            ])
            ->assertSessionHasErrors('game');

        $this->actingAs($user)
            ->from('/host/games')
            ->post('/host/games', [
                'survey_id' => $survey->id,
                'team_ids' => [$freshTeam->id, $secondTeam->id],
            ])
            ->assertSessionHasErrors('game');

        $this->assertSame(1, GameSession::query()->count());
    }

    public function test_host_cannot_create_a_game_session_when_a_team_has_no_members(): void
    {
        $user = User::factory()->create();
        $survey = $this->createSampleSurvey();
        $teamWithoutMembers = Team::factory()->withoutMembers()->create(['name' => 'Empty Team']);
        $teamWithMembers = $this->createTeam('Team A');

        $this->actingAs($user)
            ->from('/host/games')
            ->post('/host/games', [
                'survey_id' => $survey->id,
                'team_ids' => [$teamWithoutMembers->id, $teamWithMembers->id],
            ])
            ->assertSessionHasErrors('game');
        $this->assertSame(0, GameSession::query()->count());

        $this->actingAs($user)
            ->get('/host/games')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Host/GamesIndex')
                ->has('teams', 2)
                ->where('teams.0.name', 'Empty Team')
                ->where('teams.0.members', [])
                ->where('teams.1.name', 'Team A')
                ->where('teams.1.members', [
                    'Team A Member 1',
                    'Team A Member 2',
                    'Team A Member 3',
                    'Team A Member 4',
                ]));
    }

    public function test_host_actions_drive_the_full_game_flow_over_http_with_stale_version_protection(): void
    {
        $user = User::factory()->create();
        $survey = $this->createSampleSurvey();
        $this->addQuestion($survey, 'Name another school item.');
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams();

        $this->actingAs($user)->post('/host/games', [
            'survey_id' => $survey->id,
            'team_ids' => [$firstTeam->id, $secondTeam->id],
        ]);
        $game = GameSession::query()->firstOrFail();
        $showUrl = route('host.games.show', $game);
        $actionUrl = route('host.games.action', $game);

        $answerOne = $game->questions()->firstOrFail()->answers()->orderBy('position')->firstOrFail();
        $secondQuestionAnswer = $game->questions()->orderBy('position')->get()[1]->answers()->firstOrFail();

        $post = function (array $payload, ?GameSession $fresh = null) use ($user, $game, $showUrl, $actionUrl) {
            $version = $fresh ? $fresh->version : $game->version;

            return $this->actingAs($user)
                ->from($showUrl)
                ->post($actionUrl, [...$payload, 'version' => $version]);
        };

        $post(['action' => 'bogus'])->assertSessionHasErrors('action');
        $post(['action' => 'save_buzzer_candidates', 'picks' => []])->assertSessionHasErrors('action');
        $post(['action' => 'reveal'], $game->fresh())->assertSessionHasErrors('answer_id');
        $post(['action' => 'assign_team'], $game->fresh())->assertSessionHasErrors('team_id');

        $post(['action' => 'start'], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertSame(2, $game->version);

        $staleVersion = $game->version;
        $post(['action' => 'start'], $game)->assertRedirect($showUrl);
        $this->actingAs($user)
            ->from($showUrl)
            ->post($actionUrl, ['action' => 'play', 'version' => $staleVersion - 1])
            ->assertSessionHasErrors('action');
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->fresh()->phase);

        $post(['action' => 'play'], $game->fresh())->assertSessionHasErrors('action');

        $post(['action' => 'reveal', 'answer_id' => $answerOne->id], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(35, $game->bank);
        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $game->phase);
        $this->assertNull($game->controlling_team_id);
        $this->assertNotNull($answerOne->fresh()->revealed_at);

        $post(['action' => 'play'], $game->fresh())->assertSessionHasErrors('action');

        $post(['action' => 'assign_team', 'team_id' => $game->teams[0]->id], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::PHASE_AWAITING_PLAY, $game->phase);
        $this->assertSame($game->teams[0]->id, $game->controlling_team_id);

        $post(['action' => 'play'], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertSame($game->teams[0]->id, $game->controlling_team_id);

        for ($i = 0; $i < 3; $i++) {
            $post(['action' => 'strike'], $game->fresh())->assertRedirect($showUrl);
            $game->refresh();
        }

        $this->assertSame(3, $game->strikes);
        $this->assertSame(GameSession::PHASE_STEAL, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->steal_team_id);

        $this->actingAs($user)
            ->from($showUrl)
            ->post($actionUrl, ['action' => 'resolve_steal', 'outcome' => 'success', 'version' => $game->version])
            ->assertSessionHasErrors('answer_id');

        $post(['action' => 'resolve_steal', 'outcome' => 'success', 'answer_id' => $secondQuestionAnswer->id], $game->fresh())
            ->assertSessionHasErrors('action');
        $this->assertSame(GameSession::PHASE_STEAL, $game->fresh()->phase);

        $post(['action' => 'resolve_steal', 'outcome' => 'fail'], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::PHASE_QUESTION_OVER, $game->phase);
        $this->assertSame('steal_failed', $game->last_award_reason);
        $this->assertSame(35, $game->teams[0]->score);

        $post(['action' => 'next_question'], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(1, $game->current_question_index);
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertNull($game->controlling_team_id);

        $nextAnswer = $game->questions()->get()[1]->answers()->orderBy('position')->firstOrFail();
        $post(['action' => 'reveal', 'answer_id' => $nextAnswer->id], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $game->phase);
        $this->assertNull($game->controlling_team_id);
        $post(['action' => 'assign_team', 'team_id' => $game->teams[1]->id], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::PHASE_AWAITING_PLAY, $game->phase);
        $this->assertSame($game->teams[1]->id, $game->controlling_team_id);
        $post(['action' => 'pass'], $game->fresh())->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertSame($game->teams[0]->id, $game->controlling_team_id);

        $this->actingAs($user)
            ->get($showUrl)
            ->assertInertia(fn (Assert $page) => $page
                ->component('Host/GameShow')
                ->where('game.phase', GameSession::PHASE_OPEN)
                ->where('game.current_question_index', 1)
                ->has('game.answers', 6)
                ->where('game.answers.0.id', $nextAnswer->id)
                ->where('game.answers.0.text', 'School Bag')
                ->where('game.answers.0.points', 35)
                ->where('game.answers.0.revealed', true));
    }

    public function test_audience_view_is_public_read_only_and_never_receives_hidden_answers_or_host_data(): void
    {
        $survey = Survey::factory()->create(['title' => 'Audience Safe Survey']);
        $this->addQuestion(
            $survey,
            'What is in the mystery box?',
            ['Revealed Answer', 'Secret Hidden Answer', 'Third Secret', 'Fourth Secret', 'Fifth Secret', 'Sixth Secret'],
        );
        $survey = $survey->fresh(['questions.answers']);
        [$firstTeam, $secondTeam] = $this->createTwoTeams('Alpha', 'Beta');
        $service = app(GameSessionService::class);
        $game = $service->create($survey, $firstTeam, $secondTeam);
        $game = $service->start($game, $game->version);
        $firstAnswer = $game->questions[0]->answers[0];
        $game = $service->revealAnswer($game, $firstAnswer->id, $game->version);
        $game = $service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $service->choosePlayOrPass($game, false, $game->version);

        $response = $this->get(route('audience.games.show', $game));

        $response->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Audience/GameShow')
                ->where('game.id', $game->id)
                ->where('game.title', 'Audience Safe Survey')
                ->where('game.version', $game->version)
                ->where('game.status', GameSession::STATUS_IN_PROGRESS)
                ->missing('game.question.text')
                ->missing('game.question.id')
                ->where('game.question.number', 1)
                ->where('game.question.total', 1)
                ->has('game.answers', 6)
                ->where('game.answers.0.revealed', true)
                ->where('game.answers.0.text', 'Revealed Answer')
                ->where('game.answers.0.points', 35)
                ->where('game.answers.1.revealed', false)
                ->missing('game.answers.1.text')
                ->missing('game.answers.1.points')
                ->missing('game.answers.1.id')
                ->missing('game.answers.1.available')
                ->missing('audienceUrl')
                ->missing('actionsUrl')
                ->where('game.strikes', 0)
                ->where('game.max_strikes', 3)
                ->has('game.teams', 2)
                ->where('game.teams.0.members', [
                    'Alpha Member 1',
                    'Alpha Member 2',
                    'Alpha Member 3',
                    'Alpha Member 4',
                ])
                ->where('game.teams.1.members', [
                    'Beta Member 1',
                    'Beta Member 2',
                    'Beta Member 3',
                    'Beta Member 4',
                ]));

        $content = $response->getContent();
        $this->assertIsString($content);
        $this->assertStringNotContainsString('Secret Hidden Answer', $content);
        $this->assertStringNotContainsString('Third Secret', $content);
        $this->assertStringNotContainsString('actionsUrl', $content);

        $this->post(route('audience.games.show', $game), ['action' => 'strike'])->assertStatus(405);
        $this->put(route('audience.games.show', $game), [])->assertStatus(405);
        $this->delete(route('audience.games.show', $game))->assertStatus(405);

        $this->get('/audience/games/999999')->assertNotFound();
    }

    public function test_audience_view_reflects_reveal_and_strike_changes_for_polling(): void
    {
        $user = User::factory()->create();
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $service = app(GameSessionService::class);
        $game = $service->create($survey, $firstTeam, $secondTeam);

        $this->get(route('audience.games.show', $game))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Audience/GameShow')
                ->where('game.status', GameSession::STATUS_PENDING)
                ->where('game.question', null)
                ->where('game.answers', []));

        $game = $service->start($game, $game->version);

        $this->get(route('audience.games.show', $game))
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.phase', GameSession::PHASE_AWAITING_REVEAL)
                ->missing('game.question.text')
                ->where('game.question.number', 1)
                ->where('game.question.total', 1)
                ->where('game.answers.0.revealed', false)
                ->missing('game.answers.0.text'));

        $answer = $game->questions[0]->answers[0];
        $this->actingAs($user)->from(route('host.games.show', $game))->post(route('host.games.action', $game), [
            'action' => 'reveal',
            'answer_id' => $answer->id,
            'version' => $game->version,
        ])->assertRedirect(route('host.games.show', $game));

        $this->get(route('audience.games.show', $game->fresh()))
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.version', $game->fresh()->version)
                ->where('game.phase', GameSession::PHASE_AWAITING_TEAM)
                ->where('game.controlling_team_id', null)
                ->where('game.answers.0.revealed', true)
                ->where('game.answers.0.text', 'School Bag')
                ->where('game.answers.0.points', 35)
                ->missing('game.answers.1.text'));

        $freshGame = $game->fresh();
        $this->actingAs($user)->from(route('host.games.show', $freshGame))->post(route('host.games.action', $freshGame), [
            'action' => 'assign_team',
            'team_id' => $freshGame->teams[0]->id,
            'version' => $freshGame->version,
        ])->assertRedirect(route('host.games.show', $freshGame));

        $freshGame = $freshGame->fresh();
        $this->actingAs($user)->from(route('host.games.show', $freshGame))->post(route('host.games.action', $freshGame), [
            'action' => 'play',
            'version' => $freshGame->version,
        ])->assertRedirect(route('host.games.show', $freshGame));
        $freshGame = $freshGame->fresh();

        $this->actingAs($user)->from(route('host.games.show', $freshGame))->post(route('host.games.action', $freshGame), [
            'action' => 'strike',
            'version' => $freshGame->version,
        ])->assertRedirect(route('host.games.show', $freshGame));

        $this->get(route('audience.games.show', $freshGame->fresh()))
            ->assertInertia(fn (Assert $page) => $page->where('game.strikes', 1));
    }

    public function test_host_can_undo_over_http_and_audience_payload_stays_private(): void
    {
        $user = User::factory()->create();
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();
        $service = app(GameSessionService::class);

        $this->actingAs($user)->post('/host/games', [
            'survey_id' => $survey->id,
            'team_ids' => [$firstTeam->id, $secondTeam->id],
        ])->assertRedirect();

        $game = GameSession::query()->firstOrFail();
        $showUrl = route('host.games.show', $game);
        $actionUrl = route('host.games.action', $game);

        $this->actingAs($user)->get($showUrl)
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.can_undo', false)
                ->where('game.undo_label', null)
                ->missing('game.undo_state'));
        $this->get(route('audience.games.show', $game))
            ->assertInertia(fn (Assert $page) => $page
                ->missing('game.can_undo')
                ->missing('game.undo_label')
                ->missing('game.undo_state'));

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'start',
            'version' => $game->version,
        ])->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(2, $game->version);

        $this->actingAs($user)->get($showUrl)
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.can_undo', true)
                ->where('game.undo_label', 'Start game'));
        $this->get(route('audience.games.show', $game))
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.status', GameSession::STATUS_IN_PROGRESS)
                ->missing('game.can_undo')
                ->missing('game.undo_label'));

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'undo',
            'version' => $game->version,
        ])->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::STATUS_PENDING, $game->status);
        $this->assertSame(3, $game->version);
        $this->assertNull($game->undo_state);

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'undo',
            'version' => $game->version,
        ])->assertSessionHasErrors('action');
        $this->assertSame(3, $game->fresh()->version);

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'start',
            'version' => $game->version,
        ])->assertRedirect($showUrl);
        $game->refresh();
        $answerOne = $game->questions()->firstOrFail()->answers()->orderBy('position')->firstOrFail();

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'reveal',
            'answer_id' => $answerOne->id,
            'version' => $game->version,
        ])->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(35, $game->bank);
        $this->assertSame(5, $game->version);

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'undo',
            'version' => $game->version - 1,
        ])->assertSessionHasErrors('action');
        $this->assertSame(GameSession::PHASE_AWAITING_TEAM, $game->fresh()->phase);

        $this->actingAs($user)->get($showUrl)
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.can_undo', true)
                ->where('game.undo_label', 'Reveal #1'));

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'undo',
            'version' => $game->version,
        ])->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::PHASE_AWAITING_REVEAL, $game->phase);
        $this->assertSame(0, $game->bank);
        $this->assertSame(6, $game->version);
        $this->assertNull($answerOne->fresh()->revealed_at);

        $this->get(route('audience.games.show', $game))
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.phase', GameSession::PHASE_AWAITING_REVEAL)
                ->where('game.answers.0.revealed', false)
                ->missing('game.answers.0.text')
                ->missing('game.answers.0.points')
                ->missing('game.can_undo')
                ->missing('game.undo_label'));

        $game = $service->revealAnswer($game, $answerOne->id, $game->version);
        $game = $service->assignTeam($game, $game->teams[0]->id, $game->version);
        $game = $service->choosePlayOrPass($game, false, $game->version);
        $answers = $game->questions[0]->answers;
        foreach ($answers->slice(1, 4) as $answer) {
            $game = $service->revealAnswer($game, $answer->id, $game->version);
        }
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertSame(97, $game->bank);

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'reveal',
            'answer_id' => $answers[5]->id,
            'version' => $game->version,
        ])->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::STATUS_FINISHED, $game->status);
        $this->assertNotNull($game->completed_at);

        $this->actingAs($user)->from($showUrl)->post($actionUrl, [
            'action' => 'undo',
            'version' => $game->version,
        ])->assertRedirect($showUrl);
        $game->refresh();
        $this->assertSame(GameSession::STATUS_IN_PROGRESS, $game->status);
        $this->assertSame(GameSession::PHASE_OPEN, $game->phase);
        $this->assertSame(97, $game->bank);
        $this->assertNull($game->completed_at);
        $this->assertNull($game->last_award_reason);
        $this->assertNull($answers[5]->fresh()->revealed_at);

        $this->get(route('audience.games.show', $game))
            ->assertInertia(fn (Assert $page) => $page
                ->where('game.status', GameSession::STATUS_IN_PROGRESS)
                ->where('game.bank', 97)
                ->where('game.answers.5.revealed', false)
                ->missing('game.answers.5.text')
                ->missing('game.answers.5.points')
                ->missing('game.can_undo')
                ->missing('game.undo_label'));
    }

    public function test_csrf_protection_rejects_host_mutations_without_a_token(): void
    {
        $this->app['env'] = 'local';

        $user = User::factory()->create();
        $survey = $this->createSampleSurvey();
        [$firstTeam, $secondTeam] = $this->createTwoTeams();

        $this->actingAs($user)
            ->post('/host/games', [
                'survey_id' => $survey->id,
                'team_ids' => [$firstTeam->id, $secondTeam->id],
            ])
            ->assertStatus(419);
        $this->assertSame(0, GameSession::query()->count());

        $token = Str::random(40);

        $this->actingAs($user)
            ->withSession(['_token' => $token])
            ->post('/host/games', [
                '_token' => $token,
                'survey_id' => $survey->id,
                'team_ids' => [$firstTeam->id, $secondTeam->id],
            ])
            ->assertRedirect();

        $this->assertSame(1, GameSession::query()->count());
    }
}
