import type { RoomSnapshot } from '#/game/types'

export function Scoreboard({ room }: { room: RoomSnapshot }) {
  const round = room.round
  const columnsClass =
    room.teams.length === 2 ? 'grid-cols-2' : 'grid-cols-2 xl:grid-cols-3'

  return (
    <section
      aria-label="Scoreboard"
      className={`grid gap-3 sm:gap-4 ${columnsClass}`}
    >
      {room.teams.map((team) => {
        const members = room.players
          .filter((player) => player.teamId === team.id)
          .map((player) => player.displayName)
        const onTheBoard =
          room.phase === 'playing' && round?.activeTeamId === team.id
        const winner =
          room.phase === 'finished' && room.winnerTeamIds.includes(team.id)
        const highlighted = onTheBoard || winner
        let badge: string | null = null
        if (winner) {
          badge = room.winnerTeamIds.length > 1 ? 'Tied winner' : 'Winner'
        } else if (onTheBoard) {
          badge = round.stage === 'steal' ? 'Steal chance' : 'On the board'
        }

        return (
          <article
            key={team.id}
            className={`score-card ${highlighted ? 'score-card-active' : ''}`}
            aria-label={`${team.name}: ${team.score} points${
              badge ? `, ${badge}` : ''
            }`}
          >
            <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
              <h2
                className="max-w-full truncate text-sm font-extrabold uppercase tracking-[0.14em] text-ink sm:min-w-0 sm:text-base"
                title={team.name}
              >
                {team.name}
              </h2>
              {badge && (
                <span className="chip chip-accent px-2 py-0.5 text-[0.58rem] tracking-[0.12em] sm:px-2.5 sm:text-[0.64rem]">
                  {onTheBoard && (
                    <span className="pulse-dot" aria-hidden="true" />
                  )}
                  {badge}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-end justify-between gap-2 sm:mt-2.5">
              <p
                className="font-display text-[2.5rem] leading-[0.9] text-accent sm:text-[3.35rem]"
                style={{
                  textShadow:
                    '0 4px 0 rgba(120, 74, 0, 0.45), 0 16px 28px rgba(0, 0, 0, 0.45)',
                }}
              >
                {team.score}
              </p>
              <span className="pb-0.5 text-[0.62rem] font-extrabold uppercase tracking-[0.2em] text-accent-soft/80 sm:pb-1 sm:text-[0.7rem]">
                pts
              </span>
            </div>
            <p
              className="mt-2 truncate text-xs leading-snug text-ink-muted sm:mt-3 sm:text-sm"
              title={members.join(', ')}
            >
              {members.length > 0 ? members.join(' · ') : 'No players'}
            </p>
          </article>
        )
      })}
    </section>
  )
}
