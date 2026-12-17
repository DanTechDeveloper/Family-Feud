import type {
    AudienceAnswer,
    AudienceGame,
    HostAnswer,
    HostGame,
} from '../types'
import { canRevealAnswers, phaseLabel, teamName } from '../lib/game'

const HIDDEN_BAR_WIDTHS = ['30%', '22%', '34%', '18%', '26%', '24%']

type GameBoardProps = {
    game: AudienceGame | HostGame
    variant: 'audience' | 'host'
    onReveal?: (answer: HostAnswer) => void
    pendingReveal?: HostAnswer | null
    pendingTeamPick?: boolean
    onConfirmReveal?: () => void
    onPickTeam?: (teamId: number) => void
    onCancelReveal?: () => void
    busy?: boolean
}

export function GameBoard({
    game,
    variant,
    onReveal,
    pendingReveal = null,
    pendingTeamPick = false,
    onConfirmReveal,
    onPickTeam,
    onCancelReveal,
    busy = false,
}: GameBoardProps) {
    const question = game.question
    if (!question) return null

    const showDetails = variant === 'host'
    const questionText = 'text' in question ? question.text : null
    const stealName =
        game.steal_team_id === null
            ? null
            : teamName(game.teams, game.steal_team_id)
    const questionComplete =
        game.phase === 'question_over' || game.status === 'finished'

    return (
        <section
            className="board-shell animate-rise"
            aria-labelledby={showDetails && questionText ? 'board-question' : undefined}
            aria-label={showDetails && questionText ? undefined : `Question ${question.number} board`}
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
                        <div className="flex items-center gap-2">
                            <span className="text-[0.64rem] font-extrabold uppercase tracking-[0.2em] text-board-glow">
                                Strikes
                            </span>
                            <Strikes
                                count={game.strikes}
                                max={game.max_strikes}
                            />
                        </div>
                    </div>

                    {game.phase === 'steal' && stealName && (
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
                        className="mt-4 space-y-2 sm:mt-5 sm:space-y-2.5"
                        aria-label="Answer board"
                    >
                        {game.answers.map((answer) => {
                            const isPending =
                                pendingReveal?.id !== undefined &&
                                'id' in answer &&
                                (answer as HostAnswer).id === pendingReveal.id

                            return (
                                <div key={answer.index} className="space-y-2">
                                    <AnswerTile
                                        answer={answer}
                                        showDetails={showDetails}
                                        onReveal={onReveal}
                                        busy={busy}
                                        canReveal={
                                            variant === 'host' &&
                                            canRevealAnswers(game.phase) &&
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
                                                {!pendingTeamPick ? (
                                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                                        <p className="text-sm font-bold leading-snug text-board-ink">
                                                            Reveal #{answer.index + 1}?
                                                        </p>
                                                        <div className="flex gap-2">
                                                            <button
                                                                type="button"
                                                                className="btn btn-primary min-w-20 py-2"
                                                                disabled={busy}
                                                                onClick={onConfirmReveal}
                                                            >
                                                                YES
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-secondary min-w-20 py-2"
                                                                disabled={busy}
                                                                onClick={onCancelReveal}
                                                            >
                                                                NO
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="space-y-3">
                                                        <p className="text-sm font-bold leading-snug text-board-ink">
                                                            Which team got answer #{answer.index + 1}?
                                                        </p>
                                                        <div className="grid grid-cols-2 gap-2">
                                                            {game.teams.map((team) => (
                                                                <button
                                                                    key={team.id}
                                                                    type="button"
                                                                    className="btn btn-primary py-2"
                                                                    disabled={busy}
                                                                    onClick={() => onPickTeam?.(team.id)}
                                                                >
                                                                    {team.name}
                                                                </button>
                                                            ))}
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="btn btn-ghost w-full py-2 text-board-ink"
                                                            disabled={busy}
                                                            onClick={onCancelReveal}
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                </div>
                            )
                        })}
                    </ol>

                    {questionComplete && (
                        <p className="mt-4 text-center text-xs font-bold uppercase tracking-[0.16em] text-board-ink/65">
                            {game.status === 'finished'
                                ? 'Final board · unrevealed answers stay hidden'
                                : variant === 'host'
                                  ? 'Question complete · advance when ready'
                                  : 'Question complete · unrevealed answers stay hidden'}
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
    busy,
}: {
    answer: AudienceAnswer | HostAnswer
    showDetails: boolean
    canReveal: boolean
    canSteal: boolean
    onReveal?: (answer: HostAnswer) => void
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
                        <span className="min-w-0 flex-1 break-words text-left text-[0.98rem] font-extrabold leading-tight text-accent-soft sm:text-[1.2rem]">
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
                    className={`min-w-0 flex-1 break-words text-[0.98rem] font-extrabold leading-tight sm:text-[1.2rem] ${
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
            <span className="min-w-0 flex-1 break-words text-[0.98rem] font-extrabold leading-tight text-board-ink sm:text-[1.2rem]">
                {answer.text}
            </span>
            <span className="tile-points tile-points-revealed">
                {answer.points}
                <small>PTS</small>
            </span>
        </div>
    )
}
