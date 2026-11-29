import { Link } from 'react-router'
import { useOperative } from '../auth/AuthProvider'
import { DirectiveStamp, OperativeStamp, PriorityStamp } from '../components/chrome/Stamp'
import { FieldList } from '../components/chrome/DocumentFrame'
import { Empty, ErrorNotice, Loading, PageHeader } from '../components/ui'
import { useDirectives, useTransmissions } from '../data/queries'
import { tierLabel } from '../lib/designation'
import { zulu } from '../lib/format'

const OPEN = new Set(['ISSUED', 'ACKNOWLEDGED', 'IN_PROGRESS'])

export function Desk() {
  const me = useOperative()
  const directives = useDirectives()
  const transmissions = useTransmissions()

  const open = (directives.data ?? []).filter((d) => OPEN.has(d.status))
  const inbox = (transmissions.data ?? []).filter((t) => t.recipient_id === me.id)
  const unread = inbox.filter((t) => !t.read_at)

  return (
    <>
      <PageHeader
        index="01"
        title={`Station — ${me.designation}`}
        sub={me.tier === 'sparrow' ? 'Your compartment. Nothing outside it is visible to you.' : 'Overview of the compartments under your authority.'}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="panel">
          <div className="flex items-center justify-between px-5 py-3 border-b border-rule">
            <h2 className="label">Open directives</h2>
            <span className="font-mono text-[12px] text-ink-2">{directives.isLoading ? '—' : open.length}</span>
          </div>
          <div className="p-5">
            {directives.isLoading ? (
              <Loading />
            ) : directives.error ? (
              <ErrorNotice error={directives.error} />
            ) : open.length === 0 ? (
              <Empty>No open directives</Empty>
            ) : (
              <ul className="divide-y divide-rule -my-3">
                {open.map((d) => (
                  <li key={d.id} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Link to={`/directives/${d.id}`} className="font-mono text-[12px] text-ink-2 hover:text-ink">
                      {d.control_no}
                    </Link>
                    <span className="font-mono text-[13px] tracking-[0.14em] text-ink">{d.subject_codename ?? '—'}</span>
                    {me.tier !== 'sparrow' ? <span className="font-mono text-[12px] text-ink-3">{d.assignee_designation}</span> : null}
                    <span className="ml-auto flex gap-2">
                      <PriorityStamp priority={d.priority} />
                      <DirectiveStamp status={d.status} />
                    </span>
                    <span className="w-full font-mono text-[11px] text-ink-3">Window closes {zulu(d.window_close)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="space-y-6">
          <section className="panel">
            <div className="px-5 py-3 border-b border-rule">
              <h2 className="label">Service record</h2>
            </div>
            <div className="p-5">
              <FieldList
                rows={[
                  ['Designation', <span className="font-mono">{me.designation}</span>],
                  ['Tier', tierLabel(me.tier)],
                  ['Status', <OperativeStamp status={me.status} />],
                  ...(me.callsign ? ([['Callsign', <span className="font-mono">{me.callsign}</span>]] as [string, React.ReactNode][]) : []),
                  ...(me.tier === 'sparrow' ? ([['Handler', <span className="font-mono">{me.handler_designation ?? '—'}</span>]] as [string, React.ReactNode][]) : []),
                  ['Enlisted', zulu(me.enlisted_at, false)],
                  ['Recorded as', <span className="text-ink-2">{me.recruited_from ?? '—'}</span>],
                ]}
              />
            </div>
          </section>

          <section className="panel">
            <div className="flex items-center justify-between px-5 py-3 border-b border-rule">
              <h2 className="label">Transmissions</h2>
              <Link to="/transmissions" className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-2 hover:text-ink">
                Open →
              </Link>
            </div>
            <div className="p-5 font-mono text-[13px]">
              {transmissions.isLoading ? (
                <Loading />
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-ink-2">Unread</span>
                    <span className={unread.length ? 'text-caution' : 'text-ink-3'}>{unread.length}</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-ink-2">Marked burn</span>
                    <span className="text-ink-3">{inbox.filter((t) => t.burn_after_read).length}</span>
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="border border-rule p-5 font-mono text-[11.5px] leading-relaxed text-ink-3">
            <div className="label mb-2">Standing notices</div>
            <p>SO-4 remains in force. No directive concludes without an official cause.</p>
            <p className="mt-2">Report a lost cipher device through your handler at once.</p>
          </section>
        </div>
      </div>
    </>
  )
}
