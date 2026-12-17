import { describe, expect, it } from 'vitest'
import {
  describeAward,
  initials,
  keepNewestLookup,
  nextTeam,
} from './room-client'
import type { RoomLookup, RoomSnapshot, Team } from '#/game/types'

const teams: Team[] = [
  { id: 'team-a', name: 'Team A', score: 0 },
  { id: 'team-b', name: 'Team B', score: 0 },
]

function lookup(version: number): RoomLookup {
  return {
    status: 'ok',
    room: { code: 'ABCDE', version } as RoomSnapshot,
  }
}

describe('room client helpers', () => {
  it('does not let a stale poll overwrite a newer room snapshot', () => {
    const v5 = lookup(5)
    const v4 = lookup(4)
    const v6 = lookup(6)
    expect(keepNewestLookup(v5, v4)).toBe(v5)
    expect(keepNewestLookup(v5, v6)).toBe(v6)
    expect(keepNewestLookup(undefined, v4)).toBe(v4)
    expect(keepNewestLookup(v5, { status: 'join', code: 'ABCDE' })).toEqual({
      status: 'join',
      code: 'ABCDE',
    })
    expect(
      keepNewestLookup(v5, {
        status: 'ok',
        room: { code: 'FGHJK', version: 1 } as RoomSnapshot,
      }),
    ).toEqual({ status: 'ok', room: { code: 'FGHJK', version: 1 } })
  })

  it('finds the next team in rotation and builds display initials', () => {
    expect(nextTeam(teams, 'team-a')?.id).toBe('team-b')
    expect(nextTeam(teams, 'team-b')?.id).toBe('team-a')
    expect(initials('Ada Lovelace')).toBe('AL')
    expect(initials('  prince ')).toBe('PR')
    expect(initials('   ')).toBe('?')
  })

  it('writes plain-language summaries for each award reason', () => {
    expect(describeAward(teams, null)).toBeNull()
    expect(
      describeAward(teams, {
        teamId: 'team-a',
        amount: 100,
        reason: 'cleared',
      }),
    ).toMatchObject({
      headline: 'Team A cleared the board!',
      points: 100,
    })
    expect(
      describeAward(teams, { teamId: 'team-b', amount: 58, reason: 'steal' })
        ?.headline,
    ).toBe('Team B stole the bank!')
    expect(
      describeAward(teams, {
        teamId: 'team-a',
        amount: 34,
        reason: 'steal-failed',
      })?.headline,
    ).toBe('Steal missed — Team A keeps the bank')
  })
})
