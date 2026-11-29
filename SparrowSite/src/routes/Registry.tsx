import { useState } from 'react'
import { useOperative } from '../auth/AuthProvider'
import { OperativeStamp } from '../components/chrome/Stamp'
import { Redacted } from '../components/chrome/Redacted'
import { Empty, ErrorNotice, Loading, PageHeader } from '../components/ui'
import { api } from '../data/backend'
import { useAction, useRegistry } from '../data/queries'
import { tierLabel } from '../lib/designation'
import { zulu } from '../lib/format'
import type { Operative } from '../lib/types'
import { IssuedCode } from './Command'

export function Registry() {
  const me = useOperative()
  const { data, isLoading, error } = useRegistry()

  return (
    <>
      <PageHeader
        index="05"
        title="Registry"
        sub={
          me.tier === 'archon'
            ? 'All designations. Expunged entries are struck for every reader below Archon.'
            : 'You, and the Sparrows you run. Expunged entries are struck.'
        }
      />
      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorNotice error={error} />
      ) : !data?.length ? (
        <Empty>No entries</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Designation</th>
                <th>Tier</th>
                <th>Status</th>
                <th>Callsign</th>
                <th>Handler</th>
                <th>Enlisted</th>
                <th>Recorded as</th>
                {me.tier === 'archon' ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {data.map((o) => (
                <Row key={o.id} o={o} archon={me.tier === 'archon'} self={o.id === me.id} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Row({ o, archon, self }: { o: Operative; archon: boolean; self: boolean }) {
  const struck = o.status === 'EXPUNGED'
  const hidden = struck && !archon
  const [issued, setIssued] = useState<string | null>(null)
  const revoke = useAction((action: 'expunge' | 'reinstate' | 'reset-code') => api.revokeOperative(o.id, action), [['registry'], ['audit']])

  return (
    <>
      <tr className={struck ? 'opacity-70' : ''}>
        <td className={`font-mono text-[12.5px] ${struck ? 'line-through decoration-seal decoration-2' : 'text-ink'}`}>
          {o.designation}
          {self ? <span className="ml-2 text-ink-3 no-underline">(you)</span> : null}
        </td>
        <td className="font-mono text-[11.5px] text-ink-2">{tierLabel(o.tier)}</td>
        <td>
          <OperativeStamp status={o.status} />
        </td>
        <td className="font-mono text-[12px]">{hidden ? <Redacted chars={6} /> : o.callsign ?? <span className="text-ink-3">—</span>}</td>
        <td className="font-mono text-[12px] text-ink-2">{o.handler_designation ?? '—'}</td>
        <td className="font-mono text-[11.5px] text-ink-3 whitespace-nowrap">{hidden ? <Redacted chars={8} /> : zulu(o.enlisted_at, false)}</td>
        <td className="text-[12.5px] text-ink-2 min-w-[220px]">{hidden ? <Redacted chars={22} /> : o.recruited_from ?? '—'}</td>
        {archon ? (
          <td className="whitespace-nowrap text-right">
            {self ? null : struck ? (
              <button className="btn !px-2 !py-1 !text-[10.5px]" disabled={revoke.isPending} onClick={() => revoke.mutate('reinstate')}>
                Reinstate
              </button>
            ) : (
              <span className="inline-flex gap-2">
                <button
                  className="btn !px-2 !py-1 !text-[10.5px]"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate('reset-code', { onSuccess: (r) => setIssued(r.access_code ?? null) })}
                >
                  Reissue code
                </button>
                <button
                  className="btn btn-danger !px-2 !py-1 !text-[10.5px]"
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (window.confirm(`Expunge ${o.designation}? Access ends immediately.`)) revoke.mutate('expunge')
                  }}
                >
                  Expunge
                </button>
              </span>
            )}
          </td>
        ) : null}
      </tr>
      {revoke.error ? (
        <tr>
          <td colSpan={8}>
            <ErrorNotice error={revoke.error} />
          </td>
        </tr>
      ) : null}
      {issued ? (
        <tr>
          <td colSpan={8}>
            <IssuedCode designation={o.designation} code={issued} onDismiss={() => setIssued(null)} note="Previous code and cipher are void. The operative must re-enroll a cipher." />
          </td>
        </tr>
      ) : null}
    </>
  )
}
