import { Head, usePoll } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '../../components/Brand'
import { GameBoard } from '../../components/GameBoard'
import { Scoreboard } from '../../components/Scoreboard'
import {
    awardSummary,
    phaseLabel,
    pickLatestGame,
    winnerNames,
} from '../../lib/game'
import type { AudienceGame } from '../../types'

const POLL_INTERVAL_MS = 1300

export default function AudienceGameShow({ game }: { game: AudienceGame }) {
    const [snapshot, setSnapshot] = useState(game)
    const latestVersion = useRef(game.version)
    const lastStrikeCount = useRef(game.strikes)
    const [strikeFlash, setStrikeFlash] = useState(0)
    const [connection, setConnection] = useState<'live' | 'reconnecting'>(
        'live',
    )
    const finished = snapshot.status === 'finished'

    useEffect(() => {
        if (game.version < latestVersion.current) return
        if (game.strikes > lastStrikeCount.current) {
            setStrikeFlash((value) => value + 1)
        }
        lastStrikeCount.current = game.strikes
        latestVersion.current = game.version
        setSnapshot((current) => pickLatestGame(current, game))
    }, [game])

    useEffect(() => {
        if (strikeFlash === 0) return
        const timer = window.setTimeout(() => setStrikeFlash(0), 1200)
        return () => window.clearTimeout(timer)
    }, [strikeFlash])

    const { stop } = usePoll(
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
            autoStart: game.status !== 'finished',
        },
    )

    useEffect(() => {
        if (finished) {
            stop()
        }
    }, [finished, stop])

    const award = awardSummary(snapshot)
    const winners = winnerNames(snapshot)

    return (
        <div className="flex min-h-dvh flex-col">
            <Head title={`${snapshot.title} · Audience`} />
            <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
                <Brand compact />
                <div className="flex flex-wrap items-center gap-2">
                    <span className="chip chip-accent">{snapshot.title}</span>
                    {snapshot.status === 'finished' ? (
                        <span className="chip">Final</span>
                    ) : (
                        <span
                            className={`chip ${
                                connection === 'live'
                                    ? 'chip-live'
                                    : 'text-accent-soft'
                            }`}
                            role="status"
                        >
                            {connection === 'live' && (
                                <span
                                    className="pulse-dot"
                                    aria-hidden="true"
                                />
                            )}
                            {connection === 'live' ? 'Live' : 'Reconnecting…'}
                        </span>
                    )}
                </div>
            </header>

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
                <Scoreboard game={snapshot} />

                {snapshot.status === 'finished' && winners.length > 0 && (
                    <section
                        className="surface-card animate-pop border-accent/50 p-5 text-center"
                        role="status"
                    >
                        <p className="eyebrow">Final result</p>
                        <p className="mt-2 font-display text-2xl uppercase text-accent sm:text-3xl">
                            {winners.length > 1
                                ? `Tie: ${winners.join(' & ')}`
                                : `${winners[0]} wins`}
                        </p>
                    </section>
                )}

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
                ) : snapshot.question ? (
                    <GameBoard game={snapshot} variant="audience" />
                ) : null}

                <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-ink-faint">
                    <span>
                        Question {snapshot.question?.number ?? 0} of{' '}
                        {snapshot.question_count}
                    </span>
                    <span className={snapshot.phase === 'steal' ? 'font-extrabold text-danger' : ''}>
                        {snapshot.status === 'finished'
                            ? 'Game complete'
                            : phaseLabel(snapshot.phase)}
                    </span>
                </footer>

                {award && snapshot.status !== 'finished' && (
                    <p className="sr-only" role="status">
                        {award}
                    </p>
                )}
            </main>
        </div>
    )
}
