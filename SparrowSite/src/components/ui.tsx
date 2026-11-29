// Small shared primitives. Kept deliberately plain.

export function PageHeader({ index, title, sub, right }: { index: string; title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6 pb-4 border-b border-rule">
      <div>
        <div className="label">Section {index}</div>
        <h1 className="mt-1 font-mono text-[18px] tracking-[0.12em] uppercase text-ink">{title}</h1>
        {sub ? <p className="mt-1 text-ink-2 text-[13px] max-w-2xl">{sub}</p> : null}
      </div>
      {right}
    </div>
  )
}

export function Notice({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'alert' }) {
  return (
    <div
      role={tone === 'alert' ? 'alert' : 'status'}
      className={`border px-4 py-3 font-mono text-[12px] tracking-[0.06em] ${
        tone === 'alert' ? 'border-seal text-seal-ink bg-seal/15' : 'border-rule text-ink-2 bg-panel'
      }`}
    >
      {children}
    </div>
  )
}

export function Loading({ what = 'Retrieving' }: { what?: string }) {
  return <div className="font-mono text-[12px] tracking-[0.14em] uppercase text-ink-3 py-8">{what}…</div>
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="font-mono text-[12px] tracking-[0.1em] uppercase text-ink-3 py-8 text-center border border-dashed border-rule">{children}</div>
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label block mb-1.5">{label}</span>
      {children}
      {hint ? <span className="block mt-1 text-[12px] text-ink-3">{hint}</span> : null}
    </label>
  )
}

export function ErrorNotice({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : String(error)
  return <Notice tone="alert">REQUEST DENIED — {msg}</Notice>
}
