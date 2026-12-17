import { useState } from 'react'
import type { FormEvent } from 'react'
import { MAX_GUESS_LENGTH } from '#/game/constants'
import type { RoomSnapshot, SnapshotRound } from '#/game/types'
import { nextTeam, teamName, teamPillClass } from '#/lib/room-client'
import { useRoomAction } from '#/lib/use-room-action'

export function GuessPanel({ room }: { room: RoomSnapshot }) {
  const round = room.round
  if (!round || room.phase !== 'playing' || round.stage === 'round_over') {
    return null
  }

  const activeTeamId = round.activeTeamId
  if (activeTeamId && room.you.teamId === activeTeamId) {
    return (
      <TeamGuessCard
        key={`${room.roundIndex}-${round.stage}`}
        room={room}
        round={round}
        activeTeamId={activeTeamId}
      />
    )
  }

  return <TurnInfoCard room={room} round={round} />
}

function TeamGuessCard({
  room,
  round,
  activeTeamId,
}: {
  room: RoomSnapshot
  round: SnapshotRound
  activeTeamId: string
}) {
  const [text, setText] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const { run, pending, error, clearError } = useRoomAction(
    room.code,
    room.version,
  )

  const pendingGuess = room.guesses.mine.find(
    (guess) => guess.status === 'pending',
  )
  const lastResolved = [...room.guesses.mine]
    .reverse()
    .find((guess) => guess.status !== 'pending')
  const isSteal = round.stage === 'steal'
  const hostName =
    room.players.find((player) => player.isHost)?.displayName ?? 'the host'
  const activeName = teamName(room.teams, activeTeamId)
  const shownError = localError ?? error

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError(null)
    if (text.trim().length === 0) {
      setLocalError('Type your guess first.')
      return
    }
    run({ type: 'submitGuess', text }, { onSuccess: () => setText('') })
  }

  if (pendingGuess) {
    return (
      <section
        className="surface-card animate-pop p-4 sm:p-5"
        aria-label="Your guess status"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="eyebrow">
              {isSteal ? 'Steal guess sent' : 'Guess sent'}
            </p>
            <h2 className="mt-1 font-display text-xl uppercase text-ink">
              Waiting for the host
            </h2>
          </div>
          <span className={teamPillClass(room.teams, room.you.teamId)}>
            {activeName}
          </span>
        </div>
        <blockquote className="mt-3 rounded-2xl border border-border-strong bg-canvas/50 px-4 py-3 text-lg font-extrabold leading-snug text-ink">
          “{pendingGuess.text}”
        </blockquote>
        <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-ink-muted">
          <span
            className="pulse-dot mt-1.5 flex-none text-accent"
            aria-hidden="true"
          />
          <span>
            {room.you.isHost
              ? 'Your guess is in the host queue. Use Host controls to accept it or record a strike.'
              : `The host reads it, then accepts the matching tile or records a strike.`}
          </span>
        </p>
        {lastResolved && (
          <p className="mt-3 text-xs text-ink-faint">
            Previous guess: “{lastResolved.text}” was{' '}
            {lastResolved.status === 'accepted'
              ? 'accepted'
              : 'not on the board'}
            .
          </p>
        )}
        <p className="sr-only" role="status">
          Guess sent. Waiting for {hostName} to judge it.
        </p>
      </section>
    )
  }

  return (
    <section className="surface-card p-4 sm:p-5" aria-label="Send a guess">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="eyebrow">
            {isSteal ? 'Steal chance' : 'Your team is up'}
          </p>
          <h2 className="mt-1 font-display text-xl uppercase text-ink">
            {isSteal ? 'Send a steal guess' : 'Send a guess'}
          </h2>
        </div>
        <span className={teamPillClass(room.teams, room.you.teamId)}>
          {activeName}
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        {isSteal
          ? 'One matching guess steals the bank. Say it out loud, then send it — the host makes the call.'
          : 'Say it out loud, then send it. The host decides if it matches a hidden answer.'}
      </p>

      {lastResolved && (
        <div
          className={`mt-3 rounded-xl border px-3 py-2 text-sm font-semibold leading-snug ${
            lastResolved.status === 'accepted'
              ? 'border-success/40 bg-success/10 text-success'
              : 'border-danger/40 bg-danger/10 text-[#ffd5da]'
          }`}
        >
          {lastResolved.status === 'accepted'
            ? `Accepted: “${lastResolved.text}” made the board.`
            : `Not on the board: “${lastResolved.text}”. Try another!`}
        </div>
      )}

      <form className="mt-4 space-y-3" onSubmit={handleSubmit} noValidate>
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="guess-input" className="field-label">
              Your guess
            </label>
            <span className="mb-1.5 text-[0.68rem] font-semibold text-ink-faint">
              {text.length}/{MAX_GUESS_LENGTH}
            </span>
          </div>
          <input
            id="guess-input"
            name="guess"
            className="text-field"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              if (localError) setLocalError(null)
              if (error) clearError()
            }}
            placeholder={
              isSteal ? 'Type your steal guess…' : 'Type your answer…'
            }
            maxLength={MAX_GUESS_LENGTH}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="send"
            disabled={pending}
          />
        </div>
        {shownError && (
          <p className="error-banner" role="alert">
            {shownError}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary w-full"
          disabled={pending || text.trim().length === 0}
        >
          {pending ? 'Sending…' : isSteal ? 'Send steal guess' : 'Send guess'}
        </button>
      </form>
    </section>
  )
}

function TurnInfoCard({
  room,
  round,
}: {
  room: RoomSnapshot
  round: SnapshotRound
}) {
  const controllingName = teamName(room.teams, round.controllingTeamId)
  const stealTeamId =
    round.stealTeamId ??
    nextTeam(room.teams, round.controllingTeamId)?.id ??
    null
  const stealName = teamName(room.teams, stealTeamId)
  const isSteal = round.stage === 'steal'
  const isSpectator = room.you.teamId === null
  const myTeamName = room.you.teamId
    ? teamName(room.teams, room.you.teamId)
    : null

  let eyebrow = 'Round update'
  let title = `${controllingName} is on the board`
  let body = `Watch the board. If ${controllingName} hits three strikes, ${stealName} gets one steal.`

  if (isSteal) {
    eyebrow = 'Steal chance'
    title = `${stealName} has the steal`
    body = `One guess decides it. Match a hidden tile and ${stealName} takes the bank; miss and ${controllingName} keeps it.`
  }
  if (isSpectator) {
    eyebrow = 'Spectating'
    title = isSteal
      ? `${stealName} is going for the steal`
      : `${controllingName} is on the board`
    body = isSteal
      ? `${stealName} gets one guess to steal the round. You're watching this one from the sidelines.`
      : `Only players on ${controllingName} can send guesses this round. Cheer them on!`
  } else if (isSteal && room.you.teamId !== stealTeamId) {
    body = `${stealName} has one guess to steal the round. Hold tight — the board will settle it.`
  } else if (!isSteal && room.you.teamId !== round.controllingTeamId) {
    title = `${myTeamName}, get ready`
    body = `${controllingName} is guessing now. Three strikes opens one steal for ${stealName}.`
  }

  return (
    <section className="surface-card p-4 sm:p-5" aria-label="Round update">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-1 font-display text-xl uppercase leading-tight text-ink">
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{body}</p>
      <div className="mt-3 flex items-center gap-2 border-t border-border/70 pt-3 text-xs font-semibold text-ink-faint">
        <span className={teamPillClass(room.teams, room.you.teamId)}>
          {isSpectator ? 'Spectating' : `You: ${myTeamName}`}
        </span>
        <span>Only the active team can send guesses.</span>
      </div>
    </section>
  )
}
