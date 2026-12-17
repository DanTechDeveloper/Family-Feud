import { createHash } from 'node:crypto'
import { DEMO_HOST_NAME, DEMO_MEMBER_NAMES, DEMO_ROOM_CODE } from '#/game/demo'
import type { DemoSeatsResult } from '#/game/demo'
import type { StoredRoom } from '#/game/projection'
import { ROUNDS } from '#/game/rounds'
import { addPlayer, createRoomState } from '#/game/rules'
import type { RoomState } from '#/game/types'
import type { RoomStore } from './rooms.server'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Deterministic 32-hex viewer id per room code + seat index (valid for ss_session). */
export function demoViewerId(code: string, index: number): string {
  return createHash('sha256')
    .update(`survey-showdown-demo:${code}:${index}`)
    .digest('hex')
    .slice(0, 32)
}

function hostnameOf(hostHeader: string): string {
  const host = hostHeader.trim().toLowerCase()
  if (host.startsWith('[')) {
    const bracketed = /^(\[[^\]]+\])(?::\d+)?$/.exec(host)
    return bracketed ? bracketed[1] : ''
  }
  const plain = /^([^:]+)(?::\d+)?$/.exec(host)
  return plain ? plain[1] : ''
}

export function isLoopbackHost(hostHeader: string): boolean {
  return LOOPBACK_HOSTS.has(hostnameOf(hostHeader))
}

/** Demo seeding and seat switching stay off in production builds and for non-loopback hosts. */
export function isDemoEnvironment(dev: boolean, hostHeader: string): boolean {
  return dev && isLoopbackHost(hostHeader)
}

export function buildDemoLobbyState(): RoomState {
  const created = createRoomState({
    hostId: demoViewerId(DEMO_ROOM_CODE, 0),
    hostName: DEMO_HOST_NAME,
    rounds: ROUNDS,
  })
  if (!created.ok) throw new Error(created.message)
  let state = created.state
  DEMO_MEMBER_NAMES.forEach((name, index) => {
    const added = addPlayer(
      state,
      demoViewerId(DEMO_ROOM_CODE, index + 1),
      name,
    )
    if (!added.ok) throw new Error(added.message)
    state = added.state
  })
  return state
}

export function seedDemoRoom(
  store: RoomStore,
  options: { replace?: boolean; now?: () => number } = {},
): StoredRoom {
  if (options.replace) store.deleteRoom(DEMO_ROOM_CODE)
  const existing = store.getRoom(DEMO_ROOM_CODE)
  if (existing) return existing
  const now = options.now ?? (() => Date.now())
  const inserted = store.insertRoom(
    DEMO_ROOM_CODE,
    buildDemoLobbyState(),
    now(),
  )
  if (inserted) return inserted
  const raced = store.getRoom(DEMO_ROOM_CODE)
  if (raced) return raced
  throw new Error('Could not seed the demo room.')
}

/** Creates the fixed demo room only when missing so restarts keep existing progress. */
export function ensureDemoRoom(
  store: RoomStore,
  now?: () => number,
): StoredRoom {
  return seedDemoRoom(store, { now })
}

export function readDemoSeats(store: RoomStore): DemoSeatsResult {
  const room = store.getRoom(DEMO_ROOM_CODE)
  if (!room) return { status: 'missing' }
  return {
    status: 'ok',
    code: DEMO_ROOM_CODE,
    teams: room.state.teams.map((team) => ({ id: team.id, name: team.name })),
    seats: room.state.players.map((player) => ({
      id: player.id,
      displayName: player.displayName,
      teamId: player.teamId,
      isHost: player.id === room.state.hostId,
    })),
  }
}
