import { DEMO_ROOM_CODE } from '#/game/demo'
import type { RoomSnapshot } from '#/game/types'
import { Board } from './Board'
import { Brand } from './Brand'
import { DemoSeatBar } from './DemoSeatBar'
import { FinalResults } from './FinalResults'
import { GuessPanel } from './GuessPanel'
import { HostPanel } from './HostPanel'
import { RoundSummary } from './RoundSummary'
import { Scoreboard } from './Scoreboard'

export function GameScreen({ room }: { room: RoomSnapshot }) {
  const round = room.round
  const isPlaying = room.phase === 'playing' && round !== null
  const roundOver = isPlaying && round.stage === 'round_over'
  const finished = room.phase === 'finished'
  const showHostPanel = isPlaying && !roundOver && room.you.isHost
  const showGuessPanel = isPlaying && !roundOver
  const hasAside = showHostPanel || showGuessPanel

  return (
    <div className="min-h-dvh pb-16">
      <header className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
        <Brand compact />
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip normal-case tracking-[0.08em]">
            Room{' '}
            <strong className="font-display tracking-[0.16em] text-ink">
              {room.code}
            </strong>
          </span>
          <span className="chip chip-accent">
            Round {room.roundIndex + 1} / {room.roundCount}
          </span>
          {room.phase === 'playing' && (
            <span className="chip chip-live">
              <span className="pulse-dot" aria-hidden="true" />
              Live
            </span>
          )}
          {finished && <span className="chip chip-accent">Final</span>}
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        {import.meta.env.DEV && room.code === DEMO_ROOM_CODE && (
          <DemoSeatBar room={room} />
        )}
        <Scoreboard room={room} />

        <div
          className={`mt-4 grid gap-4 sm:mt-5 ${
            hasAside
              ? 'lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]'
              : ''
          }`}
        >
          <div className="min-w-0">
            <Board room={room} />
            {roundOver && <RoundSummary room={room} />}
            {finished && <FinalResults room={room} />}
          </div>

          {hasAside && (
            <div className="flex min-w-0 flex-col gap-4">
              {showHostPanel && <HostPanel room={room} />}
              {showGuessPanel && <GuessPanel room={room} />}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
