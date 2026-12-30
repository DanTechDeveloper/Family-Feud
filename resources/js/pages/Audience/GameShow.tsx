import { Head, usePoll } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '../../components/Brand'
import { FastMoneyBoard } from '../../components/FastMoneyBoard'
import { GameBoard } from '../../components/GameBoard'
import { Scoreboard } from '../../components/Scoreboard'
import { pickLatestGame, roundLabel, teamName } from '../../lib/game'
import type { AudienceGame } from '../../types'

const POLL_INTERVAL_MS = 1300

type AwardFlash = { eyebrow: string; title: string; sub: string }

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

function awardKeyOf(g: AudienceGame): string | null {
    if (g.round === 'main' && g.phase === 'question_over' && g.last_award) {
        return `award:${g.question?.number ?? 0}:${g.last_award.team_id}:${g.last_award.reason}:${g.last_award.amount}`
    }
    if (g.status === 'finished') {
        return `finished:${g.version}:${g.round}`
    }
    if (g.round === 'fast_money' && g.phase === 'fast_money_results') {
        return `fm:${g.version}`
    }
    return null
}

function awardFlashOf(g: AudienceGame): AwardFlash | null {
    if (g.round === 'main' && g.phase === 'question_over' && g.last_award) {
        const team = teamName(g.teams, g.last_award.team_id)
        const points = g.last_award.amount
        if (g.last_award.reason === 'steal') {
            return {
                eyebrow: 'Steal!',
                title: team,
                sub: `Takes ${points} pts`,
            }
        }
        if (g.last_award.reason === 'steal_failed') {
            return {
                eyebrow: 'Steal failed',
                title: team,
                sub: `Keeps ${points} pts`,
            }
        }
        return {
            eyebrow: 'Board cleared!',
            title: team,
            sub: `Wins ${points} pts`,
        }
    }
    if (
        g.round === 'fast_money' &&
        (g.phase === 'fast_money_results' || g.status === 'finished')
    ) {
        const team = g.fast_money?.team_name ?? 'Fast Money'
        const total = g.fast_money?.combined_total ?? 0
        return { eyebrow: 'Fast Money', title: team, sub: `${total} pts total` }
    }
    if (g.status === 'finished') {
        const winners = g.teams
            .filter((t) => g.winner_team_ids.includes(t.id))
            .map((t) => t.name)
        if (winners.length > 1) {
            return {
                eyebrow: 'Game over',
                title: 'Tie game',
                sub: winners.join(' & '),
            }
        }
        if (winners.length === 1) {
            return { eyebrow: 'Game over', title: winners[0], sub: 'Winner!' }
        }
    }
    return null
}

function AudienceLobby() {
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
                </section>
            </main>
        </div>
    )
}

export default function AudienceGameShow({
    game,
}: {
    game: AudienceGame | null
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
    const lastAwardKey = useRef<string | null>(game ? awardKeyOf(game) : null)
    const teamFlashTimer = useRef<number | null>(null)
    const [strikeFlash, setStrikeFlash] = useState(0)
    const [awardFlash, setAwardFlash] = useState<AwardFlash | null>(null)
    const [connection, setConnection] = useState<'live' | 'reconnecting'>(
        'live',
    )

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
        if (
            game.round === 'fast_money' &&
            lastRound.current === 'fast_money'
        ) {
            if (fmJudged.noMatch > lastFmNoMatch.current) {
                playStrikeSfx()
            } else if (fmJudged.matched > lastFmMatched.current) {
                playCorrectSfx()
            }
        }
        const awardKey = awardKeyOf(game)
        if (awardKey && awardKey !== lastAwardKey.current) {
            const flash = awardFlashOf(game)
            if (flash) setAwardFlash(flash)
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
        lastAwardKey.current = awardKey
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
        if (!awardFlash) return
        const timer = window.setTimeout(() => setAwardFlash(null), 1800)
        return () => window.clearTimeout(timer)
    }, [awardFlash])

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
            only: ['game'],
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

    if (!snapshot) {
        return <AudienceLobby />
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
                {awardFlash && (
                    <div
                        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                        aria-hidden="true"
                    >
                        <div className="phase-flash">
                            <p className="phase-flash-eyebrow">
                                {awardFlash.eyebrow}
                            </p>
                            <p className="phase-flash-title">
                                {awardFlash.title}
                            </p>
                            <p className="phase-flash-sub">{awardFlash.sub}</p>
                        </div>
                    </div>
                )}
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
