import { describe, expect, it } from 'vitest'
import { toRoomSnapshot } from './projection'
import type { StoredRoom } from './projection'
import { ROUNDS } from './rounds'
import { addPlayer, applyAction, createRoomState } from './rules'
import type { RoomAction, RoomSnapshot, RoomState } from './types'

let idCounter = 0
const ctx = {
  now: () => 1_700_000_000_000,
  newId: (prefix: string) => `${prefix}-${++idCounter}`,
}

function act(state: RoomState, actorId: string, action: RoomAction): RoomState {
  const result = applyAction(state, actorId, action, ctx)
  if (!result.ok) throw new Error(`${result.error}: ${result.message}`)
  return result.state
}

function startedRoom(): RoomState {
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
  ] as const) {
    const added = addPlayer(state, id, name)
    if (!added.ok) throw new Error(added.message)
    state = added.state
  }
  return act(state, 'host', { type: 'startGame' })
}

function snapshot(
  state: RoomState,
  viewerId: string,
  version = 7,
): RoomSnapshot {
  const stored: StoredRoom = {
    code: 'ABCDE',
    version,
    updatedAt: 1_700_000_000_123,
    state,
  }
  return toRoomSnapshot(stored, viewerId)
}

function pendingId(state: RoomState, playerId: string): string {
  const guess = state.guesses.find(
    (item) => item.playerId === playerId && item.status === 'pending',
  )
  if (!guess) throw new Error(`No pending guess for ${playerId}`)
  return guess.id
}

describe('room snapshot projection', () => {
  it('shows the answer key and all pending guesses only to the host', () => {
    let room = startedRoom()
    room = act(room, 'cy', { type: 'submitGuess', text: 'trampoline' })
    room = act(room, 'host', { type: 'submitGuess', text: 'moon cheese' })
    const host = snapshot(room, 'host')

    expect(host.you.isHost).toBe(true)
    expect(host.round?.answers.map((answer) => answer.text)).toEqual(
      ROUNDS[0].answers.map((answer) => answer.text),
    )
    expect(host.round?.answers.map((answer) => answer.points)).toEqual(
      ROUNDS[0].answers.map((answer) => answer.points),
    )
    expect(host.round?.answers.every((answer) => answer.visible)).toBe(true)
    expect(host.round?.answers.every((answer) => !answer.revealed)).toBe(true)
    expect(host.guesses.pendingForHost?.map((guess) => guess.text)).toEqual([
      'trampoline',
      'moon cheese',
    ])
    expect(host.guesses.mine.map((guess) => guess.text)).toEqual([
      'moon cheese',
    ])
    expect(
      host.players.map((player) => [player.displayName, player.isHost]),
    ).toEqual([
      ['Host', true],
      ['Bea', false],
      ['Cy', false],
    ])
    expect(host).toMatchObject({
      roomId: 'ABCDE',
      code: 'ABCDE',
      version: 7,
      updatedAt: 1_700_000_000_123,
      roundIndex: 0,
      roundCount: 3,
      phase: 'playing',
    })
  })

  it('removes unrevealed answers and other players guesses from player payloads', () => {
    let room = startedRoom()
    room = act(room, 'cy', { type: 'submitGuess', text: 'trampoline' })
    room = act(room, 'host', { type: 'submitGuess', text: 'moon cheese' })

    const cy = snapshot(room, 'cy')
    expect(cy.you.isHost).toBe(false)
    expect(cy.guesses.pendingForHost).toBeNull()
    expect(cy.guesses.mine.map((guess) => guess.text)).toEqual(['trampoline'])
    expect(cy.round?.answers).toEqual(
      ROUNDS[0].answers.map((_, index) => ({
        index,
        text: null,
        points: null,
        revealed: false,
        visible: false,
      })),
    )
    const serializedCy = JSON.stringify(cy)
    for (const answer of ROUNDS[0].answers) {
      expect(serializedCy).not.toContain(answer.text)
    }
    expect(serializedCy).not.toContain('moon cheese')
    expect(serializedCy).not.toContain('Ferris')
    expect(serializedCy).not.toContain('"points":34')

    const bea = snapshot(room, 'bea')
    expect(bea.guesses).toEqual({ pendingForHost: null, mine: [] })
    const serializedBea = JSON.stringify(bea)
    expect(serializedBea).not.toContain('trampoline')
    expect(serializedBea).not.toContain('moon cheese')
    for (const answer of ROUNDS[0].answers) {
      expect(serializedBea).not.toContain(answer.text)
    }
  })

  it('reveals only accepted tiles to players while the round is live', () => {
    let room = startedRoom()
    room = act(room, 'host', { type: 'submitGuess', text: 'Ferris wheel' })
    room = act(room, 'host', {
      type: 'revealAnswer',
      guessId: pendingId(room, 'host'),
      answerIndex: 0,
    })
    const bea = snapshot(room, 'bea')
    expect(bea.round?.bank).toBe(34)
    expect(bea.round?.answers[0]).toEqual({
      index: 0,
      text: 'A Ferris wheel',
      points: 34,
      revealed: true,
      visible: true,
    })
    for (const answer of bea.round?.answers.slice(1) ?? []) {
      expect(answer).toMatchObject({ text: null, points: null, visible: false })
    }
    const serialized = JSON.stringify(bea)
    expect(serialized).not.toContain(ROUNDS[0].answers[1].text)
    expect(serialized).not.toContain(ROUNDS[0].answers[4].text)
  })

  it('keeps unrevealed answers hidden during a steal, then reveals the full board when the round ends', () => {
    let room = startedRoom()
    for (let index = 0; index < 3; index++) {
      room = act(room, 'host', { type: 'recordStrike' })
    }
    const duringSteal = snapshot(room, 'bea')
    expect(duringSteal.round?.stage).toBe('steal')
    expect(duringSteal.round?.activeTeamId).toBe('team-b')
    expect(duringSteal.round?.stealTeamId).toBe('team-b')
    expect(
      duringSteal.round?.answers.every((answer) => answer.text === null),
    ).toBe(true)
    expect(duringSteal.round?.strikes).toBe(3)

    room = act(room, 'bea', { type: 'submitGuess', text: 'planet' })
    room = act(room, 'host', {
      type: 'acceptSteal',
      guessId: pendingId(room, 'bea'),
      answerIndex: 1,
    })
    const ended = snapshot(room, 'bea')
    expect(ended.round?.stage).toBe('round_over')
    expect(ended.round?.activeTeamId).toBeNull()
    expect(ended.round?.answers.map((answer) => answer.text)).toEqual(
      ROUNDS[0].answers.map((answer) => answer.text),
    )
    expect(ended.round?.answers.map((answer) => answer.points)).toEqual(
      ROUNDS[0].answers.map((answer) => answer.points),
    )
    expect(ended.round?.answers.map((answer) => answer.visible)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    expect(ended.round?.answers.map((answer) => answer.revealed)).toEqual([
      false,
      true,
      false,
      false,
      false,
    ])
    expect(ended.round?.lastAward).toEqual({
      teamId: 'team-b',
      amount: 24,
      reason: 'steal',
    })
    expect(ended.guesses.pendingForHost).toBeNull()
    expect(ended.teams.map((team) => team.score)).toEqual([0, 24])
  })

  it('projects an empty lobby safely and refuses non-members', () => {
    const created = createRoomState({
      hostId: 'host',
      hostName: 'Host',
      rounds: ROUNDS,
    })
    if (!created.ok) throw new Error(created.message)
    const host = snapshot(created.state, 'host')
    expect(host.phase).toBe('lobby')
    expect(host.round).toBeNull()
    expect(host.guesses).toEqual({ pendingForHost: [], mine: [] })
    expect(host.winnerTeamIds).toEqual([])
    expect(() => snapshot(created.state, 'stranger')).toThrow(/not a member/i)
  })

  it('shows final scores, all answers and winners after the last round', () => {
    const created = createRoomState({
      hostId: 'host',
      hostName: 'Host',
      rounds: [ROUNDS[0]],
    })
    if (!created.ok) throw new Error(created.message)
    const added = addPlayer(created.state, 'bea', 'Bea')
    if (!added.ok) throw new Error(added.message)
    let room = act(added.state, 'host', { type: 'startGame' })
    ROUNDS[0].answers.forEach((_, index) => {
      room = act(room, 'host', { type: 'submitGuess', text: `guess ${index}` })
      room = act(room, 'host', {
        type: 'revealAnswer',
        guessId: pendingId(room, 'host'),
        answerIndex: index,
      })
    })
    expect(room.phase).toBe('finished')
    const bea = snapshot(room, 'bea')
    expect(bea.phase).toBe('finished')
    expect(bea.winnerTeamIds).toEqual(['team-a'])
    expect(bea.teams.map((team) => team.score)).toEqual([100, 0])
    expect(bea.round?.answers.map((answer) => answer.text)).toEqual(
      ROUNDS[0].answers.map((answer) => answer.text),
    )
    expect(bea.guesses.mine).toEqual([])
    expect(bea.guesses.pendingForHost).toBeNull()
    expect(bea.round?.lastAward).toEqual({
      teamId: 'team-a',
      amount: 100,
      reason: 'cleared',
    })
  })
})
