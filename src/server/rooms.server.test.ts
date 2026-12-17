import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ROUNDS } from '#/game/rounds'
import { RoomService, RoomStore } from './rooms.server'

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.()
})

function makeService(
  options: ConstructorParameters<typeof RoomService>[1] = {},
) {
  const store = new RoomStore(':memory:')
  cleanups.push(() => store.close())
  let clock = 1_700_000_000_000
  const service = new RoomService(store, {
    now: () => ++clock,
    generateCode: () => 'ABCDE',
    ...options,
  })
  return { store, service }
}

function expectOk(result: ReturnType<RoomService['createRoom']>) {
  if (!result.ok) {
    throw new Error(`Expected success, got ${result.error}: ${result.message}`)
  }
  return result.room
}

function expectFail(result: ReturnType<RoomService['createRoom']>) {
  if (result.ok) throw new Error('Expected failure')
  return result
}

describe('RoomService over SQLite', () => {
  it('creates rooms, returns the host snapshot, and gates lookups by membership', () => {
    const { store, service } = makeService()
    const room = expectOk(service.createRoom('host-viewer', '  Host  '))
    expect(room).toMatchObject({
      code: 'ABCDE',
      version: 1,
      phase: 'lobby',
      round: null,
      you: {
        id: 'host-viewer',
        displayName: 'Host',
        teamId: 'team-a',
        isHost: true,
      },
    })
    expect(store.getSignal('ABCDE')).toEqual({
      version: 1,
      updatedAt: room.updatedAt,
    })
    expect(service.lookupRoom('abcde', 'host-viewer')).toEqual({
      status: 'ok',
      room,
    })
    // A stranger learns only that the code exists, never the roster or state.
    expect(service.lookupRoom('abcde', 'stranger')).toEqual({
      status: 'join',
      code: 'ABCDE',
    })
    expect(service.lookupRoom('ZZZZZ', 'host-viewer')).toEqual({
      status: 'not_found',
      code: 'ZZZZZ',
    })
    expect(service.lookupRoom('bad', 'host-viewer')).toEqual({
      status: 'invalid_code',
    })
    expect(service.lookupRoom('ABCD0', 'host-viewer')).toEqual({
      status: 'invalid_code',
    })
  })

  it('validates the host name before allocating a code', () => {
    const { service } = makeService()
    const failed = expectFail(service.createRoom('host-viewer', '   '))
    expect(failed.error).toBe('invalid_input')
    expect(service.lookupRoom('ABCDE', 'host-viewer').status).toBe('not_found')
  })

  it('retries on a room code collision', () => {
    const codes = ['ABCDE', 'ABCDE', 'FGHJK']
    const { service } = makeService({
      generateCode: () => codes.shift() ?? 'LMNPQ',
    })
    expect(expectOk(service.createRoom('first', 'First')).code).toBe('ABCDE')
    expect(expectOk(service.createRoom('second', 'Second')).code).toBe('FGHJK')
  })

  it('returns an internal error when no room code can be allocated', () => {
    const { service } = makeService({ generateCode: () => 'ABCDE' })
    expectOk(service.createRoom('first', 'First'))
    const failed = expectFail(service.createRoom('second', 'Second'))
    expect(failed.error).toBe('internal')
  })

  it('joins idempotently, auto-balances teams and bumps version plus signal atomically', () => {
    const { store, service } = makeService()
    const hostRoom = expectOk(service.createRoom('host', 'Host'))
    const again = expectOk(service.joinRoom('abcde', 'host', 'Anything'))
    expect(again.version).toBe(1)
    expect(again.players).toHaveLength(1)

    const joined = expectOk(service.joinRoom('abcde', 'bea', 'Bea'))
    expect(joined.version).toBe(2)
    expect(
      joined.players.map((player) => [player.displayName, player.teamId]),
    ).toEqual([
      ['Host', 'team-a'],
      ['Bea', 'team-b'],
    ])
    expect(store.getSignal('ABCDE')?.version).toBe(2)
    expect(store.getRoom('ABCDE')?.version).toBe(2)
    expect(joined.updatedAt).toBeGreaterThan(hostRoom.updatedAt)

    const duplicate = expectFail(service.joinRoom('ABCDE', 'eve', '  hOsT '))
    expect(duplicate.error).toBe('duplicate_name')
    expect(store.getRoom('ABCDE')?.version).toBe(2)

    const invalid = expectFail(service.joinRoom('ABCDE', 'eve', 'x'.repeat(25)))
    expect(invalid.error).toBe('invalid_input')
    const missing = expectFail(service.joinRoom('ZZZZZ', 'eve', 'Eve'))
    expect(missing.error).toBe('room_not_found')
    const malformed = expectFail(service.joinRoom('ABCD0', 'eve', 'Eve'))
    expect(malformed.error).toBe('invalid_code')
  })

  it('enforces host and team permissions, compare-and-swap versions and live membership', () => {
    const { store, service } = makeService()
    expectOk(service.createRoom('host', 'Host'))
    expectOk(service.joinRoom('ABCDE', 'bea', 'Bea'))
    expectOk(service.joinRoom('ABCDE', 'cy', 'Cy'))

    const stale = expectFail(
      service.execute('ABCDE', 'host', 1, { type: 'startGame' }),
    )
    expect(stale.error).toBe('conflict')
    expect(store.getRoom('ABCDE')?.version).toBe(3)

    const notHost = expectFail(
      service.execute('ABCDE', 'bea', 3, { type: 'startGame' }),
    )
    expect(notHost.error).toBe('not_host')
    const outsider = expectFail(
      service.execute('ABCDE', 'mallory', 3, {
        type: 'submitGuess',
        text: 'Planet',
      }),
    )
    expect(outsider.error).toBe('not_member')
    expect(store.getRoom('ABCDE')?.version).toBe(3)

    const started = expectOk(
      service.execute('ABCDE', 'host', 3, { type: 'startGame' }),
    )
    expect(started.version).toBe(4)
    expect(started.phase).toBe('playing')
    expect(store.getSignal('ABCDE')?.version).toBe(4)

    const replay = expectFail(
      service.execute('ABCDE', 'host', 3, { type: 'playAgain' }),
    )
    expect(replay.error).toBe('conflict')

    const lateJoin = expectFail(service.joinRoom('ABCDE', 'dee', 'Dee'))
    expect(lateJoin.error).toBe('in_progress')

    const cyGuess = expectOk(
      service.execute('ABCDE', 'cy', 4, {
        type: 'submitGuess',
        text: 'Planet',
      }),
    )
    expect(cyGuess.version).toBe(5)
    expect(cyGuess.guesses.mine.map((item) => item.text)).toEqual(['Planet'])
    expect(cyGuess.guesses.pendingForHost).toBeNull()
    expect(JSON.stringify(cyGuess)).not.toContain(ROUNDS[0].answers[0].text)

    const wrongTeam = expectFail(
      service.execute('ABCDE', 'bea', 5, {
        type: 'submitGuess',
        text: 'Planet',
      }),
    )
    expect(wrongTeam.error).toBe('wrong_team')
    const invalidVersion = expectFail(
      service.execute('ABCDE', 'host', 5.5, { type: 'startGame' }),
    )
    expect(invalidVersion.error).toBe('invalid_input')
  })

  it('keeps host-only answer keys and pending guesses isolated per viewer', () => {
    const { service } = makeService()
    expectOk(service.createRoom('host', 'Host'))
    expectOk(service.joinRoom('ABCDE', 'bea', 'Bea'))
    expectOk(service.joinRoom('ABCDE', 'cy', 'Cy'))
    expectOk(service.execute('ABCDE', 'host', 3, { type: 'startGame' }))
    expectOk(
      service.execute('ABCDE', 'cy', 4, {
        type: 'submitGuess',
        text: 'moon cheese',
      }),
    )

    const hostLookup = service.lookupRoom('ABCDE', 'host')
    const beaLookup = service.lookupRoom('ABCDE', 'bea')
    expect(hostLookup.status).toBe('ok')
    expect(beaLookup.status).toBe('ok')
    if (hostLookup.status !== 'ok' || beaLookup.status !== 'ok') return
    expect(
      hostLookup.room.guesses.pendingForHost?.map((item) => item.text),
    ).toEqual(['moon cheese'])
    expect(hostLookup.room.round?.answers[0].text).toBe(
      ROUNDS[0].answers[0].text,
    )
    expect(beaLookup.room.guesses.pendingForHost).toBeNull()
    expect(beaLookup.room.guesses.mine).toEqual([])
    expect(
      beaLookup.room.round?.answers.every((answer) => answer.text === null),
    ).toBe(true)
    expect(JSON.stringify(beaLookup)).not.toContain('moon cheese')
    expect(JSON.stringify(beaLookup)).not.toContain(ROUNDS[0].answers[0].text)
  })

  it('deletes a room and its signal without touching other rooms', () => {
    const codes = ['ABCDE', 'FGHJK']
    const { store, service } = makeService({
      generateCode: () => codes.shift() ?? 'LMNPQ',
    })
    expectOk(service.createRoom('host', 'Host'))
    expectOk(service.createRoom('other', 'Other'))

    expect(store.deleteRoom('ABCDE')).toBe(true)
    expect(store.getRoom('ABCDE')).toBeNull()
    expect(store.getSignal('ABCDE')).toBeNull()
    expect(store.getRoom('FGHJK')?.state.hostId).toBe('other')
    expect(store.getSignal('FGHJK')?.version).toBe(1)
    expect(store.deleteRoom('ABCDE')).toBe(false)
  })

  it('persists rooms and signals across reopening the database file', () => {
    const directory = mkdtempSync(join(tmpdir(), 'survey-showdown-'))
    cleanups.push(() => rmSync(directory, { recursive: true, force: true }))
    const filename = join(directory, 'rooms.db')
    const firstStore = new RoomStore(filename)
    const first = new RoomService(firstStore, {
      generateCode: () => 'ABCDE',
      now: () => 1000,
    })
    expectOk(first.createRoom('host', 'Host'))
    expectOk(first.joinRoom('ABCDE', 'bea', 'Bea'))
    const started = expectOk(
      first.execute('ABCDE', 'host', 2, { type: 'startGame' }),
    )
    expect(started.version).toBe(3)
    expect(started.phase).toBe('playing')
    firstStore.close()

    const reopened = new RoomStore(filename)
    cleanups.push(() => reopened.close())
    const service = new RoomService(reopened, { now: () => 2000 })
    expect(service.lookupRoom('ABCDE', 'host')).toEqual({
      status: 'ok',
      room: started,
    })
    expect(reopened.getSignal('ABCDE')).toEqual({ version: 3, updatedAt: 1000 })
  })
})
