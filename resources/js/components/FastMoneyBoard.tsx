import { useState } from 'react'
import type { FormEvent } from 'react'
import { isExactFastMoneyDuplicate, phaseLabel } from '../lib/game'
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
    onContinue?: () => void
    onStrike?: (questionIndex: number) => void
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
    onContinue,
    onStrike,
    canUndo = false,
    undoLabel = null,
    onUndo,
}: FastMoneyBoardProps) {
    const isHost = variant === 'host'
    const hostGame = isHost ? (game as HostGame) : null
    const fastMoney = isHost
        ? hostGame?.fast_money
        : (game as AudienceGame).fast_money

    const teamMembers = hostGame?.fast_money?.team_members ?? []
    const canPickMembers = teamMembers.length >= 2
    const [playerOneName, setPlayerOneName] = useState(
        hostGame?.fast_money?.player_one_name ?? teamMembers[0] ?? '',
    )
    const [playerTwoName, setPlayerTwoName] = useState(
        hostGame?.fast_money?.player_two_name ?? teamMembers[1] ?? '',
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
    const judgingQuestion =
        judgingIndex !== null ? fastMoney.questions[judgingIndex] : undefined
    const judgingHostQuestion =
        isHost && judgingQuestion
            ? (judgingQuestion as FastMoneyHostQuestion)
            : undefined

    const p1Name = fastMoney.player_one_name ?? 'Player 1'
    const p2Name = fastMoney.player_two_name ?? 'Player 2'
    const enteringPlayerName = isP2Answers ? p2Name : p1Name
    const judgingName = judgingPlayer === 1 ? p1Name : p2Name
    const judgingAnswer = judgingQuestion
        ? judgingPlayer === 1
            ? judgingQuestion.player_one
            : judgingQuestion.player_two
        : null
    const judgingComplete =
        isRevealPhase &&
        judgingPlayer !== null &&
        fastMoney.questions.length > 0 &&
        judgingIndex === fastMoney.questions.length - 1 &&
        fastMoney.questions.every(
            (question) =>
                (judgingPlayer === 1
                    ? question.player_one
                    : question.player_two
                )?.judged === true,
        )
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
    const pendingMismatch = Boolean(
        pendingKeyAnswer &&
        judgingAnswer?.text &&
        !isAnswerMatch(judgingAnswer.text, pendingKeyAnswer.text),
    )
    const showAnswerRows =
        !isSetup && (isHost ? isRevealPhase || isResults : true)
    const hasDuplicateAnswers =
        isHost &&
        isP2Answers &&
        fastMoney.questions.some((question, index) =>
            isExactFastMoneyDuplicate(
                answers[index],
                (question as FastMoneyHostQuestion).player_one?.text,
            ),
        )

    function submitSetup(event: FormEvent) {
        event.preventDefault()
        if (busy) return
        const one = playerOneName.trim()
        const two = playerTwoName.trim()
        if (!one || !two || one === two) return
        onSetup?.(one, two)
    }

    function submitAnswers(event: FormEvent) {
        event.preventDefault()
        if (busy || hasDuplicateAnswers) return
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
                                        {canPickMembers ? (
                                            <select
                                                id="fm_player_one"
                                                className="text-field"
                                                value={playerOneName}
                                                onChange={(event) =>
                                                    setPlayerOneName(
                                                        event.target.value,
                                                    )
                                                }
                                                required
                                                disabled={busy}
                                            >
                                                <option value="">
                                                    Select team member
                                                </option>
                                                {teamMembers.map((name) => (
                                                    <option
                                                        key={name}
                                                        value={name}
                                                        disabled={
                                                            name ===
                                                            playerTwoName
                                                        }
                                                    >
                                                        {name}
                                                    </option>
                                                ))}
                                            </select>
                                        ) : (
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
                                        )}
                                    </div>
                                    <div>
                                        <label
                                            htmlFor="fm_player_two"
                                            className="field-label"
                                        >
                                            Player 2 (second)
                                        </label>
                                        {canPickMembers ? (
                                            <select
                                                id="fm_player_two"
                                                className="text-field"
                                                value={playerTwoName}
                                                onChange={(event) =>
                                                    setPlayerTwoName(
                                                        event.target.value,
                                                    )
                                                }
                                                required
                                                disabled={busy}
                                            >
                                                <option value="">
                                                    Select team member
                                                </option>
                                                {teamMembers.map((name) => (
                                                    <option
                                                        key={name}
                                                        value={name}
                                                        disabled={
                                                            name ===
                                                            playerOneName
                                                        }
                                                    >
                                                        {name}
                                                    </option>
                                                ))}
                                            </select>
                                        ) : (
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
                                        )}
                                    </div>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-semibold text-board-ink/70">
                                        {canPickMembers
                                            ? 'Pick two different members from the Fast Money team.'
                                            : 'Enter two different player names.'}
                                    </p>
                                    <button
                                        type="submit"
                                        className="btn btn-primary w-full sm:w-auto"
                                        disabled={
                                            busy ||
                                            !playerOneName.trim() ||
                                            !playerTwoName.trim() ||
                                            playerOneName.trim() ===
                                                playerTwoName.trim()
                                        }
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
                                    const strikeCount =
                                        fastMoney.p2_strike_counts[index] ?? 0
                                    const duplicate =
                                        isP2Answers &&
                                        isExactFastMoneyDuplicate(
                                            answers[index],
                                            hostQuestion.player_one?.text,
                                        )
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
                                                        <p className="mt-1 rounded-lg border border-board-glow/20 bg-board-deep/35 px-2 py-1 text-[0.68rem] font-semibold leading-snug text-board-ink/75">
                                                            <span className="uppercase tracking-[0.08em] text-board-ink/55">
                                                                {p1Name}{' '}
                                                                answered:
                                                            </span>{' '}
                                                            <span className="break-words uppercase text-board-ink">
                                                                {hostQuestion
                                                                    .player_one
                                                                    ?.text ??
                                                                    '—'}
                                                            </span>
                                                        </p>
                                                    )}
                                                    <div className="mt-1.5 flex items-start gap-1.5">
                                                        <input
                                                            id={`fm_answer_${index}`}
                                                            className="text-field min-h-10 min-w-0 flex-1 text-sm"
                                                            value={
                                                                answers[
                                                                    index
                                                                ] ?? ''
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
                                                            aria-invalid={
                                                                duplicate ||
                                                                undefined
                                                            }
                                                            aria-describedby={
                                                                duplicate
                                                                    ? `fm_answer_error_${index}`
                                                                    : undefined
                                                            }
                                                            placeholder={`What ${enteringPlayerName} said`}
                                                        />
                                                        {isP2Answers && (
                                                            <>
                                                                {strikeCount >
                                                                    0 && (
                                                                    <span
                                                                        key={
                                                                            strikeCount
                                                                        }
                                                                        className="strike-slot strike-slot-filled h-10 w-10 shrink-0"
                                                                        aria-hidden="true"
                                                                    >
                                                                        ✕
                                                                    </span>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-danger min-h-10 shrink-0 px-2.5 text-xs"
                                                                    disabled={
                                                                        busy
                                                                    }
                                                                    onClick={() =>
                                                                        onStrike?.(
                                                                            index,
                                                                        )
                                                                    }
                                                                    aria-label={`Show strike for ${enteringPlayerName}, question ${question.number}`}
                                                                >
                                                                    Strike
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                    {duplicate && (
                                                        <p
                                                            id={`fm_answer_error_${index}`}
                                                            role="alert"
                                                            className="error-banner mt-1.5"
                                                        >
                                                            Nakuha na ang sagot,
                                                            ano pa? Question{' '}
                                                            {question.number} is
                                                            already {p1Name}
                                                            &apos;s answer.
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                            <button
                                type="submit"
                                className="btn btn-primary w-full sm:w-auto"
                                disabled={busy || hasDuplicateAnswers}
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
                        judgingComplete &&
                        judgingPlayer === 1 &&
                        onContinue && (
                            <div className="mt-3 flex justify-end">
                                <button
                                    type="button"
                                    className="btn btn-primary px-4 py-2 text-sm"
                                    disabled={busy}
                                    onClick={onContinue}
                                >
                                    Continue to Player 2
                                </button>
                            </div>
                        )}

                    {isHost &&
                        !judgingComplete &&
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
                                    <p className="text-sm font-extrabold uppercase text-board-ink">
                                        {judgingAnswer?.text ?? '—'}
                                    </p>
                                </div>
                                <p className="mt-1 text-xs font-extrabold uppercase leading-snug text-board-ink/80">
                                    {judgingHostQuestion.text}
                                </p>
                                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                                    {judgingHostQuestion.answers.map(
                                        (answer) => {
                                            const matched = isAnswerMatch(
                                                judgingAnswer?.text,
                                                answer.text,
                                            )
                                            const selected =
                                                pendingJudge === answer.id
                                            return (
                                                <div
                                                    key={answer.id}
                                                    className="flex flex-col gap-1"
                                                >
                                                    <button
                                                        type="button"
                                                        className={`btn btn-secondary justify-between gap-2 px-2.5 py-1.5 text-left text-xs sm:text-sm ${
                                                            selected
                                                                ? 'border-accent bg-accent/20 ring-1 ring-accent'
                                                                : matched
                                                                  ? 'border-emerald-400/80 bg-emerald-500/15 ring-1 ring-emerald-400/50'
                                                                  : ''
                                                        }`}
                                                        disabled={busy}
                                                        onClick={() =>
                                                            setPendingJudge(
                                                                answer.id,
                                                            )
                                                        }
                                                    >
                                                        <span className="min-w-0 break-words uppercase">
                                                            {answer.text}
                                                        </span>
                                                        <span className="flex flex-none items-center gap-1.5 text-[0.62rem]">
                                                            {matched && (
                                                                <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 font-extrabold uppercase text-emerald-300">
                                                                    Match
                                                                </span>
                                                            )}
                                                            <span className="font-display text-sm text-accent">
                                                                {answer.points}{' '}
                                                                pts
                                                            </span>
                                                        </span>
                                                    </button>
                                                    {selected && (
                                                        <div
                                                            className={`rounded-xl border p-2 ${
                                                                pendingMismatch
                                                                    ? 'border-amber-400/80 bg-amber-500/15'
                                                                    : 'border-accent/45 bg-board-deep/70'
                                                            }`}
                                                        >
                                                            {pendingMismatch && (
                                                                <p className="mb-1.5 text-[0.7rem] font-extrabold uppercase text-amber-300">
                                                                    Warning:
                                                                    &ldquo;
                                                                    {
                                                                        judgingAnswer?.text
                                                                    }
                                                                    &rdquo;
                                                                    doesn&apos;t
                                                                    match
                                                                    &ldquo;
                                                                    {
                                                                        answer.text
                                                                    }
                                                                    &rdquo; —
                                                                    continue?
                                                                </p>
                                                            )}
                                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                                <p className="text-xs font-bold uppercase leading-snug text-board-ink">
                                                                    Reveal{' '}
                                                                    {
                                                                        judgingName
                                                                    }{' '}
                                                                    Q
                                                                    {
                                                                        judgingHostQuestion.number
                                                                    }
                                                                    {pendingLabel
                                                                        ? `: ${pendingLabel}`
                                                                        : ''}
                                                                    ?
                                                                </p>
                                                                <div className="flex gap-1.5">
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-primary min-w-16 px-3 py-1.5 text-[0.72rem]"
                                                                        disabled={
                                                                            busy
                                                                        }
                                                                        onClick={() => {
                                                                            setPendingJudge(
                                                                                undefined,
                                                                            )
                                                                            onJudge(
                                                                                answer.id,
                                                                            )
                                                                        }}
                                                                    >
                                                                        YES
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-secondary min-w-16 px-3 py-1.5 text-[0.72rem]"
                                                                        disabled={
                                                                            busy
                                                                        }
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
                                                    )}
                                                </div>
                                            )
                                        },
                                    )}
                                    <div className="flex flex-col gap-1 sm:col-span-2">
                                        <button
                                            type="button"
                                            className={`btn btn-danger px-2.5 py-1.5 text-xs sm:text-sm ${
                                                pendingJudge === null
                                                    ? 'ring-2 ring-amber-400'
                                                    : ''
                                            }`}
                                            disabled={busy}
                                            onClick={() =>
                                                setPendingJudge(null)
                                            }
                                        >
                                            No match · 0 pts
                                        </button>
                                        {pendingJudge === null && (
                                            <div className="rounded-xl border border-accent/45 bg-board-deep/70 p-2">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <p className="text-xs font-bold uppercase leading-snug text-board-ink">
                                                        Reveal {judgingName} Q
                                                        {
                                                            judgingHostQuestion.number
                                                        }
                                                        : No match · 0 pts?
                                                    </p>
                                                    <div className="flex gap-1.5">
                                                        <button
                                                            type="button"
                                                            className="btn btn-primary min-w-16 px-3 py-1.5 text-[0.72rem]"
                                                            disabled={busy}
                                                            onClick={() => {
                                                                setPendingJudge(
                                                                    undefined,
                                                                )
                                                                onJudge(null)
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
                                        )}
                                    </div>
                                </div>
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

function normalizeAnswerText(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')
        .replace(/\s+/g, ' ')
}

function isAnswerMatch(
    playerText: string | null | undefined,
    surveyText: string,
): boolean {
    if (!playerText) return false
    const player = normalizeAnswerText(playerText)
    const survey = normalizeAnswerText(surveyText)
    if (!player || !survey) return false
    if (player === survey) return true
    if (player.includes(survey) || survey.includes(player)) return true

    const surveyTokens = new Set(
        survey.split(' ').filter((token) => token.length >= 3),
    )
    return player
        .split(' ')
        .some((token) => token.length >= 3 && surveyTokens.has(token))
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
    if (!answer || answer.text === null) {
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

    if (!answer.judged) {
        return (
            <div className="min-w-0">
                <div className="tile tile-unscored" data-tile="pending">
                    <span className="min-w-0 flex-1 break-words text-[0.82rem] font-extrabold uppercase leading-tight text-board-ink sm:text-[0.95rem]">
                        {answer.text}
                    </span>
                    <span
                        className="tile-points tile-points-hidden"
                        aria-hidden="true"
                    >
                        ?
                    </span>
                    <span className="sr-only">
                        {name}, question {questionNumber}: submitted, score
                        pending
                    </span>
                </div>
            </div>
        )
    }

    return (
        <div className="min-w-0">
            <div className="tile tile-revealed">
                <span className="min-w-0 flex-1 break-words text-[0.82rem] font-extrabold uppercase leading-tight text-board-ink sm:text-[0.95rem]">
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
