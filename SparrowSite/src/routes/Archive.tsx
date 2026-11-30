import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { FilePlus2, History, PencilLine, Trash2 } from 'lucide-react'
import { useOperative } from '../auth/AuthProvider'
import { DocumentFrame } from '../components/chrome/DocumentFrame'
import { Stamp } from '../components/chrome/Stamp'
import { DocBody } from '../components/DocBody'
import { Empty, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import { api } from '../data/backend'
import { useAction, useArchiveDocument, useDocumentSearch, useRevisions } from '../data/queries'
import { cleanSnippet, COLLECTIONS, DOC_TYPES, DOC_TYPE_LABEL, REGIONS, type Collection, type DocType } from '../lib/docs'
import { zulu } from '../lib/format'
import type { ArchiveDocument, Revision, Tier } from '../lib/types'
import { Editor } from '../shell/Editor'
import type { EditRequest, EditResult } from '../shell/session'

const PAGE = 50
const TIERS: Tier[] = ['sparrow', 'handler', 'archon']

const tierTone = (t: Tier) => (t === 'archon' ? 'alert' : t === 'handler' ? 'caution' : 'neutral')

/** Snippet with search hits («…») highlighted. */
function Snippet({ text }: { text: string }) {
  const parts = cleanSnippet(text).split(/(«[^»]*»)/g)
  return (
    <span>
      {parts.map((p, i) =>
        p.startsWith('«') ? (
          <mark key={i} className="bg-caution/25 text-ink px-[1px]">
            {p.slice(1, -1)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </span>
  )
}

const DOC_TEMPLATE = `## SUMMARY

One paragraph. What this record establishes.

## DETAIL

-

## DISTRIBUTION

Archon council. Do not reproduce.`

export function Archive() {
  const me = useOperative()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const collection = (params.get('c') as Collection) || 'ARCHON'
  const q = params.get('q') ?? ''
  const type = (params.get('type') as DocType) || null
  const tier = (params.get('tier') as Tier) || null
  const region = params.get('region') || null
  const yearFrom = params.get('from') ? Number(params.get('from')) : null
  const yearTo = params.get('to') ? Number(params.get('to')) : null
  const page = Math.max(0, Number(params.get('p') ?? 0))

  const [draft, setDraft] = useState(q)
  useEffect(() => setDraft(q), [q])
  useEffect(() => {
    if (draft === q) return
    const t = setTimeout(() => update({ q: draft || null }), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  const { data, isLoading, isFetching, error } = useDocumentSearch({
    query: q,
    collection,
    types: type ? [type] : null,
    tier,
    region,
    yearFrom,
    yearTo,
    limit: PAGE,
    offset: page * PAGE,
  })

  const [editing, setEditing] = useState<EditRequest | null>(null)
  const create = useAction(
    (r: EditResult) =>
      api.createArchiveDocument({
        title: r.title?.trim() || 'Untitled',
        body: r.body,
        min_tier: r.tier ?? 'sparrow',
        doc_type: r.docType ?? 'MEMO',
        region: r.region ?? null,
      }),
    [['archive']],
  )

  function update(patch: Record<string, string | null>, resetPage = true) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k)
      else next.set(k, v)
    }
    if (resetPage && !('p' in patch)) next.delete('p')
    setParams(next, { replace: true })
  }

  const total = data?.total ?? 0
  const from = total ? page * PAGE + 1 : 0
  const to = Math.min(total, (page + 1) * PAGE)
  const filtered = Boolean(q || type || tier || region || yearFrom || yearTo)

  return (
    <>
      <PageHeader
        index="04"
        title="Archive"
        sub="Every record you are cleared to read. Text above your clearance is redacted before it reaches this terminal."
        right={
          me.tier === 'archon' && collection === 'ARCHON' ? (
            <button
              className="btn"
              onClick={() => setEditing({ path: '/archive/(new)', title: '', tier: 'sparrow', docType: 'MEMO', region: 'GLOBAL', body: DOC_TEMPLATE })}
            >
              <FilePlus2 size={14} /> New document
            </button>
          ) : null
        }
      />

      <div role="tablist" className="flex border-b border-rule mb-4">
        {(Object.keys(COLLECTIONS) as Collection[]).map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={collection === c}
            onClick={() => update({ c: c === 'ARCHON' ? null : c, type: null })}
            className={`px-4 py-2 -mb-px border-b-2 font-mono text-[11.5px] tracking-[0.14em] uppercase ${
              collection === c ? 'border-seal text-ink' : 'border-transparent text-ink-3 hover:text-ink-2'
            }`}
          >
            {COLLECTIONS[c]}
          </button>
        ))}
      </div>

      <div className="panel p-3 mb-4 grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-[minmax(240px,2fr)_1fr_1fr_1fr_auto]">
        <input
          className="field col-span-2 sm:col-span-3 xl:col-span-1"
          placeholder='Search text, e.g. courier "official cause" -lisbon'
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Search the archive"
        />
        {collection === 'ARCHON' ? (
          <select className="field" value={type ?? ''} onChange={(e) => update({ type: e.target.value || null })} aria-label="Type">
            <option value="">All types</option>
            {DOC_TYPES.filter((d) => d.type !== 'PUBLIC_RECORD').map((d) => (
              <option key={d.type} value={d.type}>
                {d.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="hidden xl:block" />
        )}
        <select className="field" value={region ?? ''} onChange={(e) => update({ region: e.target.value || null })} aria-label="Region">
          <option value="">All regions</option>
          {REGIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select className="field" value={tier ?? ''} onChange={(e) => update({ tier: e.target.value || null })} aria-label="Readable by">
          <option value="">Any clearance</option>
          {TIERS.filter((t) => t === 'sparrow' || me.tier === 'archon' || (me.tier === 'handler' && t === 'handler')).map((t) => (
            <option key={t} value={t}>
              {t}+
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2 col-span-2 sm:col-span-3 xl:col-span-1">
          <input
            className="field !w-[5.5rem]"
            inputMode="numeric"
            placeholder="From"
            value={yearFrom ?? ''}
            onChange={(e) => update({ from: e.target.value.replace(/\D/g, '').slice(0, 4) || null })}
            aria-label="From year"
          />
          <span className="text-ink-3">–</span>
          <input
            className="field !w-[5.5rem]"
            inputMode="numeric"
            placeholder="To"
            value={yearTo ?? ''}
            onChange={(e) => update({ to: e.target.value.replace(/\D/g, '').slice(0, 4) || null })}
            aria-label="To year"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-2 font-mono text-[11px] tracking-[0.12em] uppercase text-ink-3">
        <span>
          {isLoading ? 'Querying…' : `${from}–${to} of ${total} record${total === 1 ? '' : 's'}`}
          {isFetching && !isLoading ? ' · refreshing' : ''}
        </span>
        {filtered ? (
          <button className="hover:text-ink-2" onClick={() => setParams(collection === 'ARCHON' ? {} : { c: collection }, { replace: true })}>
            Clear filters
          </button>
        ) : null}
      </div>

      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorNotice error={error} />
      ) : !data?.rows.length ? (
        <Empty>
          {collection === 'PUBLIC_RECORD' && !filtered ? 'The reading room is empty. Public records have not been loaded yet.' : 'No records match at your clearance'}
        </Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="hidden sm:table-cell">Control no.</th>
                <th>Title</th>
                <th className="hidden md:table-cell">Type</th>
                <th className="hidden sm:table-cell">Clearance</th>
                <th className="hidden sm:table-cell">Dated</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((d) => (
                <tr key={d.id}>
                  <td className="hidden sm:table-cell font-mono text-[12px] text-ink-2 whitespace-nowrap">{d.control_no}</td>
                  <td className="sm:min-w-[280px]">
                    <div className="sm:hidden font-mono text-[10.5px] tracking-[0.06em] text-ink-3 mb-1">
                      {d.control_no} · {DOC_TYPE_LABEL[d.doc_type].toUpperCase()} · {d.min_tier.toUpperCase()}+ · {d.created_at.slice(0, 4)}
                    </div>
                    <Link to={`/archive/${d.id}`} className="text-ink hover:underline underline-offset-4 decoration-rule-strong">
                      {d.title}
                    </Link>
                    <div className="mt-1 text-[12.5px] leading-snug text-ink-3 line-clamp-2">
                      <Snippet text={d.snippet} />
                    </div>
                  </td>
                  <td className="hidden md:table-cell whitespace-nowrap">
                    <span className="font-mono text-[11px] tracking-[0.1em] uppercase text-ink-2">{DOC_TYPE_LABEL[d.doc_type]}</span>
                    {d.region ? <div className="font-mono text-[10.5px] text-ink-3 uppercase">{d.region}</div> : null}
                  </td>
                  <td className="hidden sm:table-cell">
                    <Stamp tone={tierTone(d.min_tier)}>{d.min_tier}+</Stamp>
                  </td>
                  <td className="hidden sm:table-cell font-mono text-[11.5px] text-ink-3 whitespace-nowrap">
                    {zulu(d.created_at, false)}
                    {d.revision > 1 ? <div>rev {d.revision}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE ? (
        <div className="flex items-center justify-end gap-2 mt-3">
          <button className="btn !py-1.5" disabled={page === 0} onClick={() => update({ p: page - 1 ? String(page - 1) : null }, false)}>
            ← Prev
          </button>
          <span className="font-mono text-[11px] text-ink-3 px-2">
            Page {page + 1} / {Math.ceil(total / PAGE)}
          </span>
          <button className="btn !py-1.5" disabled={to >= total} onClick={() => update({ p: String(page + 1) }, false)}>
            Next →
          </button>
        </div>
      ) : null}

      {editing ? (
        <Editor
          req={editing}
          onDone={(r) => {
            setEditing(null)
            if (r) create.mutate(r, { onSuccess: (res) => navigate(`/archive/${res.id}`) })
          }}
        />
      ) : null}
      {create.error ? (
        <div className="mt-3">
          <ErrorNotice error={create.error} />
        </div>
      ) : null}
    </>
  )
}

export function ArchiveDocumentView() {
  const { id = '' } = useParams()
  const me = useOperative()
  const navigate = useNavigate()
  const { data: d, isLoading, error } = useArchiveDocument(id)
  const isArchon = me.tier === 'archon'
  const [editing, setEditing] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  const save = useAction((patch: Partial<ArchiveDocument>) => api.updateArchiveDocument(id, patch), [['archive']])
  const destroy = useAction(() => api.deleteArchiveDocument(id), [['archive']])

  if (isLoading) return <Loading />
  if (error) return <ErrorNotice error={error} />
  if (!d) return <Notice tone="alert">RECORD NOT FOUND, OR ABOVE YOUR CLEARANCE.</Notice>

  const editable = isArchon && d.collection === 'ARCHON'

  return (
    <div className="space-y-6 max-w-[900px]">
      <Link to="/archive" className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3 hover:text-ink-2">
        ← Archive
      </Link>
      <DocumentFrame
        controlNo={d.control_no}
        caveat={`${d.collection === 'PUBLIC_RECORD' ? 'PUBLIC RECORD' : 'RECORDS'} // ${d.min_tier.toUpperCase()}+`}
        title={d.title}
        meta={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12px]">
            <Stamp tone="steady">{DOC_TYPE_LABEL[d.doc_type]}</Stamp>
            <Stamp tone={tierTone(d.min_tier)}>{d.min_tier}+</Stamp>
            {d.region ? <span className="uppercase">{d.region}</span> : null}
            <span>Dated {zulu(d.created_at, false)}</span>
            <span className="text-ink-3">
              Rev {d.revision}
              {d.edited_by ? ` · ${d.edited_by}` : ''}
            </span>
            {d.about_designation ? <span>Concerns {d.about_designation}</span> : null}
          </div>
        }
        actions={
          editable ? (
            <>
              <button className="btn !py-1.5" onClick={() => setEditing(true)}>
                <PencilLine size={13} /> Edit
              </button>
              <button className="btn !py-1.5" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
                <History size={13} /> History
              </button>
              <button
                className="btn btn-danger !py-1.5"
                onClick={() => {
                  const typed = window.prompt(`Destroying ${d.control_no} cannot be undone. Type the control number to confirm.`)
                  if (typed?.trim().toUpperCase() === d.control_no) destroy.mutate(undefined, { onSuccess: () => navigate('/archive') })
                }}
              >
                <Trash2 size={13} /> Destroy
              </button>
            </>
          ) : null
        }
      >
        {save.error || destroy.error ? (
          <div className="mb-4">
            <ErrorNotice error={save.error ?? destroy.error} />
          </div>
        ) : null}
        <DocBody body={d.body} />
        {d.source ? (
          <p className="mt-6 pt-4 border-t border-rule text-[12.5px] text-ink-3">
            Source:{' '}
            <a href={d.source} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4 hover:text-ink-2 break-all">
              {d.source}
            </a>
          </p>
        ) : null}
      </DocumentFrame>

      {showHistory && editable ? (
        <RevisionHistory
          doc={d}
          onRestore={(r) =>
            save.mutate({ title: r.title, body: r.body, min_tier: r.min_tier, doc_type: r.doc_type, region: r.region }, { onSuccess: () => setShowHistory(false) })
          }
        />
      ) : null}

      {editing ? (
        <Editor
          req={{ path: `/archive/${d.control_no}`, title: d.title, tier: d.min_tier, docType: d.doc_type, region: d.region, body: d.body }}
          onDone={(r) => {
            setEditing(false)
            if (r) save.mutate({ title: r.title, body: r.body, min_tier: r.tier, doc_type: r.docType, region: r.region ?? null })
          }}
        />
      ) : null}
    </div>
  )
}

function RevisionHistory({ doc, onRestore }: { doc: ArchiveDocument; onRestore(r: Revision): void }) {
  const { data, isLoading, error } = useRevisions(doc.id, true)
  const [open, setOpen] = useState<number | null>(null)
  return (
    <section className="panel" aria-label="Revision history">
      <div className="px-5 py-3 border-b border-rule flex items-center justify-between">
        <span className="label">Revision history</span>
        <span className="font-mono text-[11px] text-ink-3">current: rev {doc.revision}</span>
      </div>
      {isLoading ? (
        <div className="px-5">
          <Loading />
        </div>
      ) : error ? (
        <ErrorNotice error={error} />
      ) : !data?.length ? (
        <div className="px-5 py-4 text-ink-3 text-[13px]">No earlier revisions. Edits are kept here from now on.</div>
      ) : (
        <ul>
          {data.map((r) => (
            <li key={r.revision} className="border-b border-rule last:border-0">
              <div className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                <span className="font-mono text-[12px] text-ink w-14">rev {r.revision}</span>
                <span className="text-[13px] text-ink-2 flex-1 min-w-[180px] truncate">{r.title}</span>
                <span className="font-mono text-[11px] text-ink-3">
                  {r.edited_by ?? '—'} · {zulu(r.written_at)}
                </span>
                <button className="btn !py-1 !px-2" onClick={() => setOpen(open === r.revision ? null : r.revision)}>
                  {open === r.revision ? 'Hide' : 'View'}
                </button>
                <button
                  className="btn !py-1 !px-2"
                  onClick={() => {
                    if (window.confirm(`Restore revision ${r.revision}? The current text is kept as revision ${doc.revision}.`)) onRestore(r)
                  }}
                >
                  Restore
                </button>
              </div>
              {open === r.revision ? (
                <div className="px-5 pb-5 pt-1 bg-panel-2/40 border-t border-rule">
                  <div className="font-mono text-[11px] text-ink-3 uppercase mb-2">
                    {DOC_TYPE_LABEL[r.doc_type]} · {r.min_tier}+ {r.region ? `· ${r.region}` : ''}
                  </div>
                  <DocBody body={r.body} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
