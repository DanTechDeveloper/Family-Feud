import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { DEMO_ROOM_CODE } from '#/game/demo'
import type { DemoSeat, DemoSeatsResult, DemoTeam } from '#/game/demo'
import { initials, teamPillClass } from '#/lib/room-client'
import { demoActAsFn, demoResetRoomFn, demoSeatsFn } from '#/server/functions'
import { Brand } from './Brand'

export function SeedRoomEntry({
  code,
  onHome,
}: {
  code: string
  onHome: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const seatsQuery = useQuery<DemoSeatsResult>({
    queryKey: ['demo-seats', code],
    queryFn: () => demoSeatsFn({ data: { code } }),
  })
  const actAsMutation = useMutation({
    mutationFn: (playerId: string) => demoActAsFn({ data: { code, playerId } }),
  })
  const resetMutation = useMutation({
    mutationFn: () => demoResetRoomFn({ data: {} }),
  })
  const pending = actAsMutation.isPending || resetMutation.isPending

  function playAs(playerId: string) {
    setError(null)
    actAsMutation.mutate(playerId, {
      onSuccess: (result) => {
        if (result.ok) {
          window.location.assign(`/?room=${code}`)
        } else {
          setError(result.message)
        }
      },
      onError: () => {
        setError('Could not take that demo seat. Please try again.')
      },
    })
  }

  function createDemoRoom() {
    setError(null)
    resetMutation.mutate(undefined, {
      onSuccess: (result) => {
        if (result.ok) {
          void seatsQuery.refetch()
        } else {
          setError(result.message)
        }
      },
      onError: () => {
        setError('Could not create the seeded demo room. Please try again.')
      },
    })
  }

  const data = seatsQuery.data
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8 sm:py-7">
        <Brand />
        <button type="button" className="btn-ghost" onClick={onHome}>
          Back home
        </button>
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-2 sm:items-center sm:pt-0">
        <section className="surface-card animate-rise w-full max-w-2xl p-5 sm:p-8">
          <p className="eyebrow">Dev seed room · localhost only</p>
          <h1 className="mt-2 font-display text-3xl uppercase leading-tight text-ink sm:text-4xl">
            Pick a demo seat
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
            Room {code} was filled by the local seeder. Choose any seat to enter
            the game as that player, then switch seats from the dev bar during
            play.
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

          {error && (
            <p className="error-banner mt-5" role="alert">
              {error}
            </p>
          )}

          {seatsQuery.isPending ? (
            <p
              className="mt-6 text-sm font-semibold text-ink-muted"
              role="status"
            >
              Loading seeded seats…
            </p>
          ) : seatsQuery.isError ? (
            <div className="mt-6">
              <p className="error-banner" role="alert">
                Could not load the seeded seats from the dev server.
              </p>
              <button
                type="button"
                className="btn btn-secondary mt-3 w-full"
                onClick={() => {
                  void seatsQuery.refetch()
                }}
              >
                Try again
              </button>
            </div>
          ) : data?.status === 'ok' ? (
            <SeatPicker
              teams={data.teams}
              seats={data.seats}
              pending={pending}
              pendingSeatId={
                actAsMutation.isPending ? actAsMutation.variables : undefined
              }
              onPick={playAs}
            />
          ) : data?.status === 'missing' ? (
            <div className="mt-6 rounded-2xl border border-dashed border-accent/40 bg-accent/5 p-4">
              <p className="text-sm font-bold text-ink">
                Room {DEMO_ROOM_CODE} is not in the local database right now.
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Recreate the 12-seat seeded lobby to continue exploring.
              </p>
              <button
                type="button"
                className="btn btn-primary mt-3 w-full"
                onClick={createDemoRoom}
                disabled={pending}
              >
                {resetMutation.isPending
                  ? 'Seeding the room…'
                  : 'Create seeded demo room'}
              </button>
            </div>
          ) : data ? (
            <p className="error-banner mt-6" role="alert">
              {data.message}
            </p>
          ) : (
            <p className="error-banner mt-6" role="alert">
              Demo tools are not available for this room.
            </p>
          )}

          <p className="mt-5 text-center text-xs leading-relaxed text-ink-faint">
            Dev-only tools. They work only on localhost and only for room{' '}
            {DEMO_ROOM_CODE}.
          </p>
        </section>
      </main>
    </div>
  )
}

function SeatPicker({
  teams,
  seats,
  pending,
  pendingSeatId,
  onPick,
}: {
  teams: DemoTeam[]
  seats: DemoSeat[]
  pending: boolean
  pendingSeatId: string | undefined
  onPick: (playerId: string) => void
}) {
  const groups = [
    ...teams.map((team) => ({
      key: team.id,
      name: team.name,
      pillClass: teamPillClass(teams, team.id),
      seats: seats.filter((seat) => seat.teamId === team.id),
    })),
    {
      key: 'spectators',
      name: 'Spectators',
      pillClass: 'team-pill team-pill-none',
      seats: seats.filter((seat) => seat.teamId === null),
    },
  ].filter((group) => group.seats.length > 0)

  return (
    <div className="mt-5 space-y-4">
      {groups.map((group) => (
        <section key={group.key} aria-label={`${group.name} seats`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={group.pillClass}>{group.name}</span>
            <span className="text-xs font-semibold text-ink-faint">
              {group.seats.length} {group.seats.length === 1 ? 'seat' : 'seats'}
            </span>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {group.seats.map((seat) => (
              <button
                key={seat.id}
                type="button"
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-canvas/45 px-3 py-2.5 text-left transition hover:border-board-glow disabled:cursor-not-allowed disabled:opacity-60"
                aria-label={`Play as ${seat.displayName}`}
                disabled={pending}
                onClick={() => onPick(seat.id)}
              >
                <span className="avatar" aria-hidden="true">
                  {initials(seat.displayName)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-extrabold text-ink">
                    <span className="truncate">{seat.displayName}</span>
                    {seat.isHost && (
                      <span className="rounded-md border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[0.58rem] font-extrabold uppercase tracking-[0.12em] text-accent-soft">
                        Host
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-faint">
                    Tap to play as this seat
                  </span>
                </span>
                <span className="flex-none text-xs font-extrabold uppercase tracking-[0.12em] text-accent">
                  {pendingSeatId === seat.id ? 'Joining…' : 'Play as'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
