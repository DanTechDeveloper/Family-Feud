import type { RoomSnapshot } from '#/game/types'
import { describeAward } from '#/lib/room-client'
import { useRoomAction } from '#/lib/use-room-action'

export function RoundSummary({ room }: { room: RoomSnapshot }) {
  const round = room.round
  if (!round || room.phase !== 'playing' || round.stage !== 'round_over') {
    return null
  }

  const award = describeAward(room.teams, round.lastAward)
  const hostName =
    room.players.find((player) => player.isHost)?.displayName ?? 'The host'
  const hasAnotherRound = room.roundIndex + 1 < room.roundCount
  const nextRoundNumber = room.roundIndex + 2

  return (
    <section
      className="surface-card animate-pop mt-5 p-5 sm:p-7"
      aria-labelledby="round-summary-title"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <div
            className="grid h-14 w-14 flex-none place-items-center rounded-2xl border border-accent/50 bg-accent/15 font-display text-2xl text-accent"
            aria-hidden="true"
          >
            {award?.icon ?? '★'}
          </div>
          <div>
            <p className="eyebrow">Round {room.roundIndex + 1} complete</p>
            <h2
              id="round-summary-title"
              className="mt-1 font-display text-2xl uppercase leading-tight text-ink sm:text-[1.85rem]"
            >
              {award?.headline ?? 'That round is in the books'}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
              {award?.detail ??
                'The host will move the room to the next round.'}
            </p>
          </div>
        </div>

        {award && (
          <div className="flex flex-none flex-col items-start rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 sm:items-end sm:text-right">
            <p className="font-display text-3xl leading-none text-accent sm:text-4xl">
              +{award.points}
            </p>
            <p className="mt-1 text-[0.62rem] font-extrabold uppercase tracking-[0.18em] text-accent-soft/85">
              points to {award.teamName}
            </p>
          </div>
        )}
      </div>

      <div className="mt-5 border-t border-border/70 pt-5">
        {room.you.isHost ? (
          hasAnotherRound ? (
            <NextRoundControl room={room} nextRoundNumber={nextRoundNumber} />
          ) : (
            <p className="text-sm font-semibold text-ink-muted">
              Final scores are being tallied…
            </p>
          )
        ) : (
          <p
            className="flex items-center gap-2 text-sm font-semibold text-ink-muted"
            role="status"
          >
            <span
              className="pulse-dot flex-none text-accent"
              aria-hidden="true"
            />
            Waiting for {hostName} to start round {nextRoundNumber}…
          </p>
        )}
      </div>
    </section>
  )
}

function NextRoundControl({
  room,
  nextRoundNumber,
}: {
  room: RoomSnapshot
  nextRoundNumber: number
}) {
  const { run, pending, error } = useRoomAction(room.code, room.version)

  return (
    <div>
      <button
        type="button"
        className="btn btn-primary w-full sm:w-auto sm:min-w-56"
        disabled={pending}
        onClick={() => run({ type: 'nextRound' })}
      >
        {pending ? 'Setting up the round…' : `Start round ${nextRoundNumber}`}
      </button>
      {error && (
        <p className="error-banner mt-3" role="alert">
          {error}
        </p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-ink-faint">
        The next team takes control and the board resets. Everyone else is
        waiting on you.
      </p>
    </div>
  )
}
