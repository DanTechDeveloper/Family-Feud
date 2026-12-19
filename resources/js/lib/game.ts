import type {
    AudienceGame,
    BaseGame,
    GamePhase,
    GameStatus,
    GameTeam,
} from '../types'

export function teamName(teams: GameTeam[], teamId: number | null): string {
    if (teamId === null) return 'Unknown team'
    return teams.find((team) => team.id === teamId)?.name ?? 'Unknown team'
}

export function statusLabel(status: GameStatus): string {
    if (status === 'pending') return 'Not started'
    if (status === 'in_progress') return 'In progress'
    return 'Finished'
}

export function memberCountLabel(count: number): string {
    return `${count} ${count === 1 ? 'member' : 'members'}`
}

export function phaseLabel(phase: GamePhase): string {
    if (phase === 'awaiting_reveal') return 'Reveal answer'
    if (phase === 'awaiting_team') return 'Who got the answer?'
    if (phase === 'awaiting_play') return 'Play or pass?'
    if (phase === 'open') return 'Open play'
    if (phase === 'steal') return 'Steal chance'
    if (phase === 'question_over') return 'Question complete'
    return 'Waiting'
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
