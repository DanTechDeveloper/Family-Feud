import type {
    AudienceAnswer,
    AudienceGame,
    HostAnswer,
    HostGame,
} from '../types'
import {
    boardAction,
    canRevealAnswers,
    phaseLabel,
    teamName,
    topScoringTeams,
} from '../lib/game'

const HIDDEN_BAR_WIDTHS = ['30%', '22%', '34%', '18%', '26%', '24%']

type GameBoardProps = {
    game: AudienceGame | HostGame
    variant: 'audience' | 'host'
    onReveal?: (answer: HostAnswer) => void
    pendingReveal?: HostAnswer | null
    onConfirmReveal?: () => void
    onCancelReveal?: () => void
    onAssignTeam?: (teamId: number) => void
    onPlay?: () => void
    onPass?: () => void
    pendingStrike?: boolean
    onStrike?: () => void
    onConfirmStrike?: () => void
    onCancelStrike?: () => void
    onStealAnswer?: (answer: HostAnswer) => void
    pendingStealAnswer?: HostAnswer | null
    onConfirmStealAnswer?: () => void
    onCancelStealAnswer?: () => void
    pendingStealFailed?: boolean
    onStealFailed?: () => void
    onConfirmStealFailed?: () => void
    onCancelStealFailed?: () => void
    onNextQuestion?: () => void
    onSwitchToFastMoney?: (teamId?: number) => void
    canUndo?: boolean
    undoLabel?: string | null
    onUndo?: () => void
    busy?: boolean
}

export function GameBoard({
    game,
    variant,
    onReveal,
    pendingReveal = null,
    onConfirmReveal,
    onCancelReveal,
    onAssignTeam,
    onPlay,
    onPass,
    pendingStrike = false,
    onStrike,
    onConfirmStrike,
    onCancelStrike,
    onStealAnswer,
    pendingStealAnswer = null,
    onConfirmStealAnswer,
    onCancelStealAnswer,
    pendingStealFailed = false,
    onStealFailed,
    onConfirmStealFailed,
    onCancelStealFailed,
    onNextQuestion,
    onSwitchToFastMoney,
    canUndo = false,
    undoLabel = null,
    onUndo,
    busy = false,
}: GameBoardProps) {
    const question = game.question
    if (!question || game.round === 'fast_money') return null

    const showDetails = variant === 'host'
    const nextAction =
        variant === 'host' && 'has_fast_money' in game
            ? boardAction(game)
            : null
    const fastMoneyTeams =
        nextAction === 'switch_to_fast_money' ? topScoringTeams(game.teams) : []
    const questionText = 'text' in question ? question.text : null
    const stealName =
        game.steal_team_id === null
            ? null
            : teamName(game.teams, game.steal_team_id)
    const questionComplete =
        game.phase === 'question_over' || game.status === 'finished'
    const revealedAnswer =
        variant === 'host' &&
        (game.phase === 'awaiting_team' || game.phase === 'awaiting_play')
            ? game.answers.find((answer) => answer.revealed)
            : undefined
    const controllingName =
        game.controlling_team_id === null
            ? null
            : teamName(game.teams, game.controlling_team_id)

    return (
        <section
            className="board-shell animate-rise"
            aria-labelledby={
                showDetails && questionText ? 'board-question' : undefined
            }
            aria-label={
                showDetails && questionText
                    ? undefined
                    : `Question ${question.number} board`
            }
        >
            <div className="board-face">
                <div className="board-content">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-board-deep/55 px-3 py-1 text-[0.68rem] font-extrabold uppercase tracking-[0.18em] text-white/90">
                            Question {question.number}
                            <span className="text-white/40">/</span>
                            {question.total}
                        </span>
                        <span
                            className={`chip ${
                                game.phase === 'open'
                                    ? 'chip-live'
                                    : game.phase === 'steal' ||
                                        game.phase === 'awaiting_reveal' ||
                                        game.phase === 'awaiting_team' ||
                                        game.phase === 'awaiting_play'
                                      ? 'chip-accent'
                                      : ''
                            }`}
                        >
                            {game.phase === 'open' && (
                                <span
                                    className="pulse-dot"
                                    aria-hidden="true"
                                />
                            )}
                            {game.status === 'finished'
                                ? 'Final results'
                                : phaseLabel(game.phase)}
                        </span>
                    </div>

                    {showDetails && questionText && (
                        <>
                            <p className="mt-4 text-[0.66rem] font-extrabold uppercase tracking-[0.22em] text-board-glow">
                                Question
                            </p>
                            <h2
                                id="board-question"
                                className="board-question mt-2 text-[1.45rem] uppercase sm:text-[1.9rem] lg:text-[2.05rem]"
                            >
                                {questionText}
                            </h2>
                        </>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 rounded-2xl border border-board-glow/35 bg-board-deep/50 px-3 py-1.5">
                            <span className="text-[0.64rem] font-extrabold uppercase tracking-[0.2em] text-board-glow">
                                Bank
                            </span>
                            <span className="font-display text-2xl leading-none text-accent">
                                {game.bank}
                            </span>
                            <span className="text-[0.64rem] font-bold uppercase tracking-[0.14em] text-board-ink/70">
                                pts
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[0.64rem] font-extrabold uppercase tracking-[0.2em] text-board-glow">
                                Strikes
                            </span>
                            <Strikes
                                count={game.strikes}
                                max={game.max_strikes}
                            />
                            {variant === 'host' &&
                                game.phase === 'open' &&
                                onStrike &&
                                (pendingStrike &&
                                onConfirmStrike &&
                                onCancelStrike ? (
                                    <div
                                        className="flex items-center gap-1.5"
                                        role="status"
                                    >
                                        <span className="text-xs font-bold text-board-ink">
                                            Add strike?
                                        </span>
                                        <button
                                            type="button"
                                            className="btn btn-danger px-3 py-2 text-[0.72rem]"
                                            disabled={busy}
                                            onClick={onConfirmStrike}
                                        >
                                            YES
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-secondary px-3 py-2 text-[0.72rem]"
                                            disabled={busy}
                                            onClick={onCancelStrike}
                                        >
                                            NO
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className="btn btn-danger px-3 py-2 text-[0.72rem]"
                                        disabled={busy}
                                        onClick={onStrike}
                                    >
                                        Add strike ({game.strikes}/
                                        {game.max_strikes})
                                    </button>
                                ))}
                            {variant === 'host' &&
                                game.phase === 'steal' &&
                                onStealFailed &&
                                (pendingStealFailed &&
                                onConfirmStealFailed &&
                                onCancelStealFailed ? (
                                    <div
                                        className="flex items-center gap-1.5"
                                        role="status"
                                    >
                                        <span className="text-xs font-bold text-board-ink">
                                            Steal failed?
                                        </span>
                                        <button
                                            type="button"
                                            className="btn btn-danger px-3 py-2 text-[0.72rem]"
                                            disabled={busy}
                                            onClick={onConfirmStealFailed}
                                        >
                                            YES
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-secondary px-3 py-2 text-[0.72rem]"
                                            disabled={busy}
                                            onClick={onCancelStealFailed}
                                        >
                                            NO
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className="btn btn-secondary px-3 py-2 text-[0.72rem]"
                                        disabled={busy}
                                        onClick={onStealFailed}
                                    >
                                        Steal failed
                                    </button>
                                ))}
                            {nextAction === 'next_question' &&
                                onNextQuestion && (
                                    <button
                                        type="button"
                                        className="btn btn-primary px-3 py-2 text-[0.72rem]"
                                        disabled={busy}
                                        onClick={onNextQuestion}
                                    >
                                        Next question
                                    </button>
                                )}
                            {nextAction === 'switch_to_fast_money' &&
                                onSwitchToFastMoney &&
                                (fastMoneyTeams.length > 1 ? (
                                    <div
                                        className="flex flex-wrap items-center gap-1.5"
                                        role="group"
                                        aria-label="Choose tied Fast Money team"
                                    >
                                        <span className="text-xs font-bold text-board-ink">
                                            Tied at {fastMoneyTeams[0].score} —
                                            who plays Fast Money?
                                        </span>
                                        {fastMoneyTeams.map((team) => (
                                            <button
                                                key={team.id}
                                                type="button"
                                                className="btn btn-primary px-3 py-2 text-[0.72rem]"
                                                disabled={busy}
                                                onClick={() =>
                                                    onSwitchToFastMoney(team.id)
                                                }
                                            >
                                                {team.name}
                                            </button>
                                        ))}
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className="btn btn-primary px-3 py-2 text-[0.72rem]"
                                        disabled={busy}
                                        onClick={() => onSwitchToFastMoney()}
                                    >
                                        Switch to Fast Money
                                    </button>
                                ))}
                            {variant === 'host' && canUndo && onUndo && (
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

                    {variant === 'host' &&
                        game.phase === 'steal' &&
                        stealName && (
                            <div
                                className="steal-banner mt-4 flex flex-wrap items-center gap-x-3 gap-y-1"
                                role="status"
                            >
                                <span className="font-display text-sm uppercase tracking-[0.04em]">
                                    STEAL CHANCE
                                </span>
                                <span className="text-sm font-extrabold leading-snug">
                                    {stealName} gets one steal attempt
                                    {game.bank > 0
                                        ? ` for the ${game.bank}-point bank and the matched answer's points.`
                                        : ' for the matched answer and its points.'}
                                </span>
                            </div>
                        )}

                    <ol
                        className="mt-4 sm:mt-5 grid grid-cols-2 items-start gap-2"
                        aria-label="Answer board"
                    >
                        {game.answers.map((answer) => {
                            const isPending =
                                pendingReveal?.id !== undefined &&
                                'id' in answer &&
                                (answer as HostAnswer).id === pendingReveal.id
                            const isPendingSteal =
                                pendingStealAnswer?.id !== undefined &&
                                'id' in answer &&
                                (answer as HostAnswer).id === pendingStealAnswer.id

                            return (
                                <div key={answer.index} className="space-y-2">
                                    <AnswerTile
                                        answer={answer}
                                        showDetails={showDetails}
                                        onReveal={onReveal}
                                        onSteal={onStealAnswer}
                                        busy={busy}
                                        canReveal={
                                            variant === 'host' &&
                                            (canRevealAnswers(game.phase) ||
                                                game.phase === 'question_over') &&
                                            !answer.revealed
                                        }
                                        canSteal={
                                            variant === 'host' &&
                                            game.phase === 'steal' &&
                                            !answer.revealed
                                        }
                                    />
                                    {isPending &&
                                        onConfirmReveal &&
                                        onCancelReveal && (
                                            <div
                                                className="rounded-2xl border border-accent/45 bg-board-deep/70 p-3"
                                                role="status"
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-3">
                                                    <p className="text-sm font-bold leading-snug text-board-ink">
                                                        Reveal #
                                                        {answer.index + 1}?
                                                    </p>
                                                    <div className="flex gap-2">
                                                        <button
                                                            type="button"
                                                            className="btn btn-primary min-w-20 py-2"
                                                            disabled={busy}
                                                            onClick={
                                                                onConfirmReveal
                                                            }
                                                        >
                                                            YES
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary min-w-20 py-2"
                                                            disabled={busy}
                                                            onClick={
                                                                onCancelReveal
                                                            }
                                                        >
                                                            NO
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    {isPendingSteal &&
                                        onConfirmStealAnswer &&
                                        onCancelStealAnswer && (
                                            <div
                                                className="rounded-2xl border border-accent/45 bg-board-deep/70 p-3"
                                                role="status"
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-3">
                                                    <p className="text-sm font-bold leading-snug text-board-ink">
                                                        Steal with answer #
                                                        {answer.index + 1}?
                                                    </p>
                                                    <div className="flex gap-2">
                                                        <button
                                                            type="button"
                                                            className="btn btn-primary min-w-20 py-2"
                                                            disabled={busy}
                                                            onClick={
                                                                onConfirmStealAnswer
                                                            }
                                                        >
                                                            YES
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary min-w-20 py-2"
                                                            disabled={busy}
                                                            onClick={
                                                                onCancelStealAnswer
                                                            }
                                                        >
                                                            NO
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    {revealedAnswer &&
                                        answer.index === revealedAnswer.index &&
                                        game.phase === 'awaiting_team' &&
                                        onAssignTeam && (
                                            <div
                                                className="rounded-2xl border border-accent/45 bg-board-deep/70 p-3"
                                                role="status"
                                            >
                                                <p className="text-sm font-bold leading-snug text-board-ink">
                                                    Which team got answer #
                                                    {answer.index + 1}?
                                                </p>
                                                <div className="mt-3 grid grid-cols-2 gap-2">
                                                    {game.teams.map((team) => (
                                                        <button
                                                            key={team.id}
                                                            type="button"
                                                            className="btn btn-primary py-2"
                                                            disabled={busy}
                                                            onClick={() =>
                                                                onAssignTeam(
                                                                    team.id,
                                                                )
                                                            }
                                                        >
                                                            {team.name}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    {revealedAnswer &&
                                        answer.index === revealedAnswer.index &&
                                        game.phase === 'awaiting_play' &&
                                        onPlay &&
                                        onPass && (
                                            <div
                                                className="rounded-2xl border border-accent/45 bg-board-deep/70 p-3"
                                                role="status"
                                            >
                                                <p className="text-sm font-bold leading-snug text-board-ink">
                                                    PASS OR PLAY
                                                </p>
                                                <p className="mt-1 text-xs font-semibold text-board-ink/75">
                                                    {controllingName ??
                                                        'Controlling team'}{' '}
                                                    decides for question{' '}
                                                    {game.question?.number}.
                                                </p>
                                                <div className="mt-3 grid grid-cols-2 gap-2">
                                                    <button
                                                        type="button"
                                                        className="btn btn-primary py-2"
                                                        disabled={busy}
                                                        onClick={onPlay}
                                                    >
                                                        PLAY
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary py-2"
                                                        disabled={busy}
                                                        onClick={onPass}
                                                    >
                                                        PASS
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                </div>
                            )
                        })}
                    </ol>

                    {questionComplete && (
                        <p className="mt-4 text-center text-xs font-bold uppercase tracking-[0.16em] text-board-ink/65">
                            {(() => {
                                const hasUnrevealed = game.answers.some(
                                    (answer) => !answer.revealed,
                                )

                                if (game.status === 'finished') {
                                    if (!hasUnrevealed) return 'Final board · all answers revealed'
                                    return variant === 'host'
                                        ? 'Final board · reveal remaining answers if needed'
                                        : 'Final board · unrevealed answers may still be revealed'
                                }

                                if (hasUnrevealed) {
                                    return variant === 'host'
                                        ? 'Question complete · reveal remaining answers or advance'
                                        : 'Question complete · unrevealed answers may still be revealed'
                                }

                                return variant === 'host'
                                    ? 'Question complete · advance when ready'
                                    : 'Question complete'
                            })()}
                        </p>
                    )}
                </div>
            </div>
        </section>
    )
}

function Strikes({ count, max }: { count: number; max: number }) {
    return (
        <div
            className="flex items-center gap-1.5"
            role="img"
            aria-label={`${count} of ${max} strikes`}
        >
            {Array.from({ length: max }, (_, slot) => (
                <span
                    key={slot}
                    className={`strike-slot ${
                        slot < count ? 'strike-slot-filled' : ''
                    }`}
                    aria-hidden="true"
                >
                    ✕
                </span>
            ))}
        </div>
    )
}

function AnswerTile({
    answer,
    showDetails,
    canReveal,
    canSteal,
    onReveal,
    onSteal,
    busy,
}: {
    answer: AudienceAnswer | HostAnswer
    showDetails: boolean
    canReveal: boolean
    canSteal: boolean
    onReveal?: (answer: HostAnswer) => void
    onSteal?: (answer: HostAnswer) => void
    busy: boolean
}) {
    const index = answer.index

    if (!answer.revealed && !showDetails) {
        return (
            <div
                className="tile tile-hidden"
                data-tile="hidden"
                data-answer-index={index}
            >
                <span className="tile-index" aria-hidden="true">
                    {index + 1}
                </span>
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
                <span className="sr-only">Answer {index + 1}: hidden</span>
            </div>
        )
    }

    const details = answer as HostAnswer

    if (!answer.revealed) {
        if (canReveal && onReveal) {
            return (
                <div>
                    <button
                        type="button"
                        className="tile tile-key"
                        data-tile="available"
                        data-answer-index={index}
                        disabled={busy || !details.available}
                        onClick={() => onReveal(details)}
                        aria-label={`Reveal answer ${index + 1}: ${details.text} for ${details.points} points`}
                    >
                        <span className="tile-index" aria-hidden="true">
                            {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 break-words text-left text-[0.98rem] font-extrabold uppercase leading-tight text-accent-soft sm:text-[1.2rem]">
                            {details.text}
                        </span>
                        <span className="tile-points tile-points-key">
                            {details.points}
                            <small>PTS</small>
                        </span>
                        <span className="chip chip-accent hidden px-2 py-0.5 text-[0.58rem] sm:inline-flex">
                            Reveal
                        </span>
                    </button>
                </div>
            )
        }

        if (canSteal && onSteal && details.available) {
            return (
                <div>
                    <button
                        type="button"
                        className="tile tile-key"
                        data-tile="available"
                        data-answer-index={index}
                        disabled={busy}
                        onClick={() => onSteal(details)}
                        aria-label={`Steal with answer ${index + 1}: ${details.text} for ${details.points} points`}
                    >
                        <span className="tile-index" aria-hidden="true">
                            {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 break-words text-left text-[0.98rem] font-extrabold uppercase leading-tight text-accent-soft sm:text-[1.2rem]">
                            {details.text}
                        </span>
                        <span className="tile-points tile-points-key">
                            {details.points}
                            <small>PTS</small>
                        </span>
                        <span className="chip chip-accent hidden px-2 py-0.5 text-[0.58rem] sm:inline-flex">
                            Steal
                        </span>
                    </button>
                </div>
            )
        }

        return (
            <div
                className={`tile ${canSteal ? 'tile-key' : 'tile-unscored'}`}
                data-tile={details.available ? 'available' : 'unavailable'}
                data-answer-index={index}
            >
                <span className="tile-index" aria-hidden="true">
                    {index + 1}
                </span>
                <span
                    className={`min-w-0 flex-1 break-words text-[0.98rem] font-extrabold uppercase leading-tight sm:text-[1.2rem] ${
                        canSteal ? 'text-accent-soft' : 'text-[#d6e4ff]'
                    }`}
                >
                    {details.text}
                </span>
                <span
                    className={`tile-points ${
                        canSteal ? 'tile-points-key' : 'tile-points-muted'
                    }`}
                >
                    {details.points}
                    <small>PTS</small>
                </span>
                <span className="chip hidden px-2 py-0.5 text-[0.58rem] sm:inline-flex">
                    {canSteal ? 'Steal target' : 'Unrevealed'}
                </span>
            </div>
        )
    }

    return (
        <div
            className="tile tile-revealed"
            data-tile="revealed"
            data-answer-index={index}
        >
            <span className="tile-index" aria-hidden="true">
                {index + 1}
            </span>
            <span className="min-w-0 flex-1 break-words text-[0.98rem] font-extrabold uppercase leading-tight text-board-ink sm:text-[1.2rem]">
                {answer.text}
            </span>
            <span className="tile-points tile-points-revealed">
                {answer.points}
                <small>PTS</small>
            </span>
        </div>
    )
}
