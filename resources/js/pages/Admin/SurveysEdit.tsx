import { Head, Link, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { AppShell } from '../../components/AppShell'

interface SurveyQuestion {
    id: number
    text: string
    position: number
    answers: { text: string; points: number }[]
}

interface SurveyDetail {
    id: number
    title: string
    questions: SurveyQuestion[]
}

export default function SurveysEdit({ survey }: { survey: SurveyDetail }) {
    const { data, setData, put, processing, errors } = useForm({
        title: survey.title,
    })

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

    return (
        <AppShell>
            <Head title={`Edit ${survey.title}`} />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Admin · Survey</p>
                    <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                        {survey.title}
                    </h1>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link href="/admin/surveys" className="btn btn-ghost">
                        Back to surveys
                    </Link>
                    <Link
                        href="/admin/questions/create"
                        className="btn btn-primary"
                    >
                        New question
                    </Link>
                </div>
            </div>

            <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <section className="surface-card p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-display text-xl uppercase text-ink">
                            Questions in order
                        </h2>
                        <span className="chip">
                            {survey.questions.length}{' '}
                            {survey.questions.length === 1
                                ? 'question'
                                : 'questions'}
                        </span>
                    </div>

                    {survey.questions.length === 0 ? (
                        <div className="mt-4 rounded-2xl border border-dashed border-border bg-canvas/35 p-5 text-sm text-ink-muted">
                            This survey has no questions yet.{' '}
                            <Link
                                href="/admin/questions/create"
                                className="font-bold text-accent underline underline-offset-4"
                            >
                                Create one
                            </Link>{' '}
                            and assign it to this survey.
                        </div>
                    ) : (
                        <ol className="mt-4 space-y-3">
                            {survey.questions.map((question, index) => (
                                <li
                                    key={question.id}
                                    className="rounded-2xl border border-border bg-canvas/40 p-4"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="eyebrow">
                                                Question {index + 1}
                                            </p>
                                            <h3 className="mt-1 text-lg font-extrabold leading-snug text-ink">
                                                {question.text}
                                            </h3>
                                        </div>
                                        <div className="flex flex-none flex-wrap gap-1">
                                            <button
                                                type="button"
                                                className="btn btn-secondary min-h-9 px-3 py-1 text-xs"
                                                onClick={() =>
                                                    move(question, 'up')
                                                }
                                                disabled={index === 0}
                                            >
                                                Move up
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-secondary min-h-9 px-3 py-1 text-xs"
                                                onClick={() =>
                                                    move(question, 'down')
                                                }
                                                disabled={
                                                    index ===
                                                    survey.questions.length - 1
                                                }
                                            >
                                                Move down
                                            </button>
                                            <Link
                                                href={`/admin/questions/${question.id}/edit`}
                                                className="btn btn-secondary min-h-9 px-3 py-1 text-xs"
                                            >
                                                Edit
                                            </Link>
                                        </div>
                                    </div>
                                    <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                                        {question.answers
                                            .map(
                                                (answer) =>
                                                    `${answer.text} (${answer.points})`,
                                            )
                                            .join(' · ')}
                                    </p>
                                </li>
                            ))}
                        </ol>
                    )}
                </section>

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
        </AppShell>
    )
}
