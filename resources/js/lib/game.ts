import type {
    AudienceGame,
    BaseGame,
    FastMoneyPlayerAnswer,
    GamePhase,
    GameStatus,
    GameTeam,
    HostGame,
} from '../types'

export type BoardAction = 'next_question' | 'switch_to_fast_money'

export function boardAction(
    game: Pick<
        HostGame,
        'round' | 'status' | 'phase' | 'has_fast_money' | 'question'
    >,
): BoardAction | null {
    if (game.round !== 'main') return null
    if (
        game.status !== 'in_progress' ||
        game.phase !== 'question_over' ||
        !game.question
    ) {
        return null
    }
    if (game.question.number < game.question.total) {
        return 'next_question'
    }
    return game.has_fast_money ? 'switch_to_fast_money' : null
}

export function teamName(teams: GameTeam[], teamId: number | null): string {
    if (teamId === null) return 'Unknown team'
    return teams.find((team) => team.id === teamId)?.name ?? 'Unknown team'
}

export function topScoringTeams(teams: GameTeam[]): GameTeam[] {
    if (teams.length === 0) return []
    const topScore = Math.max(...teams.map((team) => team.score))
    return teams.filter((team) => team.score === topScore)
}

export function statusLabel(status: GameStatus): string {
    if (status === 'pending') return 'Not started'
    if (status === 'in_progress') return 'In progress'
    return 'Finished'
}

export function memberCountLabel(count: number): string {
    return `${count} ${count === 1 ? 'member' : 'members'}`
}

export function roundLabel(round: string): string {
    switch (round) {
        case 'main':
            return 'Main Game'
        case 'fast_money':
            return 'Fast Money'
        default:
            // Capitalize words, replace underscores with spaces
            return round
                .replace(/_/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase())
    }
}

export function phaseLabel(phase: GamePhase): string {
    if (phase === 'awaiting_reveal') return 'Reveal answer'
    if (phase === 'awaiting_team') return 'Who got the answer?'
    if (phase === 'awaiting_play') return 'Play or pass?'
    if (phase === 'open') return 'Open play'
    if (phase === 'steal') return 'Steal chance'
    if (phase === 'question_over') return 'Question complete'
    if (phase === 'fast_money_setup') return 'Fast Money setup'
    if (phase === 'fast_money_p1_answers') return 'Player 1 answers'
    if (phase === 'fast_money_p1_reveal') return 'Player 1 judging'
    if (phase === 'fast_money_p2_answers') return 'Player 2 answers'
    if (phase === 'fast_money_p2_reveal') return 'Player 2 judging'
    if (phase === 'fast_money_results') return 'Fast Money complete'
    return 'Waiting'
}

export function fastMoneyResultLabel(answer: FastMoneyPlayerAnswer): string {
    if (!answer.judged) return 'Pending'
    if (answer.no_match || !answer.matched_answer) return 'No match'
    return answer.matched_answer.top_answer ? 'Top answer' : 'Answer is there'
}

export function canRevealAnswers(phase: GamePhase): boolean {
    return phase === 'awaiting_reveal' || phase === 'open'
}

export function awardSummary(
    game: Pick<BaseGame, 'teams' | 'last_award'>,
): string | null {
    const award = game.last_award
    if (!award) return null

    const name = teamName(game.teams, award.team_id)
    const points = `${award.amount} ${award.amount === 1 ? 'point' : 'points'}`

    if (award.reason === 'cleared') {
        return `${name} cleared the board for ${points}.`
    }
    if (award.reason === 'steal') {
        return `${name} stole the bank for ${points}.`
    }
    return `${name} keeps the bank after the failed steal for ${points}.`
}

export function winnerNames(
    game: Pick<BaseGame, 'teams' | 'winner_team_ids'>,
): string[] {
    return game.teams
        .filter((team) => game.winner_team_ids.includes(team.id))
        .map((team) => team.name)
}

export function pickLatestGame(
    current: AudienceGame,
    incoming: AudienceGame,
): AudienceGame {
    return incoming.version >= current.version ? incoming : current
}
