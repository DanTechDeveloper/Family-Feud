import { Head, usePoll } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '../../components/Brand'
import { FastMoneyBoard } from '../../components/FastMoneyBoard'
import { GameBoard } from '../../components/GameBoard'
import { Scoreboard } from '../../components/Scoreboard'
import { phaseLabel, pickLatestGame, statusLabel } from '../../lib/game'
import type { AudienceGame, GamePhase, GameStatus, GameTeam } from '../../types'

const POLL_INTERVAL_MS = 1300

interface AudienceGameSummary {
    id: number
    title: string
    status: GameStatus
    phase: GamePhase
    teams: Pick<GameTeam, 'id' | 'name' | 'score'>[]
    started_at: string | null
    audience_url: string
}

const strikeSfx =
    typeof Audio !== 'undefined'
        ? Object.assign(
              new Audio('/Sound Effects/Family Feud Strike SFX.mp3'),
              { preload: 'auto' },
          )
        : null

const correctSfx =
    typeof Audio !== 'undefined'
        ? Object.assign(
              new Audio('/Sound Effects/Family Feud Correct Sound Effect.mp3'),
              { preload: 'auto' },
          )
        : null

function playStrikeSfx() {
    if (!strikeSfx) return
    strikeSfx.currentTime = 0
    void strikeSfx.play().catch(() => {})
}

function playCorrectSfx() {
    if (!correctSfx) return
    correctSfx.currentTime = 0
    void correctSfx.play().catch(() => {})
}

function revealedCountOf(g: AudienceGame): number {
    return (g.answers ?? []).filter((a) => a.revealed).length
}

function fmJudgedCountsOf(g: AudienceGame): {
    matched: number
    noMatch: number
} {
    let matched = 0
    let noMatch = 0
    for (const q of g.fast_money?.questions ?? []) {
        for (const slot of [q.player_one, q.player_two]) {
            if (!slot?.judged) continue
            if (slot.no_match) noMatch += 1
            else matched += 1
        }
    }
    return { matched, noMatch }
}
function AudienceLobby({
    games,
    onShowSessions,
}: {
    games: AudienceGameSummary[]
    onShowSessions: () => void
}) {
    return (
        <div className="flex min-h-dvh flex-col">
            <Head title="Family Feud · Audience" />
            <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-5 pb-8 sm:px-8">
                <section className="surface-card flex w-full flex-col items-center justify-center p-10 text-center sm:p-14">
                    <Brand />
                    <p className="eyebrow mt-8">Audience display</p>
                    <h1 className="mt-3 font-display text-3xl uppercase leading-tight text-ink sm:text-4xl">
                        Waiting for the game
                    </h1>
                    <p className="mt-3 max-w-md text-sm font-semibold text-ink-muted sm:text-base">
                        The board will appear here when the host is ready.
                    </p>
                    {games.length > 0 && (
                        <button
                            type="button"
                            className="btn btn-secondary mt-6"
                            onClick={onShowSessions}
                        >
                            View game sessions
                        </button>
                    )}
                </section>
            </main>
        </div>
    )
}

function AudienceSessions({
    games,
    currentGameId,
    onClose,
}: {
    games: AudienceGameSummary[]
    currentGameId: number | null
    onClose?: () => void
}) {
    return (
        <div className="flex min-h-dvh flex-col">
            <Head title="Family Feud · Sessions" />
            <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-5 pb-8 sm:px-8">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <p className="eyebrow">Audience display</p>
                        <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                            Game sessions
                        </h1>
                    </div>
                    {onClose && (
                        <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={onClose}
                        >
                            ← Back to game
                        </button>
                    )}
                </div>
                <section className="surface-card p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-display text-xl uppercase text-ink">
                            Sessions
                        </h2>
                        <span className="chip">{games.length}</span>
                    </div>
                    {games.length === 0 ? (
                        <p className="mt-4 text-sm text-ink-muted">
                            No game sessions yet.
                        </p>
                    ) : (
                        <ul className="mt-4 space-y-3">
                            {games.map((session) => (
                                <li
                                    key={session.id}
                                    className="rounded-2xl border border-border bg-canvas/40 p-4"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="eyebrow">
                                                {session.title}
                                            </p>
                                            <div className="mt-1 flex flex-wrap items-center gap-2">
                                                <h3 className="text-lg font-extrabold text-ink">
                                                    {session.teams
                                                        .map(
                                                            (team) =>
                                                                `${team.name} ${team.score}`,
                                                        )
                                                        .join(' vs ')}
                                                </h3>
                                                <span className="chip">
                                                    {statusLabel(
                                                        session.status,
                                                    )}
                                                    {session.status ===
                                                        'in_progress' &&
                                                    session.phase
                                                        ? ` · ${phaseLabel(session.phase)}`
                                                        : ''}
                                                </span>
                                                {session.id ===
                                                    currentGameId && (
                                                    <span className="chip chip-accent">
                                                        Current
                                                    </span>
                                                )}
                                            </div>
                                            {session.started_at && (
                                                <p className="mt-2 text-xs font-semibold text-ink-faint">
                                                    Started{' '}
                                                    {new Date(
                                                        session.started_at,
                                                    ).toLocaleString()}
                                                </p>
                                            )}
                                        </div>
                                        <a
                                            href={session.audience_url}
                                            className="btn btn-primary min-h-10 px-4 py-1.5 text-sm"
                                        >
                                            Open audience
                                        </a>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </main>
        </div>
    )
}

export default function AudienceGameShow({
    game,
    games = [],
}: {
    game: AudienceGame | null
    games?: AudienceGameSummary[]
}) {
    const [snapshot, setSnapshot] = useState<AudienceGame | null>(game)
    const latestVersion = useRef(game?.version ?? 0)
    const lastStrikeCount = useRef(game?.strikes ?? 0)
    const lastRevealedCount = useRef(game ? revealedCountOf(game) : 0)
    const lastQuestionNumber = useRef(game?.question?.number ?? null)
    const initialFmJudged = game
        ? fmJudgedCountsOf(game)
        : { matched: 0, noMatch: 0 }
    const lastFmMatched = useRef(initialFmJudged.matched)
    const lastFmNoMatch = useRef(initialFmJudged.noMatch)
    const lastFastMoneyStrikeTotal = useRef(
        (game?.fast_money?.p2_strike_counts ?? []).reduce(
            (total, count) => total + count,
            0,
        ),
    )
    const lastPhase = useRef(game?.phase ?? null)
    const lastControllingTeamId = useRef(game?.controlling_team_id ?? null)
    const lastRound = useRef(game?.round ?? null)
    const teamFlashTimer = useRef<number | null>(null)
    const [strikeFlash, setStrikeFlash] = useState(0)
    const [connection, setConnection] = useState<'live' | 'reconnecting'>(
        'live',
    )
    const [showSessions, setShowSessions] = useState(false)

    useEffect(() => {
        if (!game) {
            setSnapshot(null)
            return
        }
        if (game.version < latestVersion.current) return
        if (
            game.round === 'main' &&
            lastRound.current === 'main' &&
            game.strikes > lastStrikeCount.current
        ) {
            setStrikeFlash(game.strikes)
            playStrikeSfx()
        }
        const revealedCount = revealedCountOf(game)
        if (
            game.round === 'main' &&
            lastRound.current === 'main' &&
            game.question?.number === lastQuestionNumber.current &&
            revealedCount > lastRevealedCount.current
        ) {
            playCorrectSfx()
        }
        const fastMoneyStrikeTotal = (
            game.fast_money?.p2_strike_counts ?? []
        ).reduce((total, count) => total + count, 0)
        if (
            game.round === 'fast_money' &&
            game.phase === 'fast_money_p2_answers' &&
            lastPhase.current === 'fast_money_p2_answers' &&
            fastMoneyStrikeTotal > lastFastMoneyStrikeTotal.current
        ) {
            setStrikeFlash(1)
            playStrikeSfx()
        }
        const fmJudged = fmJudgedCountsOf(game)
        if (game.round === 'fast_money' && lastRound.current === 'fast_money') {
            if (fmJudged.noMatch > lastFmNoMatch.current) {
                playStrikeSfx()
            } else if (fmJudged.matched > lastFmMatched.current) {
                playCorrectSfx()
            }
        }

        lastStrikeCount.current = game.strikes
        lastRevealedCount.current = revealedCount
        lastQuestionNumber.current = game.question?.number ?? null
        lastFmMatched.current = fmJudged.matched
        lastFmNoMatch.current = fmJudged.noMatch
        lastFastMoneyStrikeTotal.current = fastMoneyStrikeTotal
        lastPhase.current = game.phase
        lastControllingTeamId.current = game.controlling_team_id
        lastRound.current = game.round
        latestVersion.current = game.version
        setSnapshot((current) =>
            current ? pickLatestGame(current, game) : game,
        )
    }, [game])

    useEffect(() => {
        if (strikeFlash === 0) return
        const timer = window.setTimeout(() => setStrikeFlash(0), 1200)
        return () => window.clearTimeout(timer)
    }, [strikeFlash])

    useEffect(() => {
        return () => {
            if (teamFlashTimer.current !== null) {
                window.clearTimeout(teamFlashTimer.current)
            }
        }
    }, [])

    usePoll(
        POLL_INTERVAL_MS,
        () => ({
            only: ['game', 'games'],
            preserveState: true,
            preserveScroll: true,
            showProgress: false,
            onSuccess: () => setConnection('live'),
            onHttpException: () => {
                setConnection('reconnecting')
            },
            onNetworkError: () => {
                setConnection('reconnecting')
            },
        }),
        {
            mode: 'rest',
            background: 'throttle',
        },
    )

    if (showSessions) {
        return (
            <AudienceSessions
                games={games}
                currentGameId={snapshot?.id ?? null}
                onClose={snapshot ? () => setShowSessions(false) : undefined}
            />
        )
    }

    if (!snapshot) {
        return (
            <AudienceLobby
                games={games}
                onShowSessions={() => setShowSessions(true)}
            />
        )
    }

    return (
        <div className="flex min-h-dvh flex-col">
            <Head title={`${snapshot.title} · Audience`} />
            <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-5 pb-8 sm:px-8">
                {strikeFlash > 0 && (
                    <div
                        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                        aria-hidden="true"
                    >
                        <div className="flex items-center justify-center gap-3 sm:gap-4">
                            {Array.from({ length: strikeFlash }, (_, i) => (
                                <div
                                    key={i}
                                    className="strike-flash"
                                    style={
                                        strikeFlash === 2
                                            ? { width: 'min(14rem, 42vw)' }
                                            : strikeFlash >= 3
                                              ? { width: 'min(10rem, 28vw)' }
                                              : undefined
                                    }
                                >
                                    <span
                                        className="strike-flash-x"
                                        style={
                                            strikeFlash === 2
                                                ? {
                                                      fontSize:
                                                          'clamp(5.5rem, 16vw, 9.5rem)',
                                                  }
                                                : strikeFlash >= 3
                                                  ? {
                                                        fontSize:
                                                            'clamp(4rem, 11vw, 7rem)',
                                                    }
                                                  : undefined
                                        }
                                    >
                                        X
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                        type="button"
                        className="btn btn-ghost min-h-9 px-3 py-1.5 text-sm"
                        onClick={() => setShowSessions(true)}
                    >
                        ← Back to sessions
                    </button>
                </div>
                <Scoreboard game={snapshot} compact={true} />

                {snapshot.status === 'pending' ? (
                    <section className="surface-card flex flex-1 flex-col items-center justify-center p-8 text-center">
                        <p className="eyebrow">Up next</p>
                        <h1 className="mt-3 font-display text-3xl uppercase leading-tight text-ink sm:text-4xl">
                            {snapshot.title}
                        </h1>
                        <p className="mt-3 text-base font-semibold text-ink-muted">
                            {snapshot.teams
                                .map((team) => team.name)
                                .join(' vs ')}
                        </p>
                        <p className="mt-5 text-sm text-ink-faint">
                            Waiting for the host to start the game…
                        </p>
                    </section>
                ) : snapshot.round === 'fast_money' && snapshot.fast_money ? (
                    <FastMoneyBoard
                        key={`fast-money-${snapshot.version}`}
                        game={snapshot}
                        variant="audience"
                    />
                ) : snapshot.question ? (
                    <GameBoard
                        key={`${snapshot.round}-${snapshot.question.number}`}
                        game={snapshot}
                        variant="audience"
                    />
                ) : null}
            </main>
        </div>
    )
}
