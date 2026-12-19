import { Head, Link, router, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { AppShell } from '../../components/AppShell'
import { GameBoard } from '../../components/GameBoard'
import { Scoreboard } from '../../components/Scoreboard'
import { memberCountLabel, winnerNames } from '../../lib/game'
import type { HostAnswer, HostGame } from '../../types'

type ActionPayload = {
    action: string
    answer_id?: number
    team_id?: number
    outcome?: 'success' | 'fail'
}

export default function GameShow({
    game,
    audienceUrl,
    actionsUrl,
    indexUrl,
}: {
    game: HostGame
    audienceUrl: string
    actionsUrl: string
    indexUrl: string
}) {
    const { errors } = usePage<{ errors: Record<string, string | undefined> }>()
        .props
    const [busy, setBusy] = useState(false)
    const [pendingReveal, setPendingReveal] = useState<HostAnswer | null>(null)
    const [pendingStrike, setPendingStrike] = useState(false)
    const [pendingStealFailed, setPendingStealFailed] = useState(false)
    const [lastGameVersion, setLastGameVersion] = useState(game.version)

    if (lastGameVersion !== game.version) {
        setLastGameVersion(game.version)
        setPendingReveal(null)
        setPendingStrike(false)
        setPendingStealFailed(false)
    }

    function runAction(payload: ActionPayload, onSuccess?: () => void) {
        if (busy) return
        setBusy(true)
        router.post(
            actionsUrl,
            { ...payload, version: game.version },
            {
                preserveScroll: true,
                preserveState: true,
                onError: () => {
                    setPendingReveal(null)
                    setPendingStrike(false)
                    setPendingStealFailed(false)
                },
                onSuccess,
                onFinish: () => setBusy(false),
            },
        )
    }

    const winners = winnerNames(game)

    return (
        <AppShell>
            <Head title={`Host · ${game.title}`} />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Host control</p>
                    <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                        {game.title}
                    </h1>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link href={indexUrl} className="btn btn-ghost">
                        All sessions
                    </Link>
                    <a
                        href={audienceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-blue"
                    >
                        Open audience view
                    </a>
                </div>
            </div>

            {errors.action && (
                <p className="error-banner mt-4" role="alert">
                    {errors.action}
                </p>
            )}
            {errors.outcome && (
                <p className="error-banner mt-4" role="alert">
                    {errors.outcome}
                </p>
            )}
            {errors.answer_id && (
                <p className="error-banner mt-4" role="alert">
                    {errors.answer_id}
                </p>
            )}
            {errors.team_id && (
                <p className="error-banner mt-4" role="alert">
                    {errors.team_id}
                </p>
            )}

            <div className="mt-5">
                <Scoreboard game={game} compact />
            </div>

            {game.status === 'finished' && winners.length > 0 && (
                <section
                    className="surface-card animate-pop mt-5 border-accent/50 p-5 text-center"
                    role="status"
                >
                    <p className="eyebrow">Final result</p>
                    <p className="mt-2 font-display text-2xl uppercase text-accent">
                        {winners.length > 1
                            ? `Tie: ${winners.join(' & ')}`
                            : `${winners[0]} wins`}
                    </p>
                </section>
            )}

            {game.status === 'pending' ? (
                <section className="surface-card mt-5 p-6 sm:p-8">
                    <p className="eyebrow">Session ready</p>
                    <h2 className="mt-2 font-display text-2xl uppercase text-ink">
                        Start the game
                    </h2>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">
                        {game.teams
                            .map(
                                (team) =>
                                    `${team.name} (${memberCountLabel(team.members.length)})`,
                            )
                            .join(' and ')}{' '}
                        are locked in.
                    </p>

                    <button
                        type="button"
                        className="btn btn-primary mt-5"
                        disabled={busy}
                        onClick={() => runAction({ action: 'start' })}
                    >
                        {busy ? 'Starting…' : 'Start game'}
                    </button>
                </section>
            ) : (
                <div className="mt-5">
                    <GameBoard
                        game={game}
                        variant="host"
                        busy={busy}
                        pendingReveal={pendingReveal}
                        onReveal={(answer: HostAnswer) => {
                            if (busy) return
                            setPendingReveal(answer)
                        }}
                        onConfirmReveal={() => {
                            if (!pendingReveal) return
                            runAction(
                                {
                                    action: 'reveal',
                                    answer_id: pendingReveal.id,
                                },
                                () => {
                                    setPendingReveal(null)
                                },
                            )
                        }}
                        onCancelReveal={() => {
                            setPendingReveal(null)
                        }}
                        onAssignTeam={(teamId) =>
                            runAction({
                                action: 'assign_team',
                                team_id: teamId,
                            })
                        }
                        onPlay={() => runAction({ action: 'play' })}
                        onPass={() => runAction({ action: 'pass' })}
                        pendingStrike={pendingStrike}
                        onStrike={() => {
                            if (busy) return
                            setPendingStrike(true)
                        }}
                        onConfirmStrike={() =>
                            runAction({ action: 'strike' }, () =>
                                setPendingStrike(false),
                            )
                        }
                        onCancelStrike={() => setPendingStrike(false)}
                        onStealAnswer={(answer) =>
                            runAction({
                                action: 'resolve_steal',
                                outcome: 'success',
                                answer_id: answer.id,
                            })
                        }
                        pendingStealFailed={pendingStealFailed}
                        onStealFailed={() => {
                            if (busy) return
                            setPendingStealFailed(true)
                        }}
                        onConfirmStealFailed={() =>
                            runAction(
                                {
                                    action: 'resolve_steal',
                                    outcome: 'fail',
                                },
                                () => setPendingStealFailed(false),
                            )
                        }
                        onCancelStealFailed={() => setPendingStealFailed(false)}
                        onNextQuestion={() =>
                            runAction({ action: 'next_question' })
                        }
                        canUndo={game.can_undo}
                        undoLabel={game.undo_label}
                        onUndo={() => runAction({ action: 'undo' })}
                    />
                </div>
            )}
        </AppShell>
    )
}
