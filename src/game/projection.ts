import type {
  RoomSnapshot,
  RoomState,
  SnapshotAnswer,
  SnapshotGuess,
  SnapshotRound,
} from './types'

export interface StoredRoom {
  code: string
  version: number
  updatedAt: number
  state: RoomState
}

/**
 * Builds the only room shape that ever leaves the server.
 * Unrevealed answers and other players' guesses are omitted, not merely flagged.
 */
export function toRoomSnapshot(
  room: StoredRoom,
  viewerId: string,
): RoomSnapshot {
  const { state } = room
  const you = state.players.find((player) => player.id === viewerId)
  if (!you) {
    throw new Error('Cannot project a room for a viewer who is not a member.')
  }
  const isHost = viewerId === state.hostId
  const definition = state.round ? state.rounds[state.roundIndex] : null
  const progress = state.round

  let round: SnapshotRound | null = null
  if (definition && progress) {
    const boardOpen =
      progress.stage === 'round_over' || state.phase === 'finished'
    const answers: SnapshotAnswer[] = definition.answers.map(
      (answer, index) => {
        const revealed = progress.revealed[index] ?? false
        const visible = isHost || revealed || boardOpen
        return {
          index,
          text: visible ? answer.text : null,
          points: visible ? answer.points : null,
          revealed,
          visible,
        }
      },
    )
    round = {
      question: definition.question,
      stage: progress.stage,
      controllingTeamId: progress.controllingTeamId,
      activeTeamId:
        progress.stage === 'open'
          ? progress.controllingTeamId
          : progress.stage === 'steal'
            ? progress.stealTeamId
            : null,
      stealTeamId: progress.stealTeamId,
      bank: progress.bank,
      strikes: progress.strikes,
      answers,
      lastAward: progress.lastAward,
    }
  }

  const nameOf = (playerId: string) =>
    state.players.find((player) => player.id === playerId)?.displayName ??
    'Unknown'

  const toSnapshotGuess = (
    guess: RoomState['guesses'][number],
  ): SnapshotGuess => ({
    id: guess.id,
    playerId: guess.playerId,
    displayName: nameOf(guess.playerId),
    teamId: guess.teamId,
    text: guess.text,
    status: guess.status,
    createdAt: guess.createdAt,
  })

  return {
    roomId: room.code,
    code: room.code,
    version: room.version,
    phase: state.phase,
    you: {
      id: you.id,
      displayName: you.displayName,
      teamId: you.teamId,
      isHost,
    },
    players: state.players.map((player) => ({
      id: player.id,
      displayName: player.displayName,
      teamId: player.teamId,
      isHost: player.id === state.hostId,
    })),
    teams: state.teams.map((team) => ({ ...team })),
    roundIndex: state.roundIndex,
    roundCount: state.rounds.length,
    round,
    guesses: {
      pendingForHost: isHost
        ? state.guesses
            .filter((guess) => guess.status === 'pending')
            .map(toSnapshotGuess)
        : null,
      mine: state.guesses
        .filter((guess) => guess.playerId === viewerId)
        .map(toSnapshotGuess),
    },
    winnerTeamIds: [...state.winnerTeamIds],
    updatedAt: room.updatedAt,
  }
}
