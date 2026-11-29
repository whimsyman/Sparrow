import { Link, useParams } from 'react-router'
import { useOperative } from '../auth/AuthProvider'
import { DocumentFrame, FieldList } from '../components/chrome/DocumentFrame'
import { DirectiveStamp } from '../components/chrome/Stamp'
import { ErrorNotice, Loading, Notice } from '../components/ui'
import { useSubject } from '../data/queries'
import { zulu } from '../lib/format'

export function SubjectDossier() {
  const { id = '' } = useParams()
  const me = useOperative()
  const { data, isLoading, error } = useSubject(id)

  if (isLoading) return <Loading />
  if (error) return <ErrorNotice error={error} />
  if (!data) return <Notice tone="alert">NO SUCH DOSSIER, OR IT LIES OUTSIDE YOUR COMPARTMENT.</Notice>
  const { subject: s, directives } = data

  return (
    <div className="space-y-6 max-w-[920px]">
      <Link to="/directives" className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3 hover:text-ink-2">
        ← Directives
      </Link>
      <DocumentFrame controlNo={`SPR-SUB-${s.codename}`} caveat="DOSSIER" title={`Subject — ${s.codename}`}>
        <FieldList
          rows={[
            ['Name', s.full_name],
            ['Occupation', s.occupation ?? '—'],
            ['Threat assessment', <span className="text-ink leading-relaxed">{s.threat_assessment ?? '—'}</span>],
            ['Field notes', <span className="text-ink-2 leading-relaxed">{s.notes ?? '—'}</span>],
            ['Opened', <span className="font-mono">{zulu(s.created_at, false)}</span>],
          ]}
        />
        <div className="mt-8">
          <h2 className="label mb-3">Directives against subject{me.tier === 'sparrow' ? ' (your compartment)' : ''}</h2>
          <ul className="divide-y divide-rule border-y border-rule">
            {directives.map((d) => (
              <li key={d.id} className="py-2.5 flex flex-wrap items-center gap-4">
                <Link to={`/directives/${d.id}`} className="font-mono text-[12px] text-ink-2 hover:text-ink">
                  {d.control_no}
                </Link>
                <DirectiveStamp status={d.status} />
                <span className="ml-auto font-mono text-[11.5px] text-ink-3">{zulu(d.created_at, false)}</span>
              </li>
            ))}
          </ul>
        </div>
      </DocumentFrame>
    </div>
  )
}
