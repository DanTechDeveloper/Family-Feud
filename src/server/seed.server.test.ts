import { afterEach, describe, expect, it } from 'vitest'
import { isRoomCode } from '#/game/codes'
import { MAX_DISPLAY_NAME_LENGTH, MAX_ROOM_PLAYERS } from '#/game/constants'
import { DEMO_HOST_NAME, DEMO_MEMBER_NAMES, DEMO_ROOM_CODE } from '#/game/demo'
import { toRoomSnapshot } from '#/game/projection'
import { ROUNDS } from '#/game/rounds'
import type { CommandResult, RoomSnapshot } from '#/game/types'
import { RoomService, RoomStore } from './rooms.server'
import {
  buildDemoLobbyState,
  demoViewerId,
  ensureDemoRoom,
  isDemoEnvironment,
  isLoopbackHost,
  readDemoSeats,
  seedDemoRoom,
} from './seed.server'
import { signSessionToken, verifySessionToken } from './session-token.server'

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.()
})

function makeStore() {
  const store = new RoomStore(':memory:')
  cleanups.push(() => store.close())
  return store
}

function makeService(store: RoomStore, generateCode = () => 'ABCDE') {
  let clock = 1_700_000_000_000
  return new RoomService(store, {
    now: () => ++clock,
    generateCode,
  })
}

function expectOk(result: CommandResult): RoomSnapshot {
  if (!result.ok) {
    throw new Error(`Expected success, got ${result.error}: ${result.message}`)
  }
  return result.room
}

describe('demo seed spec and guards', () => {
  it('keeps the fixed demo room code and fictional roster valid', () => {
    expect(DEMO_ROOM_CODE).toBe('SEED5')
    expect(isRoomCode(DEMO_ROOM_CODE)).toBe(true)
    expect(DEMO_MEMBER_NAMES).toHaveLength(11)
    expect(1 + DEMO_MEMBER_NAMES.length).toBe(MAX_ROOM_PLAYERS)
    const names = [DEMO_HOST_NAME, ...DEMO_MEMBER_NAMES]
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(
      names.length,
    )
    for (const name of names) {
      expect(name.trim().length).toBeGreaterThan(0)
      expect(name.length).toBeLessThanOrEqual(MAX_DISPLAY_NAME_LENGTH)
    }
  })

  it('derives deterministic 32-hex viewer ids that can be signed into sessions', () => {
    const ids = Array.from({ length: 12 }, (_, index) =>
      demoViewerId(DEMO_ROOM_CODE, index),
    )
    for (const id of ids) expect(id).toMatch(/^[a-f0-9]{32}$/)
    expect(new Set(ids).size).toBe(12)
    expect(demoViewerId(DEMO_ROOM_CODE, 0)).toBe(ids[0])
    expect(demoViewerId('ABCDE', 0)).not.toBe(ids[0])

    const secret = 'seed-test-secret'
    expect(verifySessionToken(signSessionToken(ids[3], secret), secret)).toBe(
      ids[3],
    )
  })

  it('only allows demo tools in dev builds on loopback hosts', () => {
    expect(isDemoEnvironment(true, 'localhost:3000')).toBe(true)
    expect(isDemoEnvironment(true, 'LOCALHOST')).toBe(true)
    expect(isDemoEnvironment(true, '127.0.0.1:3000')).toBe(true)
    expect(isDemoEnvironment(true, '[::1]:3000')).toBe(true)

    expect(isDemoEnvironment(false, 'localhost:3000')).toBe(false)
    expect(isDemoEnvironment(false, '127.0.0.1')).toBe(false)
    expect(isDemoEnvironment(true, '192.168.1.20:3000')).toBe(false)
    expect(isDemoEnvironment(true, 'localhost.example.com')).toBe(false)
    expect(isDemoEnvironment(true, 'localhost.evil.test:3000')).toBe(false)
    expect(isDemoEnvironment(true, 'localhost:3000:evil')).toBe(false)
    expect(isDemoEnvironment(true, '[::1].evil.test')).toBe(false)
    expect(isDemoEnvironment(true, '127.0.0.1.nip.io:3000')).toBe(false)
    expect(isLoopbackHost('')).toBe(false)
  })

  it('builds a 12-seat 6v6 lobby state from the seeded roster', () => {
    const state = buildDemoLobbyState()
    expect(state.phase).toBe('lobby')
    expect(state.hostId).toBe(demoViewerId(DEMO_ROOM_CODE, 0))
    expect(state.players).toHaveLength(MAX_ROOM_PLAYERS)
    expect(state.players[0]).toEqual({
      id: demoViewerId(DEMO_ROOM_CODE, 0),
      displayName: DEMO_HOST_NAME,
      teamId: 'team-a',
    })
    expect(
      state.players.filter((player) => player.teamId === 'team-a'),
    ).toHaveLength(6)
    expect(
      state.players.filter((player) => player.teamId === 'team-b'),
    ).toHaveLength(6)
    expect(state.players.every((player) => player.teamId !== null)).toBe(true)
    expect(state.teams.map((team) => team.score)).toEqual([0, 0])
    expect(state.rounds).toEqual(ROUNDS)
    expect(state.round).toBeNull()
  })
})

describe('demo seeder core', () => {
  it('seeds SEED5 at version 1 and works with real RoomService actions', () => {
    const store = makeStore()
    const stored = seedDemoRoom(store, { now: () => 1000 })
    expect(stored.code).toBe(DEMO_ROOM_CODE)
    expect(stored.version).toBe(1)
    expect(stored.updatedAt).toBe(1000)
    expect(store.getSignal(DEMO_ROOM_CODE)).toEqual({
      version: 1,
      updatedAt: 1000,
    })

    const hostId = demoViewerId(DEMO_ROOM_CODE, 0)
    const hostSnapshot = toRoomSnapshot(stored, hostId)
    expect(hostSnapshot.you).toMatchObject({
      id: hostId,
      displayName: DEMO_HOST_NAME,
      teamId: 'team-a',
      isHost: true,
    })
    expect(hostSnapshot.players).toHaveLength(MAX_ROOM_PLAYERS)

    const service = makeService(store)
    expect(service.lookupRoom(DEMO_ROOM_CODE, hostId).status).toBe('ok')
    expect(service.lookupRoom(DEMO_ROOM_CODE, 'stranger')).toEqual({
      status: 'join',
      code: DEMO_ROOM_CODE,
    })

    const started = expectOk(
      service.execute(DEMO_ROOM_CODE, hostId, 1, { type: 'startGame' }),
    )
    expect(started.phase).toBe('playing')
    expect(started.version).toBe(2)

    const activePlayer = stored.state.players.find(
      (player) => player.teamId === 'team-a' && player.id !== hostId,
    )
    if (!activePlayer) throw new Error('Expected a demo teammate on Team A.')
    const guessed = expectOk(
      service.execute(DEMO_ROOM_CODE, activePlayer.id, 2, {
        type: 'submitGuess',
        text: 'A tornado',
      }),
    )
    expect(guessed.version).toBe(3)
    expect(guessed.you.id).toBe(activePlayer.id)
    expect(guessed.guesses.mine.map((guess) => guess.text)).toEqual([
      'A tornado',
    ])
    expect(guessed.guesses.pendingForHost).toBeNull()

    const hostLookup = service.lookupRoom(DEMO_ROOM_CODE, hostId)
    if (hostLookup.status !== 'ok') throw new Error('Expected host lookup.')
    expect(
      hostLookup.room.guesses.pendingForHost?.map((guess) => guess.text),
    ).toEqual(['A tornado'])
  })

  it('keeps existing progress on ensure and resets only SEED5 on replace', () => {
    const store = makeStore()
    const first = ensureDemoRoom(store, () => 1000)
    expect(ensureDemoRoom(store, () => 2000)).toEqual(first)

    const service = makeService(store)
    const other = expectOk(service.createRoom('real-host', 'Real Host'))
    expect(other.code).toBe('ABCDE')

    const hostId = demoViewerId(DEMO_ROOM_CODE, 0)
    expectOk(service.execute(DEMO_ROOM_CODE, hostId, 1, { type: 'startGame' }))

    const kept = ensureDemoRoom(store)
    expect(kept.version).toBe(2)
    expect(kept.state.phase).toBe('playing')

    const reseeded = seedDemoRoom(store, { replace: true, now: () => 5000 })
    expect(reseeded.version).toBe(1)
    expect(reseeded.state.phase).toBe('lobby')
    expect(reseeded.state.players).toHaveLength(MAX_ROOM_PLAYERS)
    expect(reseeded.updatedAt).toBe(5000)
    expect(store.getSignal(DEMO_ROOM_CODE)).toEqual({
      version: 1,
      updatedAt: 5000,
    })

    const untouched = store.getRoom('ABCDE')
    expect(untouched?.version).toBe(1)
    expect(untouched?.state.hostId).toBe('real-host')
  })

  it('reads demo seats from current room state and reports a missing room', () => {
    const store = makeStore()
    expect(readDemoSeats(store)).toEqual({ status: 'missing' })

    seedDemoRoom(store, { now: () => 1000 })
    const seats = readDemoSeats(store)
    if (seats.status !== 'ok') throw new Error('Expected seeded demo seats.')
    expect(seats.code).toBe(DEMO_ROOM_CODE)
    expect(seats.teams).toEqual([
      { id: 'team-a', name: 'Team A' },
      { id: 'team-b', name: 'Team B' },
    ])
    expect(seats.seats).toHaveLength(MAX_ROOM_PLAYERS)
    expect(seats.seats.filter((seat) => seat.teamId === 'team-a')).toHaveLength(
      6,
    )
    expect(seats.seats.filter((seat) => seat.teamId === 'team-b')).toHaveLength(
      6,
    )
    expect(seats.seats.find((seat) => seat.isHost)).toMatchObject({
      id: demoViewerId(DEMO_ROOM_CODE, 0),
      displayName: DEMO_HOST_NAME,
      teamId: 'team-a',
    })
    expect(seats.seats.filter((seat) => seat.isHost)).toHaveLength(1)

    const service = makeService(store)
    const movedSeatId = demoViewerId(DEMO_ROOM_CODE, 1)
    expectOk(
      service.execute(DEMO_ROOM_CODE, demoViewerId(DEMO_ROOM_CODE, 0), 1, {
        type: 'assignTeam',
        playerId: movedSeatId,
        teamId: null,
      }),
    )
    const updated = readDemoSeats(store)
    if (updated.status !== 'ok') throw new Error('Expected updated demo seats.')
    expect(updated.seats.find((seat) => seat.id === movedSeatId)?.teamId).toBe(
      null,
    )
  })
})
