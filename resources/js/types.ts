export type GameStatus = 'pending' | 'in_progress' | 'finished'

export type GamePhase =
    | 'awaiting_reveal'
    | 'awaiting_play'
    | 'open'
    | 'steal'
    | 'question_over'
    | null

export type AwardReason = 'cleared' | 'steal' | 'steal_failed'

export interface GameTeam {
    id: number
    name: string
    members: string[]
    score: number
    position: number
}

export interface GameAward {
    team_id: number | null
    amount: number
    reason: AwardReason
}

export interface BaseGame {
    id: number
    title: string
    status: GameStatus
    version: number
    phase: GamePhase
    current_question_index: number | null
    question_count: number
    controlling_team_id: number | null
    steal_team_id: number | null
    strikes: number
    max_strikes: number
    bank: number
    teams: GameTeam[]
    last_award: GameAward | null
    winner_team_ids: number[]
    started_at: string | null
    completed_at: string | null
    updated_at: string | null
}

export interface AudienceAnswer {
    index: number
    revealed: boolean
    text?: string
    points?: number
}

export interface AudienceQuestion {
    number: number
    total: number
}

export interface AudienceGame extends BaseGame {
    question: AudienceQuestion | null
    answers: AudienceAnswer[]
}

export interface HostAnswer {
    id: number
    index: number
    text: string
    points: number
    revealed: boolean
    available: boolean
}

export interface HostQuestion extends AudienceQuestion {
    id: number
    text: string
}

export interface HostBuzzerPick {
    team_id: number
    member_name: string
}

export interface HostBuzzer {
    question_id: number | null
    picks: HostBuzzerPick[]
    used_by_team: Record<string, string[]>
}

export interface HostGame extends BaseGame {
    question: HostQuestion | null
    answers: HostAnswer[]
    buzzer: HostBuzzer
}
