<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Question;
use App\Models\Survey;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class SurveyController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Admin/SurveysIndex', [
            'surveys' => Survey::query()
                ->withCount([
                    'questions as main_questions_count' => fn ($query) => $query->where('kind', Question::KIND_MAIN),
                    'questions as fast_money_questions_count' => fn ($query) => $query->where('kind', Question::KIND_FAST_MONEY),
                ])
                ->orderBy('title')
                ->get()
                ->map(fn (Survey $survey): array => [
                    'id' => $survey->id,
                    'title' => $survey->title,
                    'main_questions_count' => $survey->main_questions_count,
                    'fast_money_questions_count' => $survey->fast_money_questions_count,
                ])
                ->all(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:150'],
        ]);

        Survey::create([
            'title' => trim($data['title']),
        ]);

        return redirect()->route('admin.surveys.index');
    }

    public function edit(Survey $survey): RedirectResponse
    {
        return redirect()->route('admin.questions.index', ['survey' => $survey->id]);
    }

    public function update(Request $request, Survey $survey): RedirectResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:150'],
        ]);

        $survey->update([
            'title' => trim($data['title']),
        ]);

        return redirect()->route('admin.questions.index', ['survey' => $survey->id]);
    }

    public function destroy(Survey $survey): RedirectResponse
    {
        // Live game sessions keep their snapshot; deleting a survey only removes the template.
        $survey->delete();

        return redirect()->route('admin.surveys.index');
    }

    public function destroyFastMoney(Survey $survey): RedirectResponse
    {
        Question::query()
            ->where('survey_id', $survey->id)
            ->where('kind', Question::KIND_FAST_MONEY)
            ->delete();

        return redirect()->route('admin.questions.index', ['survey' => $survey->id]);
    }

    public function moveQuestion(Request $request, Survey $survey, Question $question): RedirectResponse
    {
        if ($question->survey_id !== $survey->id) {
            abort(404);
        }

        $data = $request->validate([
            'direction' => ['required', 'in:up,down'],
        ]);

        if ($question->kind === Question::KIND_FAST_MONEY) {
            throw ValidationException::withMessages([
                'direction' => 'Fast Money questions have a fixed order.',
            ]);
        }

        DB::transaction(function () use ($survey, $question, $data): void {
            $questions = $survey->mainQuestions()->get()->values();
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

        return redirect()->route('admin.questions.index', ['survey' => $survey->id]);
    }
}
