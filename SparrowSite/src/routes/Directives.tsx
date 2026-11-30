import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useOperative } from '../auth/AuthProvider'
import { DirectiveStamp, PriorityStamp } from '../components/chrome/Stamp'
import { Redacted } from '../components/chrome/Redacted'
import { Empty, ErrorNotice, Loading, PageHeader } from '../components/ui'
import { useDirectives } from '../data/queries'
import { zulu } from '../lib/format'
import type { DirectiveStatus } from '../lib/types'

const FILTERS: { key: string; label: string; match: (s: DirectiveStatus) => boolean }[] = [
  { key: 'open', label: 'Open', match: (s) => s === 'ISSUED' || s === 'ACKNOWLEDGED' || s === 'IN_PROGRESS' },
  { key: 'closed', label: 'Closed', match: (s) => s === 'CONCLUDED' || s === 'ABORTED' },
  { key: 'all', label: 'All', match: () => true },
]

export function Directives() {
  const me = useOperative()
  const { data, isLoading, error } = useDirectives()
  const [filter, setFilter] = useState('open')
  const navigate = useNavigate()
  const rows = (data ?? []).filter((d) => FILTERS.find((f) => f.key === filter)!.match(d.status))

  return (
    <>
      <PageHeader
        index="02"
        title="Directives"
        sub="Removal orders within your compartment. Each is closed only by an official cause."
        right={
          <div role="tablist" className="flex border border-rule">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] uppercase ${
                  filter === f.key ? 'bg-panel-2 text-ink' : 'text-ink-3 hover:text-ink-2'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
      />

      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorNotice error={error} />
      ) : rows.length === 0 ? (
        <Empty>No directives in this view</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="hidden sm:table-cell">Control no.</th>
                <th>Subject</th>
                {me.tier !== 'sparrow' ? <th className="hidden md:table-cell">Assigned</th> : null}
                <th className="hidden sm:table-cell">Precedence</th>
                <th>Status</th>
                <th className="hidden lg:table-cell">Window</th>
                <th className="hidden lg:table-cell">Issued by</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className="cursor-pointer" onClick={() => navigate(`/directives/${d.id}`)}>
                  <td className="hidden sm:table-cell font-mono text-[12px] whitespace-nowrap">
                    <Link to={`/directives/${d.id}`} onClick={(e) => e.stopPropagation()} className="text-ink-2 hover:text-ink">
                      {d.control_no}
                    </Link>
                  </td>
                  <td className="font-mono tracking-[0.12em] text-ink">
                    {d.subject_codename ?? '—'}
                    <div className="sm:hidden mt-1 text-[10.5px] tracking-[0.04em] text-ink-3">
                      {d.control_no} · {d.priority}
                      <br />
                      closes {zulu(d.window_close, false)}
                    </div>
                  </td>
                  {me.tier !== 'sparrow' ? <td className="hidden md:table-cell font-mono text-[12px]">{d.assignee_designation ?? <Redacted chars={4} />}</td> : null}
                  <td className="hidden sm:table-cell">
                    <PriorityStamp priority={d.priority} />
                  </td>
                  <td>
                    <DirectiveStamp status={d.status} />
                  </td>
                  <td className="hidden lg:table-cell font-mono text-[11.5px] text-ink-2 whitespace-nowrap">
                    {zulu(d.window_open, false)} → {zulu(d.window_close, false)}
                  </td>
                  <td className="hidden lg:table-cell font-mono text-[12px]">{d.issuer_designation ?? <Redacted chars={4} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
