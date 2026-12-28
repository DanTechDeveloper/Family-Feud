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
    public function index(Request $request): Response
    {
        $surveys = Survey::query()
            ->withCount([
                'questions as main_questions_count' => fn ($query) => $query->where('kind', Question::KIND_MAIN),
                'questions as fast_money_questions_count' => fn ($query) => $query->where('kind', Question::KIND_FAST_MONEY),
            ])
            ->orderBy('title')
            ->get();

        $requestedSurveyId = $request->integer('survey');
        $selectedSurvey = $requestedSurveyId > 0
            ? $surveys->firstWhere('id', $requestedSurveyId) ?? $surveys->first()
            : $surveys->first();

        $surveyDetail = null;

        if ($selectedSurvey) {
            $survey = Survey::query()->findOrFail($selectedSurvey->id);
            $mainQuestions = $survey->mainQuestions()->with('answers')->get();
            $fastMoneyQuestions = $survey->fastMoneyQuestions()->with('answers')->get();

            $mapQuestions = fn ($questions): array => $questions->map(fn (Question $question): array => [
                'id' => $question->id,
                'text' => $question->text,
                'kind' => $question->kind,
                'position' => $question->position,
                'answers' => $question->answers->map(fn (Answer $answer): array => [
                    'text' => $answer->text,
                    'points' => $answer->points,
                ])->all(),
            ])->all();

            $surveyDetail = [
                'id' => $survey->id,
                'title' => $survey->title,
                'main_questions' => $mapQuestions($mainQuestions),
                'fast_money_questions' => $mapQuestions($fastMoneyQuestions),
                'main_questions_count' => $mainQuestions->count(),
                'fast_money_questions_count' => $fastMoneyQuestions->count(),
            ];
        }

        return Inertia::render('Admin/QuestionsIndex', [
            'surveys' => $surveys->map(fn (Survey $survey): array => [
                'id' => $survey->id,
                'title' => $survey->title,
                'main_questions_count' => $survey->main_questions_count,
                'fast_money_questions_count' => $survey->fast_money_questions_count,
            ])->all(),
            'survey' => $surveyDetail,
        ]);
    }

    public function create(Request $request): Response
    {
        $surveys = $this->surveys();
        $requestedSurveyId = $request->integer('survey');
        $initialSurveyId = collect($surveys)->contains(fn (array $survey): bool => $survey['id'] === $requestedSurveyId)
            ? $requestedSurveyId
            : null;

        return Inertia::render('Admin/QuestionForm', [
            'question' => null,
            'surveys' => $surveys,
            'initialSurveyId' => $initialSurveyId,
            'initialKind' => $request->query('kind') === Question::KIND_FAST_MONEY
                ? Question::KIND_FAST_MONEY
                : Question::KIND_MAIN,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $kind = $request->validate([
            'kind' => ['sometimes', 'in:'.Question::KIND_MAIN.','.Question::KIND_FAST_MONEY],
        ])['kind'] ?? Question::KIND_MAIN;

        $data = $this->validatedData($request, $kind);

        DB::transaction(function () use ($data, $kind): void {
            if ($kind === Question::KIND_FAST_MONEY) {
                $lockedSurvey = Survey::query()->whereKey($data['survey_id'])->lockForUpdate()->firstOrFail();

                if ($lockedSurvey->fastMoneyQuestions()->count() >= Survey::FAST_MONEY_QUESTION_COUNT) {
                    throw ValidationException::withMessages([
                        'kind' => 'A survey can have at most five Fast Money questions.',
                    ]);
                }
            }

            $position = (int) Question::query()
                ->where('survey_id', $data['survey_id'])
                ->where('kind', $kind)
                ->max('position') + 1;

            $question = Question::create([
                'survey_id' => $data['survey_id'],
                'kind' => $kind,
                'text' => trim($data['text']),
                'position' => $position,
            ]);

            $this->replaceAnswers($question, $data['answers']);
        });

        return redirect()->route('admin.questions.index', ['survey' => $data['survey_id']]);
    }

    public function edit(Question $question): Response
    {
        $question->load('answers');

        return Inertia::render('Admin/QuestionForm', [
            'question' => [
                'id' => $question->id,
                'survey_id' => $question->survey_id,
                'kind' => $question->kind,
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
        $kind = $question->kind;
        $data = $this->validatedData($request, $kind);

        if ($kind === Question::KIND_FAST_MONEY && (int) $data['survey_id'] !== $question->survey_id) {
            throw ValidationException::withMessages([
                'survey_id' => 'Fast Money questions cannot be moved to another survey.',
            ]);
        }

        DB::transaction(function () use ($data, $question, $kind): void {
            if ($kind === Question::KIND_MAIN && $question->survey_id !== $data['survey_id']) {
                $question->position = (int) Question::query()
                    ->where('survey_id', $data['survey_id'])
                    ->where('kind', Question::KIND_MAIN)
                    ->max('position') + 1;
            }

            $question->survey_id = $data['survey_id'];
            $question->text = trim($data['text']);
            $question->save();

            $question->answers()->delete();
            $this->replaceAnswers($question, $data['answers']);
        });

        return redirect()->route('admin.questions.index', ['survey' => $data['survey_id']]);
    }

    public function destroy(Question $question): RedirectResponse
    {
        if ($question->kind === Question::KIND_FAST_MONEY) {
            throw ValidationException::withMessages([
                'question' => 'Fast Money questions cannot be deleted.',
            ]);
        }

        $surveyId = $question->survey_id;
        $question->delete();

        return redirect()->route('admin.questions.index', ['survey' => $surveyId]);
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
    private function validatedData(Request $request, string $kind): array
    {
        $data = $request->validate([
            'survey_id' => ['required', 'integer', 'exists:surveys,id'],
            'text' => ['required', 'string', 'max:255'],
            'answers' => ['required', 'array', 'min:1', 'max:10'],
            'answers.*.text' => ['required', 'string', 'max:150'],
            'answers.*.points' => ['required', 'integer', 'min:0', 'max:100'],
        ]);

        $answers = array_values($data['answers']);

        if ($kind === Question::KIND_MAIN) {
            if (count($answers) !== 6) {
                throw ValidationException::withMessages([
                    'answers' => 'Main Game questions must have exactly six answers.',
                ]);
            }

            $total = array_sum(array_map(fn (array $answer): int => (int) $answer['points'], $answers));
            if ($total !== 100) {
                throw ValidationException::withMessages([
                    'answers' => 'The six answers must total 100 points.',
                ]);
            }
        } elseif (count($answers) !== Survey::FAST_MONEY_ANSWER_COUNT) {
            throw ValidationException::withMessages([
                'answers' => 'Fast Money questions must have exactly five answers.',
            ]);
        }

        $previousPoints = null;
        foreach ($answers as $answer) {
            $points = (int) $answer['points'];

            if ($previousPoints !== null && $points > $previousPoints) {
                throw ValidationException::withMessages([
                    'answers' => 'Order answers from highest points to lowest points.',
                ]);
            }

            $previousPoints = $points;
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
