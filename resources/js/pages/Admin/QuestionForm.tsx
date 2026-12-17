import { Head, Link, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { AppShell } from '../../components/AppShell'

interface SurveyOption {
    id: number
    title: string
}

interface ExistingQuestion {
    id: number
    survey_id: number
    text: string
    answers: { text: string; points: number }[]
}

interface AnswerDraft {
    text: string
    points: string
}

interface QuestionFormData {
    survey_id: string
    text: string
    answers: AnswerDraft[]
}

function blankAnswers(): AnswerDraft[] {
    return Array.from({ length: 6 }, () => ({ text: '', points: '' }))
}

function initialAnswers(question: ExistingQuestion | null): AnswerDraft[] {
    if (!question || question.answers.length !== 6) {
        return blankAnswers()
    }
    return question.answers.map((answer) => ({
        text: answer.text,
        points: String(answer.points),
    }))
}

export default function QuestionForm({
    question,
    surveys,
}: {
    question: ExistingQuestion | null
    surveys: SurveyOption[]
}) {
    const { data, setData, post, put, processing, errors } =
        useForm<QuestionFormData>({
            survey_id: question
                ? String(question.survey_id)
                : surveys[0]
                  ? String(surveys[0].id)
                  : '',
            text: question?.text ?? '',
            answers: initialAnswers(question),
        })

    const errorFor = (key: string): string | undefined =>
        (errors as Record<string, string | undefined>)[key]

    const totalPoints = data.answers.reduce(
        (total, answer) => total + (Number(answer.points) || 0),
        0,
    )

    function updateAnswer(
        index: number,
        field: keyof AnswerDraft,
        value: string,
    ) {
        setData(
            'answers',
            data.answers.map((answer, answerIndex) =>
                answerIndex === index ? { ...answer, [field]: value } : answer,
            ),
        )
    }

    function submit(event: FormEvent) {
        event.preventDefault()
        if (question) {
            put(`/admin/questions/${question.id}`)
        } else {
            post('/admin/questions')
        }
    }

    if (surveys.length === 0) {
        return (
            <AppShell>
                <Head title="New question" />
                <section className="surface-card mx-auto max-w-xl p-6 text-center sm:p-8">
                    <p className="eyebrow">Question setup</p>
                    <h1 className="mt-2 font-display text-2xl uppercase text-ink">
                        Create a survey first
                    </h1>
                    <p className="mt-2 text-sm text-ink-muted">
                        Every question belongs to a survey.
                    </p>
                    <Link
                        href="/admin/surveys"
                        className="btn btn-primary mt-5"
                    >
                        Go to surveys
                    </Link>
                </section>
            </AppShell>
        )
    }

    return (
        <AppShell>
            <Head title={question ? 'Edit question' : 'New question'} />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Admin</p>
                    <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                        {question ? 'Edit question' : 'New question'}
                    </h1>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                        Enter exactly six answers. Points must add up to 100.
                    </p>
                </div>
                <Link href="/admin/questions" className="btn btn-ghost">
                    Back to questions
                </Link>
            </div>

            <form
                onSubmit={submit}
                className="surface-card mt-6 space-y-5 p-5 sm:p-7"
            >
                <div>
                    <label htmlFor="survey_id" className="field-label">
                        Survey
                    </label>
                    <select
                        id="survey_id"
                        className="text-field"
                        value={data.survey_id}
                        onChange={(event) =>
                            setData('survey_id', event.target.value)
                        }
                    >
                        {surveys.map((survey) => (
                            <option key={survey.id} value={survey.id}>
                                {survey.title}
                            </option>
                        ))}
                    </select>
                    {errorFor('survey_id') && (
                        <p
                            className="mt-2 text-sm font-semibold text-danger"
                            role="alert"
                        >
                            {errorFor('survey_id')}
                        </p>
                    )}
                </div>

                <div>
                    <label htmlFor="text" className="field-label">
                        Question text
                    </label>
                    <textarea
                        id="text"
                        className="text-field min-h-24"
                        value={data.text}
                        onChange={(event) =>
                            setData('text', event.target.value)
                        }
                        required
                        maxLength={255}
                        placeholder="Name something people bring to school."
                    />
                    {errorFor('text') && (
                        <p
                            className="mt-2 text-sm font-semibold text-danger"
                            role="alert"
                        >
                            {errorFor('text')}
                        </p>
                    )}
                </div>

                <fieldset>
                    <legend className="field-label">
                        Six answers · total {totalPoints} / 100 points
                    </legend>
                    <div className="space-y-2">
                        {data.answers.map((answer, index) => (
                            <div
                                key={index}
                                className="grid grid-cols-[2rem_minmax(0,1fr)_6.5rem] items-start gap-2"
                            >
                                <span className="grid h-12 place-items-center font-display text-lg text-ink-faint">
                                    {index + 1}
                                </span>
                                <div>
                                    <label
                                        htmlFor={`answer-text-${index}`}
                                        className="sr-only"
                                    >
                                        Answer {index + 1} text
                                    </label>
                                    <input
                                        id={`answer-text-${index}`}
                                        className="text-field min-h-12 py-2"
                                        value={answer.text}
                                        onChange={(event) =>
                                            updateAnswer(
                                                index,
                                                'text',
                                                event.target.value,
                                            )
                                        }
                                        required
                                        maxLength={150}
                                        placeholder={`Answer ${index + 1}`}
                                    />
                                    {errorFor(`answers.${index}.text`) && (
                                        <p
                                            className="mt-1 text-xs font-semibold text-danger"
                                            role="alert"
                                        >
                                            {errorFor(`answers.${index}.text`)}
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <label
                                        htmlFor={`answer-points-${index}`}
                                        className="sr-only"
                                    >
                                        Answer {index + 1} points
                                    </label>
                                    <input
                                        id={`answer-points-${index}`}
                                        type="number"
                                        min={0}
                                        max={100}
                                        className="text-field min-h-12 py-2"
                                        value={answer.points}
                                        onChange={(event) =>
                                            updateAnswer(
                                                index,
                                                'points',
                                                event.target.value,
                                            )
                                        }
                                        required
                                        placeholder="Pts"
                                    />
                                    {errorFor(`answers.${index}.points`) && (
                                        <p
                                            className="mt-1 text-xs font-semibold text-danger"
                                            role="alert"
                                        >
                                            {errorFor(
                                                `answers.${index}.points`,
                                            )}
                                        </p>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                    {errorFor('answers') && (
                        <p
                            className="mt-3 text-sm font-semibold text-danger"
                            role="alert"
                        >
                            {errorFor('answers')}
                        </p>
                    )}
                </fieldset>

                <div className="flex flex-wrap justify-end gap-3 border-t border-border/70 pt-4">
                    <Link href="/admin/questions" className="btn btn-ghost">
                        Cancel
                    </Link>
                    <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={processing}
                    >
                        {processing
                            ? 'Saving…'
                            : question
                              ? 'Save changes'
                              : 'Create question'}
                    </button>
                </div>
            </form>
        </AppShell>
    )
}
