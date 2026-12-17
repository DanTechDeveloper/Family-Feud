import type { RoomSnapshot, Team } from '#/game/types'
import { useRoomAction } from '#/lib/use-room-action'

export function FinalResults({ room }: { room: RoomSnapshot }) {
  if (room.phase !== 'finished') return null

  const winners = room.teams.filter((team) =>
    room.winnerTeamIds.includes(team.id),
  )
  const isTie = winners.length > 1
  const champion = winners.length > 0 ? winners[0] : undefined
  const headline = isTie
    ? "It's a tie!"
    : champion
      ? `${champion.name} wins!`
      : 'Game over!'
  const summary = champion
    ? isTie
      ? `${winners.map((team) => team.name).join(' & ')} finish level on ${champion.score} points.`
      : `${champion.name} finishes on top with ${champion.score} points.`
    : 'The final board is complete.'
  const ranked = [...room.teams].sort((a, b) => b.score - a.score)
  const hostName =
    room.players.find((player) => player.isHost)?.displayName ?? 'The host'

  return (
    <section
      className="surface-card animate-pop mt-5 p-5 sm:p-7"
      aria-labelledby="final-title"
    >
      <div className="text-center">
        <p className="eyebrow">{isTie ? 'Dead heat' : 'Final scores'}</p>
        <h2
          id="final-title"
          className="mt-2 font-display text-3xl uppercase leading-[1.05] text-ink sm:text-[2.85rem]"
        >
          {headline}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-ink-muted sm:text-base">
          {summary}
        </p>
      </div>

      <ol
        className="mx-auto mt-5 max-w-xl space-y-2"
        aria-label="Final standings"
      >
        {ranked.map((team) => (
          <StandingRow key={team.id} team={team} room={room} isTie={isTie} />
        ))}
      </ol>

      <div className="mt-6 border-t border-border/70 pt-5 text-center">
        {room.you.isHost ? (
          <PlayAgainControl room={room} />
        ) : (
          <p
            className="flex items-center justify-center gap-2 text-sm font-semibold text-ink-muted"
            role="status"
          >
            <span
              className="pulse-dot flex-none text-accent"
              aria-hidden="true"
            />
            Waiting for {hostName} to start another game…
          </p>
        )}
      </div>
    </section>
  )
}

function StandingRow({
  team,
  room,
  isTie,
}: {
  team: Team
  room: RoomSnapshot
  isTie: boolean
}) {
  const isWinner = room.winnerTeamIds.includes(team.id)
  const rank = 1 + room.teams.filter((other) => other.score > team.score).length
  const members = room.players
    .filter((player) => player.teamId === team.id)
    .map((player) => player.displayName)

  return (
    <li
      className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 sm:px-4 ${
        isWinner
          ? 'border-accent/60 bg-accent/10'
          : 'border-border bg-canvas/40'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`grid h-9 w-9 flex-none place-items-center rounded-xl font-display text-sm ${
            isWinner
              ? 'bg-accent text-on-accent'
              : 'bg-surface-raised text-ink-muted'
          }`}
          aria-label={`Rank ${rank}`}
        >
          {rank}
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-base font-extrabold leading-tight text-ink">
            <span className="truncate">{team.name}</span>
            {isWinner && (
              <span className="chip chip-accent px-2 py-0.5 text-[0.56rem]">
                {isTie ? 'Tied winner' : 'Winner'}
              </span>
            )}
          </p>
          <p className="mt-1 truncate text-xs text-ink-faint">
            {members.length > 0 ? members.join(' · ') : 'No players'}
          </p>
        </div>
      </div>
      <p className="flex-none font-display text-2xl leading-none text-accent sm:text-[1.8rem]">
        {team.score}
        <span className="ml-1 font-sans text-[0.58rem] font-extrabold tracking-[0.16em] text-accent-soft/80">
          PTS
        </span>
      </p>
    </li>
  )
}

function PlayAgainControl({ room }: { room: RoomSnapshot }) {
  const { run, pending, error } = useRoomAction(room.code, room.version)

  return (
    <div>
      <button
        type="button"
        className="btn btn-primary w-full sm:w-auto sm:min-w-56"
        disabled={pending}
        onClick={() => run({ type: 'playAgain' })}
      >
        {pending ? 'Resetting the room…' : 'Play again'}
      </button>
      {error && (
        <p className="error-banner mt-3 text-left" role="alert">
          {error}
        </p>
      )}
      <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-ink-faint">
        Same crew, same teams, fresh scores. Everyone returns to the lobby and
        you start the next game when ready.
      </p>
    </div>
  )
}
