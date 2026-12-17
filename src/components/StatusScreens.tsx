import { Brand } from './Brand'

export function LoadingScreen({ label }: { label: string }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center px-5 py-5 sm:px-8">
        <Brand />
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 pb-20 text-center">
        <span
          className="h-10 w-10 animate-spin rounded-full border-4 border-border border-t-accent"
          aria-hidden="true"
        />
        <p className="text-base font-semibold text-ink-muted" role="status">
          {label}
        </p>
      </main>
    </div>
  )
}

export function NoticeScreen({
  eyebrow = 'Room check',
  title,
  message,
  onHome,
  onRetry,
}: {
  eyebrow?: string
  title: string
  message: string
  onHome: () => void
  onRetry?: () => void
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center px-5 py-5 sm:px-8">
        <Brand />
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pb-20">
        <section className="surface-card animate-rise w-full max-w-lg p-6 text-center sm:p-8">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-3 font-display text-3xl uppercase leading-tight text-ink sm:text-4xl">
            {title}
          </h1>
          <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-ink-muted">
            {message}
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            {onRetry && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onRetry}
              >
                Try again
              </button>
            )}
            <button
              type="button"
              className={`btn ${onRetry ? 'btn-secondary' : 'btn-primary'}`}
              onClick={onHome}
            >
              Back to home
            </button>
          </div>
        </section>
      </main>
    </div>
  )
}
