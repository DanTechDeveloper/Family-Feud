export function Brand({ compact = false }: { compact?: boolean }) {
    return (
        <div className="flex items-center gap-3">
            <div className="logo-mark" aria-hidden="true">
                <span />
                <span />
                <span />
            </div>
            <div className="leading-none">
                <p
                    className={`font-display uppercase tracking-[0.04em] text-ink ${
                        compact
                            ? 'text-[0.98rem] sm:text-[1.08rem]'
                            : 'text-lg sm:text-xl'
                    }`}
                >
                    Family Feud
                </p>
                {!compact && (
                    <p className="mt-1.5 text-[0.65rem] font-bold uppercase tracking-[0.2em] text-ink-faint">
                        Survey showdown
                    </p>
                )}
            </div>
        </div>
    )
}
