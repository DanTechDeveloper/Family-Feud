import { useState } from 'react'
import type { FormEvent } from 'react'
import { phaseLabel } from '../lib/game'
import type {
    AudienceGame,
    FastMoneyHostQuestion,
    FastMoneyPlayerAnswer,
    HostGame,
} from '../types'

const HIDDEN_BAR_WIDTHS = ['30%', '22%', '34%', '18%', '26%', '24%']

type FastMoneyBoardProps = {
    game: HostGame | AudienceGame
    variant: 'audience' | 'host'
    busy?: boolean
    onSetup?: (playerOneName: string, playerTwoName: string) => void
    onSubmitAnswers?: (answers: string[]) => void
    onJudge?: (gameAnswerId: number | null) => void
    canUndo?: boolean
    undoLabel?: string | null
    onUndo?: () => void
}

export function FastMoneyBoard({
    game,
    variant,
    busy = false,
    onSetup,
    onSubmitAnswers,
    onJudge,
    canUndo = false,
    undoLabel = null,
    onUndo,
}: FastMoneyBoardProps) {
    const isHost = variant === 'host'
    const hostGame = isHost ? (game as HostGame) : null
    const fastMoney = isHost
        ? hostGame?.fast_money
        : (game as AudienceGame).fast_money

    const [playerOneName, setPlayerOneName] = useState(
        hostGame?.fast_money?.player_one_name ??
            hostGame?.fast_money?.team_members?.[0] ??
            '',
    )
    const [playerTwoName, setPlayerTwoName] = useState(
        hostGame?.fast_money?.player_two_name ??
            hostGame?.fast_money?.team_members?.[1] ??
            '',
    )
    const [answers, setAnswers] = useState<string[]>(() =>
        (fastMoney?.questions ?? []).map(() => ''),
    )
    const [pendingJudge, setPendingJudge] = useState<number | null | undefined>(
        undefined,
    )

    if (!fastMoney) return null

    const phase = game.phase
    const isSetup = phase === 'fast_money_setup'
    const isP1Answers = phase === 'fast_money_p1_answers'
    const isP2Answers = phase === 'fast_money_p2_answers'
    const isAnswerPhase = isP1Answers || isP2Answers
    const isP1Reveal = phase === 'fast_money_p1_reveal'
    const isP2Reveal = phase === 'fast_money_p2_reveal'
    const isRevealPhase = isP1Reveal || isP2Reveal
    const isResults =
        phase === 'fast_money_results' || game.status === 'finished'
    const judgingPlayer = isP1Reveal ? 1 : isP2Reveal ? 2 : null
    const judgingIndex =
        judgingPlayer !== null ? (game.current_question_index ?? 0) : null
    const judgingHostQuestion =
        isHost && judgingIndex !== null
            ? (fastMoney.questions[judgingIndex] as
                  FastMoneyHostQuestion | undefined)
            : undefined

    const p1Name = fastMoney.player_one_name ?? 'Player 1'
    const p2Name = fastMoney.player_two_name ?? 'Player 2'
    const enteringPlayerName = isP2Answers ? p2Name : p1Name
    const judgingName = judgingPlayer === 1 ? p1Name : p2Name
    const judgingAnswer = judgingHostQuestion
        ? judgingPlayer === 1
            ? judgingHostQuestion.player_one
            : judgingHostQuestion.player_two
        : null
    const pendingKeyAnswer =
        pendingJudge !== undefined && pendingJudge !== null
            ? judgingHostQuestion?.answers.find(
                  (answer) => answer.id === pendingJudge,
              )
            : undefined
    const pendingLabel =
        pendingJudge === null
            ? 'No match · 0 pts'
            : pendingKeyAnswer
              ? `${pendingKeyAnswer.text} · ${pendingKeyAnswer.points} pts`
              : null
    const showAnswerRows =
        !isSetup && (isHost ? isRevealPhase || isResults : true)

    function submitSetup(event: FormEvent) {
        event.preventDefault()
        if (busy) return
        onSetup?.(playerOneName.trim(), playerTwoName.trim())
    }

    function submitAnswers(event: FormEvent) {
        event.preventDefault()
        if (busy) return
        onSubmitAnswers?.(answers.map((answer) => answer.trim()))
    }

    function setAnswerAt(index: number, value: string) {
        setAnswers((current) =>
            current.map((answer, answerIndex) =>
                answerIndex === index ? value : answer,
            ),
        )
    }

    return (
        <section
            className="board-shell animate-rise board-fast-money"
            aria-label="Fast Money board"
        >
            <div className="board-face">
                <div className="board-content">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-board-deep/55 px-3 py-1 text-[0.68rem] font-extrabold uppercase tracking-[0.18em] text-white/90">
                            Fast Money
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="chip chip-accent">
                                {game.status === 'finished'
                                    ? 'Fast Money complete'
                                    : phaseLabel(phase)}
                            </span>
                            {isHost && canUndo && onUndo && (
                                <button
                                    type="button"
                                    className="btn btn-secondary px-3 py-2 text-[0.72rem]"
                                    disabled={busy}
                                    onClick={onUndo}
                                    aria-label={
                                        undoLabel
                                            ? `Undo ${undoLabel}`
                                            : 'Undo last action'
                                    }
                                >
                                    Undo{undoLabel ? ` ${undoLabel}` : ''}
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <h2 className="board-question text-[1.2rem] uppercase sm:text-[1.5rem]">
                            {fastMoney.team_name ?? 'Fast Money'}
                        </h2>
                        {(fastMoney.player_one_name ||
                            fastMoney.player_two_name) && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[0.68rem] font-extrabold uppercase tracking-[0.12em] text-board-ink/80">
                                <span>{p1Name}</span>
                                <span className="text-board-glow/60">then</span>
                                <span>{p2Name}</span>
                            </div>
                        )}
                    </div>

                    {isSetup &&
                        (isHost && hostGame?.fast_money ? (
                            <form
                                onSubmit={submitSetup}
                                className="mt-3 rounded-2xl border border-board-glow/30 bg-board-deep/45 p-3"
                            >
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <div>
                                        <label
                                            htmlFor="fm_player_one"
                                            className="field-label"
                                        >
                                            Player 1 (first)
                                        </label>
                                        <input
                                            id="fm_player_one"
                                            className="text-field"
                                            value={playerOneName}
                                            onChange={(event) =>
                                                setPlayerOneName(
                                                    event.target.value,
                                                )
                                            }
                                            required
                                            maxLength={100}
                                            disabled={busy}
                                            placeholder="Player 1 name"
                                        />
                                    </div>
                                    <div>
                                        <label
                                            htmlFor="fm_player_two"
                                            className="field-label"
                                        >
                                            Player 2 (second)
                                        </label>
                                        <input
                                            id="fm_player_two"
                                            className="text-field"
                                            value={playerTwoName}
                                            onChange={(event) =>
                                                setPlayerTwoName(
                                                    event.target.value,
                                                )
                                            }
                                            required
                                            maxLength={100}
                                            disabled={busy}
                                            placeholder="Player 2 name"
                                        />
                                    </div>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                    <span />
                                    <button
                                        type="submit"
                                        className="btn btn-primary w-full sm:w-auto"
                                        disabled={busy}
                                    >
                                        Confirm players
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="mt-3 rounded-2xl border border-board-glow/30 bg-board-deep/45 p-4 text-center">
                                <p className="text-sm font-extrabold uppercase tracking-[0.16em] text-board-ink/85">
                                    Waiting for host to confirm players…
                                </p>
                            </div>
                        ))}

                    {isAnswerPhase && isHost && (
                        <form
                            onSubmit={submitAnswers}
                            className="mt-3 space-y-2"
                        >
                            <h3 className="text-sm font-extrabold uppercase leading-snug text-board-ink">
                                Enter {enteringPlayerName}&apos;s 5 answers
                            </h3>
                            <div className="space-y-1.5">
                                {fastMoney.questions.map((question, index) => {
                                    const hostQuestion =
                                        question as FastMoneyHostQuestion
                                    return (
                                        <div
                                            key={question.number}
                                            className="rounded-xl border border-board-glow/25 bg-board-deep/40 p-2"
                                        >
                                            <div className="flex items-start gap-2">
                                                <span
                                                    className="tile-index"
                                                    aria-hidden="true"
                                                >
                                                    {question.number}
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <label
                                                        htmlFor={`fm_answer_${index}`}
                                                        className="block text-xs font-extrabold uppercase leading-snug text-board-ink"
                                                    >
                                                        {hostQuestion.text}
                                                    </label>
                                                    {isP2Answers && (
                                                        <p className="mt-0.5 truncate text-[0.68rem] font-semibold text-board-ink/65">
                                                            {p1Name}:{' '}
                                                            {hostQuestion
                                                                .player_one
                                                                ?.text ?? '—'}
                                                        </p>
                                                    )}
                                                    <input
                                                        id={`fm_answer_${index}`}
                                                        className="text-field mt-1.5 min-h-10 text-sm"
                                                        value={
                                                            answers[index] ?? ''
                                                        }
                                                        onChange={(event) =>
                                                            setAnswerAt(
                                                                index,
                                                                event.target
                                                                    .value,
                                                            )
                                                        }
                                                        required
                                                        maxLength={150}
                                                        disabled={busy}
                                                        placeholder={`What ${enteringPlayerName} said`}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                            <button
                                type="submit"
                                className="btn btn-primary w-full sm:w-auto"
                                disabled={busy}
                            >
                                Submit answers
                            </button>
                        </form>
                    )}

                    {showAnswerRows && (
                        <div className="mt-3" aria-label="Fast Money answers">
                            <div className="space-y-1.5">
                                {fastMoney.questions.map((question, index) => {
                                    const isCurrentJudge =
                                        isHost && judgingIndex === index

                                    return (
                                        <div
                                            key={question.number}
                                            className={`grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 rounded-xl border p-1.5 ${
                                                isCurrentJudge
                                                    ? 'border-accent/70 bg-board-deep/70'
                                                    : 'border-board-glow/20 bg-board-deep/35'
                                            }`}
                                        >
                                            <span
                                                className="tile-index"
                                                aria-hidden="true"
                                            >
                                                {question.number}
                                            </span>
                                            <PlayerSlot
                                                name={p1Name}
                                                questionNumber={question.number}
                                                answer={question.player_one}
                                            />
                                            <PlayerSlot
                                                name={p2Name}
                                                questionNumber={question.number}
                                                answer={question.player_two}
                                            />
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    {isHost &&
                        judgingPlayer !== null &&
                        judgingHostQuestion &&
                        onJudge && (
                            <div
                                className="mt-3 rounded-2xl border border-accent/60 bg-board-deep/75 p-3"
                                role="status"
                            >
                                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                                    <p className="eyebrow">
                                        Judge {judgingName} · Q
                                        {judgingHostQuestion.number}
                                    </p>
                                    <p className="text-sm font-extrabold text-board-ink">
                                        {judgingAnswer?.text ?? '—'}
                                    </p>
                                </div>
                                <p className="mt-1 text-xs font-extrabold uppercase leading-snug text-board-ink/80">
                                    {judgingHostQuestion.text}
                                </p>
                                {pendingJudge !== undefined ? (
                                    <div className="mt-2 rounded-xl border border-accent/45 bg-board-deep/70 p-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-xs font-bold leading-snug text-board-ink">
                                                Reveal {judgingName} Q
                                                {judgingHostQuestion.number}
                                                {pendingLabel
                                                    ? `: ${pendingLabel}`
                                                    : ''}
                                                ?
                                            </p>
                                            <div className="flex gap-1.5">
                                                <button
                                                    type="button"
                                                    className="btn btn-primary min-w-16 px-3 py-1.5 text-[0.72rem]"
                                                    disabled={busy}
                                                    onClick={() => {
                                                        const choice =
                                                            pendingJudge
                                                        setPendingJudge(
                                                            undefined,
                                                        )
                                                        onJudge(choice)
                                                    }}
                                                >
                                                    YES
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary min-w-16 px-3 py-1.5 text-[0.72rem]"
                                                    disabled={busy}
                                                    onClick={() =>
                                                        setPendingJudge(
                                                            undefined,
                                                        )
                                                    }
                                                >
                                                    NO
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                                        {judgingHostQuestion.answers.map(
                                            (answer) => (
                                                <button
                                                    key={answer.id}
                                                    type="button"
                                                    className="btn btn-secondary justify-between gap-2 px-2.5 py-1.5 text-left text-xs sm:text-sm"
                                                    disabled={busy}
                                                    onClick={() =>
                                                        setPendingJudge(
                                                            answer.id,
                                                        )
                                                    }
                                                >
                                                    <span className="min-w-0 break-words">
                                                        {answer.text}
                                                    </span>
                                                    <span className="flex flex-none items-center gap-1.5 text-[0.62rem]">
                                                        <span className="font-display text-sm text-accent">
                                                            {answer.points} pts
                                                        </span>
                                                    </span>
                                                </button>
                                            ),
                                        )}
                                        <button
                                            type="button"
                                            className="btn btn-danger px-2.5 py-1.5 text-xs sm:col-span-2 sm:text-sm"
                                            disabled={busy}
                                            onClick={() =>
                                                setPendingJudge(null)
                                            }
                                        >
                                            No match · 0 pts
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                    {!isSetup && (
                        <div className="mt-3 grid grid-cols-3 gap-1.5">
                            {/* Score boxes removed as per request */}
                        </div>
                    )}
                </div>
            </div>
        </section>
    )
}

function PlayerSlot({
    name,
    questionNumber,
    answer,
}: {
    name: string
    questionNumber: number
    answer: FastMoneyPlayerAnswer | null
}) {
    if (!answer || !answer.judged || answer.text === null) {
        return (
            <div className="tile tile-hidden" data-tile="hidden">
                <span className="tile-dashes" aria-hidden="true">
                    {HIDDEN_BAR_WIDTHS.map((width, bar) => (
                        <span
                            key={bar}
                            style={{ width, flexGrow: 0, flexShrink: 1 }}
                        />
                    ))}
                </span>
                <span
                    className="tile-points tile-points-hidden"
                    aria-hidden="true"
                >
                    ?
                </span>
                <span className="sr-only">
                    {name}, question {questionNumber}: hidden
                </span>
            </div>
        )
    }

    return (
        <div className="min-w-0">
            <div className="tile tile-revealed">
                <span className="min-w-0 flex-1 break-words text-[0.82rem] font-extrabold leading-tight text-board-ink sm:text-[0.95rem]">
                    {answer.text}
                </span>
                <span className="tile-points tile-points-revealed">
                    {answer.points}
                    <small>PTS</small>
                </span>
            </div>
        </div>
    )
}

// ScoreBox component removed as per request
