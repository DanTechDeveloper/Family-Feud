import { Head, Link, router, useForm } from '@inertiajs/react'
import { useState, type FormEvent } from 'react'
import { AppShell } from '../../components/AppShell'
import { memberCountLabel, phaseLabel, statusLabel } from '../../lib/game'
import type { GamePhase, GameStatus, GameTeam } from '../../types'

interface SurveyOption {
    id: number
    title: string
    questions_count: number
}

interface TeamOption {
    id: number
    name: string
    members: string[]
    used_in_session: boolean
}

interface GameSummary {
    id: number
    title: string
    status: GameStatus
    phase: GamePhase
    teams: GameTeam[]
    created_at: string | null
    started_at: string | null
    completed_at: string | null
    host_url: string
    audience_url: string
}

interface CreateGameForm {
    survey_id: string
    team_ids: [string, string]
}

export default function GamesIndex({
    surveys,
    teams,
    games,
}: {
    surveys: SurveyOption[]
    teams: TeamOption[]
    games: GameSummary[]
}) {
    const eligibleTeams = teams.filter(
        (team) => team.members.length > 0 && !team.used_in_session,
    )
    const usedTeams = teams.filter((team) => team.used_in_session)
    const teamsWithoutMembers = teams.filter(
        (team) => !team.used_in_session && team.members.length === 0,
    )
    const canCreate = surveys.length > 0 && eligibleTeams.length >= 2
    const defaultTeamA = eligibleTeams[0]
    const defaultTeamB = eligibleTeams[1]
    const { data, setData, post, processing, errors } = useForm<CreateGameForm>(
        {
            survey_id: surveys[0] ? String(surveys[0].id) : '',
            team_ids: [
                defaultTeamA ? String(defaultTeamA.id) : '',
                defaultTeamB ? String(defaultTeamB.id) : '',
            ],
        },
    )
    const [deletingId, setDeletingId] = useState<number | null>(null)

    function destroyGame(game: GameSummary): void {
        if (
            !window.confirm(
                'Delete this game session? This will remove its progress and cannot be undone.',
            )
        ) {
            return
        }

        setDeletingId(game.id)
        router.delete(`/host/games/${game.id}`, {
            preserveScroll: true,
            onFinish: () => setDeletingId(null),
        })
    }

    function submit(event: FormEvent) {
        event.preventDefault()
        post('/host/games')
    }

    function errorFor(key: string): string | undefined {
        return (errors as Record<string, string | undefined>)[key]
    }

    const sameTeams = data.team_ids[0] === data.team_ids[1]
    const firstSelectedTeam = eligibleTeams.find(
        (team) => String(team.id) === data.team_ids[0],
    )
    const secondSelectedTeam = eligibleTeams.find(
        (team) => String(team.id) === data.team_ids[1],
    )
    const totalMembers =
        (firstSelectedTeam?.members.length ?? 0) +
        (secondSelectedTeam?.members.length ?? 0)

    return (
        <AppShell>
            <Head title="Host games" />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Host</p>
                    <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                        Game sessions
                    </h1>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                        Create a session from a survey and two unused teams.
                        Each team can only be used in one game session. The
                        session snapshots its questions, team names, and
                        members, so later admin edits never change a running
                        game.
                    </p>
                </div>
            </div>

            {!canCreate && (
                <section className="surface-card mt-6 p-5 sm:p-6">
                    <p className="text-sm font-semibold text-ink-muted">
                        To create a game session you need at least one survey
                        with a six-answer question and two unused teams with at
                        least one member each.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                        <Link
                            href="/admin/surveys"
                            className="btn btn-secondary"
                        >
                            Manage surveys
                        </Link>
                        <Link
                            href="/admin/questions"
                            className="btn btn-secondary"
                        >
                            Manage questions
                        </Link>
                        <Link href="/admin/teams" className="btn btn-secondary">
                            Manage teams
                        </Link>
                    </div>
                </section>
            )}

            <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
                <section className="surface-card p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-display text-xl uppercase text-ink">
                            Sessions
                        </h2>
                        <span className="chip">{games.length}</span>
                    </div>
                    {games.length === 0 ? (
                        <p className="mt-4 text-sm text-ink-muted">
                            No game sessions yet. Create your first one.
                        </p>
                    ) : (
                        <ul className="mt-4 space-y-3">
                            {games.map((game) => (
                                <li
                                    key={game.id}
                                    className="rounded-2xl border border-border bg-canvas/40 p-4"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="eyebrow">
                                                {game.title}
                                            </p>
                                            <div className="mt-1 flex flex-wrap items-center gap-2">
                                                <h3 className="text-lg font-extrabold text-ink">
                                                    {game.teams
                                                        .map(
                                                            (team) =>
                                                                `${team.name} ${team.score}`,
                                                        )
                                                        .join(' vs ')}
                                                </h3>
                                                <span className="chip">
                                                    {statusLabel(game.status)}
                                                    {game.status ===
                                                        'in_progress' &&
                                                    game.phase
                                                        ? ` · ${phaseLabel(game.phase)}`
                                                        : ''}
                                                </span>
                                            </div>
                                            {game.started_at && (
                                                <p className="mt-2 text-xs font-semibold text-ink-faint">
                                                    Started{' '}
                                                    {new Date(
                                                        game.started_at,
                                                    ).toLocaleString()}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex flex-none flex-wrap gap-2">
                                            <Link
                                                href={game.host_url}
                                                className="btn btn-primary min-h-10 px-4 py-1.5 text-sm"
                                            >
                                                Host
                                            </Link>
                                            <a
                                                href={game.audience_url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="btn btn-secondary min-h-10 px-4 py-1.5 text-sm"
                                            >
                                                Audience
                                            </a>
                                            <button
                                                type="button"
                                                className="btn btn-secondary min-h-10 px-4 py-1.5 text-sm text-danger"
                                                disabled={deletingId === game.id}
                                                onClick={() => destroyGame(game)}
                                            >
                                                {deletingId === game.id
                                                    ? 'Deleting…'
                                                    : 'Delete'}
                                            </button>
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="surface-card h-fit p-5 sm:p-6">
                    <p className="eyebrow">New session</p>
                    <h2 className="mt-1 font-display text-xl uppercase text-ink">
                        Set up a game
                    </h2>
                    {teamsWithoutMembers.length > 0 && (
                        <p className="mt-3 rounded-xl border border-border bg-canvas/40 px-3 py-2 text-xs font-semibold text-ink-muted">
                            Teams without members can’t be used yet:{' '}
                            {teamsWithoutMembers
                                .map((team) => team.name)
                                .join(', ')}
                            . Add at least one member in Admin → Teams.
                        </p>
                    )}
                    {usedTeams.length > 0 && (
                        <p className="mt-3 rounded-xl border border-border bg-canvas/40 px-3 py-2 text-xs font-semibold text-ink-muted">
                            Teams already used in a game session can’t be
                            selected again:{' '}
                            {usedTeams.map((team) => team.name).join(', ')}. Add
                            new teams in Admin → Teams for another game.
                        </p>
                    )}
                    {canCreate ? (
                        <form onSubmit={submit} className="mt-4 space-y-4">
                            <div>
                                <label
                                    htmlFor="survey_id"
                                    className="field-label"
                                >
                                    Survey
                                </label>
                                <select
                                    id="survey_id"
                                    className="text-field"
                                    value={data.survey_id}
                                    onChange={(event) =>
                                        setData('survey_id', event.target.value)
                                    }
                                >
                                    {surveys.map((survey) => (
                                        <option
                                            key={survey.id}
                                            value={survey.id}
                                        >
                                            {survey.title} (
                                            {survey.questions_count}{' '}
                                            {survey.questions_count === 1
                                                ? 'question'
                                                : 'questions'}
                                            )
                                        </option>
                                    ))}
                                </select>
                                {errorFor('survey_id') && (
                                    <p
                                        className="mt-2 text-sm font-semibold text-danger"
                                        role="alert"
                                    >
                                        {errorFor('survey_id')}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label
                                    htmlFor="team_ids_0"
                                    className="field-label"
                                >
                                    Team 1 (starts on the board)
                                </label>
                                <select
                                    id="team_ids_0"
                                    className="text-field"
                                    value={data.team_ids[0]}
                                    onChange={(event) =>
                                        setData('team_ids', [
                                            event.target.value,
                                            data.team_ids[1],
                                        ])
                                    }
                                >
                                    {eligibleTeams.map((team) => (
                                        <option key={team.id} value={team.id}>
                                            {team.name} —{' '}
                                            {memberCountLabel(
                                                team.members.length,
                                            )}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label
                                    htmlFor="team_ids_1"
                                    className="field-label"
                                >
                                    Team 2
                                </label>
                                <select
                                    id="team_ids_1"
                                    className="text-field"
                                    value={data.team_ids[1]}
                                    onChange={(event) =>
                                        setData('team_ids', [
                                            data.team_ids[0],
                                            event.target.value,
                                        ])
                                    }
                                >
                                    {eligibleTeams.map((team) => (
                                        <option key={team.id} value={team.id}>
                                            {team.name} —{' '}
                                            {memberCountLabel(
                                                team.members.length,
                                            )}
                                        </option>
                                    ))}
                                </select>
                                {errorFor('team_ids') && (
                                    <p
                                        className="mt-2 text-sm font-semibold text-danger"
                                        role="alert"
                                    >
                                        {errorFor('team_ids')}
                                    </p>
                                )}
                            </div>

                            {!sameTeams &&
                                firstSelectedTeam &&
                                secondSelectedTeam && (
                                    <p className="rounded-xl border border-border bg-canvas/40 px-3 py-2 text-sm font-semibold text-ink-muted">
                                        Game total:{' '}
                                        <span className="text-ink">
                                            {memberCountLabel(totalMembers)}
                                        </span>
                                    </p>
                                )}

                            {sameTeams && (
                                <p className="error-banner" role="alert">
                                    Choose two different teams.
                                </p>
                            )}
                            {(errorFor('game') || errorFor('team_ids.0')) && (
                                <p className="error-banner" role="alert">
                                    {errorFor('game') ?? errorFor('team_ids.0')}
                                </p>
                            )}

                            <button
                                type="submit"
                                className="btn btn-primary w-full"
                                disabled={
                                    processing ||
                                    sameTeams ||
                                    !firstSelectedTeam ||
                                    !secondSelectedTeam
                                }
                            >
                                {processing
                                    ? 'Creating…'
                                    : 'Create game session'}
                            </button>
                        </form>
                    ) : (
                        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                            Add surveys, questions, and at least two unused
                            teams with members in the admin area first.
                        </p>
                    )}
                </section>
            </div>
        </AppShell>
    )
}
