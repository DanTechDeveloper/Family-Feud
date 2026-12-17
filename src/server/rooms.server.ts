import { randomInt } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  isRoomCode,
  normalizeRoomCode,
} from '#/game/codes'
import { toRoomSnapshot } from '#/game/projection'
import type { StoredRoom } from '#/game/projection'
import { ROUNDS } from '#/game/rounds'
import { addPlayer, applyAction, createRoomState, fail } from '#/game/rules'
import type {
  CommandResult,
  RoomAction,
  RoomLookup,
  RoomState,
} from '#/game/types'

interface RoomRow {
  code: string
  state: string
  version: number
  updated_at: number
}

function generateRoomCode(): string {
  let code = ''
  for (let index = 0; index < ROOM_CODE_LENGTH; index++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]
  }
  return code
}

/**
 * Versioned single-aggregate storage. Every game mutation is a compare-and-swap
 * on rooms.version, mirrored into room_signals for lightweight change checks.
 */
export class RoomStore {
  private readonly db: DatabaseSync

  constructor(filename: string) {
    if (filename !== ':memory:')
      mkdirSync(dirname(filename), { recursive: true })
    this.db = new DatabaseSync(filename)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec('PRAGMA busy_timeout = 3000')
    this.db.exec('PRAGMA foreign_keys = ON')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        version INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_signals (
        code TEXT PRIMARY KEY REFERENCES rooms(code) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `)
  }

  insertRoom(code: string, state: RoomState, now: number): StoredRoom | null {
    try {
      this.db.exec('BEGIN IMMEDIATE')
      this.db
        .prepare(
          'INSERT INTO rooms (code, state, version, updated_at) VALUES (?, ?, 1, ?)',
        )
        .run(code, JSON.stringify(state), now)
      this.db
        .prepare(
          'INSERT INTO room_signals (code, version, updated_at) VALUES (?, 1, ?)',
        )
        .run(code, now)
      this.db.exec('COMMIT')
      return { code, version: 1, updatedAt: now, state }
    } catch (error) {
      this.db.exec('ROLLBACK')
      if (error instanceof Error && /UNIQUE|PRIMARY KEY/i.test(error.message)) {
        return null
      }
      throw error
    }
  }

  getRoom(code: string): StoredRoom | null {
    const row = this.db
      .prepare(
        'SELECT code, state, version, updated_at FROM rooms WHERE code = ?',
      )
      .get(code) as RoomRow | undefined
    if (!row) return null
    return {
      code: row.code,
      version: row.version,
      updatedAt: row.updated_at,
      state: JSON.parse(row.state) as RoomState,
    }
  }

  updateRoom(
    code: string,
    expectedVersion: number,
    nextState: RoomState,
    now: number,
  ): StoredRoom | null {
    const nextVersion = expectedVersion + 1
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = this.db
        .prepare(
          'UPDATE rooms SET state = ?, version = ?, updated_at = ? WHERE code = ? AND version = ?',
        )
        .run(JSON.stringify(nextState), nextVersion, now, code, expectedVersion)
      if (result.changes !== 1) {
        this.db.exec('ROLLBACK')
        return null
      }
      this.db
        .prepare(
          `INSERT INTO room_signals (code, version, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at`,
        )
        .run(code, nextVersion, now)
      this.db.exec('COMMIT')
      return { code, version: nextVersion, updatedAt: now, state: nextState }
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** Deletes one room; its room_signals row cascades via the foreign key. */
  deleteRoom(code: string): boolean {
    const result = this.db.prepare('DELETE FROM rooms WHERE code = ?').run(code)
    return result.changes > 0
  }

  getSignal(code: string): { version: number; updatedAt: number } | null {
    const row = this.db
      .prepare('SELECT version, updated_at FROM room_signals WHERE code = ?')
      .get(code) as { version: number; updated_at: number } | undefined
    return row ? { version: row.version, updatedAt: row.updated_at } : null
  }

  close(): void {
    this.db.close()
  }
}

export interface RoomServiceOptions {
  now?: () => number
  generateCode?: () => string
}

export class RoomService {
  private readonly store: RoomStore
  private readonly now: () => number
  private readonly generateCode: () => string

  constructor(store: RoomStore, options: RoomServiceOptions = {}) {
    this.store = store
    this.now = options.now ?? (() => Date.now())
    this.generateCode = options.generateCode ?? generateRoomCode
  }

  createRoom(hostId: string, rawDisplayName: unknown): CommandResult {
    const created = createRoomState({
      hostId,
      hostName: typeof rawDisplayName === 'string' ? rawDisplayName : '',
      rounds: ROUNDS,
    })
    if (!created.ok) return created

    for (let attempt = 0; attempt < 16; attempt++) {
      const code = this.generateCode()
      if (!isRoomCode(code)) continue
      const room = this.store.insertRoom(code, created.state, this.now())
      if (room) return { ok: true, room: toRoomSnapshot(room, hostId) }
    }
    return fail('internal', 'Could not allocate a room code. Please try again.')
  }

  lookupRoom(rawCode: string, viewerId: string): RoomLookup {
    const code = normalizeRoomCode(rawCode)
    if (!isRoomCode(code)) return { status: 'invalid_code' }
    const room = this.store.getRoom(code)
    if (!room) return { status: 'not_found', code }
    if (!room.state.players.some((player) => player.id === viewerId)) {
      return { status: 'join', code }
    }
    return { status: 'ok', room: toRoomSnapshot(room, viewerId) }
  }

  joinRoom(
    rawCode: string,
    playerId: string,
    rawDisplayName: unknown,
  ): CommandResult {
    const code = normalizeRoomCode(rawCode)
    if (!isRoomCode(code)) {
      return fail('invalid_code', 'That room code does not look right.')
    }
    const room = this.store.getRoom(code)
    if (!room) return fail('room_not_found', 'No room exists with that code.')
    if (room.state.players.some((player) => player.id === playerId)) {
      return { ok: true, room: toRoomSnapshot(room, playerId) }
    }
    const added = addPlayer(room.state, playerId, rawDisplayName)
    if (!added.ok) return added
    const updated = this.store.updateRoom(
      code,
      room.version,
      added.state,
      Math.max(this.now(), room.updatedAt),
    )
    if (!updated) {
      return fail(
        'conflict',
        'Someone else just updated the room. Please try again.',
      )
    }
    return { ok: true, room: toRoomSnapshot(updated, playerId) }
  }

  execute(
    rawCode: string,
    actorId: string,
    expectedVersion: number,
    action: RoomAction,
  ): CommandResult {
    const code = normalizeRoomCode(rawCode)
    if (!isRoomCode(code)) {
      return fail('invalid_code', 'That room code does not look right.')
    }
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      return fail('invalid_input', 'Invalid room version.')
    }
    const room = this.store.getRoom(code)
    if (!room) return fail('room_not_found', 'No room exists with that code.')
    if (room.version !== expectedVersion) {
      return fail('conflict', 'The board changed. Refreshing the latest state.')
    }
    const applied = applyAction(room.state, actorId, action)
    if (!applied.ok) return applied
    const updated = this.store.updateRoom(
      code,
      expectedVersion,
      applied.state,
      Math.max(this.now(), room.updatedAt),
    )
    if (!updated) {
      return fail('conflict', 'The board changed. Refreshing the latest state.')
    }
    return { ok: true, room: toRoomSnapshot(updated, actorId) }
  }
}
