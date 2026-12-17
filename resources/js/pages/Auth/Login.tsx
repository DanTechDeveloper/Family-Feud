import { Head, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { Brand } from '../../components/Brand'

export default function Login() {
    const { data, setData, post, processing, errors, reset } = useForm({
        email: '',
        password: '',
        remember: false,
    })

    function submit(event: FormEvent) {
        event.preventDefault()
        post('/login', {
            onFinish: () => reset('password'),
        })
    }

    return (
        <div className="flex min-h-dvh flex-col">
            <Head title="Host login" />
            <header className="mx-auto flex w-full max-w-6xl items-center px-5 py-5 sm:px-8">
                <Brand />
            </header>
            <main className="flex flex-1 items-center justify-center px-5 pb-20">
                <section className="surface-card animate-rise w-full max-w-md p-6 sm:p-8">
                    <p className="eyebrow">Private access</p>
                    <h1 className="mt-2 font-display text-3xl uppercase leading-tight text-ink">
                        Operator login
                    </h1>
                    <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                        Sign in to manage teams, questions, surveys, and host
                        game sessions.
                    </p>

                    <form onSubmit={submit} className="mt-6 space-y-4">
                        <div>
                            <label htmlFor="email" className="field-label">
                                Email
                            </label>
                            <input
                                id="email"
                                type="email"
                                autoComplete="username"
                                required
                                className="text-field"
                                value={data.email}
                                onChange={(event) =>
                                    setData('email', event.target.value)
                                }
                            />
                            {errors.email && (
                                <p
                                    className="mt-2 text-sm font-semibold text-danger"
                                    role="alert"
                                >
                                    {errors.email}
                                </p>
                            )}
                        </div>

                        <div>
                            <label htmlFor="password" className="field-label">
                                Password
                            </label>
                            <input
                                id="password"
                                type="password"
                                autoComplete="current-password"
                                required
                                className="text-field"
                                value={data.password}
                                onChange={(event) =>
                                    setData('password', event.target.value)
                                }
                            />
                            {errors.password && (
                                <p
                                    className="mt-2 text-sm font-semibold text-danger"
                                    role="alert"
                                >
                                    {errors.password}
                                </p>
                            )}
                        </div>

                        <label className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
                            <input
                                type="checkbox"
                                className="h-4 w-4 accent-[var(--color-accent)]"
                                checked={data.remember}
                                onChange={(event) =>
                                    setData('remember', event.target.checked)
                                }
                            />
                            Remember this device
                        </label>

                        <button
                            type="submit"
                            className="btn btn-primary w-full"
                            disabled={processing}
                        >
                            {processing ? 'Signing in…' : 'Sign in'}
                        </button>
                    </form>
                </section>
            </main>
        </div>
    )
}
