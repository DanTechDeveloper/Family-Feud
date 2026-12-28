import { Head, Link, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { AppShell } from '../../components/AppShell'

interface SurveySummary {
    id: number
    title: string
    main_questions_count: number
    fast_money_questions_count: number
}

interface SurveyQuestion {
    id: number
    kind: 'main' | 'fast_money'
    text: string
    position: number
    answers: { text: string; points: number }[]
}

interface SurveyDetail {
    id: number
    title: string
    main_questions: SurveyQuestion[]
    fast_money_questions: SurveyQuestion[]
    main_questions_count: number
    fast_money_questions_count: number
}

export default function QuestionsIndex({
    surveys,
    survey,
}: {
    surveys: SurveySummary[]
    survey: SurveyDetail | null
}) {
    return (
        <AppShell>
            <Head title="Questions" />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Admin</p>
                    <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                        Questions
                    </h1>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                        Pick a survey to manage its title, Main Game questions,
                        and optional 5-question Fast Money segment. Editing here
                        never changes a running game snapshot.
                    </p>
                </div>
                <Link href="/admin/surveys" className="btn btn-ghost">
                    Manage surveys
                </Link>
            </div>

            {surveys.length === 0 ? (
                <section className="surface-card mt-6 p-6 text-center">
                    <p className="text-base font-semibold text-ink-muted">
                        No surveys yet. Create a survey first to start adding
                        questions.
                    </p>
                    <Link
                        href="/admin/surveys"
                        className="btn btn-primary mt-4"
                    >
                        Go to surveys
                    </Link>
                </section>
            ) : (
                <>
                    <section className="surface-card mt-6 p-4 sm:p-5">
                        <p className="eyebrow">Survey</p>
                        <nav
                            aria-label="Choose survey"
                            className="mt-2 flex flex-wrap gap-2"
                        >
                            {surveys.map((item) => {
                                const isSelected = item.id === survey?.id

                                return (
                                    <Link
                                        key={item.id}
                                        href={`/admin/questions?survey=${item.id}`}
                                        aria-current={
                                            isSelected ? 'page' : undefined
                                        }
                                        className={
                                            isSelected
                                                ? 'btn btn-primary min-h-10 px-3 py-1 text-sm'
                                                : 'btn btn-secondary min-h-10 px-3 py-1 text-sm'
                                        }
                                    >
                                        {item.title}
                                    </Link>
                                )
                            })}
                        </nav>
                    </section>

                    {survey && <SurveyHub key={survey.id} survey={survey} />}
                </>
            )}
        </AppShell>
    )
}

function SurveyHub({ survey }: { survey: SurveyDetail }) {
    const { data, setData, put, processing, errors } = useForm({
        title: survey.title,
    })
    const fastMoneyCount = survey.fast_money_questions.length

    function saveTitle(event: FormEvent) {
        event.preventDefault()
        put(`/admin/surveys/${survey.id}`, { preserveScroll: true })
    }

    function move(question: SurveyQuestion, direction: 'up' | 'down') {
        router.post(
            `/admin/surveys/${survey.id}/questions/${question.id}/move`,
            { direction },
            { preserveScroll: true },
        )
    }

    function removeQuestion(question: SurveyQuestion) {
        if (
            !window.confirm(
                `Delete "${question.text}"? Live game sessions keep their snapshot.`,
            )
        ) {
            return
        }
        router.delete(`/admin/questions/${question.id}`, {
            preserveScroll: true,
        })
    }

    function removeFastMoney() {
        if (
            !window.confirm(
                'Remove all Fast Money questions from this survey? Existing game sessions keep their snapshot.',
            )
        ) {
            return
        }
        router.delete(`/admin/surveys/${survey.id}/fast-money`, {
            preserveScroll: true,
        })
    }

    function removeSurvey() {
        if (
            !window.confirm(
                `Delete "${survey.title}" and its questions? Existing game sessions keep their snapshot.`,
            )
        ) {
            return
        }
        router.delete(`/admin/surveys/${survey.id}`)
    }

    function renderQuestion(
        question: SurveyQuestion,
        index: number,
        isFastMoney: boolean,
    ) {
        const total = isFastMoney
            ? survey.fast_money_questions.length
            : survey.main_questions.length

        return (
            <li
                key={question.id}
                className="rounded-2xl border border-border bg-canvas/40 p-4"
            >
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="eyebrow">
                            {isFastMoney ? 'Fast Money' : 'Question'}{' '}
                            {index + 1}
                        </p>
                        <h3 className="mt-1 text-lg font-extrabold leading-snug text-ink">
                            {question.text}
                        </h3>
                    </div>
                    <div className="flex flex-none flex-wrap gap-1">
                        {!isFastMoney && (
                            <>
                                <button
                                    type="button"
                                    className="btn btn-secondary min-h-9 px-3 py-1 text-xs"
                                    onClick={() => move(question, 'up')}
                                    disabled={index === 0}
                                >
                                    Move up
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-secondary min-h-9 px-3 py-1 text-xs"
                                    onClick={() => move(question, 'down')}
                                    disabled={index === total - 1}
                                >
                                    Move down
                                </button>
                            </>
                        )}
                        <Link
                            href={`/admin/questions/${question.id}/edit`}
                            className="btn btn-secondary min-h-9 px-3 py-1 text-xs"
                        >
                            Edit
                        </Link>
                        {!isFastMoney && (
                            <button
                                type="button"
                                className="btn btn-ghost min-h-9 px-3 py-1 text-xs text-danger"
                                onClick={() => removeQuestion(question)}
                            >
                                Delete
                            </button>
                        )}
                    </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                    {question.answers.length === 0
                        ? isFastMoney
                            ? 'No answers yet. Edit to add the five answers.'
                            : 'No answers yet.'
                        : question.answers
                              .map(
                                  (answer) =>
                                      `${answer.text} (${answer.points})`,
                              )
                              .join(' · ')}
                </p>
            </li>
        )
    }

    return (
        <>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Survey hub</p>
                    <h2 className="mt-1 font-display text-2xl uppercase text-ink">
                        {survey.title}
                    </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link href="/admin/surveys" className="btn btn-ghost">
                        Back to surveys
                    </Link>
                    <Link
                        href={`/admin/questions/create?survey=${survey.id}`}
                        className="btn btn-primary"
                    >
                        New question
                    </Link>
                </div>
            </div>

            <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="space-y-5">
                    <section className="surface-card p-5 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h2 className="font-display text-xl uppercase text-ink">
                                Main Game questions
                            </h2>
                            <span className="chip">
                                {survey.main_questions.length}{' '}
                                {survey.main_questions.length === 1
                                    ? 'question'
                                    : 'questions'}
                            </span>
                        </div>

                        {survey.main_questions.length === 0 ? (
                            <div className="mt-4 rounded-2xl border border-dashed border-border bg-canvas/35 p-5 text-sm text-ink-muted">
                                This survey has no Main Game questions yet.{' '}
                                <Link
                                    href={`/admin/questions/create?survey=${survey.id}`}
                                    className="font-bold text-accent underline underline-offset-4"
                                >
                                    Create one
                                </Link>{' '}
                                for this survey.
                            </div>
                        ) : (
                            <ol className="mt-4 space-y-3">
                                {survey.main_questions.map((question, index) =>
                                    renderQuestion(question, index, false),
                                )}
                            </ol>
                        )}
                    </section>

                    <section className="surface-card p-5 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="font-display text-xl uppercase text-ink">
                                    Fast Money questions
                                </h2>
                                <p className="mt-1 text-sm text-ink-muted">
                                    Optional segment. Exactly 5 questions, each
                                    with exactly 5 answers.
                                </p>
                            </div>
                            <span className="chip">{fastMoneyCount} / 5</span>
                        </div>

                        {fastMoneyCount === 0 ? (
                            <div className="mt-4 rounded-2xl border border-dashed border-border bg-canvas/35 p-5 text-sm text-ink-muted">
                                <p>
                                    No Fast Money questions yet. Create five
                                    Fast Money questions to enable the switch
                                    after the final Main Game question.
                                </p>
                                <Link
                                    href={`/admin/questions/create?survey=${survey.id}&kind=fast_money`}
                                    className="btn btn-primary mt-4"
                                >
                                    Create Fast Money question
                                </Link>
                            </div>
                        ) : (
                            <>
                                {fastMoneyCount !== 5 && (
                                    <p
                                        className={`mt-4 rounded-2xl border p-4 text-sm font-semibold ${
                                            fastMoneyCount < 5
                                                ? 'border-border bg-canvas/35 text-ink-muted'
                                                : 'border-danger/40 bg-danger/10 text-danger'
                                        }`}
                                        role="alert"
                                    >
                                        This survey has {fastMoneyCount} of 5
                                        Fast Money questions.{' '}
                                        {fastMoneyCount < 5
                                            ? 'Add the remaining questions to make the segment available in games.'
                                            : 'A valid segment needs exactly 5. Remove the segment to reset it.'}
                                    </p>
                                )}
                                <ol className="mt-4 space-y-3">
                                    {survey.fast_money_questions.map(
                                        (question, index) =>
                                            renderQuestion(
                                                question,
                                                index,
                                                true,
                                            ),
                                    )}
                                </ol>
                                <div className="mt-4 flex flex-wrap gap-3">
                                    {fastMoneyCount < 5 && (
                                        <Link
                                            href={`/admin/questions/create?survey=${survey.id}&kind=fast_money`}
                                            className="btn btn-primary"
                                        >
                                            Add Fast Money question
                                        </Link>
                                    )}
                                    <button
                                        type="button"
                                        className="btn btn-ghost text-danger"
                                        onClick={removeFastMoney}
                                    >
                                        Remove Fast Money segment
                                    </button>
                                </div>
                            </>
                        )}
                    </section>
                </div>

                <div className="space-y-5">
                    <section className="surface-card p-5 sm:p-6">
                        <p className="eyebrow">Survey details</p>
                        <form onSubmit={saveTitle} className="mt-3 space-y-3">
                            <div>
                                <label
                                    htmlFor="edit-survey-title"
                                    className="field-label"
                                >
                                    Survey title
                                </label>
                                <input
                                    id="edit-survey-title"
                                    className="text-field"
                                    value={data.title}
                                    onChange={(event) =>
                                        setData('title', event.target.value)
                                    }
                                    required
                                    maxLength={150}
                                />
                                {errors.title && (
                                    <p
                                        className="mt-2 text-sm font-semibold text-danger"
                                        role="alert"
                                    >
                                        {errors.title}
                                    </p>
                                )}
                            </div>
                            <button
                                type="submit"
                                className="btn btn-primary w-full"
                                disabled={processing}
                            >
                                {processing ? 'Saving…' : 'Save title'}
                            </button>
                        </form>
                    </section>

                    <section className="surface-card p-5 sm:p-6">
                        <p className="eyebrow">Danger zone</p>
                        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                            Deleting this survey removes its question templates.
                            Running game sessions keep their frozen snapshot.
                        </p>
                        <button
                            type="button"
                            className="btn btn-danger mt-4 w-full"
                            onClick={removeSurvey}
                        >
                            Delete survey
                        </button>
                    </section>
                </div>
            </div>
        </>
    )
}
