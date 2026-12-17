import type { RoomLookup, Team, TeamId } from '#/game/types'

export const LIVE_POLL_MS = 1200

export function roomKey(code: string) {
  return ['room', code] as const
}

/**
 * A poll that started before a mutation can resolve after it. Never let an
 * older version of the same room overwrite a newer cached snapshot.
 */
export function keepNewestLookup(
  previous: RoomLookup | undefined,
  next: RoomLookup,
): RoomLookup {
  if (
    previous?.status === 'ok' &&
    next.status === 'ok' &&
    previous.room.code === next.room.code &&
    previous.room.version > next.room.version
  ) {
    return previous
  }
  return next
}

export function teamName(
  teams: ReadonlyArray<Team>,
  teamId: TeamId | null,
): string {
  if (!teamId) return 'Spectators'
  return teams.find((team) => team.id === teamId)?.name ?? 'Spectators'
}

export function nextTeam(
  teams: ReadonlyArray<Team>,
  teamId: TeamId,
): Team | undefined {
  const index = teams.findIndex((team) => team.id === teamId)
  if (index < 0) return undefined
  return teams[(index + 1) % teams.length]
}

export function teamPillClass(
  teams: ReadonlyArray<Pick<Team, 'id'>>,
  teamId: TeamId | null,
): string {
  if (!teamId) return 'team-pill team-pill-none'
  const index = teams.findIndex((team) => team.id === teamId)
  if (index === 0) return 'team-pill team-pill-a'
  if (index === 1) return 'team-pill team-pill-b'
  return 'team-pill team-pill-none'
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const letters =
    parts.length === 1
      ? parts[0].slice(0, 2)
      : `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`
  return letters.toLocaleUpperCase()
}

export interface AwardCopy {
  headline: string
  detail: string
  points: number
  teamName: string
  icon: string
}

export function describeAward(
  teams: ReadonlyArray<Team>,
  award: {
    teamId: TeamId
    amount: number
    reason: 'cleared' | 'steal' | 'steal-failed'
  } | null,
): AwardCopy | null {
  if (!award) return null
  const name = teamName(teams, award.teamId)
  if (award.reason === 'cleared') {
    return {
      headline: `${name} cleared the board!`,
      detail: `All five answers are showing. ${name} takes the entire bank.`,
      points: award.amount,
      teamName: name,
      icon: '★',
    }
  }
  if (award.reason === 'steal') {
    return {
      headline: `${name} stole the bank!`,
      detail: `One matching tile was all it took. ${name} takes the bank plus the tile's points.`,
      points: award.amount,
      teamName: name,
      icon: '★',
    }
  }
  return {
    headline: `Steal missed — ${name} keeps the bank`,
    detail: `No match on the steal. ${name} keeps the points already on the board.`,
    points: award.amount,
    teamName: name,
    icon: '✕',
  }
}

export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined') {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall back for browsers or LAN origins without clipboard permission.
    }
  }
  if (typeof document === 'undefined') return false
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  area.remove()
  return copied
}
