import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { DEMO_ROOM_CODE } from '#/game/demo'
import type { RoomSnapshot } from '#/game/types'
import { teamName, teamPillClass } from '#/lib/room-client'
import { demoActAsFn, demoResetRoomFn } from '#/server/functions'

function hardReload() {
  window.location.assign(`/?room=${DEMO_ROOM_CODE}`)
}

export function DemoSeatBar({ room }: { room: RoomSnapshot }) {
  const [error, setError] = useState<string | null>(null)
  const actAsMutation = useMutation({
    mutationFn: (playerId: string) =>
      demoActAsFn({ data: { code: DEMO_ROOM_CODE, playerId } }),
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
          hardReload()
        } else {
          setError(result.message)
        }
      },
      onError: () => {
        setError('Could not switch demo seat. Is the dev server running?')
      },
    })
  }

  function resetDemo() {
    setError(null)
    resetMutation.mutate(undefined, {
      onSuccess: (result) => {
        if (result.ok) {
          hardReload()
        } else {
          setError(result.message)
        }
      },
      onError: () => {
        setError('Could not reset the demo room. Is the dev server running?')
      },
    })
  }

  const groups = [
    ...room.teams.map((team) => ({
      key: team.id,
      name: team.name,
      pillClass: teamPillClass(room.teams, team.id),
      players: room.players.filter((player) => player.teamId === team.id),
    })),
    {
      key: 'spectators',
      name: 'Spectators',
      pillClass: 'team-pill team-pill-none',
      players: room.players.filter((player) => player.teamId === null),
    },
  ].filter((group) => group.players.length > 0)

  return (
    <section
      className="mb-4 rounded-2xl border border-accent/35 bg-canvas-soft/85 p-3 sm:mb-5 sm:p-4"
      aria-label="Demo seat controls"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.18em] text-accent-soft">
          Dev seed · {DEMO_ROOM_CODE} · localhost only
        </p>
        <button
          type="button"
          className="btn btn-secondary min-h-10 px-3 py-1.5 text-xs"
          onClick={resetDemo}
          disabled={pending}
        >
          {resetMutation.isPending ? 'Resetting…' : 'Reset demo'}
        </button>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
        Play as any seat to explore every turn from one browser. You are{' '}
        <strong className="text-ink">{room.you.displayName}</strong>
        {room.you.isHost
          ? ' (host)'
          : ` (${teamName(room.teams, room.you.teamId)})`}
        .
      </p>
      <div className="mt-2.5 space-y-2">
        {groups.map((group) => (
          <div key={group.key} className="flex flex-wrap items-center gap-2">
            <span className={group.pillClass}>{group.name}</span>
            <div
              className="segment-group"
              role="group"
              aria-label={`Play as a ${group.name} player`}
            >
              {group.players.map((player) => {
                const current = player.id === room.you.id
                return (
                  <button
                    key={player.id}
                    type="button"
                    className="segment-btn"
                    aria-label={`Play as ${player.displayName}`}
                    aria-pressed={current}
                    disabled={pending || current}
                    onClick={() => playAs(player.id)}
                  >
                    {player.displayName}
                    {player.isHost ? ' · Host' : ''}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {error && (
        <p className="error-banner mt-2.5" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
