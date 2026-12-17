import {
  HeadContent,
  Link,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import appCss from '../styles.css?url'

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      {
        title: 'Survey Showdown — Live party survey game',
      },
      {
        name: 'description',
        content:
          'Survey Showdown is an original live party game: two teams, five answers, three strikes and one big steal.',
      },
      { name: 'theme-color', content: '#090826' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
    ],
  }),
  errorComponent: RootError,
  notFoundComponent: RootNotFound,
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 py-12 text-center">
      {children}
    </div>
  )
}

function RootError() {
  return (
    <RootShell>
      <p className="eyebrow">Something short-circuited</p>
      <h1 className="mt-3 font-display text-4xl text-ink sm:text-5xl">
        The board went dark.
      </h1>
      <p className="mt-4 max-w-md text-ink-muted">
        An unexpected error interrupted the show. Reload the page to rejoin your
        room with the same code.
      </p>
      <Link to="/" className="btn-primary mt-7" reloadDocument>
        Back to the start
      </Link>
    </RootShell>
  )
}

function RootNotFound() {
  return (
    <RootShell>
      <p className="eyebrow">Wrong stage</p>
      <h1 className="mt-3 font-display text-4xl text-ink sm:text-5xl">
        No game here.
      </h1>
      <p className="mt-4 max-w-md text-ink-muted">
        That page does not exist. Head back and create or join a room.
      </p>
      <Link to="/" className="btn-primary mt-7">
        Back to Survey Showdown
      </Link>
    </RootShell>
  )
}
