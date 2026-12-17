import { memberCountLabel } from '../lib/game'
import type { BaseGame } from '../types'

export function Scoreboard({ game }: { game: BaseGame }) {
    return (
        <section
            aria-label="Scoreboard"
            className="grid grid-cols-2 gap-3 sm:gap-4"
        >
            {game.teams.map((team) => {
                const winner = game.winner_team_ids.includes(team.id)
                const controlDecided =
                    game.phase !== 'awaiting_reveal' &&
                    game.phase !== 'awaiting_play'
                const isSteal =
                    game.status === 'in_progress' && game.phase === 'steal'
                const stealing = isSteal && game.steal_team_id === team.id
                const controlling =
                    game.status === 'in_progress' &&
                    !isSteal &&
                    controlDecided &&
                    game.controlling_team_id === team.id
                const active = stealing || controlling
                const highlighted = active || winner

                let badge: string | null = null
                if (winner) {
                    badge =
                        game.winner_team_ids.length > 1
                            ? 'Tied winner'
                            : 'Winner'
                } else if (stealing) {
                    badge = 'STEAL CHANCE'
                } else if (controlling) {
                    badge = 'On the board'
                }

                return (
                    <article
                        key={team.id}
                        className={`score-card ${highlighted ? (stealing ? 'score-card-steal' : 'score-card-active') : ''}`}
                        aria-label={`${team.name}, ${memberCountLabel(team.members.length)}: ${team.score} points${
                            badge ? `, ${badge}` : ''
                        }`}
                    >
                        <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
                            <div className="min-w-0">
                                <h2
                                    className="max-w-full truncate text-sm font-extrabold uppercase tracking-[0.14em] text-ink sm:text-base"
                                    title={team.name}
                                >
                                    {team.name}
                                </h2>
                                <p
                                    className="mt-0.5 text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-ink-faint"
                                    title={team.members.join(', ')}
                                >
                                    {memberCountLabel(team.members.length)}
                                </p>
                            </div>
                            {badge && (
                                <span
                                    className={`chip ${stealing ? 'chip-steal' : 'chip-accent'} px-2 py-0.5 text-[0.58rem] tracking-[0.12em] sm:px-2.5 sm:text-[0.64rem]`}
                                >
                                    {active && !winner && (
                                        <span
                                            className="pulse-dot"
                                            aria-hidden="true"
                                        />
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
                    </article>
                )
            })}
        </section>
    )
}
