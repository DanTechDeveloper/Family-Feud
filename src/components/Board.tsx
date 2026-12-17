import type { RoomSnapshot, SnapshotAnswer, SnapshotRound } from '#/game/types'
import { teamName } from '#/lib/room-client'

const HIDDEN_BAR_WIDTHS = ['30%', '22%', '34%', '18%', '26%']

export function Board({ room }: { room: RoomSnapshot }) {
  const round = room.round
  if (!round) return null

  const roundIsOver = round.stage === 'round_over' || room.phase === 'finished'
  const boardClosed = roundIsOver
  const activeName = round.activeTeamId
    ? teamName(room.teams, round.activeTeamId)
    : null
  const stealName = round.stealTeamId
    ? teamName(room.teams, round.stealTeamId)
    : null

  return (
    <section
      className="board-shell animate-rise"
      aria-labelledby="board-question"
    >
      <div className="board-face">
        <div className="board-content">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-board-deep/55 px-3 py-1 text-[0.68rem] font-extrabold uppercase tracking-[0.18em] text-white/90">
              Round {room.roundIndex + 1}
              <span className="text-white/40">/</span>
              {room.roundCount}
            </span>
            <StageChip stage={round.stage} />
          </div>

          <p className="mt-4 text-[0.66rem] font-extrabold uppercase tracking-[0.22em] text-board-glow">
            Question
          </p>
          <h2
            id="board-question"
            className="board-question mt-2 text-[1.45rem] uppercase sm:text-[1.9rem] lg:text-[2.05rem]"
          >
            {round.question}
          </h2>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 rounded-2xl border border-board-glow/35 bg-board-deep/50 px-3 py-1.5">
              <span className="text-[0.64rem] font-extrabold uppercase tracking-[0.2em] text-board-glow">
                Bank
              </span>
              <span className="font-display text-2xl leading-none text-accent">
                {round.bank}
              </span>
              <span className="text-[0.64rem] font-bold uppercase tracking-[0.14em] text-board-ink/70">
                pts
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[0.64rem] font-extrabold uppercase tracking-[0.2em] text-board-glow">
                Strikes
              </span>
              <Strikes count={round.strikes} />
            </div>
          </div>

          {round.stage === 'steal' && stealName && (
            <div
              className="steal-banner mt-4 flex flex-wrap items-center gap-x-3 gap-y-1"
              role="status"
            >
              <span className="font-display text-sm uppercase tracking-[0.04em]">
                Steal chance
              </span>
              <span className="text-sm font-extrabold leading-snug">
                {stealName}{' '}
                {round.bank > 0
                  ? `has one guess to steal the ${round.bank}-point bank — and the matched tile's points.`
                  : 'has one steal guess. Match a tile to take its points.'}
              </span>
            </div>
          )}

          <ol
            className="mt-4 space-y-2 sm:mt-5 sm:space-y-2.5"
            aria-label="Answer board"
          >
            {round.answers.map((answer) => (
              <AnswerTile
                key={answer.index}
                answer={answer}
                boardClosed={boardClosed}
              />
            ))}
          </ol>

          {roundIsOver && (
            <p className="mt-4 text-center text-xs font-bold uppercase tracking-[0.16em] text-board-ink/65">
              {room.phase === 'finished'
                ? 'Final board · all answers revealed'
                : 'Round over · all answers revealed · read-only'}
            </p>
          )}
          {activeName && round.stage === 'open' && (
            <p className="sr-only" role="status">
              {activeName} is on the board.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

function StageChip({ stage }: { stage: SnapshotRound['stage'] }) {
  if (stage === 'open') {
    return (
      <span className="chip chip-live">
        <span className="pulse-dot" aria-hidden="true" />
        Open play
      </span>
    )
  }
  if (stage === 'steal') {
    return <span className="chip chip-accent">Steal chance</span>
  }
  return <span className="chip">Round complete</span>
}

function Strikes({ count }: { count: number }) {
  return (
    <div
      className="flex items-center gap-1.5"
      role="img"
      aria-label={`${count} of 3 strikes`}
    >
      {[0, 1, 2].map((slot) => (
        <span
          key={slot}
          className={`strike-slot ${slot < count ? 'strike-slot-filled' : ''}`}
          aria-hidden="true"
        >
          ✕
        </span>
      ))}
    </div>
  )
}

type TileState = 'hidden' | 'revealed' | 'key' | 'unscored'

function AnswerTile({
  answer,
  boardClosed,
}: {
  answer: SnapshotAnswer
  boardClosed: boolean
}) {
  let state: TileState
  if (!answer.visible) {
    state = 'hidden'
  } else if (answer.revealed) {
    state = 'revealed'
  } else if (boardClosed) {
    state = 'unscored'
  } else {
    state = 'key'
  }

  if (state === 'hidden') {
    return (
      <li
        className="tile tile-hidden"
        data-tile="hidden"
        data-answer-index={answer.index}
      >
        <span className="tile-index" aria-hidden="true">
          {answer.index + 1}
        </span>
        <span className="tile-dashes" aria-hidden="true">
          {HIDDEN_BAR_WIDTHS.map((width, bar) => (
            <span key={bar} style={{ width, flexGrow: 0, flexShrink: 1 }} />
          ))}
        </span>
        <span className="tile-points tile-points-hidden" aria-hidden="true">
          ?
        </span>
        <span className="sr-only">Answer {answer.index + 1}: hidden</span>
      </li>
    )
  }

  const tileClass =
    state === 'revealed'
      ? 'tile-revealed'
      : state === 'key'
        ? 'tile-key'
        : 'tile-unscored'
  const pointsClass =
    state === 'revealed'
      ? 'tile-points-revealed'
      : state === 'key'
        ? 'tile-points-key'
        : 'tile-points-muted'
  const textClass =
    state === 'key'
      ? 'text-accent-soft'
      : state === 'unscored'
        ? 'text-[#d6e4ff]'
        : 'text-board-ink'

  return (
    <li
      className={`tile ${tileClass}`}
      data-tile={state}
      data-answer-index={answer.index}
    >
      <span className="tile-index" aria-hidden="true">
        {answer.index + 1}
      </span>
      <span
        className={`min-w-0 flex-1 break-words text-[0.98rem] font-extrabold leading-tight sm:text-[1.2rem] ${textClass}`}
      >
        <span className="sr-only">Answer {answer.index + 1}: </span>
        {answer.text}
      </span>
      {state === 'key' && (
        <span
          className="hidden flex-none rounded-md border border-accent/45 bg-accent/10 px-1.5 py-0.5 text-[0.56rem] font-extrabold uppercase tracking-[0.14em] text-accent-soft sm:inline-flex"
          aria-hidden="true"
        >
          Key
        </span>
      )}
      <span className={`tile-points ${pointsClass}`}>
        {answer.points}
        <small>PTS</small>
      </span>
    </li>
  )
}
