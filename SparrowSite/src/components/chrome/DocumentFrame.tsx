import { BASE_MARKING } from './ClassificationBanner'

interface Props {
  controlNo: string
  title: string
  caveat?: string
  meta?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}

/** A record laid out like a controlled document: marking, control number, handling caveat. */
export function DocumentFrame({ controlNo, title, caveat, meta, actions, children }: Props) {
  return (
    <article className="panel">
      <header className="border-b border-rule">
        <div className="flex items-center justify-between gap-4 px-5 py-2 border-b border-rule bg-panel-2">
          <span className="font-mono text-[10.5px] tracking-[0.18em] text-seal-ink/80 uppercase truncate">
            {BASE_MARKING}
            {caveat ? ` // ${caveat}` : ''}
          </span>
          <span className="font-mono text-[11px] text-ink-2 whitespace-nowrap">{controlNo}</span>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <h1 className="font-mono text-[15px] tracking-[0.1em] uppercase text-ink">{title}</h1>
            {meta ? <div className="mt-2 text-ink-2 text-[13px]">{meta}</div> : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </header>
      <div className="px-5 py-5">{children}</div>
      <footer className="border-t border-rule px-5 py-2 flex flex-wrap justify-between gap-2 font-mono text-[10.5px] tracking-[0.14em] uppercase text-ink-3">
        <span>Handling: Archon eyes only. Do not reproduce. Do not remove from terminal.</span>
        <span>Page 1 of 1</span>
      </footer>
    </article>
  )
}

/** Two-column label/value list used inside documents. */
export function FieldList({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-x-6 gap-y-3">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="label pt-[3px]">{k}</dt>
          <dd className="text-ink min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
