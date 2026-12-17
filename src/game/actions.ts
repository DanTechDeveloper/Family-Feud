import type { RoomAction } from './types'

const MAX_ID_LENGTH = 200
const MAX_RAW_TEXT_LENGTH = 1000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isShortString(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_ID_LENGTH
}

function isOptionalGuessId(value: unknown): value is string | undefined {
  return value === undefined || isShortString(value)
}

/** Runtime gate for every action coming over the wire. */
export function parseRoomAction(raw: unknown): RoomAction | null {
  if (!isRecord(raw)) return null
  switch (raw.type) {
    case 'assignTeam':
      if (!isShortString(raw.playerId)) return null
      if (raw.teamId !== null && !isShortString(raw.teamId)) return null
      return { type: 'assignTeam', playerId: raw.playerId, teamId: raw.teamId }
    case 'startGame':
      return { type: 'startGame' }
    case 'submitGuess':
      if (
        typeof raw.text !== 'string' ||
        raw.text.length > MAX_RAW_TEXT_LENGTH
      ) {
        return null
      }
      return { type: 'submitGuess', text: raw.text }
    case 'revealAnswer':
      if (
        !isShortString(raw.guessId) ||
        typeof raw.answerIndex !== 'number' ||
        !Number.isFinite(raw.answerIndex)
      ) {
        return null
      }
      return {
        type: 'revealAnswer',
        guessId: raw.guessId,
        answerIndex: raw.answerIndex,
      }
    case 'recordStrike':
      if (!isOptionalGuessId(raw.guessId)) return null
      return raw.guessId === undefined
        ? { type: 'recordStrike' }
        : { type: 'recordStrike', guessId: raw.guessId }
    case 'acceptSteal':
      if (
        !isShortString(raw.guessId) ||
        typeof raw.answerIndex !== 'number' ||
        !Number.isFinite(raw.answerIndex)
      ) {
        return null
      }
      return {
        type: 'acceptSteal',
        guessId: raw.guessId,
        answerIndex: raw.answerIndex,
      }
    case 'failSteal':
      if (!isOptionalGuessId(raw.guessId)) return null
      return raw.guessId === undefined
        ? { type: 'failSteal' }
        : { type: 'failSteal', guessId: raw.guessId }
    case 'nextRound':
      return { type: 'nextRound' }
    case 'playAgain':
      return { type: 'playAgain' }
    default:
      return null
  }
}
