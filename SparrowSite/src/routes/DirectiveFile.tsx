import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useOperative } from '../auth/AuthProvider'
import { DocumentFrame, FieldList } from '../components/chrome/DocumentFrame'
import { Redacted } from '../components/chrome/Redacted'
import { DirectiveStamp, PriorityStamp } from '../components/chrome/Stamp'
import { ErrorNotice, Field, Loading, Notice } from '../components/ui'
import { api } from '../data/backend'
import { useAction, useDirective } from '../data/queries'
import { CAUSE_LABEL, zulu } from '../lib/format'
import type { DirectiveRow, DirectiveStatus, OfficialCause } from '../lib/types'

export function DirectiveFile() {
  const { id = '' } = useParams()
  const { data: d, isLoading, error } = useDirective(id)

  if (isLoading) return <Loading />
  if (error) return <ErrorNotice error={error} />
  if (!d) return <Notice tone="alert">NO SUCH DIRECTIVE, OR IT LIES OUTSIDE YOUR COMPARTMENT.</Notice>

  return (
    <div className="space-y-6 max-w-[920px]">
      <Link to="/directives" className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3 hover:text-ink-2">
        ← Directives
      </Link>
      <DocumentFrame
        controlNo={d.control_no}
        caveat="DIRECTIVE"
        title={`Directive — ${d.subject_codename ?? 'UNKNOWN'}`}
        meta={
          <span className="flex flex-wrap gap-2">
            <PriorityStamp priority={d.priority} />
            <DirectiveStamp status={d.status} />
          </span>
        }
      >
        <FieldList
          rows={[
            [
              'Subject',
              <Link to={`/subjects/${d.subject_id}`} className="font-mono tracking-[0.12em] underline decoration-rule-strong underline-offset-4 hover:decoration-ink-2">
                {d.subject_codename ?? '—'}
              </Link>,
            ],
            ['Assigned to', <span className="font-mono">{d.assignee_designation ?? <Redacted chars={4} />}</span>],
            ['Issuing authority', <span className="font-mono">{d.issuer_designation ?? <Redacted chars={6} />}</span>],
            ['Window opens', <span className="font-mono">{zulu(d.window_open)}</span>],
            ['Window closes', <span className="font-mono">{zulu(d.window_close)}</span>],
            ['Issued', <span className="font-mono">{zulu(d.created_at)}</span>],
            ['Last action', <span className="font-mono">{zulu(d.updated_at)}</span>],
            [
              'Official cause',
              d.official_cause ? (
                <span>
                  <span className="font-mono tracking-[0.1em] uppercase">{CAUSE_LABEL[d.official_cause]}</span>
                  {d.cause_detail ? <span className="block mt-1 text-ink-2">{d.cause_detail}</span> : null}
                </span>
              ) : (
                <span className="text-ink-3">Not yet filed</span>
              ),
            ],
          ]}
        />
      </DocumentFrame>
      <Actions d={d} />
    </div>
  )
}

function Actions({ d }: { d: DirectiveRow }) {
  const me = useOperative()
  const [concluding, setConcluding] = useState(false)
  const [cause, setCause] = useState<OfficialCause | ''>('')
  const [detail, setDetail] = useState('')

  const act = useAction(
    (a: { status: DirectiveStatus; cause?: { official_cause: OfficialCause; cause_detail: string } }) =>
      api.setDirectiveStatus(d.id, a.status, a.cause),
    [['directives'], ['directive', d.id], ['subject', d.subject_id]],
  )

  const mine = me.tier === 'sparrow' && d.assignee_designation === me.designation
  const open = d.status !== 'CONCLUDED' && d.status !== 'ABORTED'
  const buttons: React.ReactNode[] = []

  if ((mine || me.tier === 'archon') && d.status === 'ISSUED')
    buttons.push(
      <button key="ack" className="btn btn-primary" disabled={act.isPending} onClick={() => act.mutate({ status: 'ACKNOWLEDGED' })}>
        Acknowledge
      </button>,
    )
  if ((mine || me.tier === 'archon') && d.status === 'ACKNOWLEDGED')
    buttons.push(
      <button key="begin" className="btn btn-primary" disabled={act.isPending} onClick={() => act.mutate({ status: 'IN_PROGRESS' })}>
        Commence
      </button>,
    )
  if ((mine || me.tier === 'archon') && d.status === 'IN_PROGRESS' && !concluding)
    buttons.push(
      <button key="conclude" className="btn btn-primary" onClick={() => setConcluding(true)}>
        File conclusion
      </button>,
    )
  if (me.tier !== 'sparrow' && open)
    buttons.push(
      <button key="abort" className="btn btn-danger" disabled={act.isPending} onClick={() => act.mutate({ status: 'ABORTED' })}>
        Abort directive
      </button>,
    )

  if (!buttons.length && !concluding) return null

  return (
    <section className="panel p-5 space-y-4">
      <h2 className="label">Actions</h2>
      {act.error ? <ErrorNotice error={act.error} /> : null}
      {buttons.length ? <div className="flex flex-wrap gap-3">{buttons}</div> : null}

      {concluding ? (
        <form
          className="border-t border-rule pt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!cause) return
            act.mutate(
              { status: 'CONCLUDED', cause: { official_cause: cause, cause_detail: detail.trim() } },
              { onSuccess: () => setConcluding(false) },
            )
          }}
        >
          <p className="text-[13px] text-ink-2">
            Standing Order 4: the official cause is the account the world will accept. It cannot be amended once filed.
          </p>
          <Field label="Official cause">
            <select className="field" value={cause} onChange={(e) => setCause(e.target.value as OfficialCause)} required>
              <option value="">Select…</option>
              {(Object.keys(CAUSE_LABEL) as OfficialCause[]).map((c) => (
                <option key={c} value={c}>
                  {CAUSE_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Account as recorded" hint="What the coroner, the press and the family will be told.">
            <textarea className="field min-h-[96px] font-sans" value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={600} />
          </Field>
          <div className="flex gap-3">
            <button type="button" className="btn" onClick={() => setConcluding(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!cause || !detail.trim() || act.isPending}>
              Conclude directive
            </button>
          </div>
        </form>
      ) : null}
    </section>
  )
}
