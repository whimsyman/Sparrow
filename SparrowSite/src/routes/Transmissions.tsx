import { useState } from 'react'
import { Flame } from 'lucide-react'
import { useOperative } from '../auth/AuthProvider'
import { DocumentFrame } from '../components/chrome/DocumentFrame'
import { Stamp } from '../components/chrome/Stamp'
import { Empty, ErrorNotice, Field, Loading, Notice, PageHeader } from '../components/ui'
import { api } from '../data/backend'
import { useAction, useContacts, useTransmissions } from '../data/queries'
import { zulu } from '../lib/format'
import type { Transmission, TransmissionHeader } from '../lib/types'

type Box = 'inbox' | 'sent' | 'compose'

export function Transmissions() {
  const me = useOperative()
  const { data, isLoading, error } = useTransmissions()
  const [box, setBox] = useState<Box>('inbox')
  const [opened, setOpened] = useState<Transmission | null>(null)
  const [pending, setPending] = useState<TransmissionHeader | null>(null)

  const read = useAction((id: string) => api.readTransmission(id), [['transmissions']])
  const inbox = (data ?? []).filter((t) => t.recipient_id === me.id)
  const sent = (data ?? []).filter((t) => t.sender_id === me.id)
  const list = box === 'inbox' ? inbox : sent

  function open(t: TransmissionHeader) {
    if (box === 'sent') return
    if (t.burn_after_read) setPending(t)
    else read.mutate(t.id, { onSuccess: setOpened })
  }

  return (
    <>
      <PageHeader
        index="03"
        title="Transmissions"
        sub="Messages within your compartment. Transmissions marked burn are destroyed the moment they are opened."
        right={
          <div role="tablist" className="flex border border-rule">
            {(['inbox', 'sent', 'compose'] as Box[]).map((b) => (
              <button
                key={b}
                role="tab"
                aria-selected={box === b}
                onClick={() => {
                  setBox(b)
                  setOpened(null)
                }}
                className={`px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] uppercase ${box === b ? 'bg-panel-2 text-ink' : 'text-ink-3 hover:text-ink-2'}`}
              >
                {b}
                {b === 'inbox' && inbox.some((t) => !t.read_at) ? <span className="ml-1.5 text-caution">•</span> : null}
              </button>
            ))}
          </div>
        }
      />

      {read.error ? (
        <div className="mb-4">
          <ErrorNotice error={read.error} />
        </div>
      ) : null}

      {pending ? (
        <div className="mb-6 border border-seal bg-seal/10 p-5">
          <div className="flex items-center gap-2 font-mono text-[12px] tracking-[0.16em] uppercase text-seal-ink">
            <Flame size={14} /> Burn on read
          </div>
          <p className="mt-2 text-[13px] text-ink-2">
            “{pending.subject}” from {pending.sender_designation} will be destroyed as soon as it is displayed. It cannot be
            reopened, forwarded or recovered.
          </p>
          <div className="mt-4 flex gap-3">
            <button className="btn" onClick={() => setPending(null)}>
              Not now
            </button>
            <button
              className="btn btn-danger"
              disabled={read.isPending}
              onClick={() =>
                read.mutate(pending.id, {
                  onSuccess: (t) => {
                    setOpened(t)
                    setPending(null)
                  },
                })
              }
            >
              Open and destroy
            </button>
          </div>
        </div>
      ) : null}

      {opened ? (
        <div className="mb-8">
          <DocumentFrame
            controlNo={`SPR-TX-${opened.id.slice(0, 8).toUpperCase()}`}
            caveat="COMMS"
            title={opened.subject}
            meta={
              <span className="font-mono text-[12px]">
                FROM {opened.sender_designation} · TO {opened.recipient_designation} · {zulu(opened.created_at)}
              </span>
            }
            actions={
              <button className="btn" onClick={() => setOpened(null)}>
                Close
              </button>
            }
          >
            {opened.burn_after_read ? (
              <div className="mb-4">
                <Notice tone="alert">THIS TRANSMISSION HAS BEEN DESTROYED ON THE SERVER. IT EXISTS ONLY ON THIS SCREEN.</Notice>
              </div>
            ) : null}
            <p className="whitespace-pre-wrap leading-relaxed text-ink">{opened.body}</p>
          </DocumentFrame>
        </div>
      ) : null}

      {box === 'compose' ? (
        <Compose onSent={() => setBox('sent')} />
      ) : isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorNotice error={error} />
      ) : list.length === 0 ? (
        <Empty>{box === 'inbox' ? 'No transmissions held' : 'Nothing sent'}</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{box === 'inbox' ? 'From' : 'To'}</th>
                <th>Subject</th>
                <th className="hidden sm:table-cell">Handling</th>
                <th className="hidden sm:table-cell">Received</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id} className={box === 'inbox' ? 'cursor-pointer' : ''} onClick={() => open(t)}>
                  <td className="font-mono text-[12px]">{box === 'inbox' ? t.sender_designation : t.recipient_designation}</td>
                  <td className={!t.read_at && box === 'inbox' ? 'text-ink font-medium' : 'text-ink-2'}>
                    {t.subject}
                    <div className="sm:hidden mt-1 flex items-center gap-2 font-mono text-[10.5px] font-normal text-ink-3">
                      {t.burn_after_read ? <Stamp tone="alert">Burn</Stamp> : t.read_at ? null : <Stamp tone="caution">Unread</Stamp>}
                      {zulu(t.created_at)}
                    </div>
                  </td>
                  <td className="hidden sm:table-cell">{t.burn_after_read ? <Stamp tone="alert">Burn</Stamp> : t.read_at ? <Stamp>Read</Stamp> : <Stamp tone="caution">Unread</Stamp>}</td>
                  <td className="hidden sm:table-cell font-mono text-[11.5px] text-ink-3 whitespace-nowrap">{zulu(t.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Compose({ onSent }: { onSent(): void }) {
  const contacts = useContacts()
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [burn, setBurn] = useState(true)
  const send = useAction(() => api.sendTransmission(to, subject.trim(), body.trim(), burn), [['transmissions']])

  return (
    <form
      className="panel p-5 sm:p-6 space-y-5 max-w-[760px]"
      onSubmit={(e) => {
        e.preventDefault()
        send.mutate(undefined, { onSuccess: onSent })
      }}
    >
      {send.error ? <ErrorNotice error={send.error} /> : null}
      <Field label="Recipient" hint="Only designations inside your compartment are listed.">
        <select className="field" value={to} onChange={(e) => setTo(e.target.value)} required>
          <option value="">{contacts.isLoading ? 'Retrieving…' : 'Select designation…'}</option>
          {(contacts.data ?? []).map((c) => (
            <option key={c.designation} value={c.designation}>
              {c.designation} · {c.tier.toUpperCase()}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Subject">
        <input className="field font-sans" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={140} required />
      </Field>
      <Field label="Body">
        <textarea className="field font-sans min-h-[180px] leading-relaxed" value={body} onChange={(e) => setBody(e.target.value)} maxLength={8000} required />
      </Field>
      <label className="flex items-center gap-3 cursor-pointer select-none">
        <input type="checkbox" className="accent-[#7a1f1f] w-4 h-4" checked={burn} onChange={(e) => setBurn(e.target.checked)} />
        <span className="font-mono text-[12px] tracking-[0.12em] uppercase text-ink-2">Burn after read</span>
      </label>
      <div className="flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={!to || !subject.trim() || !body.trim() || send.isPending}>
          {send.isPending ? 'Transmitting…' : 'Transmit'}
        </button>
      </div>
    </form>
  )
}
