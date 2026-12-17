import { createServerFn } from '@tanstack/react-start'
import { getRequestHost } from '@tanstack/react-start/server'
import { parseRoomAction } from '#/game/actions'
import { normalizeRoomCode } from '#/game/codes'
import { DEMO_ROOM_CODE } from '#/game/demo'
import type { DemoActionResult, DemoSeatsResult } from '#/game/demo'
import { fail } from '#/game/rules'
import type { CommandFailure, CommandResult, RoomLookup } from '#/game/types'
import { getRoomService, getRoomStore, resetDemoRoom } from './runtime.server'
import { isDemoEnvironment, readDemoSeats } from './seed.server'
import { getOrCreateViewerId, setViewerSession } from './session.server'
import { isViewerId } from './session-token.server'

export interface CodeInput {
  code: string
}

export interface CreateRoomInput {
  displayName: string
}

export interface JoinRoomInput {
  code: string
  displayName: string
}

export interface RoomCommandInput {
  code: string
  expectedVersion: number
  action: unknown
}

export interface DemoActAsInput {
  code: string
  playerId: string
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function demoBlocked(): CommandFailure | null {
  if (!isDemoEnvironment(import.meta.env.DEV, getRequestHost())) {
    return fail(
      'not_allowed',
      'Demo tools are only available on localhost in development.',
    )
  }
  return null
}

function isDemoCode(raw: unknown): boolean {
  return normalizeRoomCode(text(raw)) === DEMO_ROOM_CODE
}

export const lookupRoomFn = createServerFn({ method: 'GET' })
  .validator((data: CodeInput) => data)
  .handler(async ({ data }): Promise<RoomLookup> => {
    const viewerId = getOrCreateViewerId()
    const input = record(data)
    return getRoomService().lookupRoom(text(input.code), viewerId)
  })

export const createRoomFn = createServerFn({ method: 'POST' })
  .validator((data: CreateRoomInput) => data)
  .handler(async ({ data }): Promise<CommandResult> => {
    const viewerId = getOrCreateViewerId()
    const input = record(data)
    return getRoomService().createRoom(viewerId, text(input.displayName))
  })

export const joinRoomFn = createServerFn({ method: 'POST' })
  .validator((data: JoinRoomInput) => data)
  .handler(async ({ data }): Promise<CommandResult> => {
    const viewerId = getOrCreateViewerId()
    const input = record(data)
    return getRoomService().joinRoom(
      text(input.code),
      viewerId,
      text(input.displayName),
    )
  })

export const roomCommandFn = createServerFn({ method: 'POST' })
  .validator((data: RoomCommandInput) => data)
  .handler(async ({ data }): Promise<CommandResult> => {
    const viewerId = getOrCreateViewerId()
    const input = record(data)
    const action = parseRoomAction(input.action)
    if (!action) return fail('invalid_input', 'Invalid game action.')
    const expectedVersion =
      typeof input.expectedVersion === 'number' &&
      Number.isSafeInteger(input.expectedVersion)
        ? input.expectedVersion
        : 0
    return getRoomService().execute(
      text(input.code),
      viewerId,
      expectedVersion,
      action,
    )
  })

export const demoSeatsFn = createServerFn({ method: 'GET' })
  .validator((data: CodeInput) => data)
  .handler(async ({ data }): Promise<DemoSeatsResult> => {
    const blocked = demoBlocked()
    if (blocked) return { status: 'not_allowed', message: blocked.message }
    if (!isDemoCode(record(data).code)) {
      return {
        status: 'not_allowed',
        message: `Demo seats are only available for room ${DEMO_ROOM_CODE}.`,
      }
    }
    return readDemoSeats(getRoomStore())
  })

export const demoActAsFn = createServerFn({ method: 'POST' })
  .validator((data: DemoActAsInput) => data)
  .handler(async ({ data }): Promise<DemoActionResult> => {
    const blocked = demoBlocked()
    if (blocked) return blocked
    const input = record(data)
    if (!isDemoCode(input.code)) {
      return fail(
        'not_allowed',
        `Demo seats are only available for room ${DEMO_ROOM_CODE}.`,
      )
    }
    const room = getRoomStore().getRoom(DEMO_ROOM_CODE)
    if (!room) {
      return fail(
        'room_not_found',
        `Room ${DEMO_ROOM_CODE} is not seeded right now.`,
      )
    }
    const playerId = text(input.playerId)
    if (
      !isViewerId(playerId) ||
      !room.state.players.some((player) => player.id === playerId)
    ) {
      return fail('not_member', 'That seat is not part of the demo room.')
    }
    setViewerSession(playerId)
    return { ok: true, code: DEMO_ROOM_CODE }
  })

export const demoResetRoomFn = createServerFn({ method: 'POST' })
  .validator((data: Record<string, unknown>) => data)
  .handler(async (): Promise<DemoActionResult> => {
    const blocked = demoBlocked()
    if (blocked) return blocked
    return resetDemoRoom()
  })
