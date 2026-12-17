<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Team;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class TeamController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Admin/TeamsIndex', [
            'teams' => Team::query()
                ->with('members')
                ->orderBy('name')
                ->get()
                ->map(fn (Team $team): array => [
                    'id' => $team->id,
                    'name' => $team->name,
                    'members' => $team->members->pluck('name')->all(),
                ])
                ->all(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100', 'unique:teams,name'],
            'members' => ['required', 'array', 'min:1'],
            'members.*' => ['required', 'string', 'max:100'],
        ]);

        DB::transaction(function () use ($data): void {
            $team = Team::create(['name' => trim($data['name'])]);
            $this->replaceMembers($team, $data['members']);
        });

        return redirect()->route('admin.teams.index');
    }

    public function update(Request $request, Team $team): RedirectResponse
    {
        $data = $request->validate([
            'name' => [
                'required',
                'string',
                'max:100',
                Rule::unique('teams', 'name')->ignore($team->id),
            ],
            'members' => ['required', 'array', 'min:1'],
            'members.*' => ['required', 'string', 'max:100'],
        ]);

        DB::transaction(function () use ($team, $data): void {
            $team->update(['name' => trim($data['name'])]);
            $this->replaceMembers($team, $data['members']);
        });

        return redirect()->route('admin.teams.index');
    }

    public function destroy(Team $team): RedirectResponse
    {
        // Deleting a team also removes the game sessions that used it.
        DB::transaction(fn () => $team->delete());

        return redirect()->route('admin.teams.index');
    }

    /**
     * @param  array<int, string>  $members
     */
    private function replaceMembers(Team $team, array $members): void
    {
        $team->members()->delete();

        foreach (array_values($members) as $index => $name) {
            $team->members()->create([
                'name' => trim($name),
                'position' => $index + 1,
            ]);
        }
    }
}
