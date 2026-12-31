import { describe, expect, it } from 'vitest'
import {
    awardSummary,
    boardAction,
    canRevealAnswers,
    fastMoneyResultLabel,
    isExactFastMoneyDuplicate,
    memberCountLabel,
    phaseLabel,
    pickLatestGame,
    roundLabel,
    teamName,
    topScoringTeams,
} from './game'
import type { AudienceGame, BaseGame, HostGame } from '../types'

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

    it('finds the highest-scoring Fast Money team or tied teams', () => {
        expect(topScoringTeams(base.teams).map((team) => team.id)).toEqual([1])
        expect(
            topScoringTeams(
                base.teams.map((team) => ({ ...team, score: 55 })),
            ).map((team) => team.id),
        ).toEqual([1, 2])
        expect(topScoringTeams([])).toEqual([])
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
        expect(phaseLabel('fast_money_setup')).toBe('Fast Money setup')
        expect(phaseLabel('fast_money_p1_answers')).toBe('Player 1 answers')
        expect(phaseLabel('fast_money_p1_reveal')).toBe('Player 1 judging')
        expect(phaseLabel('fast_money_p2_answers')).toBe('Player 2 answers')
        expect(phaseLabel('fast_money_p2_reveal')).toBe('Player 2 judging')
        expect(phaseLabel('fast_money_results')).toBe('Fast Money complete')
        expect(phaseLabel(null)).toBe('Waiting')
    })

    it('labels pending, top, matched, and no-match Fast Money answers', () => {
        const pending = {
            text: 'Apple',
            judged: false,
            no_match: false,
            matched_answer: null,
            points: 0,
        }
        expect(fastMoneyResultLabel(pending)).toBe('Pending')
        expect(
            fastMoneyResultLabel({
                ...pending,
                judged: true,
                no_match: true,
            }),
        ).toBe('No match')
        expect(
            fastMoneyResultLabel({
                ...pending,
                judged: true,
                matched_answer: {
                    index: 0,
                    text: 'Apple',
                    points: 30,
                    top_answer: true,
                },
                points: 30,
            }),
        ).toBe('Top answer')
        expect(
            fastMoneyResultLabel({
                ...pending,
                judged: true,
                matched_answer: {
                    index: 2,
                    text: 'Apple',
                    points: 15,
                    top_answer: false,
                },
                points: 15,
            }),
        ).toBe('Answer is there')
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

    it('labels Main Game and Fast Money rounds', () => {
        expect(roundLabel('main')).toBe('Main Game')
        expect(roundLabel('fast_money')).toBe('Fast Money')
    })

    it('shows next question until exhaustion then switches to Fast Money', () => {
        const base = {
            round: 'main',
            status: 'in_progress',
            phase: 'question_over',
            has_fast_money: true,
            question: {
                id: 1,
                kind: 'main',
                text: 'Question?',
                number: 1,
                total: 2,
            },
        } as Pick<
            HostGame,
            'round' | 'status' | 'phase' | 'has_fast_money' | 'question'
        >

        expect(boardAction(base)).toBe('next_question')
        expect(
            boardAction({
                ...base,
                question: { ...base.question!, number: 2, total: 2 },
            }),
        ).toBe('switch_to_fast_money')
        expect(
            boardAction({
                ...base,
                has_fast_money: false,
                question: { ...base.question!, number: 2, total: 2 },
            }),
        ).toBeNull()
        expect(
            boardAction({
                ...base,
                round: 'fast_money',
                question: {
                    ...base.question!,
                    kind: 'fast_money',
                    number: 4,
                    total: 5,
                },
            }),
        ).toBeNull()
        expect(
            boardAction({
                ...base,
                round: 'fast_money',
                phase: 'fast_money_p1_reveal',
                question: {
                    ...base.question!,
                    kind: 'fast_money',
                    number: 5,
                    total: 5,
                },
            }),
        ).toBeNull()
        expect(boardAction({ ...base, phase: 'open' })).toBeNull()
    })

    it('detects only exact normalized Fast Money duplicates', () => {
        expect(isExactFastMoneyDuplicate('blue', 'blue')).toBe(true)
        expect(isExactFastMoneyDuplicate('  BLUE ', 'blue')).toBe(true)
        expect(isExactFastMoneyDuplicate('asul', 'blue')).toBe(false)
        expect(isExactFastMoneyDuplicate('blue sky', 'blue')).toBe(false)
        expect(isExactFastMoneyDuplicate('', 'blue')).toBe(false)
        expect(isExactFastMoneyDuplicate(null, 'blue')).toBe(false)
        expect(isExactFastMoneyDuplicate('blue', null)).toBe(false)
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
