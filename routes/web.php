<?php

use App\Http\Controllers\Admin\QuestionController;
use App\Http\Controllers\Admin\SurveyController;
use App\Http\Controllers\Admin\TeamController;
use App\Http\Controllers\Audience\GameController as AudienceGameController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\Host\GameController as HostGameController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return auth()->check()
        ? redirect()->route('host.games.index')
        : redirect()->route('login');
});

Route::middleware('guest')->group(function (): void {
    Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
    Route::post('/login', [AuthController::class, 'login'])->name('login.store');
});

Route::post('/logout', [AuthController::class, 'logout'])
    ->middleware('auth')
    ->name('logout');

Route::middleware('auth')->prefix('admin')->name('admin.')->group(function (): void {
    Route::resource('teams', TeamController::class)->only(['index', 'store', 'update', 'destroy']);
    Route::resource('questions', QuestionController::class)->except(['show']);
    Route::resource('surveys', SurveyController::class)->only(['index', 'store', 'edit', 'update', 'destroy']);
    Route::delete('/surveys/{survey}/fast-money', [SurveyController::class, 'destroyFastMoney'])
        ->name('surveys.fast-money.destroy');
    Route::post('/surveys/{survey}/questions/{question}/move', [SurveyController::class, 'moveQuestion'])
        ->name('surveys.questions.move');
});

Route::middleware('auth')->prefix('host')->name('host.')->group(function (): void {
    Route::get('/games', [HostGameController::class, 'index'])->name('games.index');
    Route::post('/games', [HostGameController::class, 'store'])->name('games.store');
    Route::get('/games/{game}', [HostGameController::class, 'show'])->name('games.show');
    Route::post('/games/{game}/actions', [HostGameController::class, 'action'])->name('games.action');
    Route::delete('/games/{game}', [HostGameController::class, 'destroy'])->name('games.destroy');
});

// Public, read-only projector view. There is deliberately no audience mutation route.
Route::get('/audience/games/{game}', [AudienceGameController::class, 'show'])
    ->name('audience.games.show');
