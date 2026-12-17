export type TeamId = string

export interface Team {
  id: TeamId
  name: string
  score: number
}

export interface Player {
  id: string
  displayName: string
  teamId: TeamId | null
}

export type RoomPhase = 'lobby' | 'playing' | 'finished'
export type RoundStage = 'open' | 'steal' | 'round_over'
export type AwardReason = 'cleared' | 'steal' | 'steal-failed'
export type GuessStatus = 'pending' | 'accepted' | 'rejected'

export interface RoundAnswer {
  text: string
  points: number
}

export interface RoundDefinition {
  id: string
  question: string
  answers: RoundAnswer[]
}

export interface RoundAward {
  teamId: TeamId
  amount: number
  reason: AwardReason
}

export interface RoundProgress {
  stage: RoundStage
  controllingTeamId: TeamId
  stealTeamId: TeamId | null
  bank: number
  strikes: number
  revealed: boolean[]
  lastAward: RoundAward | null
}

export interface Guess {
  id: string
  playerId: string
  teamId: TeamId
  text: string
  status: GuessStatus
  createdAt: number
}

export interface RoomState {
  hostId: string
  phase: RoomPhase
  players: Player[]
  teams: Team[]
  /** Frozen per room so editing the round pack never changes a live game. */
  rounds: RoundDefinition[]
  roundIndex: number
  round: RoundProgress | null
  guesses: Guess[]
  winnerTeamIds: TeamId[]
}

export type GameErrorCode =
  | 'invalid_input'
  | 'invalid_code'
  | 'room_not_found'
  | 'room_full'
  | 'in_progress'
  | 'duplicate_name'
  | 'not_member'
  | 'not_host'
  | 'not_allowed'
  | 'wrong_team'
  | 'guess_pending'
  | 'no_pending_guess'
  | 'answer_unavailable'
  | 'conflict'
  | 'internal'

export type RoomAction =
  | { type: 'assignTeam'; playerId: string; teamId: TeamId | null }
  | { type: 'startGame' }
  | { type: 'submitGuess'; text: string }
  | { type: 'revealAnswer'; guessId: string; answerIndex: number }
  | { type: 'recordStrike'; guessId?: string }
  | { type: 'acceptSteal'; guessId: string; answerIndex: number }
  | { type: 'failSteal'; guessId?: string }
  | { type: 'nextRound' }
  | { type: 'playAgain' }

export type RoomCommand = RoomAction & {
  roomId: string
  expectedVersion: number
}

export interface CommandFailure {
  ok: false
  error: GameErrorCode
  message: string
}

export type CommandResult = { ok: true; room: RoomSnapshot } | CommandFailure

export type RoomLookup =
  | { status: 'ok'; room: RoomSnapshot }
  | { status: 'join'; code: string }
  | { status: 'not_found'; code: string }
  | { status: 'invalid_code' }

export interface SnapshotAnswer {
  index: number
  text: string | null
  points: number | null
  /** Scored/revealed in the game (not the same as visible to players). */
  revealed: boolean
  /** Whether this viewer may see text and points. */
  visible: boolean
}

export interface SnapshotGuess {
  id: string
  playerId: string
  displayName: string
  teamId: TeamId
  text: string
  status: GuessStatus
  createdAt: number
}

export interface SnapshotRound {
  question: string
  stage: RoundStage
  controllingTeamId: TeamId
  activeTeamId: TeamId | null
  stealTeamId: TeamId | null
  bank: number
  strikes: number
  answers: SnapshotAnswer[]
  lastAward: RoundAward | null
}

export interface SnapshotPlayer {
  id: string
  displayName: string
  teamId: TeamId | null
  isHost: boolean
}

export interface RoomSnapshot {
  roomId: string
  code: string
  version: number
  phase: RoomPhase
  you: SnapshotPlayer
  players: SnapshotPlayer[]
  teams: Team[]
  roundIndex: number
  roundCount: number
  round: SnapshotRound | null
  guesses: {
    /** Null for non-hosts, so player payloads never carry other players' guesses. */
    pendingForHost: SnapshotGuess[] | null
    mine: SnapshotGuess[]
  }
  winnerTeamIds: TeamId[]
  updatedAt: number
}
