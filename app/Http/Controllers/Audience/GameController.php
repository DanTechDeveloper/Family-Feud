<?php

namespace App\Http\Controllers\Audience;

use App\Http\Controllers\Controller;
use App\Models\GameSession;
use App\Support\GameProjection;
use Inertia\Inertia;
use Inertia\Response;

class GameController extends Controller
{
    public function __construct(private readonly GameProjection $projection) {}

    public function show(string $game): Response
    {
        $session = GameSession::query()->find($game);

        if (! $session) {
            return Inertia::render('Audience/GameShow', [
                'game' => null,
            ]);
        }

        $session->load(['teams', 'questions.answers']);

        return Inertia::render('Audience/GameShow', [
            'game' => $this->projection->audience($session),
        ]);
    }
}
