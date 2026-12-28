import { Head, usePoll } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import { FastMoneyBoard } from '../../components/FastMoneyBoard'
import { Brand } from '../../components/Brand'
import { GameBoard } from '../../components/GameBoard'
import { Scoreboard } from '../../components/Scoreboard'
import {
    awardSummary,
    pickLatestGame,
    roundLabel,
    teamName,
} from '../../lib/game'
import type { AudienceGame } from '../../types'

const POLL_INTERVAL_MS = 1300
const TEAM_FLASH_DELAY_MS = 1000

export default function AudienceGameShow({ game }: { game: AudienceGame }) {
    const [snapshot, setSnapshot] = useState(game)
    const latestVersion = useRef(game.version)
    const lastStrikeCount = useRef(game.strikes)
    const lastFastMoneyStrikeTotal = useRef(
        (game.fast_money?.p2_strike_counts ?? []).reduce(
            (total, count) => total + count,
            0,
        ),
    )
    const lastPhase = useRef(game.phase)
    const lastControllingTeamId = useRef(game.controlling_team_id)
    const lastRound = useRef(game.round)
    const teamFlashTimer = useRef<number | null>(null)
    const [strikeFlash, setStrikeFlash] = useState(0)
    const [roundFlash, setRoundFlash] = useState<string | null>(null)
    const [phaseFlash, setPhaseFlash] = useState<{
        eyebrow: string
        title: string
        sub: string
    } | null>(null)
    const [connection, setConnection] = useState<'live' | 'reconnecting'>(
        'live',
    )

    useEffect(() => {
        if (game.version < latestVersion.current) return
        if (
            game.round === 'main' &&
            lastRound.current === 'main' &&
            game.strikes > lastStrikeCount.current
        ) {
            setStrikeFlash((value) => value + 1)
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
            setStrikeFlash((value) => value + 1)
        }
        if (game.round !== lastRound.current) {
            setRoundFlash(game.round)
        }
        if (game.phase !== 'awaiting_play' && teamFlashTimer.current !== null) {
            window.clearTimeout(teamFlashTimer.current)
            teamFlashTimer.current = null
        }
        if (
            game.phase === 'awaiting_play' &&
            lastPhase.current !== 'awaiting_play'
        ) {
            if (teamFlashTimer.current !== null) {
                window.clearTimeout(teamFlashTimer.current)
            }
            const title = teamName(game.teams, game.controlling_team_id)
            const delay =
                lastPhase.current === 'awaiting_team' ? 0 : TEAM_FLASH_DELAY_MS
            teamFlashTimer.current = window.setTimeout(() => {
                setPhaseFlash({
                    eyebrow: 'Who got the answer',
                    title,
                    sub: 'Play or Pass?',
                })
                teamFlashTimer.current = null
            }, delay)
        }
        if (lastPhase.current === 'awaiting_play' && game.phase === 'open') {
            const passed =
                game.controlling_team_id !== lastControllingTeamId.current
            setPhaseFlash({
                eyebrow: 'Decision',
                title: passed ? 'Pass!' : 'Play!',
                sub: passed
                    ? `${teamName(game.teams, game.controlling_team_id)} plays`
                    : `${teamName(game.teams, game.controlling_team_id)} will play`,
            })
        }
        lastStrikeCount.current = game.strikes
        lastFastMoneyStrikeTotal.current = fastMoneyStrikeTotal
        lastPhase.current = game.phase
        lastControllingTeamId.current = game.controlling_team_id
        lastRound.current = game.round
        latestVersion.current = game.version
        setSnapshot((current) => pickLatestGame(current, game))
    }, [game])

    useEffect(() => {
        if (strikeFlash === 0) return
        const timer = window.setTimeout(() => setStrikeFlash(0), 1200)
        return () => window.clearTimeout(timer)
    }, [strikeFlash])

    useEffect(() => {
        if (!roundFlash) return
        const timer = window.setTimeout(() => setRoundFlash(null), 1800)
        return () => window.clearTimeout(timer)
    }, [roundFlash])

    useEffect(() => {
        if (!phaseFlash) return
        const timer = window.setTimeout(() => setPhaseFlash(null), 1800)
        return () => window.clearTimeout(timer)
    }, [phaseFlash])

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

    const award = awardSummary(snapshot)

    return (
        <div className="flex min-h-dvh flex-col">
            <Head title={`${snapshot.title} · Audience`} />
            <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-5 pb-8 sm:px-8">
                {strikeFlash > 0 && (
                    <div
                        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                        aria-hidden="true"
                    >
                        <div className="strike-flash">
                            <span className="strike-flash-x">X</span>
                        </div>
                    </div>
                )}
                {roundFlash && (
                    <div
                        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                        aria-hidden="true"
                    >
                        <div className="phase-flash">
                            <p className="phase-flash-eyebrow">Round</p>
                            <p className="phase-flash-title">
                                {roundLabel(roundFlash)}
                            </p>
                            <p className="phase-flash-sub">Get ready</p>
                        </div>
                    </div>
                )}
                {phaseFlash && (
                    <div
                        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                        aria-hidden="true"
                    >
                        <div className="phase-flash">
                            <p className="phase-flash-eyebrow">
                                {phaseFlash.eyebrow}
                            </p>
                            <p className="phase-flash-title">
                                {phaseFlash.title}
                            </p>
                            <p className="phase-flash-sub">{phaseFlash.sub}</p>
                        </div>
                    </div>
                )}
                <Scoreboard game={snapshot} compact />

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
