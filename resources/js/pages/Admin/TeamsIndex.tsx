import { Head, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { AppShell } from '../../components/AppShell'

interface TeamRow {
    id: number
    name: string
    members: string[]
}

interface TeamFormData {
    name: string
    members: string[]
}

type FieldErrors = Record<string, string | undefined>

export default function TeamsIndex({ teams }: { teams: TeamRow[] }) {
    return (
        <AppShell>
            <Head title="Teams" />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="eyebrow">Admin</p>
                    <h1 className="mt-1 font-display text-3xl uppercase text-ink">
                        Teams
                    </h1>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                        Manage the teams available when creating a game session.
                        Existing sessions keep their team name and member roster
                        snapshot.
                    </p>
                </div>
            </div>

            <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <section className="surface-card p-5 sm:p-6">
                    <h2 className="font-display text-xl uppercase text-ink">
                        Team list
                    </h2>
                    {teams.length === 0 ? (
                        <p className="mt-4 text-sm text-ink-muted">
                            No teams yet. Add at least two teams.
                        </p>
                    ) : (
                        <ul className="mt-4 space-y-3">
                            {teams.map((team) => (
                                <TeamListItem key={team.id} team={team} />
                            ))}
                        </ul>
                    )}
                </section>

                <AddTeamForm />
            </div>
        </AppShell>
    )
}

function TeamListItem({ team }: { team: TeamRow }) {
    const { data, setData, put, processing, errors } = useForm<TeamFormData>({
        name: team.name,
        members: team.members.length > 0 ? [...team.members] : [''],
    })

    function save(event: FormEvent) {
        event.preventDefault()
        put(`/admin/teams/${team.id}`, { preserveScroll: true })
    }

    function remove() {
        if (
            !window.confirm(
                `Delete ${team.name}? This also deletes every game session that used this team.`,
            )
        ) {
            return
        }
        router.delete(`/admin/teams/${team.id}`, { preserveScroll: true })
    }

    return (
        <li className="rounded-2xl border border-border bg-canvas/40 p-3">
            <form onSubmit={save} className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <label className="sr-only" htmlFor={`team-${team.id}`}>
                        Team name
                    </label>
                    <input
                        id={`team-${team.id}`}
                        className="text-field min-h-11 flex-1 py-2 text-base"
                        value={data.name}
                        onChange={(event) =>
                            setData('name', event.target.value)
                        }
                        required
                        maxLength={100}
                    />
                    <div className="flex gap-2">
                        <button
                            type="submit"
                            className="btn btn-secondary min-h-11 px-4 py-2 text-sm"
                            disabled={processing}
                        >
                            Save
                        </button>
                        <button
                            type="button"
                            className="btn btn-ghost min-h-11 text-danger"
                            onClick={remove}
                        >
                            Delete
                        </button>
                    </div>
                </div>
                {errors.name && (
                    <p
                        className="text-sm font-semibold text-danger"
                        role="alert"
                    >
                        {errors.name}
                    </p>
                )}
                <MemberInputs
                    idPrefix={`team-${team.id}`}
                    members={data.members}
                    errors={errors as FieldErrors}
                    onChange={(members) => setData('members', members)}
                />
            </form>
        </li>
    )
}

function AddTeamForm() {
    const { data, setData, post, processing, errors, reset } =
        useForm<TeamFormData>({
            name: '',
            members: ['', '', '', ''],
        })

    function submit(event: FormEvent) {
        event.preventDefault()
        post('/admin/teams', {
            preserveScroll: true,
            onSuccess: () => reset(),
        })
    }

    return (
        <section className="surface-card h-fit p-5 sm:p-6">
            <p className="eyebrow">New team</p>
            <h2 className="mt-1 font-display text-xl uppercase text-ink">
                Add a team
            </h2>
            <form onSubmit={submit} className="mt-4 space-y-3">
                <div>
                    <label htmlFor="new-team-name" className="field-label">
                        Team name
                    </label>
                    <input
                        id="new-team-name"
                        className="text-field"
                        value={data.name}
                        onChange={(event) =>
                            setData('name', event.target.value)
                        }
                        required
                        maxLength={100}
                        placeholder="e.g. Team A"
                    />
                    {errors.name && (
                        <p
                            className="mt-2 text-sm font-semibold text-danger"
                            role="alert"
                        >
                            {errors.name}
                        </p>
                    )}
                </div>
                <MemberInputs
                    idPrefix="new-team"
                    members={data.members}
                    errors={errors as FieldErrors}
                    onChange={(members) => setData('members', members)}
                />
                <button
                    type="submit"
                    className="btn btn-primary w-full"
                    disabled={processing}
                >
                    {processing ? 'Adding…' : 'Add team'}
                </button>
            </form>
        </section>
    )
}

function MemberInputs({
    idPrefix,
    members,
    errors,
    onChange,
}: {
    idPrefix: string
    members: string[]
    errors: FieldErrors
    onChange: (members: string[]) => void
}) {
    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
                <span className="field-label">Members</span>
                <button
                    type="button"
                    className="btn btn-ghost min-h-9 px-3 py-1 text-xs"
                    onClick={() => onChange([...members, ''])}
                >
                    Add member
                </button>
            </div>
            {members.map((member, index) => (
                <div key={index}>
                    <div className="flex items-center gap-2">
                        <label
                            className="sr-only"
                            htmlFor={`${idPrefix}-member-${index}`}
                        >
                            Member {index + 1}
                        </label>
                        <input
                            id={`${idPrefix}-member-${index}`}
                            className="text-field min-h-11 flex-1 py-2 text-base"
                            value={member}
                            placeholder={`Member ${index + 1}`}
                            onChange={(event) => {
                                const nextMembers = [...members]
                                nextMembers[index] = event.target.value
                                onChange(nextMembers)
                            }}
                            required
                            maxLength={100}
                        />
                        <button
                            type="button"
                            className="btn btn-ghost min-h-11 px-3 text-danger"
                            onClick={() =>
                                onChange(
                                    members.filter(
                                        (_, memberIndex) =>
                                            memberIndex !== index,
                                    ),
                                )
                            }
                            disabled={members.length <= 1}
                            aria-label={`Remove member ${index + 1}`}
                        >
                            Remove
                        </button>
                    </div>
                    {errors[`members.${index}`] && (
                        <p
                            className="mt-1 text-sm font-semibold text-danger"
                            role="alert"
                        >
                            {errors[`members.${index}`]}
                        </p>
                    )}
                </div>
            ))}
            {errors.members && (
                <p
                    className="mt-1 text-sm font-semibold text-danger"
                    role="alert"
                >
                    {errors.members}
                </p>
            )}
        </div>
    )
}
