<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Answer;
use App\Models\Question;
use App\Models\Survey;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class QuestionController extends Controller
{
    public function index(): Response
    {
        $questions = Question::query()
            ->with(['survey:id,title', 'answers'])
            ->orderBy('survey_id')
            ->orderBy('position')
            ->get()
            ->map(fn (Question $question): array => [
                'id' => $question->id,
                'text' => $question->text,
                'position' => $question->position,
                'survey' => [
                    'id' => $question->survey->id,
                    'title' => $question->survey->title,
                ],
                'answers' => $question->answers->map(fn (Answer $answer): array => [
                    'id' => $answer->id,
                    'text' => $answer->text,
                    'points' => $answer->points,
                    'position' => $answer->position,
                ])->all(),
            ])
            ->all();

        return Inertia::render('Admin/QuestionsIndex', [
            'questions' => $questions,
        ]);
    }

    public function create(): Response
    {
        return Inertia::render('Admin/QuestionForm', [
            'question' => null,
            'surveys' => $this->surveys(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validatedData($request);

        DB::transaction(function () use ($data): void {
            $position = (int) Question::query()
                ->where('survey_id', $data['survey_id'])
                ->max('position') + 1;

            $question = Question::create([
                'survey_id' => $data['survey_id'],
                'text' => trim($data['text']),
                'position' => $position,
            ]);

            $this->replaceAnswers($question, $data['answers']);
        });

        return redirect()->route('admin.questions.index');
    }

    public function edit(Question $question): Response
    {
        $question->load('answers');

        return Inertia::render('Admin/QuestionForm', [
            'question' => [
                'id' => $question->id,
                'survey_id' => $question->survey_id,
                'text' => $question->text,
                'position' => $question->position,
                'answers' => $question->answers->map(fn (Answer $answer): array => [
                    'text' => $answer->text,
                    'points' => $answer->points,
                ])->all(),
            ],
            'surveys' => $this->surveys(),
        ]);
    }

    public function update(Request $request, Question $question): RedirectResponse
    {
        $data = $this->validatedData($request);

        DB::transaction(function () use ($data, $question): void {
            if ($question->survey_id !== $data['survey_id']) {
                $question->position = (int) Question::query()
                    ->where('survey_id', $data['survey_id'])
                    ->max('position') + 1;
            }

            $question->survey_id = $data['survey_id'];
            $question->text = trim($data['text']);
            $question->save();

            $question->answers()->delete();
            $this->replaceAnswers($question, $data['answers']);
        });

        return redirect()->route('admin.questions.index');
    }

    public function destroy(Question $question): RedirectResponse
    {
        $question->delete();

        return redirect()->route('admin.questions.index');
    }

    /**
     * @return array<int, array{id: int, title: string}>
     */
    private function surveys(): array
    {
        return Survey::query()
            ->orderBy('title')
            ->get(['id', 'title'])
            ->map(fn (Survey $survey): array => [
                'id' => $survey->id,
                'title' => $survey->title,
            ])
            ->all();
    }

    /**
     * @return array{survey_id: int, text: string, answers: array<int, array{text: string, points: int}>}
     */
    private function validatedData(Request $request): array
    {
        $data = $request->validate([
            'survey_id' => ['required', 'integer', 'exists:surveys,id'],
            'text' => ['required', 'string', 'max:255'],
            'answers' => ['required', 'array', 'size:6'],
            'answers.*.text' => ['required', 'string', 'max:150'],
            'answers.*.points' => ['required', 'integer', 'min:0', 'max:100'],
        ]);

        $answers = array_values($data['answers']);
        $total = array_sum(array_map(fn (array $answer): int => (int) $answer['points'], $answers));

        if ($total !== 100) {
            throw ValidationException::withMessages([
                'answers' => 'The six answers must total 100 points.',
            ]);
        }

        $data['survey_id'] = (int) $data['survey_id'];
        $data['answers'] = array_map(fn (array $answer): array => [
            'text' => trim($answer['text']),
            'points' => (int) $answer['points'],
        ], $answers);

        return $data;
    }

    /**
     * @param  array<int, array{text: string, points: int}>  $answers
     */
    private function replaceAnswers(Question $question, array $answers): void
    {
        foreach ($answers as $index => $answer) {
            $question->answers()->create([
                'text' => $answer['text'],
                'points' => $answer['points'],
                'position' => $index + 1,
            ]);
        }
    }
}
