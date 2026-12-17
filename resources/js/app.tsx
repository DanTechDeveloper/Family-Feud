import { createInertiaApp } from '@inertiajs/react'
import { createRoot } from 'react-dom/client'
import type { ComponentType } from 'react'

const pages = import.meta.glob('./pages/**/*.tsx', { eager: true }) as Record<
    string,
    { default: ComponentType<Record<string, never>> }
>

createInertiaApp({
    title: (title) => (title ? `${title} · Family Feud` : 'Family Feud'),
    resolve: (name) => {
        const page = pages[`./pages/${name}.tsx`]
        if (!page) {
            throw new Error(`Inertia page not found: ${name}`)
        }
        return page.default
    },
    setup({ el, App, props }) {
        if (!el) return
        createRoot(el).render(<App {...props} />)
    },
    progress: {
        color: '#ffc03a',
    },
})
