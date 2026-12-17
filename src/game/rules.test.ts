import { describe, expect, it } from 'vitest'
import { ROUNDS } from './rounds'
import { applyAction, addPlayer, createRoomState } from './rules'
import type { ActionContext } from './rules'
import type { RoomAction, RoomState } from './types'

let idCounter = 0
const testContext: ActionContext = {
  now: () => 1_700_000_000_000,
  newId: (prefix) => `${prefix}-${++idCounter}`,
}

function newRoom(): RoomState {
  const created = createRoomState({
    hostId: 'host',
    hostName: 'Host',
    rounds: ROUNDS,
  })
  if (!created.ok) throw new Error(created.message)
  let state = created.state
  for (const [id, name] of [
    ['bea', 'Bea'],
    ['cy', 'Cy'],
    ['dee', 'Dee'],
  ] as const) {
    const added = addPlayer(state, id, name)
    if (!added.ok) throw new Error(added.message)
    state = added.state
  }
  return state
}

function startedRoom(): RoomState {
  const state = newRoom()
  return act(state, 'host', { type: 'startGame' })
}

function act(
  state: RoomState,
  actorId: string,
  action: RoomAction,
  ctx: ActionContext = testContext,
): RoomState {
  const result = applyAction(state, actorId, action, ctx)
  if (!result.ok) {
    throw new Error(`Expected success, got ${result.error}: ${result.message}`)
  }
  return result.state
}

function refuse(
  state: RoomState,
  actorId: string,
  action: RoomAction,
  ctx: ActionContext = testContext,
) {
  const result = applyAction(state, actorId, action, ctx)
  if (result.ok) throw new Error('Expected the action to be refused')
  return result
}

function guess(state: RoomState, actorId: string, text: string): RoomState {
  return act(state, actorId, { type: 'submitGuess', text })
}

function pendingId(state: RoomState, playerId: string): string {
  const found = state.guesses.find(
    (item) => item.playerId === playerId && item.status === 'pending',
  )
  if (!found) throw new Error(`No pending guess for ${playerId}`)
  return found.id
}

function clearOpenRound(state: RoomState, actorId: string): RoomState {
  let next = state
  const answers = next.rounds[next.roundIndex].answers
  answers.forEach((_, index) => {
    next = guess(next, actorId, `guess ${index}`)
    next = act(next, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(next, actorId),
      answerIndex: index,
    })
  })
  return next
}

describe('starter round pack', () => {
  it('ships three original rounds with five answers worth 100 points each', () => {
    expect(ROUNDS).toHaveLength(3)
    expect(new Set(ROUNDS.map((round) => round.id)).size).toBe(3)
    for (const round of ROUNDS) {
      expect(round.question.trim().length).toBeGreaterThan(10)
      expect(round.answers).toHaveLength(5)
      expect(new Set(round.answers.map((answer) => answer.text)).size).toBe(5)
      for (const answer of round.answers) {
        expect(answer.text.trim().length).toBeGreaterThan(0)
        expect(Number.isInteger(answer.points)).toBe(true)
        expect(answer.points).toBeGreaterThan(0)
      }
      expect(
        round.answers.reduce((sum, answer) => sum + answer.points, 0),
      ).toBe(100)
    }
  })
})

describe('lobby and membership', () => {
  it('creates a lobby with the host on the first team and blank scores', () => {
    const created = createRoomState({
      hostId: 'host',
      hostName: '  Ada   Lovelace ',
      rounds: ROUNDS,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.state.phase).toBe('lobby')
    expect(created.state.players).toEqual([
      { id: 'host', displayName: 'Ada Lovelace', teamId: 'team-a' },
    ])
    expect(created.state.teams.map((team) => team.score)).toEqual([0, 0])
    expect(created.state.round).toBeNull()
  })

  it('rejects blank, overlong and control-character names', () => {
    for (const name of ['', '   ', 'x'.repeat(25), 'bad\u0000name']) {
      const result = createRoomState({
        hostId: 'h',
        hostName: name,
        rounds: ROUNDS,
      })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error).toBe('invalid_input')
    }
  })

  it('balances joining players across teams and keeps unassigned players as spectators', () => {
    const room = newRoom()
    expect(room.players.map((player) => [player.id, player.teamId])).toEqual([
      ['host', 'team-a'],
      ['bea', 'team-b'],
      ['cy', 'team-a'],
      ['dee', 'team-b'],
    ])
    const spectating = act(room, 'host', {
      type: 'assignTeam',
      playerId: 'bea',
      teamId: null,
    })
    expect(
      spectating.players.find((player) => player.id === 'bea')?.teamId,
    ).toBeNull()
    const moved = act(spectating, 'host', {
      type: 'assignTeam',
      playerId: 'bea',
      teamId: 'team-a',
    })
    expect(moved.players.find((player) => player.id === 'bea')?.teamId).toBe(
      'team-a',
    )
  })

  it('enforces unique display names case-insensitively and ignores whitespace', () => {
    const room = newRoom()
    const duplicate = addPlayer(room, 'eve', '  hOsT ')
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok) expect(duplicate.error).toBe('duplicate_name')
    const ownNameAgain = addPlayer(room, 'bea', 'Bea')
    expect(ownNameAgain.ok).toBe(true)
    if (ownNameAgain.ok) expect(ownNameAgain.state).toBe(room)
  })

  it('caps rooms at 12 players including the host', () => {
    let room = newRoom()
    for (let index = room.players.length; index < 12; index++) {
      const added = addPlayer(room, `p${index}`, `Player ${index}`)
      expect(added.ok).toBe(true)
      if (added.ok) room = added.state
    }
    const overflow = addPlayer(room, 'late', 'Late Comer')
    expect(overflow.ok).toBe(false)
    if (!overflow.ok) expect(overflow.error).toBe('room_full')
  })

  it('only lets the host assign teams, and locks teams after start', () => {
    const room = newRoom()
    const notHost = refuse(room, 'bea', {
      type: 'assignTeam',
      playerId: 'bea',
      teamId: 'team-a',
    })
    expect(notHost.error).toBe('not_host')
    const outsider = refuse(room, 'mallory', {
      type: 'assignTeam',
      playerId: 'bea',
      teamId: 'team-a',
    })
    expect(outsider.error).toBe('not_member')
    const badTeam = refuse(room, 'host', {
      type: 'assignTeam',
      playerId: 'bea',
      teamId: 'team-z',
    })
    expect(badTeam.error).toBe('invalid_input')
    const playing = startedRoom()
    const locked = refuse(playing, 'host', {
      type: 'assignTeam',
      playerId: 'bea',
      teamId: 'team-a',
    })
    expect(locked.error).toBe('not_allowed')
  })

  it('requires a player on every team before the host can start', () => {
    let room = newRoom()
    for (const playerId of ['bea', 'cy', 'dee']) {
      room = act(room, 'host', {
        type: 'assignTeam',
        playerId,
        teamId: 'team-a',
      })
    }
    const notHost = refuse(room, 'bea', { type: 'startGame' })
    expect(notHost.error).toBe('not_host')
    const emptyTeam = refuse(room, 'host', { type: 'startGame' })
    expect(emptyTeam.error).toBe('not_allowed')
    expect(emptyTeam.message).toContain('Team B')

    room = act(room, 'host', {
      type: 'assignTeam',
      playerId: 'bea',
      teamId: 'team-b',
    })
    const started = act(room, 'host', { type: 'startGame' })
    expect(started.phase).toBe('playing')
    expect(started.roundIndex).toBe(0)
    expect(started.round).toMatchObject({
      stage: 'open',
      controllingTeamId: 'team-a',
      stealTeamId: null,
      bank: 0,
      strikes: 0,
      revealed: [false, false, false, false, false],
      lastAward: null,
    })
    const again = refuse(started, 'host', { type: 'startGame' })
    expect(again.error).toBe('not_allowed')
    const late = addPlayer(started, 'late', 'Late')
    expect(late.ok).toBe(false)
    if (!late.ok) expect(late.error).toBe('in_progress')
  })
})

describe('guessing and turn validation', () => {
  it('accepts trimmed guesses only from the controlling team, one pending per player', () => {
    let room = startedRoom()
    const wrongTeam = refuse(room, 'bea', {
      type: 'submitGuess',
      text: 'Planet',
    })
    expect(wrongTeam.error).toBe('wrong_team')
    const outsider = refuse(room, 'mallory', {
      type: 'submitGuess',
      text: 'Planet',
    })
    expect(outsider.error).toBe('not_member')

    room = guess(room, 'host', '  A   Ferris   wheel  ')
    expect(room.guesses[0]).toMatchObject({
      playerId: 'host',
      teamId: 'team-a',
      text: 'A Ferris wheel',
      status: 'pending',
    })
    const duplicate = refuse(room, 'host', {
      type: 'submitGuess',
      text: 'Planet',
    })
    expect(duplicate.error).toBe('guess_pending')

    room = guess(room, 'cy', 'Planet')
    expect(room.guesses).toHaveLength(2)
    expect(room.guesses.map((item) => item.playerId)).toEqual(['host', 'cy'])
  })

  it('rejects empty and overlong guesses', () => {
    const room = startedRoom()
    for (const text of ['', '   ', 'x'.repeat(81), 'line\nbreak\u0007']) {
      const result = refuse(room, 'host', { type: 'submitGuess', text })
      expect(result.error).toBe('invalid_input')
    }
  })

  it('refuses all non-host game controls from players', () => {
    const room = guess(startedRoom(), 'host', 'Planet')
    const guessId = pendingId(room, 'host')
    expect(
      refuse(room, 'cy', { type: 'revealAnswer', guessId, answerIndex: 0 })
        .error,
    ).toBe('not_host')
    expect(refuse(room, 'cy', { type: 'recordStrike' }).error).toBe('not_host')
    expect(
      refuse(room, 'cy', { type: 'acceptSteal', guessId, answerIndex: 0 })
        .error,
    ).toBe('not_host')
    expect(refuse(room, 'cy', { type: 'failSteal' }).error).toBe('not_host')
    expect(refuse(room, 'cy', { type: 'nextRound' }).error).toBe('not_host')
    expect(refuse(room, 'cy', { type: 'playAgain' }).error).toBe('not_host')
  })
})

describe('revealing answers and banking', () => {
  it('banks accepted answers, then awards the whole bank when the board is cleared', () => {
    let room = startedRoom()
    room = guess(room, 'host', 'Ferris wheel')
    room = guess(room, 'cy', 'planet')
    const hostGuess = pendingId(room, 'host')
    const cyGuess = pendingId(room, 'cy')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: hostGuess,
      answerIndex: 0,
    })
    expect(room.round?.bank).toBe(34)
    expect(room.round?.revealed).toEqual([true, false, false, false, false])
    expect(room.teams.find((team) => team.id === 'team-a')?.score).toBe(0)
    expect(room.guesses.find((item) => item.id === hostGuess)?.status).toBe(
      'accepted',
    )
    expect(room.guesses.find((item) => item.id === cyGuess)?.status).toBe(
      'pending',
    )

    const reused = refuse(room, 'host', {
      type: 'revealAnswer',
      guessId: hostGuess,
      answerIndex: 1,
    })
    expect(reused.error).toBe('no_pending_guess')
    const revealedTwice = refuse(room, 'host', {
      type: 'revealAnswer',
      guessId: cyGuess,
      answerIndex: 0,
    })
    expect(revealedTwice.error).toBe('answer_unavailable')
    const badIndex = refuse(room, 'host', {
      type: 'revealAnswer',
      guessId: cyGuess,
      answerIndex: 9,
    })
    expect(badIndex.error).toBe('invalid_input')

    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: cyGuess,
      answerIndex: 1,
    })
    expect(room.guesses).toHaveLength(2)
    room = guess(room, 'host', 'treadmill')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'host'),
      answerIndex: 2,
    })
    room = guess(room, 'cy', 'tornado')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'cy'),
      answerIndex: 3,
    })
    expect(room.round?.bank).toBe(88)
    room = guess(room, 'host', 'washing machine')
    room = guess(room, 'cy', 'extra pending')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'host'),
      answerIndex: 4,
    })

    expect(room.round?.stage).toBe('round_over')
    expect(room.round?.bank).toBe(0)
    expect(room.round?.lastAward).toEqual({
      teamId: 'team-a',
      amount: 100,
      reason: 'cleared',
    })
    expect(room.teams.map((team) => team.score)).toEqual([100, 0])
    expect(room.guesses.every((item) => item.status !== 'pending')).toBe(true)
    expect(room.phase).toBe('playing')
    const late = refuse(room, 'cy', { type: 'submitGuess', text: 'too late' })
    expect(late.error).toBe('not_allowed')
  })
})

describe('strikes and the steal', () => {
  it('turns the third strike into a steal for the other team', () => {
    let room = startedRoom()
    room = guess(room, 'host', 'Ferris wheel')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'host'),
      answerIndex: 0,
    })
    expect(room.round?.bank).toBe(34)

    room = guess(room, 'cy', 'wrong one')
    const firstWrong = pendingId(room, 'cy')
    room = act(room, 'host', { type: 'recordStrike', guessId: firstWrong })
    expect(room.round?.strikes).toBe(1)
    expect(room.round?.stage).toBe('open')
    expect(room.guesses.find((item) => item.id === firstWrong)?.status).toBe(
      'rejected',
    )

    room = guess(room, 'cy', 'wrong two')
    room = act(room, 'host', {
      type: 'recordStrike',
      guessId: pendingId(room, 'cy'),
    })
    expect(room.round?.strikes).toBe(2)

    room = guess(room, 'cy', 'wrong three')
    const thirdWrong = pendingId(room, 'cy')
    room = act(room, 'host', { type: 'recordStrike', guessId: thirdWrong })
    expect(room.round).toMatchObject({
      stage: 'steal',
      strikes: 3,
      bank: 34,
      stealTeamId: 'team-b',
    })
    expect(room.guesses.find((item) => item.id === thirdWrong)?.status).toBe(
      'rejected',
    )
    expect(refuse(room, 'host', { type: 'recordStrike' }).error).toBe(
      'not_allowed',
    )
    expect(
      refuse(room, 'cy', { type: 'submitGuess', text: 'more' }).error,
    ).toBe('wrong_team')
    expect(
      refuse(room, 'host', {
        type: 'revealAnswer',
        guessId: thirdWrong,
        answerIndex: 1,
      }).error,
    ).toBe('not_allowed')

    room = guess(room, 'bea', 'planet')
    const stealGuess = pendingId(room, 'bea')
    room = act(room, 'host', {
      type: 'acceptSteal',
      guessId: stealGuess,
      answerIndex: 1,
    })
    expect(room.round?.stage).toBe('round_over')
    expect(room.round?.bank).toBe(0)
    expect(room.round?.lastAward).toEqual({
      teamId: 'team-b',
      amount: 58,
      reason: 'steal',
    })
    expect(room.teams.map((team) => team.score)).toEqual([0, 58])
    expect(room.round?.revealed).toEqual([true, true, false, false, false])
  })

  it('awards the bank to the controlling team when the steal misses', () => {
    let room = startedRoom()
    room = guess(room, 'host', 'Ferris wheel')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'host'),
      answerIndex: 0,
    })
    room = guess(room, 'cy', 'nope')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'cy'),
      answerIndex: 1,
    })
    for (let attempt = 0; attempt < 3; attempt++) {
      room = act(room, 'host', { type: 'recordStrike' })
    }
    expect(room.round?.stage).toBe('steal')
    room = guess(room, 'bea', 'treadmill')
    const stealGuess = pendingId(room, 'bea')
    expect(
      room.guesses.filter((item) => item.status === 'pending'),
    ).toHaveLength(1)
    room = act(room, 'host', { type: 'failSteal', guessId: stealGuess })
    expect(room.round?.stage).toBe('round_over')
    expect(room.round?.lastAward).toEqual({
      teamId: 'team-a',
      amount: 58,
      reason: 'steal-failed',
    })
    expect(room.teams.map((team) => team.score)).toEqual([58, 0])
    expect(room.guesses.every((item) => item.status !== 'pending')).toBe(true)
  })

  it('never lets a steal guess be accepted on an already revealed tile', () => {
    let room = startedRoom()
    room = guess(room, 'host', 'Ferris wheel')
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'host'),
      answerIndex: 0,
    })
    room = act(room, 'host', { type: 'recordStrike' })
    room = act(room, 'host', { type: 'recordStrike' })
    room = act(room, 'host', { type: 'recordStrike' })
    room = guess(room, 'bea', 'Ferris wheel')
    const stealGuess = pendingId(room, 'bea')
    const result = refuse(room, 'host', {
      type: 'acceptSteal',
      guessId: stealGuess,
      answerIndex: 0,
    })
    expect(result.error).toBe('answer_unavailable')
    const notPending = refuse(room, 'host', {
      type: 'failSteal',
      guessId: 'g-does-not-exist',
    })
    expect(notPending.error).toBe('no_pending_guess')
  })
})

describe('rounds, winners and play again', () => {
  it('plays all three rounds, rotates control, and declares the winner', () => {
    let room = startedRoom()
    expect(refuse(room, 'host', { type: 'nextRound' }).error).toBe(
      'not_allowed',
    )
    room = clearOpenRound(room, 'host')
    expect(room.roundIndex).toBe(0)
    expect(room.teams.map((team) => team.score)).toEqual([100, 0])

    room = act(room, 'host', { type: 'nextRound' })
    expect(room.roundIndex).toBe(1)
    expect(room.round).toMatchObject({
      stage: 'open',
      controllingTeamId: 'team-b',
      strikes: 0,
      bank: 0,
    })
    expect(room.guesses).toHaveLength(0)

    room = clearOpenRound(room, 'bea')
    expect(room.teams.map((team) => team.score)).toEqual([100, 100])
    expect(room.phase).toBe('playing')

    room = act(room, 'host', { type: 'nextRound' })
    expect(room.roundIndex).toBe(2)
    expect(room.round?.controllingTeamId).toBe('team-a')
    room = clearOpenRound(room, 'host')

    expect(room.phase).toBe('finished')
    expect(room.round?.stage).toBe('round_over')
    expect(room.teams.map((team) => team.score)).toEqual([200, 100])
    expect(room.winnerTeamIds).toEqual(['team-a'])
    expect(refuse(room, 'host', { type: 'nextRound' }).error).toBe(
      'not_allowed',
    )

    const playerAgain = refuse(room, 'bea', { type: 'playAgain' })
    expect(playerAgain.error).toBe('not_host')
    const lobby = act(room, 'host', { type: 'playAgain' })
    expect(lobby.phase).toBe('lobby')
    expect(lobby.round).toBeNull()
    expect(lobby.roundIndex).toBe(0)
    expect(lobby.winnerTeamIds).toEqual([])
    expect(lobby.guesses).toEqual([])
    expect(lobby.teams.map((team) => team.score)).toEqual([0, 0])
    expect(lobby.players.map((player) => player.id)).toEqual([
      'host',
      'bea',
      'cy',
      'dee',
    ])

    const restarted = act(lobby, 'host', { type: 'startGame' })
    expect(restarted.phase).toBe('playing')
    expect(restarted.round).toMatchObject({
      stage: 'open',
      controllingTeamId: 'team-a',
      strikes: 0,
    })
  })

  it('reports an explicit tie when two teams finish level', () => {
    const created = createRoomState({
      hostId: 'host',
      hostName: 'Host',
      rounds: [ROUNDS[0], ROUNDS[1]],
    })
    if (!created.ok) throw new Error(created.message)
    const joined = addPlayer(created.state, 'bea', 'Bea')
    if (!joined.ok) throw new Error(joined.message)
    let state = act(joined.state, 'host', { type: 'startGame' })
    state = clearOpenRound(state, 'host')
    state = act(state, 'host', { type: 'nextRound' })
    state = clearOpenRound(state, 'bea')
    expect(state.phase).toBe('finished')
    expect(state.teams.map((team) => team.score)).toEqual([100, 100])
    expect(state.winnerTeamIds).toEqual(['team-a', 'team-b'])
  })

  it('finishes immediately when the final round ends in a steal', () => {
    const created = createRoomState({
      hostId: 'host',
      hostName: 'Host',
      rounds: [ROUNDS[0]],
    })
    if (!created.ok) throw new Error(created.message)
    const added = addPlayer(created.state, 'bea', 'Bea')
    if (!added.ok) throw new Error(added.message)
    let room = act(added.state, 'host', { type: 'startGame' })
    for (let index = 0; index < 3; index++) {
      room = act(room, 'host', { type: 'recordStrike' })
    }
    room = guess(room, 'bea', 'a planet')
    room = act(room, 'host', {
      type: 'acceptSteal',
      guessId: pendingId(room, 'bea'),
      answerIndex: 1,
    })
    expect(room.phase).toBe('finished')
    expect(room.teams.map((team) => team.score)).toEqual([0, 24])
    expect(room.winnerTeamIds).toEqual(['team-b'])
  })

  it('rejects play again before the game is finished', () => {
    const room = startedRoom()
    expect(refuse(room, 'host', { type: 'playAgain' }).error).toBe(
      'not_allowed',
    )
    expect(refuse(room, 'host', { type: 'nextRound' }).error).toBe(
      'not_allowed',
    )
  })
})
