import type { RoundDefinition } from './types'

/**
 * Original, clearly fictional starter rounds.
 * Every round has five answers whose points total 100.
 * Add a round by appending an object here; tests enforce the invariants.
 */
export const ROUNDS: ReadonlyArray<RoundDefinition> = [
  {
    id: 'moon-hamster',
    question: 'Name something a moon-sized hamster would use as a wheel.',
    answers: [
      { text: 'A Ferris wheel', points: 34 },
      { text: 'A planet', points: 24 },
      { text: 'A treadmill', points: 16 },
      { text: 'A tornado', points: 14 },
      { text: 'A washing machine', points: 12 },
    ],
  },
  {
    id: 'dragon-picnic',
    question: 'Name something a friendly dragon would bring to a picnic.',
    answers: [
      { text: 'Marshmallows', points: 31 },
      { text: 'A grill', points: 24 },
      { text: 'Sunscreen', points: 18 },
      { text: 'A fire extinguisher', points: 15 },
      { text: 'A blanket', points: 12 },
    ],
  },
  {
    id: 'robot-beach',
    question: 'Name something a robot would find confusing at the beach.',
    answers: [
      { text: 'Sand', points: 30 },
      { text: 'Swimming', points: 22 },
      { text: 'Seagulls', points: 19 },
      { text: 'Sunburn', points: 16 },
      { text: 'Flip-flops', points: 13 },
    ],
  },
]
