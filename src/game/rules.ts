import {
  DEFAULT_TEAMS,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_GUESS_LENGTH,
  MAX_ROOM_PLAYERS,
  MAX_STRIKES,
} from './constants'
import { cleanDisplayName, cleanGuess, nameKey } from './validation'
import type {
  CommandFailure,
  GameErrorCode,
  Guess,
  Player,
  RoomAction,
  RoomState,
  RoundAward,
  RoundDefinition,
  RoundProgress,
  Team,
  TeamId,
} from './types'

export interface ActionContext {
  now: () => number
  newId: (prefix: string) => string
}

const defaultContext: ActionContext = {
  now: () => Date.now(),
  newId: (prefix) => `${prefix}-${globalThis.crypto.randomUUID()}`,
}

export type StateResult = { ok: true; state: RoomState } | CommandFailure

export function fail(error: GameErrorCode, message: string): CommandFailure {
  return { ok: false, error, message }
}

export function createRoomState(options: {
  hostId: string
  hostName: string
  rounds: ReadonlyArray<RoundDefinition>
  teams?: ReadonlyArray<{ id: string; name: string }>
}): StateResult {
  const hostName = cleanDisplayName(options.hostName)
  if (!hostName) {
    return fail(
      'invalid_input',
      `Display name must be 1–${MAX_DISPLAY_NAME_LENGTH} characters.`,
    )
  }
  const teamDefs = options.teams ?? DEFAULT_TEAMS
  if (teamDefs.length < 2) {
    return fail('invalid_input', 'A room needs at least two teams.')
  }
  if (
    new Set(teamDefs.map((team) => team.id)).size !== teamDefs.length ||
    teamDefs.some((team) => team.id.trim().length === 0)
  ) {
    return fail('invalid_input', 'Team ids must be unique.')
  }
  if (options.rounds.length === 0) {
    return fail('invalid_input', 'A room needs at least one round.')
  }

  const teams: Team[] = teamDefs.map((team) => ({
    id: team.id,
    name: team.name,
    score: 0,
  }))
  return {
    ok: true,
    state: {
      hostId: options.hostId,
      phase: 'lobby',
      players: [
        { id: options.hostId, displayName: hostName, teamId: teams[0].id },
      ],
      teams,
      rounds: structuredClone([...options.rounds]),
      roundIndex: 0,
      round: null,
      guesses: [],
      winnerTeamIds: [],
    },
  }
}

function leastPopulatedTeam(state: RoomState): TeamId {
  const counts = new Map<TeamId, number>(
    state.teams.map((team) => [team.id, 0]),
  )
  for (const player of state.players) {
    if (player.teamId && counts.has(player.teamId)) {
      counts.set(player.teamId, (counts.get(player.teamId) ?? 0) + 1)
    }
  }
  return state.teams.reduce((best, team) =>
    (counts.get(team.id) ?? 0) < (counts.get(best.id) ?? 0) ? team : best,
  ).id
}

export function addPlayer(
  state: RoomState,
  playerId: string,
  rawDisplayName: unknown,
): StateResult {
  if (state.players.some((player) => player.id === playerId)) {
    return { ok: true, state }
  }
  if (state.phase !== 'lobby') {
    return fail(
      'in_progress',
      'This game has already started. Joining is locked.',
    )
  }
  if (state.players.length >= MAX_ROOM_PLAYERS) {
    return fail(
      'room_full',
      `This room is full (${MAX_ROOM_PLAYERS} players max).`,
    )
  }
  const displayName = cleanDisplayName(rawDisplayName)
  if (!displayName) {
    return fail(
      'invalid_input',
      `Display name must be 1–${MAX_DISPLAY_NAME_LENGTH} characters.`,
    )
  }
  const key = nameKey(displayName)
  if (state.players.some((player) => nameKey(player.displayName) === key)) {
    return fail(
      'duplicate_name',
      'That display name is already taken in this room.',
    )
  }
  const player: Player = {
    id: playerId,
    displayName,
    teamId: leastPopulatedTeam(state),
  }
  return {
    ok: true,
    state: { ...state, players: [...state.players, player] },
  }
}

function currentRound(state: RoomState): RoundDefinition | null {
  return state.rounds[state.roundIndex] ?? null
}

function activeTeamId(round: RoundProgress): TeamId | null {
  if (round.stage === 'open') return round.controllingTeamId
  if (round.stage === 'steal') return round.stealTeamId
  return null
}

function nextTeamId(state: RoomState, fromTeamId: TeamId): TeamId {
  const index = state.teams.findIndex((team) => team.id === fromTeamId)
  return state.teams[(index + 1) % state.teams.length].id
}

function startRound(state: RoomState, roundIndex: number): RoomState {
  const definition = state.rounds[roundIndex]
  const controllingTeamId = state.teams[roundIndex % state.teams.length].id
  return {
    ...state,
    roundIndex,
    guesses: [],
    round: {
      stage: 'open',
      controllingTeamId,
      stealTeamId: null,
      bank: 0,
      strikes: 0,
      revealed: definition.answers.map(() => false),
      lastAward: null,
    },
  }
}

function computeWinnerTeamIds(teams: ReadonlyArray<Team>): TeamId[] {
  const topScore = Math.max(...teams.map((team) => team.score))
  return teams.filter((team) => team.score === topScore).map((team) => team.id)
}

function addScore(
  teams: ReadonlyArray<Team>,
  teamId: TeamId,
  amount: number,
): Team[] {
  return teams.map((team) =>
    team.id === teamId ? { ...team, score: team.score + amount } : { ...team },
  )
}

function rejectPendingGuesses(
  guesses: ReadonlyArray<Guess>,
  teamId: TeamId,
): Guess[] {
  return guesses.map((guess) =>
    guess.status === 'pending' && guess.teamId === teamId
      ? { ...guess, status: 'rejected' }
      : guess,
  )
}

function rejectAllPending(guesses: ReadonlyArray<Guess>): Guess[] {
  return guesses.map((guess) =>
    guess.status === 'pending' ? { ...guess, status: 'rejected' } : guess,
  )
}

interface AwardInput {
  state: RoomState
  teams: Team[]
  round: RoundProgress
  guesses: Guess[]
  award: RoundAward
  revealed?: boolean[]
}

function finishRound(input: AwardInput): RoomState {
  const roundOver: RoundProgress = {
    ...input.round,
    stage: 'round_over',
    bank: 0,
    lastAward: input.award,
    ...(input.revealed ? { revealed: input.revealed } : {}),
  }
  const isFinalRound = input.state.roundIndex === input.state.rounds.length - 1
  const settled: RoomState = {
    ...input.state,
    teams: input.teams,
    round: roundOver,
    guesses: input.guesses,
  }
  if (!isFinalRound) return settled
  return {
    ...settled,
    phase: 'finished',
    winnerTeamIds: computeWinnerTeamIds(input.teams),
  }
}

function requireHost(state: RoomState, actorId: string): CommandFailure | null {
  if (!state.players.some((player) => player.id === actorId)) {
    return fail('not_member', 'You are not a member of this room.')
  }
  if (state.hostId !== actorId) {
    return fail('not_host', 'Only the host can do that.')
  }
  return null
}

function requireMember(
  state: RoomState,
  actorId: string,
): Player | CommandFailure {
  const player = state.players.find((candidate) => candidate.id === actorId)
  return player ?? fail('not_member', 'You are not a member of this room.')
}

function isFailure(value: unknown): value is CommandFailure {
  return (
    typeof value === 'object' &&
    value !== null &&
    'ok' in value &&
    value.ok === false
  )
}

function teamName(state: RoomState, teamId: TeamId): string {
  return state.teams.find((team) => team.id === teamId)?.name ?? 'That team'
}

export function applyAction(
  state: RoomState,
  actorId: string,
  action: RoomAction,
  context: ActionContext = defaultContext,
): StateResult {
  switch (action.type) {
    case 'assignTeam': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      if (state.phase !== 'lobby') {
        return fail('not_allowed', 'Teams are locked once the game starts.')
      }
      const player = state.players.find((item) => item.id === action.playerId)
      if (!player)
        return fail('invalid_input', 'That player is not in this room.')
      if (
        action.teamId !== null &&
        !state.teams.some((team) => team.id === action.teamId)
      ) {
        return fail('invalid_input', 'That team does not exist.')
      }
      return {
        ok: true,
        state: {
          ...state,
          players: state.players.map((item) =>
            item.id === player.id ? { ...item, teamId: action.teamId } : item,
          ),
        },
      }
    }

    case 'startGame': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      if (state.phase !== 'lobby') {
        return fail('not_allowed', 'The game has already started.')
      }
      if (state.teams.length < 2) {
        return fail('not_allowed', 'At least two teams are needed to start.')
      }
      const emptyTeam = state.teams.find(
        (team) => !state.players.some((player) => player.teamId === team.id),
      )
      if (emptyTeam) {
        return fail(
          'not_allowed',
          `${emptyTeam.name} needs at least one player.`,
        )
      }
      const started: RoomState = {
        ...state,
        phase: 'playing',
        teams: state.teams.map((team) => ({ ...team, score: 0 })),
        guesses: [],
        winnerTeamIds: [],
      }
      return { ok: true, state: startRound(started, 0) }
    }

    case 'submitGuess': {
      const member = requireMember(state, actorId)
      if (isFailure(member)) return member
      const round = state.round
      if (state.phase !== 'playing' || !round) {
        return fail('not_allowed', 'There is no round in progress.')
      }
      const teamId = activeTeamId(round)
      if (!teamId) {
        return fail('not_allowed', 'This round is already over.')
      }
      if (member.teamId !== teamId) {
        return fail(
          'wrong_team',
          round.stage === 'steal'
            ? `Only ${teamName(state, teamId)} can attempt the steal.`
            : `Only ${teamName(state, teamId)} can guess right now.`,
        )
      }
      const text = cleanGuess(action.text)
      if (!text) {
        return fail(
          'invalid_input',
          `A guess must be 1–${MAX_GUESS_LENGTH} characters.`,
        )
      }
      if (
        state.guesses.some(
          (guess) => guess.playerId === actorId && guess.status === 'pending',
        )
      ) {
        return fail(
          'guess_pending',
          'Your last guess is still waiting for the host.',
        )
      }
      const guess: Guess = {
        id: context.newId('g'),
        playerId: actorId,
        teamId,
        text,
        status: 'pending',
        createdAt: context.now(),
      }
      return {
        ok: true,
        state: { ...state, guesses: [...state.guesses, guess] },
      }
    }

    case 'revealAnswer': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      const round = state.round
      const definition = currentRound(state)
      if (state.phase !== 'playing' || !round || !definition) {
        return fail('not_allowed', 'There is no round in progress.')
      }
      if (round.stage !== 'open') {
        return fail(
          'not_allowed',
          'Answers can only be accepted during open play.',
        )
      }
      const guess = state.guesses.find((item) => item.id === action.guessId)
      if (
        !guess ||
        guess.status !== 'pending' ||
        guess.teamId !== round.controllingTeamId
      ) {
        return fail('no_pending_guess', 'That guess is no longer pending.')
      }
      const answerIndex = action.answerIndex
      if (
        !Number.isInteger(answerIndex) ||
        answerIndex < 0 ||
        answerIndex >= definition.answers.length
      ) {
        return fail('invalid_input', 'That answer does not exist.')
      }
      if (round.revealed[answerIndex]) {
        return fail('answer_unavailable', 'That answer is already revealed.')
      }
      const answer = definition.answers[answerIndex]
      const revealed = round.revealed.map((value, index) =>
        index === answerIndex ? true : value,
      )
      const bank = round.bank + answer.points
      const guesses = state.guesses.map((item) =>
        item.id === guess.id ? { ...item, status: 'accepted' as const } : item,
      )
      const cleared = revealed.every(Boolean)
      if (cleared) {
        return {
          ok: true,
          state: finishRound({
            state,
            teams: addScore(state.teams, round.controllingTeamId, bank),
            round: { ...round, bank, revealed },
            guesses: rejectAllPending(guesses),
            award: {
              teamId: round.controllingTeamId,
              amount: bank,
              reason: 'cleared',
            },
            revealed,
          }),
        }
      }
      return {
        ok: true,
        state: {
          ...state,
          guesses,
          round: { ...round, bank, revealed },
        },
      }
    }

    case 'recordStrike': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      const round = state.round
      if (state.phase !== 'playing' || !round) {
        return fail('not_allowed', 'There is no round in progress.')
      }
      if (round.stage !== 'open') {
        return fail('not_allowed', 'Strikes only apply during open play.')
      }
      if (action.guessId !== undefined) {
        const guess = state.guesses.find((item) => item.id === action.guessId)
        if (
          !guess ||
          guess.status !== 'pending' ||
          guess.teamId !== round.controllingTeamId
        ) {
          return fail('no_pending_guess', 'That guess is no longer pending.')
        }
      }
      const strikes = round.strikes + 1
      const guesses = rejectPendingGuesses(
        state.guesses,
        round.controllingTeamId,
      )
      if (strikes >= MAX_STRIKES) {
        return {
          ok: true,
          state: {
            ...state,
            guesses,
            round: {
              ...round,
              strikes: MAX_STRIKES,
              stage: 'steal',
              stealTeamId: nextTeamId(state, round.controllingTeamId),
            },
          },
        }
      }
      return {
        ok: true,
        state: { ...state, guesses, round: { ...round, strikes } },
      }
    }

    case 'acceptSteal': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      const round = state.round
      const definition = currentRound(state)
      if (state.phase !== 'playing' || !round || !definition) {
        return fail('not_allowed', 'There is no round in progress.')
      }
      if (round.stage !== 'steal' || !round.stealTeamId) {
        return fail('not_allowed', 'There is no steal in progress.')
      }
      const stealTeamId = round.stealTeamId
      const guess = state.guesses.find((item) => item.id === action.guessId)
      if (
        !guess ||
        guess.status !== 'pending' ||
        guess.teamId !== stealTeamId
      ) {
        return fail(
          'no_pending_guess',
          'That steal guess is no longer pending.',
        )
      }
      const answerIndex = action.answerIndex
      if (
        !Number.isInteger(answerIndex) ||
        answerIndex < 0 ||
        answerIndex >= definition.answers.length
      ) {
        return fail('invalid_input', 'That answer does not exist.')
      }
      if (round.revealed[answerIndex]) {
        return fail('answer_unavailable', 'That answer is already revealed.')
      }
      const revealed = round.revealed.map((value, index) =>
        index === answerIndex ? true : value,
      )
      const bank = round.bank + definition.answers[answerIndex].points
      const guesses = rejectAllPending(
        state.guesses.map((item) =>
          item.id === guess.id
            ? { ...item, status: 'accepted' as const }
            : item,
        ),
      )
      return {
        ok: true,
        state: finishRound({
          state,
          teams: addScore(state.teams, stealTeamId, bank),
          round: { ...round, bank, revealed },
          guesses,
          award: { teamId: stealTeamId, amount: bank, reason: 'steal' },
          revealed,
        }),
      }
    }

    case 'failSteal': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      const round = state.round
      if (state.phase !== 'playing' || !round) {
        return fail('not_allowed', 'There is no round in progress.')
      }
      if (round.stage !== 'steal' || !round.stealTeamId) {
        return fail('not_allowed', 'There is no steal in progress.')
      }
      if (action.guessId !== undefined) {
        const guess = state.guesses.find((item) => item.id === action.guessId)
        if (
          !guess ||
          guess.status !== 'pending' ||
          guess.teamId !== round.stealTeamId
        ) {
          return fail(
            'no_pending_guess',
            'That steal guess is no longer pending.',
          )
        }
      }
      const amount = round.bank
      const guesses = rejectPendingGuesses(state.guesses, round.stealTeamId)
      return {
        ok: true,
        state: finishRound({
          state,
          teams: addScore(state.teams, round.controllingTeamId, amount),
          round,
          guesses,
          award: {
            teamId: round.controllingTeamId,
            amount,
            reason: 'steal-failed',
          },
        }),
      }
    }

    case 'nextRound': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      if (state.phase !== 'playing' || !state.round) {
        return fail('not_allowed', 'There is no round to advance from.')
      }
      if (state.round.stage !== 'round_over') {
        return fail('not_allowed', 'Finish the current round first.')
      }
      if (state.roundIndex + 1 >= state.rounds.length) {
        return fail('not_allowed', 'That was the final round.')
      }
      return {
        ok: true,
        state: startRound(state, state.roundIndex + 1),
      }
    }

    case 'playAgain': {
      const denied = requireHost(state, actorId)
      if (denied) return denied
      if (state.phase !== 'finished') {
        return fail('not_allowed', 'Finish the current game first.')
      }
      return {
        ok: true,
        state: {
          ...state,
          phase: 'lobby',
          teams: state.teams.map((team) => ({ ...team, score: 0 })),
          roundIndex: 0,
          round: null,
          guesses: [],
          winnerTeamIds: [],
        },
      }
    }

    default:
      return fail('invalid_input', 'Unknown room action.')
  }
}
