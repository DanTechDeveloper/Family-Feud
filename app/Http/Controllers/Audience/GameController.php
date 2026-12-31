<?php

namespace App\Http\Controllers\Audience;

use App\Http\Controllers\Controller;
use App\Models\GameSession;
use App\Models\GameSessionTeam;
use App\Support\GameProjection;
use Inertia\Inertia;
use Inertia\Response;

class GameController extends Controller
{
    public function __construct(private readonly GameProjection $projection) {}

    public function show(string $game): Response
    {
        $games = GameSession::query()
            ->with('teams')
            ->latest()
            ->get()
            ->map(fn (GameSession $session): array => [
                'id' => $session->id,
                'title' => $session->survey_title,
                'status' => $session->status,
                'phase' => $session->phase,
                'teams' => $session->teams->map(fn (GameSessionTeam $team): array => [
                    'id' => $team->id,
                    'name' => $team->name,
                    'score' => $team->score,
                ])->all(),
                'started_at' => $session->started_at?->toIso8601String(),
                'audience_url' => route('audience.games.show', $session),
            ])
            ->all();

        $session = GameSession::query()->find($game);

        if (! $session) {
            return Inertia::render('Audience/GameShow', [
                'game' => null,
                'games' => $games,
            ]);
        }

        $session->load(['teams', 'questions.answers']);

        return Inertia::render('Audience/GameShow', [
            'game' => $this->projection->audience($session),
            'games' => $games,
        ]);
    }
}
