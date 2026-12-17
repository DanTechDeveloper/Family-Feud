import { Head, Link, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { AppShell } from '../../components/AppShell'

interface SurveyRow {
    id: number
    title: string
    questions_count: number
}

export default function SurveysIndex({ surveys }: { surveys: SurveyRow[] }) {
    const { data, setData, post, processing, errors, reset } = useForm({
        title: '',
    })

    function submit(event: FormEvent) {
        event.preventDefault()
        post('/admin/surveys', {
            preserveScroll: true,
            onSuccess: () => reset(),
        })
    }

    function remove(survey: SurveyRow) {
        if (
            !window.confirm(
                `Delete "${survey.title}" and its questions? Existing game sessions keep their snapshot.`,
            )
        ) {
            return
        }
        router.delete(`/admin/surveys/${survey.id}`, { preserveScroll: true })
    }

    return (
        <AppShell>
            <Head title="Surveys" />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Admin</p>
                    <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                        Surveys
                    </h1>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                        Group six-answer questions into surveys, then pick a
                        survey when creating a host game session.
                    </p>
                </div>
            </div>

            <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <section className="surface-card p-5 sm:p-6">
                    <h2 className="font-display text-xl uppercase text-ink">
                        Survey list
                    </h2>
                    {surveys.length === 0 ? (
                        <p className="mt-4 text-sm text-ink-muted">
                            No surveys yet. Create one to start adding
                            questions.
                        </p>
                    ) : (
                        <ul className="mt-4 space-y-3">
                            {surveys.map((survey) => (
                                <li
                                    key={survey.id}
                                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-canvas/40 p-4"
                                >
                                    <div>
                                        <p className="text-base font-extrabold text-ink">
                                            {survey.title}
                                        </p>
                                        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">
                                            {survey.questions_count}{' '}
                                            {survey.questions_count === 1
                                                ? 'question'
                                                : 'questions'}
                                        </p>
                                    </div>
                                    <div className="flex gap-2">
                                        <Link
                                            href={`/admin/surveys/${survey.id}/edit`}
                                            className="btn btn-secondary min-h-11 px-4 py-2 text-sm"
                                        >
                                            Open
                                        </Link>
                                        <button
                                            type="button"
                                            className="btn btn-ghost min-h-11 text-danger"
                                            onClick={() => remove(survey)}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="surface-card h-fit p-5 sm:p-6">
                    <p className="eyebrow">New survey</p>
                    <h2 className="mt-1 font-display text-xl uppercase text-ink">
                        Create a survey
                    </h2>
                    <form onSubmit={submit} className="mt-4 space-y-3">
                        <div>
                            <label
                                htmlFor="survey-title"
                                className="field-label"
                            >
                                Survey title
                            </label>
                            <input
                                id="survey-title"
                                className="text-field"
                                value={data.title}
                                onChange={(event) =>
                                    setData('title', event.target.value)
                                }
                                required
                                maxLength={150}
                                placeholder="e.g. School Survey"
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
                            {processing ? 'Creating…' : 'Create survey'}
                        </button>
                    </form>
                </section>
            </div>
        </AppShell>
    )
}
