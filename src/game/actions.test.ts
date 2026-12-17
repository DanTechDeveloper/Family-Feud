import { describe, expect, it } from 'vitest'
import { parseRoomAction } from './actions'

describe('room action parser', () => {
  it.each([
    [
      { type: 'assignTeam', playerId: 'p1', teamId: 'team-a' },
      { type: 'assignTeam', playerId: 'p1', teamId: 'team-a' },
    ],
    [
      { type: 'assignTeam', playerId: 'p1', teamId: null },
      { type: 'assignTeam', playerId: 'p1', teamId: null },
    ],
    [{ type: 'startGame', extra: 'ignored' }, { type: 'startGame' }],
    [
      { type: 'submitGuess', text: 'planet' },
      { type: 'submitGuess', text: 'planet' },
    ],
    [
      { type: 'revealAnswer', guessId: 'g1', answerIndex: 2 },
      { type: 'revealAnswer', guessId: 'g1', answerIndex: 2 },
    ],
    [{ type: 'recordStrike' }, { type: 'recordStrike' }],
    [
      { type: 'recordStrike', guessId: 'g1' },
      { type: 'recordStrike', guessId: 'g1' },
    ],
    [
      { type: 'acceptSteal', guessId: 'g1', answerIndex: 0 },
      { type: 'acceptSteal', guessId: 'g1', answerIndex: 0 },
    ],
    [{ type: 'failSteal' }, { type: 'failSteal' }],
    [
      { type: 'failSteal', guessId: 'g1' },
      { type: 'failSteal', guessId: 'g1' },
    ],
    [{ type: 'nextRound' }, { type: 'nextRound' }],
    [{ type: 'playAgain' }, { type: 'playAgain' }],
  ])('accepts %j', (raw, expected) => {
    expect(parseRoomAction(raw)).toEqual(expected)
  })

  it.each([
    null,
    undefined,
    'startGame',
    [],
    {},
    { type: 'dropTable' },
    { type: 'assignTeam', playerId: 'p1', teamId: 3 },
    { type: 'assignTeam', playerId: 'p1' },
    { type: 'assignTeam', playerId: 'x'.repeat(201), teamId: null },
    { type: 'submitGuess', text: 42 },
    { type: 'submitGuess', text: 'x'.repeat(1001) },
    { type: 'revealAnswer', guessId: 'g1' },
    { type: 'revealAnswer', guessId: 'g1', answerIndex: '1' },
    { type: 'revealAnswer', guessId: 'g1', answerIndex: Number.NaN },
    { type: 'recordStrike', guessId: null },
    { type: 'acceptSteal', answerIndex: 1 },
    { type: 'failSteal', guessId: 9 },
  ])('rejects %j', (raw) => {
    expect(parseRoomAction(raw)).toBeNull()
  })
})
