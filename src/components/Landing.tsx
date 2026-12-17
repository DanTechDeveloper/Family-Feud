import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { isRoomCode, normalizeRoomCode } from '#/game/codes'
import { MAX_DISPLAY_NAME_LENGTH } from '#/game/constants'
import { DEMO_ROOM_CODE } from '#/game/demo'
import type { RoomSnapshot } from '#/game/types'
import { createRoomFn, joinRoomFn } from '#/server/functions'
import { Brand } from './Brand'

export function Landing({
  onEntered,
}: {
  onEntered: (room: RoomSnapshot) => void
}) {
  const [hostName, setHostName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [joinName, setJoinName] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [joinError, setJoinError] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: (displayName: string) =>
      createRoomFn({ data: { displayName } }),
  })
  const joinMutation = useMutation({
    mutationFn: (input: { code: string; displayName: string }) =>
      joinRoomFn({ data: input }),
  })

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateError(null)
    if (hostName.trim().length === 0) {
      setCreateError('Add a display name so your room knows who is hosting.')
      return
    }
    createMutation.mutate(hostName, {
      onSuccess: (result) => {
        if (result.ok) {
          onEntered(result.room)
        } else {
          setCreateError(result.message)
        }
      },
      onError: () => {
        setCreateError('Could not reach the room server. Please try again.')
      },
    })
  }

  function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setJoinError(null)
    const code = normalizeRoomCode(joinCode)
    if (!isRoomCode(code)) {
      setJoinError(
        'Enter the 5-character room code. Letters and numbers only (no 0, 1, I or O).',
      )
      return
    }
    if (joinName.trim().length === 0) {
      setJoinError('Add a display name so your team knows who you are.')
      return
    }
    joinMutation.mutate(
      { code, displayName: joinName },
      {
        onSuccess: (result) => {
          if (result.ok) {
            onEntered(result.room)
          } else {
            setJoinError(result.message)
          }
        },
        onError: () => {
          setJoinError('Could not reach the room server. Please try again.')
        },
      },
    )
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8 sm:py-7">
        <Brand />
        <span className="chip hidden sm:inline-flex">
          No accounts · just a code
        </span>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-9 px-5 pb-14 pt-3 sm:px-8 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-14 lg:pt-6">
        <section className="animate-rise">
          <p className="eyebrow">Live party survey game</p>
          <h1 className="mt-4 font-display text-[2.9rem] uppercase leading-[0.96] tracking-[0.01em] text-ink sm:text-6xl xl:text-[4.35rem]">
            <span className="block text-accent drop-shadow-[0_4px_0_rgba(150,92,0,0.6)]">
              Survey
            </span>
            <span className="block">Showdown</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg font-semibold leading-snug text-ink sm:text-xl">
            Two teams. Five answers. Three strikes. One big steal.
          </p>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-ink-muted sm:text-[1.06rem]">
            Turn every phone into a buzzer. Host the room, judge the guesses and
            let the board decide who takes the bank.
          </p>

          <ul className="mt-7 grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <Feature
              marker="01"
              title="Host from one screen"
              text="Share a 5-character code. Players join with a display name."
            />
            <Feature
              marker="02"
              title="Big board energy"
              text="Oversized tiles, live scoring and a steal that can flip a round."
            />
            <Feature
              marker="03"
              title="Built for game night"
              text="3 original rounds, 5 answers each, up to 12 players per room."
            />
          </ul>
        </section>

        <section
          className="surface-card animate-rise-late p-5 sm:p-7"
          aria-label="Start a game"
        >
          <div>
            <p className="eyebrow">For the game show host</p>
            <h2 className="mt-1.5 font-display text-2xl uppercase leading-tight text-ink">
              Host a room
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              You get the share code, team controls and the answer key.
            </p>
            <form className="mt-4 space-y-3" onSubmit={handleCreate} noValidate>
              <div>
                <label htmlFor="host-name" className="field-label">
                  Your display name
                </label>
                <input
                  id="host-name"
                  name="hostName"
                  className="text-field"
                  value={hostName}
                  onChange={(event) => setHostName(event.target.value)}
                  placeholder="e.g. Alex"
                  maxLength={MAX_DISPLAY_NAME_LENGTH}
                  autoComplete="off"
                  autoCapitalize="words"
                  enterKeyHint="go"
                  disabled={createMutation.isPending}
                />
              </div>
              {createError && (
                <p className="error-banner" role="alert">
                  {createError}
                </p>
              )}
              <button
                type="submit"
                className="btn btn-primary w-full"
                disabled={createMutation.isPending}
              >
                {createMutation.isPending
                  ? 'Building the board…'
                  : 'Create a room'}
              </button>
            </form>
          </div>

          <div className="my-6 flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            <span className="text-[0.68rem] font-extrabold uppercase tracking-[0.2em] text-ink-faint">
              or join a room
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <div>
            <p className="eyebrow">Got a code from the host?</p>
            <h2 className="mt-1.5 font-display text-2xl uppercase leading-tight text-ink">
              Join the showdown
            </h2>
            <form className="mt-4 space-y-3" onSubmit={handleJoin} noValidate>
              <div className="grid gap-3 sm:grid-cols-[10.25rem_minmax(0,1fr)] sm:items-end">
                <div>
                  <label htmlFor="join-code" className="field-label">
                    Room code
                  </label>
                  <input
                    id="join-code"
                    name="joinCode"
                    className="text-field text-center font-display text-[1.35rem] uppercase tracking-[0.14em] placeholder:text-ink-faint/60 sm:text-left"
                    value={joinCode}
                    onChange={(event) =>
                      setJoinCode(
                        normalizeRoomCode(event.target.value)
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 5),
                      )
                    }
                    placeholder="ABCDE"
                    maxLength={5}
                    autoComplete="off"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    disabled={joinMutation.isPending}
                  />
                </div>
                <div>
                  <label htmlFor="join-name" className="field-label">
                    Your display name
                  </label>
                  <input
                    id="join-name"
                    name="joinName"
                    className="text-field"
                    value={joinName}
                    onChange={(event) => setJoinName(event.target.value)}
                    placeholder="e.g. Sam"
                    maxLength={MAX_DISPLAY_NAME_LENGTH}
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint="go"
                    disabled={joinMutation.isPending}
                  />
                </div>
              </div>
              {joinError && (
                <p className="error-banner" role="alert">
                  {joinError}
                </p>
              )}
              <button
                type="submit"
                className="btn btn-blue w-full"
                disabled={joinMutation.isPending}
              >
                {joinMutation.isPending
                  ? 'Finding the room…'
                  : 'Join with a code'}
              </button>
            </form>
          </div>

          {import.meta.env.DEV && (
            <p className="mt-5 rounded-2xl border border-dashed border-accent/40 bg-accent/5 px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
              <span className="font-extrabold uppercase tracking-[0.14em] text-accent-soft">
                Dev seed room
              </span>{' '}
              <a
                className="font-extrabold text-accent underline decoration-accent/50 underline-offset-2 hover:text-accent-soft"
                href={`/?room=${DEMO_ROOM_CODE}`}
              >
                {DEMO_ROOM_CODE}
              </a>{' '}
              — 12 seats, 6v6, filled by the local seeder. Pick any seat to
              explore every round from this browser.
            </p>
          )}
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-5 pb-8 text-center text-xs leading-relaxed text-ink-faint sm:px-8 sm:text-left">
        Survey Showdown is an original party game. Not affiliated with any TV
        survey show.
      </footer>
    </div>
  )
}

function Feature({
  marker,
  title,
  text,
}: {
  marker: string
  title: string
  text: string
}) {
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-border/70 bg-surface/45 px-3.5 py-3 backdrop-blur-sm lg:border-transparent lg:bg-transparent lg:p-0">
      <span className="grid h-8 w-8 flex-none place-items-center rounded-xl border border-accent/40 bg-accent/10 font-display text-[0.68rem] text-accent">
        {marker}
      </span>
      <div>
        <p className="text-sm font-extrabold text-ink">{title}</p>
        <p className="mt-0.5 text-sm leading-snug text-ink-muted">{text}</p>
      </div>
    </li>
  )
}
