import { describe, expect, it } from 'vitest'
import {
    awardSummary,
    canRevealAnswers,
    memberCountLabel,
    phaseLabel,
    pickLatestGame,
    teamName,
} from './game'
import type { AudienceGame, BaseGame } from '../types'

const base: Pick<BaseGame, 'teams' | 'last_award'> = {
    teams: [
        {
            id: 1,
            name: 'Team A',
            members: ['A1', 'A2', 'A3', 'A4'],
            score: 55,
            position: 1,
        },
        {
            id: 2,
            name: 'Team B',
            members: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
            score: 45,
            position: 2,
        },
    ],
    last_award: null,
}

describe('game presentation helpers', () => {
    it('describes each award reason and resolves team names', () => {
        expect(teamName(base.teams, 2)).toBe('Team B')
        expect(teamName(base.teams, null)).toBe('Unknown team')

        expect(
            awardSummary({
                ...base,
                last_award: { team_id: 1, amount: 100, reason: 'cleared' },
            }),
        ).toBe('Team A cleared the board for 100 points.')

        expect(
            awardSummary({
                ...base,
                last_award: { team_id: 2, amount: 50, reason: 'steal' },
            }),
        ).toBe('Team B stole the bank for 50 points.')

        expect(
            awardSummary({
                ...base,
                last_award: { team_id: 1, amount: 1, reason: 'steal_failed' },
            }),
        ).toBe('Team A keeps the bank after the failed steal for 1 point.')
    })

    it('formats dynamic member counts', () => {
        expect(memberCountLabel(1)).toBe('1 member')
        expect(memberCountLabel(4)).toBe('4 members')
        expect(memberCountLabel(10)).toBe('10 members')
    })

    it('labels every phase', () => {
        expect(phaseLabel('awaiting_reveal')).toBe('Reveal answer')
        expect(phaseLabel('awaiting_team')).toBe('Who got the answer?')
        expect(phaseLabel('awaiting_play')).toBe('Play or pass?')
        expect(phaseLabel('open')).toBe('Open play')
        expect(phaseLabel('steal')).toBe('Steal chance')
        expect(phaseLabel('question_over')).toBe('Question complete')
        expect(phaseLabel(null)).toBe('Waiting')
    })

    it('allows revealing during awaiting_reveal and open only', () => {
        expect(canRevealAnswers('awaiting_reveal')).toBe(true)
        expect(canRevealAnswers('open')).toBe(true)
        expect(canRevealAnswers('awaiting_team')).toBe(false)
        expect(canRevealAnswers('awaiting_play')).toBe(false)
        expect(canRevealAnswers('steal')).toBe(false)
        expect(canRevealAnswers('question_over')).toBe(false)
        expect(canRevealAnswers(null)).toBe(false)
    })

    it('keeps the highest version when polling receives a stale response', () => {
        const current = { version: 4 } as AudienceGame
        const stale = { version: 3 } as AudienceGame
        const fresh = { version: 5 } as AudienceGame

        expect(pickLatestGame(current, stale)).toBe(current)
        expect(pickLatestGame(current, fresh)).toBe(fresh)
        expect(
            pickLatestGame(current, { version: 4 } as AudienceGame),
        ).not.toBe(current)
    })
})
