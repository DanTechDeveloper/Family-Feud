import { useState } from 'react'
import type { RoomSnapshot } from '#/game/types'
import { nextTeam, teamName } from '#/lib/room-client'
import { useRoomAction } from '#/lib/use-room-action'

export function HostPanel({ room }: { room: RoomSnapshot }) {
  const round = room.round
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const {
    run,
    pending: busy,
    error,
    clearError,
  } = useRoomAction(room.code, room.version)

  if (!round || room.phase !== 'playing' || round.stage === 'round_over') {
    return null
  }

  const pending = room.guesses.pendingForHost ?? []
  const selectedGuess = pending.find((guess) => guess.id === selectedId) ?? null
  const hiddenAnswers = round.answers.filter(
    (answer) => !answer.revealed && answer.visible,
  )
  const controllingTeam = teamName(room.teams, round.controllingTeamId)
  const stealTeam =
    (round.stealTeamId ? teamName(room.teams, round.stealTeamId) : null) ??
    nextTeam(room.teams, round.controllingTeamId)?.name ??
    'the other team'

  function selectGuess(guessId: string) {
    clearError()
    setSelectedId((current) => (current === guessId ? null : guessId))
  }

  function accept(answerIndex: number) {
    if (!selectedGuess) return
    if (round?.stage === 'steal') {
      run(
        { type: 'acceptSteal', guessId: selectedGuess.id, answerIndex },
        { onSuccess: () => setSelectedId(null) },
      )
    } else {
      run(
        { type: 'revealAnswer', guessId: selectedGuess.id, answerIndex },
        { onSuccess: () => setSelectedId(null) },
      )
    }
  }

  function recordStrike() {
    run({ type: 'recordStrike' }, { onSuccess: () => setSelectedId(null) })
  }

  function failSteal() {
    run({ type: 'failSteal' }, { onSuccess: () => setSelectedId(null) })
  }

  const isSteal = round.stage === 'steal'
  const pendingTeamName = isSteal ? stealTeam : controllingTeam

  return (
    <aside className="surface-card p-4 sm:p-5" aria-label="Host controls">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Only you can see this</p>
          <h2 className="mt-1 font-display text-xl uppercase text-ink">
            Host controls
          </h2>
        </div>
        <span className="chip flex-none">{pending.length} waiting</span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        {isSteal
          ? 'Judge the steal: pick a guess, then tap the tile it matches. If it misses, call the steal missed.'
          : 'Pick a pending guess, then tap the tile it matches. Record a strike for an answer that is not on the board.'}
      </p>

      <div className="mt-4">
        <h3 className="text-[0.68rem] font-extrabold uppercase tracking-[0.18em] text-ink-faint">
          Pending guesses
        </h3>
        {pending.length === 0 ? (
          <div className="mt-2 rounded-2xl border border-dashed border-border bg-canvas/40 p-4 text-sm leading-relaxed text-ink-muted">
            {isSteal
              ? `${stealTeam} can send one steal guess from a phone.`
              : `No guesses waiting yet. Players on ${controllingTeam} send guesses from their phones.`}
          </div>
        ) : (
          <ul className="mt-2 space-y-2">
            {pending.map((guess) => {
              const selected = selectedGuess?.id === guess.id
              return (
                <li key={guess.id}>
                  <button
                    type="button"
                    className={`guess-choice ${selected ? 'guess-choice-selected' : ''}`}
                    aria-pressed={selected}
                    disabled={busy}
                    onClick={() => selectGuess(guess.id)}
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-[1.02rem] font-extrabold leading-snug text-ink">
                        “{guess.text}”
                      </span>
                      <span className="mt-0.5 block text-xs font-semibold text-ink-faint">
                        {guess.displayName} ·{' '}
                        {teamName(room.teams, guess.teamId)}
                      </span>
                    </span>
                    <span
                      className={`chip flex-none px-2 py-0.5 text-[0.58rem] ${
                        selected ? 'chip-accent' : ''
                      }`}
                    >
                      {selected ? 'Selected' : 'Choose'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {selectedGuess && (
        <div className="animate-pop mt-4 rounded-2xl border border-accent/35 bg-accent/[0.06] p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[0.68rem] font-extrabold uppercase tracking-[0.18em] text-accent-soft">
                {isSteal ? 'Steal guess selected' : 'Guess selected'}
              </h3>
              <p className="mt-1 text-sm font-bold leading-snug text-ink">
                Which tile matches “{selectedGuess.text}”?
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost min-h-9 flex-none px-2 py-1 text-xs"
              disabled={busy}
              onClick={() => setSelectedId(null)}
            >
              Cancel
            </button>
          </div>
          <div
            className="mt-3 space-y-2"
            role="group"
            aria-label="Hidden answer key"
          >
            {hiddenAnswers.map((answer) => (
              <button
                key={answer.index}
                type="button"
                className="answer-choice"
                disabled={busy}
                aria-label={`Accept ${selectedGuess.text} as ${answer.text ?? 'hidden answer'} for ${answer.points ?? 0} points`}
                onClick={() => accept(answer.index)}
              >
                <span className="min-w-0 flex-1 break-words text-[0.95rem] leading-snug">
                  {answer.text}
                </span>
                <span className="answer-choice-points">
                  {answer.points}
                  <span className="ml-1 font-sans text-[0.55rem] font-extrabold tracking-wider">
                    PTS
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p className="error-banner mt-3" role="alert">
          {error}
        </p>
      )}

      <div className="mt-4 border-t border-border/70 pt-4">
        {isSteal ? (
          <>
            <button
              type="button"
              className="btn btn-danger w-full"
              disabled={busy}
              onClick={failSteal}
            >
              {busy ? 'Updating the board…' : 'Steal missed'}
            </button>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              No match? {controllingTeam} keeps the {round.bank}-point bank and
              the round ends.
            </p>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-danger w-full"
              disabled={busy}
              onClick={recordStrike}
            >
              <span className="font-display text-base" aria-hidden="true">
                ✕
              </span>
              {busy ? 'Updating the board…' : 'Record a strike'}
            </button>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              {round.strikes === 2
                ? `One more strike opens a steal chance for ${stealTeam}.`
                : `A strike clears waiting guesses. Three strikes opens one steal for ${stealTeam}.`}
            </p>
          </>
        )}
        <p className="mt-3 text-[0.68rem] leading-relaxed text-ink-faint">
          Pending team:{' '}
          <strong className="text-ink-muted">{pendingTeamName}</strong>. The
          board updates for everyone as soon as you act.
        </p>
      </div>
    </aside>
  )
}
