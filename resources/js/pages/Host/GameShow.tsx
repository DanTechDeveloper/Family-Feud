import { Head, Link, router, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { AppShell } from '../../components/AppShell'
import { GameBoard } from '../../components/GameBoard'
import { Scoreboard } from '../../components/Scoreboard'
import {
    awardSummary,
    memberCountLabel,
    teamName,
    winnerNames,
} from '../../lib/game'
import type { HostAnswer, HostGame } from '../../types'

type ActionPayload = {
    action: string
    answer_id?: number
    team_id?: number
    outcome?: 'success' | 'fail'
    picks?: Record<string, string>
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
    const [pendingTeamPick, setPendingTeamPick] = useState(false)
    const [lastGameVersion, setLastGameVersion] = useState(game.version)
    const [candidateKey, setCandidateKey] = useState('')
    const [candidateByTeam, setCandidateByTeam] = useState<Record<number, string>>({})

    if (lastGameVersion !== game.version) {
        setLastGameVersion(game.version)
        setPendingReveal(null)
        setPendingTeamPick(false)
    }

    const questionNumber = game.question?.number ?? 1
    const nextCandidateKey = `${game.id}:${game.buzzer.question_id ?? 'none'}:${game.version}`
    if (candidateKey !== nextCandidateKey) {
        const defaults: Record<number, string> = {}
        for (const team of game.teams) {
            const saved = game.buzzer.picks.find((pick) => pick.team_id === team.id)?.member_name
            const used = game.buzzer.used_by_team[String(team.id)] ?? game.buzzer.used_by_team[team.id] ?? []
            let available = team.members.filter((member) => !used.includes(member))
            if (available.length === 0) available = [...team.members]
            const fallback = available[(Math.max(questionNumber, 1) - 1) % Math.max(available.length, 1)]
            defaults[team.id] = saved ?? fallback ?? ''
        }
        setCandidateKey(nextCandidateKey)
        setCandidateByTeam(defaults)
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
                    setPendingTeamPick(false)
                },
                onSuccess,
                onFinish: () => setBusy(false),
            },
        )
    }

    const availableAnswers = game.answers.filter((answer) => answer.available)
    const award = awardSummary(game)
    const winners = winnerNames(game)
    const savedBuzzerPicks = game.buzzer.picks
    const buzzerReady = game.teams.length > 0 && game.teams.every((team) => savedBuzzerPicks.some((pick) => pick.team_id === team.id && pick.member_name !== ''))
    const usedByTeam = game.buzzer.used_by_team
    const controllingName =
        game.controlling_team_id === null
            ? null
            : teamName(game.teams, game.controlling_team_id)
    const stealName =
        game.steal_team_id === null
            ? null
            : teamName(game.teams, game.steal_team_id)

    function renderBuzzerPicker(title: string, actionLabel: string) {
        return (
            <div className="mt-4 space-y-4">
                <div>
                    <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.18em] text-ink-faint">
                        {title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                        Select one 1v1 buzzer candidate per team, then save.
                    </p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        {game.teams.map((team) => {
                            const used = (usedByTeam[String(team.id)] ?? usedByTeam[team.id] ?? []) as string[]
                            return (
                                <label
                                    key={team.id}
                                    className="rounded-2xl border border-border bg-canvas/40 p-3"
                                >
                                    <span className="block text-xs font-extrabold uppercase tracking-[0.12em] text-ink">
                                        {team.name}
                                    </span>
                                    <select
                                        className="mt-2 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm font-semibold text-ink"
                                        value={candidateByTeam[team.id] ?? ''}
                                        onChange={(e) =>
                                            setCandidateByTeam((current) => ({
                                                ...current,
                                                [team.id]: e.target.value,
                                            }))
                                        }
                                        disabled={team.members.length === 0 || busy}
                                    >
                                        {team.members.length === 0 ? (
                                            <option value="">No members</option>
                                        ) : (
                                            team.members.map((member) => {
                                                const isUsed = used.includes(member)
                                                return (
                                                    <option
                                                        key={`${team.id}-${member}`}
                                                        value={member}
                                                    >
                                                        {isUsed ? `${member} (used)` : member}
                                                    </option>
                                                )
                                            })
                                        )}
                                    </select>
                                </label>
                            )
                        })}
                    </div>
                </div>
                <button
                    type="button"
                    className="btn btn-secondary w-full"
                    disabled={busy || game.teams.some((team) => !(candidateByTeam[team.id] ?? ''))}
                    onClick={() => {
                        const picks: Record<string, string> = {}
                        for (const team of game.teams) {
                            picks[String(team.id)] = candidateByTeam[team.id] ?? ''
                        }
                        runAction({ action: 'save_buzzer_candidates', picks })
                    }}
                >
                    {busy ? 'Saving…' : actionLabel}
                </button>
                {!buzzerReady && (
                    <p className="text-xs font-semibold text-ink-faint">
                        Save candidates before continuing.
                    </p>
                )}
                {buzzerReady && (
                    <p className="text-xs font-semibold text-success">
                        Candidates saved for this question.
                    </p>
                )}
            </div>
        )
    }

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

            <div className="mt-5">
                <Scoreboard game={game} />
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
                        are locked in. Select 1v1 buzzer candidates, save them, then start question 1.
                    </p>

                    {renderBuzzerPicker('1v1 buzzer candidates', 'Save candidates')}

                    <button
                        type="button"
                        className="btn btn-primary mt-5"
                        disabled={busy || !buzzerReady}
                        onClick={() => runAction({ action: 'start' })}
                    >
                        {busy ? 'Starting…' : 'Start game'}
                    </button>
                </section>
            ) : (
                <>
                    <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_370px]">
                        <GameBoard
                            game={game}
                            variant="host"
                            busy={busy}
                            pendingReveal={pendingReveal}
                            pendingTeamPick={pendingTeamPick}
                            onReveal={(answer: HostAnswer) => {
                                if (busy) return
                                setPendingReveal(answer)
                                setPendingTeamPick(false)
                            }}
                            onConfirmReveal={() => {
                                if (!pendingReveal) return
                                if (game.phase === 'awaiting_reveal') {
                                    setPendingTeamPick(true)
                                    return
                                }
                                runAction(
                                    {
                                        action: 'reveal',
                                        answer_id: pendingReveal.id,
                                    },
                                    () => {
                                        setPendingReveal(null)
                                        setPendingTeamPick(false)
                                    },
                                )
                            }}
                            onPickTeam={(teamId: number) => {
                                if (!pendingReveal) return
                                runAction(
                                    {
                                        action: 'reveal',
                                        answer_id: pendingReveal.id,
                                        team_id: teamId,
                                    },
                                    () => {
                                        setPendingReveal(null)
                                        setPendingTeamPick(false)
                                    },
                                )
                            }}
                            onCancelReveal={() => {
                                setPendingReveal(null)
                                setPendingTeamPick(false)
                            }}
                        />

                        <aside className="space-y-4">
                            <section className="surface-card p-5">
                                <p className="eyebrow">Host actions</p>

                                {game.status === 'in_progress' &&
                                    game.phase === 'awaiting_reveal' && (
                                        <div className="mt-4 space-y-4">
                                            <p className="text-sm leading-relaxed text-ink-muted">
                                                Click the matching answer on the board,
                                                then confirm YES or NO in the answer
                                                field. PLAY or PASS comes after the
                                                first reveal.
                                            </p>
                                            {renderBuzzerPicker('1v1 buzzer candidates', 'Save candidates')}
                                        </div>
                                    )}

                                {game.status === 'in_progress' &&
                                    game.phase === 'awaiting_play' && (
                                        <div className="mt-4 space-y-3">
                                            <p className="text-sm leading-relaxed text-ink-muted">
                                                <strong className="text-ink">
                                                    {controllingName}
                                                </strong>{' '}
                                                decides whether to play question{' '}
                                                {game.question?.number} or pass
                                                it to the other team.
                                            </p>
                                            <div className="grid grid-cols-2 gap-2">
                                                <button
                                                    type="button"
                                                    className="btn btn-primary"
                                                    disabled={busy}
                                                    onClick={() =>
                                                        runAction({
                                                            action: 'play',
                                                        })
                                                    }
                                                >
                                                    PLAY
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary"
                                                    disabled={busy}
                                                    onClick={() =>
                                                        runAction({
                                                            action: 'pass',
                                                        })
                                                    }
                                                >
                                                    PASS
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                {game.status === 'in_progress' &&
                                    game.phase === 'open' && (
                                        <div className="mt-4 space-y-3">
                                            <p className="text-sm leading-relaxed text-ink-muted">
                                                Click an available answer on the
                                                board to reveal it, then confirm
                                                YES. Add a strike for a wrong
                                                answer.
                                            </p>
                                            <button
                                                type="button"
                                                className="btn btn-danger w-full"
                                                disabled={busy}
                                                onClick={() =>
                                                    runAction({
                                                        action: 'strike',
                                                    })
                                                }
                                            >
                                                Add strike ({game.strikes}/
                                                {game.max_strikes})
                                            </button>
                                        </div>
                                    )}

                                {game.status === 'in_progress' &&
                                    game.phase === 'steal' && (
                                        <div className="mt-4 space-y-3">
                                            <p className="text-sm leading-relaxed text-ink-muted">
                                                <strong className="text-ink">
                                                    {stealName}
                                                </strong>{' '}
                                                gets one steal attempt. Choose
                                                the answer they gave, or mark
                                                the steal as failed.
                                            </p>
                                            {availableAnswers.length === 0 ? (
                                                <p className="text-sm text-ink-muted">
                                                    No unrevealed answers are
                                                    left.
                                                </p>
                                            ) : (
                                                <ul className="space-y-2">
                                                    {availableAnswers.map(
                                                        (answer) => (
                                                            <li key={answer.id}>
                                                                <button
                                                                    type="button"
                                                                    className="answer-choice"
                                                                    disabled={
                                                                        busy
                                                                    }
                                                                    onClick={() =>
                                                                        runAction(
                                                                            {
                                                                                action: 'resolve_steal',
                                                                                outcome:
                                                                                    'success',
                                                                                answer_id:
                                                                                    answer.id,
                                                                            },
                                                                        )
                                                                    }
                                                                >
                                                                    <span>
                                                                        {
                                                                            answer.text
                                                                        }
                                                                    </span>
                                                                    <span className="answer-choice-points">
                                                                        +
                                                                        {
                                                                            answer.points
                                                                        }
                                                                    </span>
                                                                </button>
                                                            </li>
                                                        ),
                                                    )}
                                                </ul>
                                            )}
                                            <button
                                                type="button"
                                                className="btn btn-secondary w-full"
                                                disabled={busy}
                                                onClick={() =>
                                                    runAction({
                                                        action: 'resolve_steal',
                                                        outcome: 'fail',
                                                    })
                                                }
                                            >
                                                Steal failed
                                            </button>
                                        </div>
                                    )}

                                {game.status === 'in_progress' &&
                                    game.phase === 'question_over' && (
                                        <div className="mt-4 space-y-3">
                                            <p className="text-sm leading-relaxed text-ink-muted">
                                                Question complete.
                                                {award ? ` ${award}` : ''}
                                            </p>

                                            {game.current_question_index !== null &&
                                                game.current_question_index < game.question_count - 1 &&
                                                renderBuzzerPicker('Next 1v1 buzzer candidates', 'Save next candidates')}

                                            <button
                                                type="button"
                                                className="btn btn-primary w-full"
                                                disabled={
                                                    busy ||
                                                    (game.current_question_index !== null &&
                                                        game.current_question_index < game.question_count - 1 &&
                                                        !buzzerReady)
                                                }
                                                onClick={() =>
                                                    runAction({
                                                        action: 'next_question',
                                                    })
                                                }
                                            >
                                                Next question
                                            </button>
                                        </div>
                                    )}

                                {game.status === 'finished' && (
                                    <div className="mt-4 space-y-3">
                                        <p className="text-sm leading-relaxed text-ink-muted">
                                            The game is finished. Final scores
                                            are on the board.
                                        </p>
                                        <Link
                                            href={indexUrl}
                                            className="btn btn-secondary w-full"
                                        >
                                            Back to sessions
                                        </Link>
                                    </div>
                                )}
                            </section>

                            <section className="surface-card p-5">
                                <p className="eyebrow">Game state</p>
                                <dl className="mt-3 space-y-2 text-sm">
                                    <div className="flex justify-between gap-3">
                                        <dt className="text-ink-muted">
                                            Sync version
                                        </dt>
                                        <dd className="font-bold text-ink">
                                            v{game.version}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between gap-3">
                                        <dt className="text-ink-muted">Bank</dt>
                                        <dd className="font-bold text-accent">
                                            {game.bank} pts
                                        </dd>
                                    </div>
                                    <div className="flex justify-between gap-3">
                                        <dt className="text-ink-muted">
                                            Strikes
                                        </dt>
                                        <dd className="font-bold text-ink">
                                            {game.strikes} / {game.max_strikes}
                                        </dd>
                                    </div>
                                </dl>
                                {award && (
                                    <p
                                        className="mt-3 rounded-xl border border-border bg-canvas/40 p-3 text-xs font-semibold leading-relaxed text-ink-muted"
                                        role="status"
                                    >
                                        {award}
                                    </p>
                                )}
                            </section>
                        </aside>
                    </div>
                </>
            )}
        </AppShell>
    )
}
