import { Head, Link, router } from '@inertiajs/react'
import { AppShell } from '../../components/AppShell'

interface QuestionRow {
    id: number
    text: string
    position: number
    survey: { id: number; title: string }
    answers: { id: number; text: string; points: number; position: number }[]
}

export default function QuestionsIndex({
    questions,
}: {
    questions: QuestionRow[]
}) {
    function remove(question: QuestionRow) {
        if (!window.confirm(`Delete "${question.text}"?`)) return
        router.delete(`/admin/questions/${question.id}`, {
            preserveScroll: true,
        })
    }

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
                        Every question has exactly six answers totaling 100
                        points. Live games use a frozen snapshot, so editing
                        here never changes a running session.
                    </p>
                </div>
                <Link
                    href="/admin/questions/create"
                    className="btn btn-primary"
                >
                    New question
                </Link>
            </div>

            {questions.length === 0 ? (
                <section className="surface-card mt-6 p-6 text-center">
                    <p className="text-base font-semibold text-ink-muted">
                        No questions yet. Create a survey and add its first
                        six-answer question.
                    </p>
                    <Link
                        href="/admin/questions/create"
                        className="btn btn-primary mt-4"
                    >
                        Create question
                    </Link>
                </section>
            ) : (
                <div className="mt-6 space-y-4">
                    {questions.map((question) => (
                        <article
                            key={question.id}
                            className="surface-card p-5 sm:p-6"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="eyebrow">
                                        {question.survey.title} · Question{' '}
                                        {question.position}
                                    </p>
                                    <h2 className="mt-1 text-xl font-extrabold leading-snug text-ink">
                                        {question.text}
                                    </h2>
                                </div>
                                <div className="flex flex-none gap-2">
                                    <Link
                                        href={`/admin/questions/${question.id}/edit`}
                                        className="btn btn-secondary min-h-11 px-4 py-2 text-sm"
                                    >
                                        Edit
                                    </Link>
                                    <button
                                        type="button"
                                        className="btn btn-ghost min-h-11 text-danger"
                                        onClick={() => remove(question)}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                            <ol className="mt-4 grid gap-2 sm:grid-cols-2">
                                {question.answers.map((answer) => (
                                    <li
                                        key={answer.id}
                                        className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-canvas/35 px-3 py-2 text-sm"
                                    >
                                        <span className="font-semibold text-ink">
                                            {answer.position}. {answer.text}
                                        </span>
                                        <span className="flex-none font-display text-sm text-accent">
                                            {answer.points} pts
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </article>
                    ))}
                </div>
            )}
        </AppShell>
    )
}
