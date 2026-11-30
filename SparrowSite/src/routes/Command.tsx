import { useState } from 'react'
import { Link } from 'react-router'
import { Copy } from 'lucide-react'
import { ErrorNotice, Field, Loading, PageHeader } from '../components/ui'
import { api } from '../data/backend'
import { useAction, useAudit, useRegistry, useSubjects } from '../data/queries'
import { PRIORITIES, zulu } from '../lib/format'
import type { Priority, Tier } from '../lib/types'
import { ORDER_KINDS, type OrderKind } from '../lib/docs'

type Tab = 'directive' | 'order' | 'provision' | 'audit'

export function Command() {
  const [tab, setTab] = useState<Tab>('directive')
  return (
    <>
      <PageHeader
        index="06"
        title="Command"
        sub="Archon functions. Every action here is entered in the audit record."
        right={
          <div role="tablist" className="flex border border-rule">
            {(
              [
                ['directive', 'Issue directive'],
                ['order', 'Issue order'],
                ['provision', 'Provision'],
                ['audit', 'Audit record'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] uppercase ${tab === k ? 'bg-panel-2 text-ink' : 'text-ink-3 hover:text-ink-2'}`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />
      {tab === 'directive' ? <IssueDirective /> : tab === 'order' ? <IssueOrder /> : tab === 'provision' ? <Provision /> : <Audit />}
    </>
  )
}

export function IssuedCode({ designation, code, note, onDismiss }: { designation: string; code: string; note?: string; onDismiss(): void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="border border-seal bg-seal/10 p-5">
      <div className="label !text-seal-ink">Access code issued — shown once</div>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <span className="font-mono text-[13px] text-ink-2">{designation}</span>
        <span className="font-mono text-[22px] tracking-[0.25em] text-ink select-all">{code}</span>
        <button
          type="button"
          className="btn !px-2 !py-1"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => setCopied(true))
          }}
        >
          <Copy size={12} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="mt-3 text-[12.5px] text-ink-2">
        {note ?? 'Deliver in person. It is not stored and cannot be shown again. The operative will register a cipher at first sign-in.'}
      </p>
      <button type="button" className="btn mt-4" onClick={onDismiss}>
        Destroy display
      </button>
    </div>
  )
}

function IssueDirective() {
  const subjects = useSubjects()
  const registry = useRegistry()
  const [subjectId, setSubjectId] = useState('')
  const [assignee, setAssignee] = useState('')
  const [priority, setPriority] = useState<Priority>('ROUTINE')
  const [open, setOpen] = useState('')
  const [close, setClose] = useState('')
  const [createdId, setCreatedId] = useState<string | null>(null)

  const [newSubject, setNewSubject] = useState(false)
  const [codename, setCodename] = useState('')
  const [fullName, setFullName] = useState('')
  const [occupation, setOccupation] = useState('')
  const [threat, setThreat] = useState('')
  const [notes, setNotes] = useState('')

  const issue = useAction(
    async () => {
      let sid = subjectId
      if (newSubject) {
        sid = await api.createSubject({
          codename: codename.trim().toUpperCase(),
          full_name: fullName.trim(),
          occupation: occupation.trim() || null,
          threat_assessment: threat.trim() || null,
          notes: notes.trim() || null,
        })
      }
      return api.issueDirective({
        subject_id: sid,
        assigned_to: assignee,
        priority,
        window_open: open ? new Date(`${open}T00:00:00Z`).toISOString() : null,
        window_close: close ? new Date(`${close}T23:59:00Z`).toISOString() : null,
      })
    },
    [['directives'], ['subjects'], ['audit']],
  )

  const sparrows = (registry.data ?? []).filter((o) => o.tier === 'sparrow' && o.status === 'ACTIVE')
  const subjectReady = newSubject ? codename.trim() && fullName.trim() : subjectId
  const ready = subjectReady && assignee && !issue.isPending

  return (
    <form
      className="panel p-5 sm:p-6 space-y-5 max-w-[760px]"
      onSubmit={(e) => {
        e.preventDefault()
        issue.mutate(undefined, { onSuccess: (id) => setCreatedId(id) })
      }}
    >
      {issue.error ? <ErrorNotice error={issue.error} /> : null}
      {createdId ? (
        <div className="border border-closed/50 p-4 font-mono text-[12px] tracking-[0.08em] text-closed">
          DIRECTIVE ISSUED.{' '}
          <Link to={`/directives/${createdId}`} className="underline underline-offset-4">
            Open file →
          </Link>
        </div>
      ) : null}

      <div className="flex items-center justify-between">
        <span className="label">Subject</span>
        <button type="button" className="font-mono text-[11px] tracking-[0.12em] uppercase text-ink-2 hover:text-ink" onClick={() => setNewSubject((v) => !v)}>
          {newSubject ? 'Choose existing' : '+ Open new dossier'}
        </button>
      </div>

      {newSubject ? (
        <div className="grid gap-4 sm:grid-cols-2 border border-rule p-4">
          <Field label="Codename">
            <input className="field uppercase" value={codename} onChange={(e) => setCodename(e.target.value)} maxLength={24} />
          </Field>
          <Field label="Full name">
            <input className="field font-sans" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Occupation">
              <input className="field font-sans" value={occupation} onChange={(e) => setOccupation(e.target.value)} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Threat assessment">
              <textarea className="field font-sans min-h-[72px]" value={threat} onChange={(e) => setThreat(e.target.value)} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Field notes">
              <textarea className="field font-sans min-h-[72px]" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
        </div>
      ) : (
        <select className="field" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Subject">
          <option value="">{subjects.isLoading ? 'Retrieving…' : 'Select dossier…'}</option>
          {(subjects.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.codename} · {s.full_name}
            </option>
          ))}
        </select>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assign to" hint="Active Sparrows only.">
          <select className="field" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Select…</option>
            {sparrows.map((o) => (
              <option key={o.id} value={o.id}>
                {o.designation} · handler {o.handler_designation ?? '—'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Precedence">
          <select className="field" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="Window opens (UTC)">
          <input type="date" className="field [color-scheme:dark]" value={open} onChange={(e) => setOpen(e.target.value)} />
        </Field>
        <Field label="Window closes (UTC)">
          <input type="date" className="field [color-scheme:dark]" value={close} min={open || undefined} onChange={(e) => setClose(e.target.value)} />
        </Field>
      </div>

      <div className="flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={!ready}>
          {issue.isPending ? 'Issuing…' : 'Issue directive'}
        </button>
      </div>
    </form>
  )
}

function Provision() {
  const registry = useRegistry()
  const [tier, setTier] = useState<Tier>('sparrow')
  const [number, setNumber] = useState('')
  const [callsign, setCallsign] = useState('')
  const [handler, setHandler] = useState('')
  const [recruited, setRecruited] = useState('')
  const [issued, setIssued] = useState<{ designation: string; access_code: string } | null>(null)

  const prefix = tier === 'archon' ? 'A' : tier === 'handler' ? 'H' : 'S'
  const designation = number ? `${prefix}-${number.padStart(2, '0')}` : ''
  const handlers = (registry.data ?? []).filter((o) => o.tier === 'handler' && o.status !== 'EXPUNGED')

  const provision = useAction(
    () =>
      api.provisionOperative({
        designation,
        tier,
        callsign: tier === 'sparrow' ? null : callsign.trim().toUpperCase() || null,
        handler_id: tier === 'sparrow' ? handler || null : null,
        recruited_from: recruited.trim() || null,
      }),
    [['registry'], ['audit']],
  )

  if (issued)
    return (
      <div className="max-w-[760px]">
        <IssuedCode designation={issued.designation} code={issued.access_code} onDismiss={() => setIssued(null)} />
      </div>
    )

  return (
    <form
      className="panel p-5 sm:p-6 space-y-5 max-w-[760px]"
      onSubmit={(e) => {
        e.preventDefault()
        provision.mutate(undefined, {
          onSuccess: (r) => {
            setIssued(r)
            setNumber('')
            setCallsign('')
            setRecruited('')
          },
        })
      }}
    >
      {provision.error ? <ErrorNotice error={provision.error} /> : null}
      <p className="text-[13px] text-ink-2">
        Candidates must already be recorded as dead by a competent authority (ARC-DOC-0019). Designations are never reissued.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tier">
          <select className="field" value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
            <option value="sparrow">Sparrow</option>
            <option value="handler">Handler</option>
            <option value="archon">Archon</option>
          </select>
        </Field>
        <Field label="Number" hint={designation ? `Designation will be ${designation}` : 'Two or three digits.'}>
          <div className="flex">
            <span className="field !w-auto border-r-0 text-ink-3">{prefix}-</span>
            <input className="field" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </div>
        </Field>
        {tier === 'sparrow' ? (
          <Field label="Handler">
            <select className="field" value={handler} onChange={(e) => setHandler(e.target.value)}>
              <option value="">Unassigned</option>
              {handlers.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.designation} · {h.callsign}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Callsign">
            <input className="field uppercase" value={callsign} onChange={(e) => setCallsign(e.target.value)} maxLength={32} />
          </Field>
        )}
        <div className="sm:col-span-2">
          <Field label="Recorded as" hint="How the world believes they died.">
            <input className="field font-sans" value={recruited} onChange={(e) => setRecruited(e.target.value)} maxLength={280} />
          </Field>
        </div>
      </div>
      <div className="flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={!number || provision.isPending}>
          {provision.isPending ? 'Provisioning…' : `Provision ${designation || ''}`}
        </button>
      </div>
    </form>
  )
}

function Audit() {
  const { data, isLoading, error } = useAudit()
  if (isLoading) return <Loading />
  if (error) return <ErrorNotice error={error} />
  return (
    <div className="panel overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Time (Z)</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Entity</th>
            <th>Detail</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).length === 0 ? (
            <tr>
              <td colSpan={5} className="text-center font-mono text-[12px] tracking-[0.1em] uppercase text-ink-3 py-8">
                No entries yet
              </td>
            </tr>
          ) : (
            data!.map((a) => (
              <tr key={a.id}>
                <td className="font-mono text-[11.5px] text-ink-3 whitespace-nowrap">{zulu(a.at)}</td>
                <td className="font-mono text-[12px]">{a.actor_designation ?? '—'}</td>
                <td className="font-mono text-[11.5px] tracking-[0.08em]">{a.action}</td>
                <td className="font-mono text-[11.5px] text-ink-2">{a.entity}</td>
                <td className="font-mono text-[11px] text-ink-3 break-all">{a.detail ? JSON.stringify(a.detail) : ''}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

const ORDER_TEMPLATES: Record<OrderKind, (target: string) => { title: string; body: string }> = {
  BURN_NOTICE: (t) => ({
    title: `Burn notice: ${t || 'S-NN'}`,
    body: `${t || 'The operative'} is compromised. Effective immediately:\n\n- No handler will acknowledge contact.\n- All safehouses known to ${t || 'the operative'} are abandoned.\n- Open directives are reassigned.\n\nReason: `,
  }),
  REASSIGNMENT: (t) => ({ title: `Reassignment: ${t || 'S-NN'}`, body: 'Effective on receipt. Prior compartment is closed; do not contact your former handler.' }),
  COMMENDATION: (t) => ({ title: `${t || 'Operative'} — conduct beyond requirement`, body: 'Entered on the record of the Council. It will not be spoken of.' }),
  CABLE: () => ({ title: 'Cable — ', body: 'FROM: COUNCIL SECRETARIAT\nPRECEDENCE: ROUTINE\n\n1. ' }),
}

function IssueOrder() {
  const registry = useRegistry()
  const [kind, setKind] = useState<OrderKind>('BURN_NOTICE')
  const [target, setTarget] = useState('')
  const [newHandler, setNewHandler] = useState('')
  const [tier, setTier] = useState<Tier>('handler')
  const [title, setTitle] = useState(ORDER_TEMPLATES.BURN_NOTICE('').title)
  const [body, setBody] = useState(ORDER_TEMPLATES.BURN_NOTICE('').body)
  const [touched, setTouched] = useState(false)
  const [filed, setFiled] = useState<{ id: string; control_no: string } | null>(null)

  const issue = useAction(
    () => api.issueOrder({ kind, target: target || null, title: title.trim(), body: body.trim(), min_tier: tier, new_handler: newHandler || null }),
    [['archive'], ['registry'], ['transmissions'], ['audit'], ['contacts']],
  )

  const spec = ORDER_KINDS.find((k) => k.kind === kind)!
  const all = (registry.data ?? []).filter((o) => o.status !== 'EXPUNGED')
  const targets = all.filter((o) => (kind === 'BURN_NOTICE' ? o.tier !== 'archon' : kind === 'REASSIGNMENT' ? o.tier === 'sparrow' : true))
  const handlers = all.filter((o) => o.tier === 'handler' && o.status === 'ACTIVE')
  const ready = title.trim() && body.trim() && (!spec.needsTarget || target) && (kind !== 'REASSIGNMENT' || newHandler) && !issue.isPending

  const retemplate = (k: OrderKind, t: string) => {
    if (touched) return
    const tpl = ORDER_TEMPLATES[k](t)
    setTitle(tpl.title)
    setBody(tpl.body)
  }

  return (
    <form
      className="panel p-5 sm:p-6 space-y-5 max-w-[760px]"
      onSubmit={(e) => {
        e.preventDefault()
        const what = `${spec.label.toUpperCase()}${target ? ` against ${target}` : ''}`
        if (!window.confirm(`Issue ${what}? ${spec.effect}`)) return
        issue.mutate(undefined, {
          onSuccess: (res) => {
            setFiled(res)
            setTouched(false)
          },
        })
      }}
    >
      {issue.error ? <ErrorNotice error={issue.error} /> : null}
      {filed ? (
        <div className="border border-closed/50 p-4 font-mono text-[12px] tracking-[0.08em] text-closed">
          ORDER FILED AS {filed.control_no}.{' '}
          <Link to={`/archive/${filed.id}`} className="underline underline-offset-4">
            Open record →
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Order" hint={spec.effect}>
          <select
            className="field"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as OrderKind
              setKind(k)
              setTarget('')
              setNewHandler('')
              retemplate(k, '')
            }}
          >
            {ORDER_KINDS.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={spec.needsTarget ? 'Concerning' : 'Transmit to (optional)'}>
          <select
            className="field"
            value={target}
            onChange={(e) => {
              setTarget(e.target.value)
              retemplate(kind, e.target.value)
            }}
          >
            <option value="">{spec.needsTarget ? 'Select…' : 'File only, no transmission'}</option>
            {targets.map((o) => (
              <option key={o.id} value={o.designation}>
                {o.designation} · {o.tier} · {o.status.toLowerCase()}
              </option>
            ))}
          </select>
        </Field>
        {kind === 'REASSIGNMENT' ? (
          <Field label="New handler">
            <select className="field" value={newHandler} onChange={(e) => setNewHandler(e.target.value)}>
              <option value="">Select…</option>
              {handlers.map((o) => (
                <option key={o.id} value={o.designation}>
                  {o.designation}
                  {o.callsign ? ` · ${o.callsign}` : ''}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Readable by" hint="Who can find the filed record in the archive.">
          <select className="field" value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
            <option value="sparrow">sparrow+</option>
            <option value="handler">handler+</option>
            <option value="archon">archon only</option>
          </select>
        </Field>
      </div>

      <Field label="Title">
        <input
          className="field font-sans"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setTouched(true)
          }}
        />
      </Field>
      <Field label="Text" hint="Markdown. Redact with [[R|archon only]] or [[R:handler|handlers and up]].">
        <textarea
          className="field font-sans min-h-[180px]"
          value={body}
          onChange={(e) => {
            setBody(e.target.value)
            setTouched(true)
          }}
        />
      </Field>

      <div className="flex justify-end">
        <button className={`btn ${kind === 'BURN_NOTICE' ? 'btn-danger' : 'btn-primary'}`} disabled={!ready}>
          {issue.isPending ? 'Filing…' : `Issue ${spec.label.toLowerCase()}`}
        </button>
      </div>
    </form>
  )
}
