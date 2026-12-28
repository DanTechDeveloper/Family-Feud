export type GameStatus = 'pending' | 'in_progress' | 'finished'

export type GamePhase =
    | 'awaiting_reveal'
    | 'awaiting_team'
    | 'awaiting_play'
    | 'open'
    | 'steal'
    | 'question_over'
    | 'fast_money_setup'
    | 'fast_money_p1_answers'
    | 'fast_money_p1_reveal'
    | 'fast_money_p2_answers'
    | 'fast_money_p2_reveal'
    | 'fast_money_results'
    | null

export type AwardReason = 'cleared' | 'steal' | 'steal_failed'

export type GameRound = 'main' | 'fast_money'

export type QuestionKind = 'main' | 'fast_money'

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
    round: GameRound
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
    kind: QuestionKind
    number: number
    total: number
}

export interface FastMoneyMatchedAnswer {
    index: number
    text: string
    points: number
    top_answer: boolean
}

export interface FastMoneyPlayerAnswer {
    text: string | null
    judged: boolean
    no_match: boolean
    matched_answer: FastMoneyMatchedAnswer | null
    points: number
}

export interface FastMoneyKeyAnswer {
    id: number
    index: number
    text: string
    points: number
    top_answer: boolean
}

export interface FastMoneyHostQuestion {
    id: number
    number: number
    text: string
    answers: FastMoneyKeyAnswer[]
    player_one: FastMoneyPlayerAnswer | null
    player_two: FastMoneyPlayerAnswer | null
}

export interface FastMoneyAudienceQuestion {
    number: number
    player_one: FastMoneyPlayerAnswer | null
    player_two: FastMoneyPlayerAnswer | null
}

export interface FastMoneyState<TQuestion> {
    team_id: number | null
    team_name: string | null
    player_one_name: string | null
    player_two_name: string | null
    questions: TQuestion[]
    player_one_total: number
    player_two_total: number
    combined_total: number
    p2_strike_counts: number[]
}

export interface FastMoneyHostState extends FastMoneyState<FastMoneyHostQuestion> {
    team_members: string[]
}

export type FastMoneyAudienceState = FastMoneyState<FastMoneyAudienceQuestion>

export interface AudienceGame extends BaseGame {
    question: AudienceQuestion | null
    answers: AudienceAnswer[]
    fast_money?: FastMoneyAudienceState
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

export interface HostGame extends BaseGame {
    question: HostQuestion | null
    answers: HostAnswer[]
    can_undo: boolean
    undo_label: string | null
    has_fast_money: boolean
    fast_money?: FastMoneyHostState
}
