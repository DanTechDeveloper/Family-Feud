<?php

namespace App\Http\Controllers\Host;

use App\Http\Controllers\Controller;
use App\Models\GameSession;
use App\Models\Question;
use App\Models\Survey;
use App\Models\Team;
use App\Services\GameSessionService;
use App\Support\GameProjection;
use DomainException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class GameController extends Controller
{
    public function __construct(
        private readonly GameSessionService $gameService,
        private readonly GameProjection $projection,
    ) {}

    public function index(): Response
    {
        $surveys = Survey::query()
            ->withCount([
                'questions as questions_count' => fn ($query) => $query->where('kind', Question::KIND_MAIN),
            ])
            ->orderBy('title')
            ->get()
            ->map(fn (Survey $survey): array => [
                'id' => $survey->id,
                'title' => $survey->title,
                'questions_count' => $survey->questions_count,
            ])
            ->all();

        $teams = Team::query()
            ->with('members')
            ->withExists('gameSessionTeams')
            ->orderBy('name')
            ->get()
            ->map(fn (Team $team): array => [
                'id' => $team->id,
                'name' => $team->name,
                'members' => $team->members->pluck('name')->all(),
                'used_in_session' => $team->game_session_teams_exists,
            ])
            ->all();

        $games = GameSession::query()
            ->with('teams')
            ->latest()
            ->get()
            ->map(fn (GameSession $game): array => [
                ...$this->projection->summary($game),
                'host_url' => route('host.games.show', $game),
                'audience_url' => route('audience.games.show', $game),
            ])
            ->all();

        return Inertia::render('Host/GamesIndex', [
            'surveys' => $surveys,
            'teams' => $teams,
            'games' => $games,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'survey_id' => ['required', 'integer', 'exists:surveys,id'],
            'team_ids' => ['required', 'array', 'size:2'],
            'team_ids.*' => ['required', 'integer', 'distinct', 'exists:teams,id'],
        ]);

        $survey = Survey::query()->findOrFail($data['survey_id']);
        $firstTeam = Team::query()->findOrFail($data['team_ids'][0]);
        $secondTeam = Team::query()->findOrFail($data['team_ids'][1]);

        try {
            $game = $this->gameService->create($survey, $firstTeam, $secondTeam);
        } catch (DomainException $exception) {
            throw ValidationException::withMessages(['game' => $exception->getMessage()]);
        }

        return redirect()->route('host.games.show', $game);
    }

    public function show(GameSession $game): Response
    {
        $game->load(['teams', 'questions.answers']);

        return Inertia::render('Host/GameShow', [
            'game' => $this->projection->host($game),
            'audienceUrl' => route('audience.games.show', $game),
            'actionsUrl' => route('host.games.action', $game),
            'indexUrl' => route('host.games.index'),
        ]);
    }

    public function destroy(GameSession $game): RedirectResponse
    {
        $game->delete();

        return redirect()->route('host.games.index')->with('success', 'Game session deleted.');
    }

    public function action(Request $request, GameSession $game): RedirectResponse
    {
        $data = $request->validate([
            'action' => ['required', 'in:start,play,pass,reveal,assign_team,strike,resolve_steal,next_question,undo,set_round,setup_fast_money,submit_fast_money_answers,strike_fast_money_answer,judge_fast_money_answer,continue_fast_money'],
            'version' => ['required', 'integer', 'min:1'],
        ]);

        $version = (int) $data['version'];

        try {
            match ($data['action']) {
                'start' => $this->gameService->start($game, $version),
                'play' => $this->gameService->choosePlayOrPass($game, false, $version),
                'pass' => $this->gameService->choosePlayOrPass($game, true, $version),
                'reveal' => (function () use ($request, $game, $version) {
                    $payload = $request->validate([
                        'answer_id' => ['required', 'integer'],
                    ]);

                    return $this->gameService->revealAnswer(
                        $game,
                        (int) $payload['answer_id'],
                        $version,
                    );
                })(),
                'assign_team' => (function () use ($request, $game, $version) {
                    $payload = $request->validate([
                        'team_id' => ['required', 'integer'],
                    ]);

                    return $this->gameService->assignTeam(
                        $game,
                        (int) $payload['team_id'],
                        $version,
                    );
                })(),
                'strike' => $this->gameService->addStrike($game, $version),
                'resolve_steal' => $this->resolveSteal($request, $game, $version),
                'next_question' => $this->gameService->nextQuestion($game, $version),
                'undo' => $this->gameService->undo($game, $version),
                'set_round' => (function () use ($request, $game, $version) {
                    $payload = $request->validate([
                        'round' => ['required', 'in:main,fast_money'],
                        'team_id' => ['nullable', 'integer'],
                    ]);

                    return $this->gameService->setRound(
                        $game,
                        $payload['round'],
                        $version,
                        isset($payload['team_id']) ? (int) $payload['team_id'] : null,
                    );
                })(),
                'setup_fast_money' => $this->setupFastMoney($request, $game, $version),
                'submit_fast_money_answers' => $this->submitFastMoneyAnswers($request, $game, $version),
                'strike_fast_money_answer' => $this->strikeFastMoneyAnswer($request, $game, $version),
                'judge_fast_money_answer' => $this->judgeFastMoneyAnswer($request, $game, $version),
                'continue_fast_money' => $this->gameService->continueFastMoney($game, $version),
            };
        } catch (DomainException $exception) {
            throw ValidationException::withMessages(['action' => $exception->getMessage()]);
        }

        return redirect()->route('host.games.show', $game);
    }

    private function resolveSteal(Request $request, GameSession $game, int $version): void
    {
        $data = $request->validate([
            'outcome' => ['required', 'in:success,fail'],
            'answer_id' => ['nullable', 'integer', 'required_if:outcome,success'],
        ]);

        $this->gameService->resolveSteal(
            $game,
            $data['outcome'],
            isset($data['answer_id']) ? (int) $data['answer_id'] : null,
            $version,
        );
    }

    private function setupFastMoney(Request $request, GameSession $game, int $version): void
    {
        $data = $request->validate([
            'player_one_name' => ['required', 'string', 'max:100'],
            'player_two_name' => ['required', 'string', 'max:100'],
        ]);

        $this->gameService->setupFastMoney(
            $game,
            $data['player_one_name'],
            $data['player_two_name'],
            $version,
        );
    }

    private function submitFastMoneyAnswers(Request $request, GameSession $game, int $version): void
    {
        $data = $request->validate([
            'answers' => ['required', 'array', 'size:5'],
            'answers.*' => ['required', 'string', 'max:150'],
        ]);

        $this->gameService->submitFastMoneyAnswers(
            $game,
            array_values($data['answers']),
            $version,
        );
    }

    private function strikeFastMoneyAnswer(Request $request, GameSession $game, int $version): void
    {
        $data = $request->validate([
            'question_index' => ['required', 'integer', 'min:0', 'max:4'],
        ]);

        $this->gameService->strikeFastMoneyAnswer(
            $game,
            (int) $data['question_index'],
            $version,
        );
    }

    private function judgeFastMoneyAnswer(Request $request, GameSession $game, int $version): void
    {
        $data = $request->validate([
            'game_answer_id' => ['nullable', 'integer'],
        ]);

        $this->gameService->judgeFastMoneyAnswer(
            $game,
            isset($data['game_answer_id']) ? (int) $data['game_answer_id'] : null,
            $version,
        );
    }
}
