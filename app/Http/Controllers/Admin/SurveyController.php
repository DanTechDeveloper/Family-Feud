<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Answer;
use App\Models\Question;
use App\Models\Survey;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class SurveyController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Admin/SurveysIndex', [
            'surveys' => Survey::query()
                ->withCount('questions')
                ->orderBy('title')
                ->get()
                ->map(fn (Survey $survey): array => [
                    'id' => $survey->id,
                    'title' => $survey->title,
                    'questions_count' => $survey->questions_count,
                ])
                ->all(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:150'],
        ]);

        Survey::create(['title' => trim($data['title'])]);

        return redirect()->route('admin.surveys.index');
    }

    public function edit(Survey $survey): Response
    {
        $survey->load('questions.answers');

        return Inertia::render('Admin/SurveysEdit', [
            'survey' => [
                'id' => $survey->id,
                'title' => $survey->title,
                'questions' => $survey->questions->map(fn (Question $question): array => [
                    'id' => $question->id,
                    'text' => $question->text,
                    'position' => $question->position,
                    'answers' => $question->answers->map(fn (Answer $answer): array => [
                        'text' => $answer->text,
                        'points' => $answer->points,
                    ])->all(),
                ])->all(),
            ],
        ]);
    }

    public function update(Request $request, Survey $survey): RedirectResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:150'],
        ]);

        $survey->update(['title' => trim($data['title'])]);

        return redirect()->route('admin.surveys.edit', $survey);
    }

    public function destroy(Survey $survey): RedirectResponse
    {
        // Live game sessions keep their snapshot; deleting a survey only removes the template.
        $survey->delete();

        return redirect()->route('admin.surveys.index');
    }

    public function moveQuestion(Request $request, Survey $survey, Question $question): RedirectResponse
    {
        if ($question->survey_id !== $survey->id) {
            abort(404);
        }

        $data = $request->validate([
            'direction' => ['required', 'in:up,down'],
        ]);

        DB::transaction(function () use ($survey, $question, $data): void {
            $questions = $survey->questions()->get()->values();
            $index = $questions->search(fn (Question $item): bool => $item->id === $question->id);

            if ($index === false) {
                return;
            }

            $targetIndex = $data['direction'] === 'up' ? $index - 1 : $index + 1;

            if (! $questions->has($targetIndex)) {
                return;
            }

            $reordered = $questions->all();
            [$reordered[$index], $reordered[$targetIndex]] = [$reordered[$targetIndex], $reordered[$index]];

            foreach ($reordered as $position => $item) {
                $item->position = $position + 1;
                $item->save();
            }
        });

        return redirect()->route('admin.surveys.edit', $survey);
    }
}
