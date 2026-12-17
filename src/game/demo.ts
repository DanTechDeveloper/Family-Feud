import type { CommandFailure, TeamId } from './types'

/** Fixed room code used by the local dev seeder and seat switcher. */
export const DEMO_ROOM_CODE = 'SEED5'
export const DEMO_HOST_NAME = 'Demo Host'
/** 11 members + host = a full 12-seat room, auto-balanced to 6v6. */
export const DEMO_MEMBER_NAMES: ReadonlyArray<string> = [
  'Maya',
  'Liam',
  'Zoe',
  'Noah',
  'Ivy',
  'Leo',
  'Mia',
  'Kai',
  'Ava',
  'Max',
  'June',
]

export interface DemoSeat {
  id: string
  displayName: string
  teamId: TeamId | null
  isHost: boolean
}

export interface DemoTeam {
  id: TeamId
  name: string
}

export type DemoSeatsResult =
  | { status: 'ok'; code: string; teams: DemoTeam[]; seats: DemoSeat[] }
  | { status: 'missing' }
  | { status: 'not_allowed'; message: string }

export type DemoActionResult = { ok: true; code: string } | CommandFailure
