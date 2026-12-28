import { memberCountLabel, roundLabel } from '../lib/game'
import type { BaseGame } from '../types'

type ScoreboardGame = BaseGame & {
    fast_money?: {
        team_id: number | null
        combined_total: number
    }
}

export function Scoreboard({
    game,
    compact = false,
}: {
    game: ScoreboardGame
    compact?: boolean
}) {
    const isFastMoney = game.round === 'fast_money'
    const fastMoney = game.fast_money
    const baseTeams = isFastMoney
        ? game.teams
              .filter((team) => team.id === fastMoney?.team_id)
              .map((team) => ({
                  ...team,
                  score: fastMoney?.combined_total ?? team.score,
              }))
        : game.teams
    const teams = baseTeams.map((team) => {
        const winner = !isFastMoney && game.winner_team_ids.includes(team.id)
        const controlDecided =
            !isFastMoney &&
            game.phase !== 'awaiting_reveal' &&
            game.phase !== 'awaiting_team' &&
            game.phase !== 'awaiting_play'
        const isSteal =
            !isFastMoney &&
            game.status === 'in_progress' &&
            game.phase === 'steal'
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
            badge = game.winner_team_ids.length > 1 ? 'Tied winner' : 'Winner'
        } else if (stealing) {
            badge = 'STEAL CHANCE'
        } else if (controlling) {
            badge = 'On the board'
        }

        return { team, winner, active, stealing, badge, highlighted }
    })

    if (compact) {
        return (
            <>
                <div className="mb-2 flex justify-center">
                    <span className="chip chip-accent">
                        {roundLabel(game.round)}
                    </span>
                </div>
                <section
                    aria-label="Scoreboard"
                    className="grid grid-cols-1 gap-2 rounded-2xl border border-border/70 bg-canvas/45 p-2 sm:grid-cols-2"
                >
                    {teams.map(
                        ({
                            team,
                            winner,
                            active,
                            stealing,
                            badge,
                            highlighted,
                        }) => (
                            <div
                                key={team.id}
                                className={`flex min-w-0 items-center justify-between gap-3 rounded-xl border px-2.5 py-1.5 sm:px-3 ${
                                    stealing
                                        ? 'border-danger/60 bg-danger/10'
                                        : highlighted
                                          ? 'border-accent/50 bg-accent/10'
                                          : 'border-border/60 bg-canvas/40'
                                }`}
                                aria-label={`${team.name}, ${memberCountLabel(team.members.length)}: ${team.score} points${
                                    badge ? `, ${badge}` : ''
                                }`}
                            >
                                <div className="min-w-0">
                                    <h2
                                        className="truncate text-[0.66rem] font-extrabold uppercase tracking-[0.14em] text-ink sm:text-xs"
                                        title={team.name}
                                    >
                                        {team.name}
                                    </h2>
                                    {badge && (
                                        <span
                                            className={`chip ${stealing ? 'chip-steal' : 'chip-accent'} mt-0.5 max-w-full overflow-hidden text-ellipsis px-1.5 py-0.5 text-[0.5rem] tracking-[0.08em]`}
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
                                <p className="flex-none font-display text-xl leading-none text-accent sm:text-2xl">
                                    {team.score}
                                    <span className="ml-1 align-baseline text-[0.55rem] font-extrabold uppercase tracking-[0.16em] text-accent-soft/80">
                                        pts
                                    </span>
                                </p>
                            </div>
                        ),
                    )}
                </section>
            </>
        )
    }

    return (
        <div>
            <div className="mb-3 flex justify-center">
                <span className="chip chip-accent">
                    {roundLabel(game.round)}
                </span>
            </div>
            <section
                aria-label="Scoreboard"
                className="grid grid-cols-2 gap-3 sm:gap-4"
            >
                {teams.map(
                    ({
                        team,
                        winner,
                        active,
                        stealing,
                        badge,
                        highlighted,
                    }) => (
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
                    ),
                )}
            </section>
        </div>
    )
}
