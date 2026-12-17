import { useEffect, useState } from 'react'
import { MAX_ROOM_PLAYERS } from '#/game/constants'
import { DEMO_ROOM_CODE } from '#/game/demo'
import type { RoomSnapshot, TeamId } from '#/game/types'
import { copyText, initials, teamName, teamPillClass } from '#/lib/room-client'
import { useRoomAction } from '#/lib/use-room-action'
import { Brand } from './Brand'
import { DemoSeatBar } from './DemoSeatBar'

export function Lobby({
  room,
  onExit,
}: {
  room: RoomSnapshot
  onExit: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  const teamAction = useRoomAction(room.code, room.version)
  const startAction = useRoomAction(room.code, room.version)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2200)
    return () => window.clearTimeout(timer)
  }, [copied])

  const isHost = room.you.isHost
  const hostName =
    room.players.find((player) => player.isHost)?.displayName ?? 'the host'
  const missingTeams = room.teams.filter(
    (team) => !room.players.some((player) => player.teamId === team.id),
  )
  const canStart = missingTeams.length === 0 && room.players.length >= 2
  const firstTeamName = room.teams[0]?.name ?? 'Team A'
  const unassignedCount = room.players.filter(
    (player) => player.teamId === null,
  ).length

  async function handleCopy() {
    setCopyError(null)
    const link = `${window.location.origin}/?room=${room.code}`
    const ok = await copyText(link)
    if (ok) {
      setCopied(true)
    } else {
      setCopyError(
        `Couldn't copy automatically. Share room code ${room.code} instead.`,
      )
    }
  }

  function assign(playerId: string, teamId: TeamId | null) {
    teamAction.run({ type: 'assignTeam', playerId, teamId })
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8 sm:py-6">
        <Brand />
        <button type="button" className="btn-ghost" onClick={onExit}>
          Exit room view
        </button>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-16 sm:px-8">
        {import.meta.env.DEV && room.code === DEMO_ROOM_CODE && (
          <DemoSeatBar room={room} />
        )}
        <div className="grid gap-5 lg:grid-cols-[0.95fr_1.08fr] lg:items-start">
          <section
            className="surface-card animate-rise p-5 sm:p-7"
            aria-labelledby="lobby-title"
          >
            <span className="chip chip-accent">Lobby</span>
            <h1
              id="lobby-title"
              className="mt-4 font-display text-3xl uppercase leading-[1.05] text-ink sm:text-[2.45rem]"
            >
              Bring the whole room in.
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-muted sm:text-base">
              Share the code or invite link. Everyone joins with a display name
              and gets sorted onto a team.
            </p>

            <div className="mt-5 rounded-2xl border border-board-glow/30 bg-board-deep/55 p-3.5 sm:p-4">
              <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.2em] text-board-glow">
                Room code
              </p>
              <div className="mt-2.5 flex flex-wrap items-end justify-between gap-3">
                <div
                  className="code-tile-row"
                  role="group"
                  aria-label={`Room code ${room.code}`}
                >
                  {[...room.code].map((character, index) => (
                    <span
                      key={`${character}-${index}`}
                      className="code-tile"
                      aria-hidden="true"
                    >
                      {character}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-blue min-h-11 px-4 text-sm"
                  onClick={handleCopy}
                >
                  {copied ? 'Invite link copied!' : 'Copy invite link'}
                </button>
              </div>
              {copyError && (
                <p
                  className="mt-2 text-xs font-semibold text-[#ffd5da]"
                  role="alert"
                >
                  {copyError}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border/80 bg-canvas/35 px-3.5 py-3">
              <span className="text-sm font-bold text-ink">
                You&apos;re in as {room.you.displayName}
              </span>
              {isHost && <span className="chip chip-accent">Host</span>}
              <span className={teamPillClass(room.teams, room.you.teamId)}>
                {room.you.teamId
                  ? teamName(room.teams, room.you.teamId)
                  : 'Spectating'}
              </span>
            </div>

            <div className="mt-5 border-t border-border/70 pt-5">
              {isHost ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary w-full text-lg"
                    onClick={() => startAction.run({ type: 'startGame' })}
                    disabled={!canStart || startAction.pending}
                  >
                    {startAction.pending ? 'Starting the show…' : 'Start game'}
                  </button>
                  {startAction.error && (
                    <p className="error-banner mt-3" role="alert">
                      {startAction.error}
                    </p>
                  )}
                  <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                    {missingTeams.length > 0 ? (
                      <>
                        Before you can start, every team needs at least one
                        player.{' '}
                        <span className="font-bold text-accent-soft">
                          {missingTeams.map((team) => team.name).join(', ')}
                        </span>{' '}
                        {missingTeams.length === 1 ? 'is' : 'are'} still empty.
                      </>
                    ) : (
                      <>
                        {room.roundCount} rounds are ready. {firstTeamName}{' '}
                        controls round 1, then control alternates each round.
                      </>
                    )}
                  </p>
                </>
              ) : (
                <div
                  className="flex items-start gap-3 rounded-2xl border border-border/80 bg-canvas/35 px-4 py-3.5"
                  role="status"
                >
                  <span
                    className="pulse-dot mt-1.5 flex-none text-accent"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-extrabold text-ink">
                      Waiting for {hostName} to start the game
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {room.you.teamId
                        ? 'You can send guesses from your phone once your team is up.'
                        : 'You are spectating right now. The host can move you onto a team before the game starts.'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
              <RuleStat label="Rounds" value={String(room.roundCount)} />
              <RuleStat label="Answers" value="5" />
              <RuleStat label="Strikes → steal" value="3" />
            </dl>
          </section>

          <section
            className="surface-card animate-rise-late p-5 sm:p-7"
            aria-labelledby="players-title"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="eyebrow">The cast</p>
                <h2
                  id="players-title"
                  className="mt-1.5 font-display text-2xl uppercase text-ink"
                >
                  Players
                </h2>
              </div>
              <span className="chip">
                {room.players.length} / {MAX_ROOM_PLAYERS} seats
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {room.teams.map((team) => {
                const count = room.players.filter(
                  (player) => player.teamId === team.id,
                ).length
                return (
                  <span
                    key={team.id}
                    className={teamPillClass(room.teams, team.id)}
                  >
                    {team.name} · {count}
                  </span>
                )
              })}
              <span className="team-pill team-pill-none">
                Spectators · {unassignedCount}
              </span>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              {isHost
                ? 'Tap a team button to move a player. Anyone on Spectate watches until you add them to a team.'
                : 'The host manages team assignments. Watch this list update live.'}
            </p>

            {isHost && teamAction.error && (
              <p className="error-banner mt-3" role="alert">
                {teamAction.error}
              </p>
            )}

            <ul className="mt-4 space-y-2">
              {room.players.map((player) => (
                <li key={player.id} className="player-row">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="avatar" aria-hidden="true">
                      {initials(player.displayName)}
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-[0.98rem] font-extrabold leading-tight text-ink">
                        <span className="truncate">{player.displayName}</span>
                        {player.id === room.you.id && (
                          <span className="rounded-md border border-border-strong bg-surface-raised px-1.5 py-0.5 text-[0.58rem] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                            You
                          </span>
                        )}
                        {player.isHost && (
                          <span className="rounded-md border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[0.58rem] font-extrabold uppercase tracking-[0.12em] text-accent-soft">
                            Host
                          </span>
                        )}
                      </p>
                      {!isHost && (
                        <span
                          className={`${teamPillClass(room.teams, player.teamId)} mt-1.5`}
                        >
                          {player.teamId
                            ? teamName(room.teams, player.teamId)
                            : 'Spectating'}
                        </span>
                      )}
                    </div>
                  </div>

                  {isHost && (
                    <div
                      className="segment-group"
                      role="group"
                      aria-label={`Team for ${player.displayName}`}
                    >
                      {room.teams.map((team) => {
                        const pressed = player.teamId === team.id
                        return (
                          <button
                            key={team.id}
                            type="button"
                            className="segment-btn"
                            aria-pressed={pressed}
                            aria-label={`Move ${player.displayName} to ${team.name}`}
                            disabled={teamAction.pending}
                            onClick={() => {
                              if (!pressed) assign(player.id, team.id)
                            }}
                          >
                            {team.name}
                          </button>
                        )
                      })}
                      <button
                        type="button"
                        className="segment-btn"
                        aria-pressed={player.teamId === null}
                        aria-label={`Make ${player.displayName} a spectator`}
                        disabled={teamAction.pending}
                        onClick={() => {
                          if (player.teamId !== null) assign(player.id, null)
                        }}
                      >
                        Spectate
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>

            {isHost && room.players.length < MAX_ROOM_PLAYERS && (
              <p className="mt-4 text-center text-xs leading-relaxed text-ink-faint">
                More players can still join with code{' '}
                <strong className="tracking-[0.14em] text-ink-muted">
                  {room.code}
                </strong>{' '}
                while you&apos;re in the lobby.
              </p>
            )}
            {isHost && room.players.length >= MAX_ROOM_PLAYERS && (
              <p className="mt-4 text-center text-xs font-semibold text-accent-soft">
                The room is full ({MAX_ROOM_PLAYERS} seats).
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

function RuleStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-canvas/35 px-2 py-2.5">
      <dt className="text-[0.6rem] font-extrabold uppercase tracking-[0.14em] text-ink-faint">
        {label}
      </dt>
      <dd className="mt-0.5 font-display text-xl leading-none text-accent">
        {value}
      </dd>
    </div>
  )
}
