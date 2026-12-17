import { Link } from '@inertiajs/react'
import type { ReactNode } from 'react'
import { Brand } from './Brand'

const navItems = [
    { href: '/host/games', label: 'Host games' },
    { href: '/admin/teams', label: 'Teams' },
    { href: '/admin/questions', label: 'Questions' },
    { href: '/admin/surveys', label: 'Surveys' },
]

export function AppShell({ children }: { children: ReactNode }) {
    return (
        <div className="flex min-h-dvh flex-col">
            <header className="border-b border-border/60 bg-canvas/55 backdrop-blur">
                <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
                    <Link href="/host/games" aria-label="Family Feud host home">
                        <Brand compact />
                    </Link>
                    <nav
                        aria-label="Primary navigation"
                        className="flex flex-wrap items-center gap-1"
                    >
                        {navItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                className="btn-ghost"
                            >
                                {item.label}
                            </Link>
                        ))}
                        <Link
                            href="/logout"
                            method="post"
                            as="button"
                            className="btn-ghost"
                        >
                            Log out
                        </Link>
                    </nav>
                </div>
            </header>
            <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-6 sm:px-8 sm:py-8">
                {children}
            </main>
        </div>
    )
}
