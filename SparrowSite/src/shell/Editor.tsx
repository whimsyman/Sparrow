import { useEffect, useRef, useState } from 'react'
import type { Tier } from '../lib/types'
import { DOC_TYPE_LABEL, REGIONS, WRITABLE_TYPES, type DocType } from '../lib/docs'
import type { EditRequest, EditResult } from './session'

const TIERS: Tier[] = ['sparrow', 'handler', 'archon']

/** Full-screen document editor (nano-style). Ctrl+S saves, Esc cancels. */
export function Editor({ req, onDone }: { req: EditRequest; onDone(r: EditResult | null): void }) {
  const [title, setTitle] = useState(req.title ?? '')
  const [tier, setTier] = useState<Tier>(req.tier ?? 'sparrow')
  const [body, setBody] = useState(req.body)
  const [docType, setDocType] = useState<DocType | undefined>(req.docType)
  const [region, setRegion] = useState<string | null>(req.region ?? null)
  const area = useRef<HTMLTextAreaElement>(null)
  const isDoc = req.title !== undefined
  const dirty =
    body !== req.body || title !== (req.title ?? '') || tier !== (req.tier ?? 'sparrow') || docType !== req.docType || region !== (req.region ?? null)
  const typeOptions = docType && !WRITABLE_TYPES.includes(docType) ? [docType, ...WRITABLE_TYPES] : WRITABLE_TYPES

  useEffect(() => {
    area.current?.focus()
  }, [])

  const save = () => {
    if (req.readOnly) return onDone(null)
    onDone({ body, ...(isDoc ? { title, tier, docType, region } : {}) })
  }
  const cancel = () => {
    if (dirty && !req.readOnly && !window.confirm('Discard unsaved changes?')) return
    onDone(null)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      save()
    } else if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x')) {
      e.preventDefault()
      cancel()
    }
  }

  const lines = body.split('\n').length
  const words = body.split(/\s+/).filter(Boolean).length

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-stretch justify-center p-0 sm:p-6" onKeyDown={onKey} role="dialog" aria-label={`Editing ${req.path}`}>
      <div className="term-surface flex flex-col w-full max-w-[1100px] border border-rule-strong">
        <div className="flex items-center gap-3 px-3 py-1.5 bg-phos text-term font-mono text-[12px] tracking-[0.08em]">
          <span className="font-medium">ARCHON EDIT 2.4</span>
          <span className="truncate">{req.path}</span>
          <span className="ml-auto">{req.readOnly ? 'READ-ONLY' : dirty ? 'MODIFIED' : ''}</span>
        </div>

        {isDoc ? (
          <div className="flex flex-wrap gap-3 items-center px-3 py-2 border-b border-rule bg-term">
            <label className="flex items-center gap-2 flex-1 min-w-[220px]">
              <span className="label !text-phos-dim">Title</span>
              <input
                className="term-input flex-1 border-b border-rule focus:border-phos-dim py-1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                readOnly={req.readOnly}
                spellCheck={false}
              />
            </label>
            {docType ? (
              <label className="flex items-center gap-2">
                <span className="label !text-phos-dim">Type</span>
                <select
                  className="bg-term border border-rule text-phos font-mono text-[12px] uppercase px-2 py-1"
                  value={docType}
                  disabled={req.readOnly}
                  onChange={(e) => setDocType(e.target.value as DocType)}
                >
                  {typeOptions.map((t) => (
                    <option key={t} value={t}>
                      {DOC_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {docType ? (
              <label className="flex items-center gap-2">
                <span className="label !text-phos-dim">Region</span>
                <select
                  className="bg-term border border-rule text-phos font-mono text-[12px] uppercase px-2 py-1"
                  value={region ?? ''}
                  disabled={req.readOnly}
                  onChange={(e) => setRegion(e.target.value || null)}
                >
                  <option value="">—</option>
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="flex items-center gap-2">
              <span className="label !text-phos-dim">Readable by</span>
              <select
                className="bg-term border border-rule text-phos font-mono text-[12px] uppercase px-2 py-1"
                value={tier}
                disabled={req.readOnly}
                onChange={(e) => setTier(e.target.value as Tier)}
              >
                {TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}+
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}

        <textarea
          ref={area}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          readOnly={req.readOnly}
          spellCheck={false}
          className="term-input flex-1 min-h-[50vh] resize-none p-3 leading-[1.55] bg-term"
          aria-label="Document text"
        />

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-1.5 border-t border-rule bg-term font-mono text-[11.5px] text-phos-dim">
          {req.readOnly ? null : (
            <button type="button" onClick={save} className="hover:text-phos">
              <span className="bg-phos-dim text-term px-1">^S</span> Save
            </button>
          )}
          <button type="button" onClick={cancel} className="hover:text-phos">
            <span className="bg-phos-dim text-term px-1">Esc</span> {req.readOnly ? 'Close' : 'Cancel'}
          </button>
          {isDoc && !req.readOnly ? (
            <span className="hidden md:inline">
              Redact: <span className="text-phos">[[R|archon only]]</span> · <span className="text-phos">[[R:handler|handlers+]]</span>
            </span>
          ) : null}
          <span className="ml-auto">
            {lines} lines · {words} words · markdown
          </span>
        </div>
      </div>
    </div>
  )
}
