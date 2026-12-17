import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { MAX_DISPLAY_NAME_LENGTH } from '#/game/constants'
import type { RoomSnapshot } from '#/game/types'
import { joinRoomFn } from '#/server/functions'
import { Brand } from './Brand'

export function JoinGate({
  code,
  onJoined,
  onHome,
}: {
  code: string
  onJoined: (room: RoomSnapshot) => void
  onHome: () => void
}) {
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: (name: string) =>
      joinRoomFn({ data: { code, displayName: name } }),
  })

  function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (displayName.trim().length === 0) {
      setError('Add a display name so your team knows who you are.')
      return
    }
    mutation.mutate(displayName, {
      onSuccess: (result) => {
        if (result.ok) {
          onJoined(result.room)
        } else {
          setError(result.message)
        }
      },
      onError: () => {
        setError('Could not reach the room server. Please try again.')
      },
    })
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8 sm:py-7">
        <Brand />
        <button type="button" className="btn-ghost" onClick={onHome}>
          Back home
        </button>
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-2 sm:items-center sm:pt-0">
        <section className="surface-card animate-rise w-full max-w-lg p-5 sm:p-8">
          <p className="eyebrow">You&apos;re invited</p>
          <h1 className="mt-2 font-display text-3xl uppercase leading-tight text-ink sm:text-4xl">
            Join the showdown
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
            Pick a display name to enter the lobby. You&apos;ll be placed on a
            team automatically, and the host can shuffle players before tip-off.
          </p>

          <div
            className="code-tile-row mt-5"
            role="group"
            aria-label={`Room code ${code}`}
          >
            {[...code].map((character, index) => (
              <span
                key={`${character}-${index}`}
                className="code-tile"
                aria-hidden="true"
              >
                {character}
              </span>
            ))}
          </div>

          <form className="mt-6 space-y-4" onSubmit={handleJoin} noValidate>
            <div>
              <label htmlFor="gate-name" className="field-label">
                Your display name
              </label>
              <input
                id="gate-name"
                name="displayName"
                className="text-field"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="e.g. Sam"
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                autoComplete="off"
                autoCapitalize="words"
                enterKeyHint="go"
                disabled={mutation.isPending}
              />
            </div>
            {error && (
              <p className="error-banner" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="btn btn-primary w-full"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? 'Taking your seat…' : `Join room ${code}`}
            </button>
          </form>
          <p className="mt-4 text-center text-xs leading-relaxed text-ink-faint">
            No account needed. This browser keeps your seat for this room.
          </p>
        </section>
      </main>
    </div>
  )
}
