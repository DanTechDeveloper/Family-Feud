import { resolve } from 'node:path'
import { DEMO_ROOM_CODE } from '#/game/demo'
import { RoomService, RoomStore } from './rooms.server'
import { ensureDemoRoom, seedDemoRoom } from './seed.server'

const SERVICE_KEY = Symbol.for('survey-showdown.room-service')

interface RoomRuntime {
  service: RoomService
  store: RoomStore
}

type ServiceGlobal = typeof globalThis & {
  [SERVICE_KEY]?: unknown
}

function isRuntime(value: unknown): value is RoomRuntime {
  return (
    typeof value === 'object' &&
    value !== null &&
    'service' in value &&
    'store' in value
  )
}

/**
 * One SQLite connection per server process, reused across dev HMR reloads.
 * The shape check replaces any pre-demo singleton left over from an older dev build.
 */
function getRuntime(): RoomRuntime {
  const globalStore = globalThis as ServiceGlobal
  const existing = globalStore[SERVICE_KEY]
  if (isRuntime(existing)) return existing
  const filename =
    process.env.SURVEY_SHOWDOWN_DB ??
    resolve(process.cwd(), '.data', 'survey-showdown.db')
  const store = new RoomStore(filename)
  if (import.meta.env.DEV) ensureDemoRoom(store)
  const runtime = { service: new RoomService(store), store }
  globalStore[SERVICE_KEY] = runtime
  return runtime
}

export function getRoomService(): RoomService {
  return getRuntime().service
}

export function getRoomStore(): RoomStore {
  return getRuntime().store
}

/** Dev-only: recreates the seeded demo room as a fresh 12-seat lobby. */
export function resetDemoRoom(): { ok: true; code: string } {
  seedDemoRoom(getRuntime().store, { replace: true })
  return { ok: true, code: DEMO_ROOM_CODE }
}
