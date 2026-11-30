// In-memory stand-in for Supabase, used only by the dev server when no project
// is configured. Mirrors the RLS visibility rules so compartments look right.

import type {
  ArchiveDocument,
  AuditEntry,
  Directive,
  DirectiveRow,
  DocumentHeader,
  LiveEvent,
  Notification,
  Operative,
  Revision,
  Subject,
  Transmission,
} from '../lib/types'
import { TIER_RANK } from '../lib/types'
import { controlPrefix, plainRedacted, redact, stripRedactions } from '../lib/docs'
import type { AuthBackend, DataApi, Stage } from './api'
import { SEED_DIRECTIVES, SEED_DOCUMENTS, SEED_OPERATIVES, SEED_SUBJECTS, SEED_TRANSMISSIONS } from './seed'

import { DEMO_ACCESS_CODE, DEMO_CIPHER } from './demoConstants'
export { DEMO_ACCESS_CODE, DEMO_CIPHER }
/** Operatives that start without a cipher, to show enrollment. */
const UNENROLLED = new Set(['S-19'])

const DAY = 86_400_000
const now = Date.now()
const iso = (days: number) => new Date(now + days * DAY).toISOString()
const uid = () => crypto.randomUUID()
const wait = (ms = 180) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// store
// ---------------------------------------------------------------------------
const opId = (d: string) => `op-${d}`

const operatives: Operative[] = SEED_OPERATIVES.map((o) => ({
  id: opId(o.designation),
  designation: o.designation,
  callsign: o.callsign,
  tier: o.tier,
  status: o.status,
  handler_id: o.handler ? opId(o.handler) : null,
  recruited_from: o.recruited_from,
  enlisted_at: new Date(o.enlisted).toISOString(),
}))

const subjects: (Subject & { created_by: string | null })[] = SEED_SUBJECTS.map((s, i) => ({
  ...s,
  id: `sub-${s.codename}`,
  created_by: opId('A-07'),
  created_at: iso(-120 + i * 9),
}))

const directives: Directive[] = SEED_DIRECTIVES.map((d) => ({
  id: `dir-${d.control_no}`,
  control_no: d.control_no,
  subject_id: `sub-${d.subject}`,
  assigned_to: opId(d.assigned_to),
  issued_by: opId(d.issued_by),
  status: d.status,
  priority: d.priority,
  official_cause: d.official_cause ?? null,
  cause_detail: d.cause_detail ?? null,
  window_open: iso(d.window_open_days),
  window_close: iso(d.window_close_days),
  created_at: iso(d.created_days),
  updated_at: iso(Math.max(d.created_days, Math.min(0, d.window_close_days))),
}))

let transmissions: Transmission[] = SEED_TRANSMISSIONS.map((t) => ({
  id: uid(),
  sender_id: opId(t.from),
  recipient_id: opId(t.to),
  sender_designation: t.from,
  recipient_designation: t.to,
  subject: t.subject,
  body: t.body,
  burn_after_read: t.burn,
  read_at: null,
  created_at: new Date(now - t.hours_ago * 3_600_000).toISOString(),
}))

let archive: ArchiveDocument[] = SEED_DOCUMENTS.map((d) => ({
  id: `doc-${d.control_no}`,
  control_no: d.control_no,
  title: d.title,
  body: d.body,
  min_tier: d.min_tier,
  created_at: new Date(d.created).toISOString(),
  doc_type: d.doc_type,
  region: d.region,
  tags: [],
  collection: 'ARCHON',
  source: null,
  about_designation: null,
  edited_by: 'SYSTEM',
  revision: 1,
  updated_at: new Date(d.created).toISOString(),
}))
const revisions = new Map<string, Revision[]>()

/** Generated archive and the public-record sample load on first use (kept out of the main bundle). */
let bulk: Promise<void> | null = null
function ensureBulk(): Promise<void> {
  bulk ??= (async () => {
    const [{ generateArchive }, sample] = await Promise.all([import('./generator'), import('./publicSample.json')])
    const base = { tags: [] as string[], source: null, about_designation: null, edited_by: 'SYSTEM', revision: 1 }
    for (const d of generateArchive(4000, 1947))
      archive.push({ ...base, ...d, id: `gen-${d.control_no}`, collection: 'ARCHON', updated_at: d.created_at })
    for (const d of sample.default as { control_no: string; title: string; body: string; created_at: string; region: string; tags: string[]; source: string }[])
      archive.push({
        ...base,
        ...d,
        id: `pub-${d.control_no}`,
        created_at: new Date(d.created_at).toISOString(),
        updated_at: new Date(d.created_at).toISOString(),
        min_tier: 'sparrow',
        doc_type: 'PUBLIC_RECORD',
        collection: 'PUBLIC_RECORD',
      })
  })()
  return bulk
}

function controlNo(prefix: string, at: string) {
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => '0123456789ABCDEF'[b & 15]).join('')
  return `${prefix}-${new Date(at).getUTCFullYear()}-${suffix}`
}

function readable(m: Operative, d: ArchiveDocument) {
  return TIER_RANK[m.tier] >= TIER_RANK[d.min_tier]
}

function redacted(m: Operative, d: ArchiveDocument): ArchiveDocument {
  return clone({ ...d, body: redact(d.body, m.tier) })
}

const audit: AuditEntry[] = []
let auditSeq = 1
let serial = 100

// ---------------------------------------------------------------------------
// session (persisted per tab so reloads keep you signed in)
// ---------------------------------------------------------------------------
interface DemoSession {
  designation: string
  aal2: boolean
}
const KEY = 'archon.demo.session'
const ENROLLED_KEY = 'archon.demo.enrolled'

function readSession(): DemoSession | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as DemoSession) : null
  } catch {
    return null
  }
}
function writeSession(s: DemoSession | null) {
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s))
    else sessionStorage.removeItem(KEY)
  } catch {
    /* storage unavailable: session lives in memory only */
  }
}
let session: DemoSession | null = readSession()

function enrolled(designation: string): boolean {
  if (!UNENROLLED.has(designation)) return true
  try {
    return sessionStorage.getItem(`${ENROLLED_KEY}.${designation}`) === '1'
  } catch {
    return false
  }
}

function me(): Operative {
  const op = session && operatives.find((o) => o.designation === session!.designation)
  if (!op || !session?.aal2 || op.status === 'EXPUNGED') throw new Error('INSUFFICIENT CLEARANCE')
  return op
}

function log(action: string, entity: string, entity_id: string | null, detail: Record<string, unknown> | null = null) {
  const actor = session ? session.designation : 'SYSTEM'
  const entry = { id: auditSeq++, actor_designation: actor, action, entity, entity_id, detail, at: new Date().toISOString() }
  audit.unshift(entry)
  const viewer = session && operatives.find((o) => o.designation === session!.designation)
  if (viewer?.tier === 'archon') emit({ type: 'audit', entry })
}

// ---------------------------------------------------------------------------
// live events (stand-in for Supabase Realtime)
// ---------------------------------------------------------------------------
const liveListeners = new Set<(e: LiveEvent) => void>()
const notifications: (Notification & { recipient: string })[] = []
let notifySeq = 1
function emit(e: LiveEvent) {
  liveListeners.forEach((l) => l(e))
}
function notify(recipientId: string | null, kind: Notification['kind'], ref: string | null, summary: string) {
  if (!recipientId || (session && opId(session.designation) === recipientId)) return
  const n = { id: notifySeq++, kind, ref, summary: summary.slice(0, 200), created_at: new Date().toISOString(), recipient: recipientId }
  notifications.unshift(n)
  if (session && opId(session.designation) === recipientId) emit({ type: 'notification', notification: n })
}
/** Deliver to the signed-in operative (used by the simulated traffic below). */
function notifyMe(kind: Notification['kind'], ref: string | null, summary: string) {
  if (!session) return
  const n = { id: notifySeq++, kind, ref, summary, created_at: new Date().toISOString(), recipient: opId(session.designation) }
  notifications.unshift(n)
  emit({ type: 'notification', notification: n })
}

/** Demo only: a handler checks in a little after sign-in, so live alerts can be seen. */
let simulated = false
function simulateTraffic() {
  if (simulated) return
  simulated = true
  setTimeout(() => {
    const m = session && operatives.find((o) => o.designation === session!.designation)
    if (!m) return
    const from = operatives.find((o) => o.id === m.handler_id) ?? operatives.find((o) => o.tier === 'archon' && o.id !== m.id)
    if (!from) return
    const t: Transmission = {
      id: uid(),
      sender_id: from.id,
      recipient_id: m.id,
      sender_designation: from.designation,
      recipient_designation: m.designation,
      subject: 'Check-in',
      body: 'Relay KESTREL rotates at midnight Zulu. Confirm you have new pad sheets. Nothing else tonight.',
      burn_after_read: true,
      read_at: null,
      created_at: new Date().toISOString(),
    }
    transmissions.push(t)
    notifyMe('TRANSMISSION', t.id, `From ${from.designation}: ${t.subject}  [BURN]`)
  }, 40_000)
}

function stage(): Stage {
  if (!session) return 'signed_out'
  if (session.aal2) return 'granted'
  return enrolled(session.designation) ? 'needs_cipher' : 'needs_enroll'
}

const signedOutListeners = new Set<() => void>()

/** Deterministic QR-like pattern for the demo (not a scannable code). */
function fakeQr(seed: string): string {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const n = 25
  let rects = ''
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const finder = (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)
      let on: boolean
      if (finder) {
        const fx = x >= n - 7 ? x - (n - 7) : x
        const fy = y >= n - 7 ? y - (n - 7) : y
        on = fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4)
      } else {
        h = Math.imul(h ^ (x * 31 + y), 16777619)
        on = (h >>> 7) % 2 === 0
      }
      if (on) rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`
    }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><g fill="#000">${rects}</g></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export const demoAuth: AuthBackend = {
  async restore() {
    return stage()
  },
  async signIn(designation, code) {
    await wait(650)
    const op = operatives.find((o) => o.designation === designation)
    if (!op || op.status === 'EXPUNGED' || code !== DEMO_ACCESS_CODE) throw new Error('AUTHENTICATION FAILED')
    session = { designation, aal2: false }
    writeSession(session)
    return stage()
  },
  async startEnroll() {
    await wait()
    return { factorId: 'demo-factor', qr: fakeQr(session?.designation ?? 'x'), secret: 'JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP' }
  },
  async finishEnroll(_factorId, cipher) {
    await wait(400)
    if (cipher !== DEMO_CIPHER || !session) throw new Error('CIPHER REJECTED')
    try {
      sessionStorage.setItem(`${ENROLLED_KEY}.${session.designation}`, '1')
    } catch {
      /* ignore */
    }
    session = { ...session, aal2: true }
    writeSession(session)
  },
  async verifyCipher(cipher) {
    await wait(400)
    if (cipher !== DEMO_CIPHER || !session) throw new Error('CIPHER REJECTED')
    session = { ...session, aal2: true }
    writeSession(session)
  },
  async whoami() {
    try {
      const op = me()
      const handler = operatives.find((o) => o.id === op.handler_id)
      return { ...op, handler_designation: handler?.designation ?? null }
    } catch {
      return null
    }
  },
  async signOut() {
    session = null
    writeSession(null)
    signedOutListeners.forEach((cb) => cb())
  },
  async record(event, detail) {
    log(event, 'session', null, detail ?? null)
  },
  onSignedOut(cb) {
    signedOutListeners.add(cb)
    return () => signedOutListeners.delete(cb)
  },
}

// ---------------------------------------------------------------------------
// data (visibility mirrors the RLS policies)
// ---------------------------------------------------------------------------
function handles(handler: Operative, opIdValue: string | null) {
  return operatives.some((o) => o.id === opIdValue && o.handler_id === handler.id)
}

function visibleDirectives(m: Operative): Directive[] {
  return directives.filter((d) => m.tier === 'archon' || d.assigned_to === m.id || (m.tier === 'handler' && handles(m, d.assigned_to)))
}

function visibleOperativeIds(m: Operative): Set<string> {
  if (m.tier === 'archon') return new Set(operatives.map((o) => o.id))
  if (m.tier === 'handler') return new Set(operatives.filter((o) => o.id === m.id || o.handler_id === m.id).map((o) => o.id))
  return new Set([m.id])
}

function decorate(m: Operative, rows: Directive[]): DirectiveRow[] {
  const visible = visibleOperativeIds(m)
  const name = (id: string | null) => (id && visible.has(id) ? operatives.find((o) => o.id === id)?.designation ?? null : null)
  return rows
    .map((r) => ({
      ...r,
      subject_codename: subjects.find((s) => s.id === r.subject_id)?.codename ?? null,
      assignee_designation: name(r.assigned_to),
      issuer_designation: name(r.issued_by),
    }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

const clone = <T,>(v: T): T => structuredClone(v)

export const demoApi: DataApi = {
  async registry() {
    await wait()
    const m = me()
    if (m.tier === 'sparrow') throw new Error('INSUFFICIENT CLEARANCE')
    const ids = visibleOperativeIds(m)
    return operatives
      .filter((o) => ids.has(o.id))
      .map((o) => {
        const struck = o.status === 'EXPUNGED' && m.tier !== 'archon'
        return {
          ...o,
          callsign: struck ? null : o.callsign,
          recruited_from: struck ? null : o.recruited_from,
          enlisted_at: struck ? null : o.enlisted_at,
          handler_designation: operatives.find((h) => h.id === o.handler_id)?.designation ?? null,
        }
      })
      .sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.designation.localeCompare(b.designation))
  },

  async listDirectives(m) {
    await wait()
    return clone(decorate(me(), visibleDirectives(m)))
  },

  async getDirective(m, id) {
    await wait()
    const d = visibleDirectives(m).find((x) => x.id === id)
    return d ? clone(decorate(m, [d])[0]) : null
  },

  async setDirectiveStatus(id, status, cause) {
    await wait(300)
    const m = me()
    const d = visibleDirectives(m).find((x) => x.id === id)
    if (!d) throw new Error('NOT FOUND')
    const ok =
      m.tier === 'archon' ||
      (m.tier === 'sparrow' &&
        d.assigned_to === m.id &&
        ((d.status === 'ISSUED' && status === 'ACKNOWLEDGED') ||
          (d.status === 'ACKNOWLEDGED' && status === 'IN_PROGRESS') ||
          (d.status === 'IN_PROGRESS' && status === 'CONCLUDED'))) ||
      (m.tier === 'handler' && status === 'ABORTED' && d.status !== 'CONCLUDED' && d.status !== 'ABORTED')
    if (!ok) throw new Error(`TRANSITION ${d.status} -> ${status} NOT PERMITTED`)
    if (status === 'CONCLUDED' && !cause?.official_cause) throw new Error('OFFICIAL CAUSE REQUIRED')
    d.status = status
    if (cause) {
      d.official_cause = cause.official_cause
      d.cause_detail = cause.cause_detail
    }
    const old = d.status
    d.updated_at = new Date().toISOString()
    log('UPDATE', 'directives', d.id, { status })
    const handler = operatives.find((o) => o.id === d.assigned_to)?.handler_id ?? null
    for (const who of new Set([d.assigned_to, handler, d.issued_by])) notify(who, 'DIRECTIVE_STATUS', d.id, `Directive ${d.control_no}: ${old} → ${status}`)
  },

  async issueDirective(input) {
    await wait(300)
    const m = me()
    if (m.tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    const d: Directive = {
      id: uid(),
      control_no: `SPR-DIR-${new Date().getUTCFullYear()}-${String(serial++).padStart(4, '0')}`,
      subject_id: input.subject_id,
      assigned_to: input.assigned_to,
      issued_by: m.id,
      status: 'ISSUED',
      priority: input.priority,
      official_cause: null,
      cause_detail: null,
      window_open: input.window_open,
      window_close: input.window_close,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    directives.push(d)
    log('INSERT', 'directives', d.id)
    const handler = operatives.find((o) => o.id === d.assigned_to)?.handler_id ?? null
    for (const who of new Set([d.assigned_to, handler])) notify(who, 'DIRECTIVE', d.id, `Directive ${d.control_no} issued · ${d.priority}`)
    return d.id
  },

  async listSubjects() {
    await wait()
    const m = me()
    const ids = new Set(visibleDirectives(m).map((d) => d.subject_id))
    return clone(subjects.filter((s) => m.tier === 'archon' || ids.has(s.id)).sort((a, b) => a.codename.localeCompare(b.codename)))
  },

  async getSubject(m, id) {
    await wait()
    const vis = visibleDirectives(m)
    const s = subjects.find((x) => x.id === id && (m.tier === 'archon' || vis.some((d) => d.subject_id === x.id)))
    if (!s) return null
    return clone({ subject: s, directives: decorate(m, vis.filter((d) => d.subject_id === id)) })
  },

  async createSubject(input) {
    await wait(300)
    const m = me()
    if (m.tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    if (subjects.some((s) => s.codename === input.codename)) throw new Error('CODENAME ALREADY IN USE')
    const s = { ...input, id: uid(), created_by: m.id, created_at: new Date().toISOString() }
    subjects.push(s)
    log('INSERT', 'subjects', s.id)
    return s.id
  },

  async listTransmissions() {
    await wait()
    const m = me()
    return clone(
      transmissions
        .filter((t) => t.recipient_id === m.id || t.sender_id === m.id)
        .map(({ body: _body, ...h }) => h)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    )
  },

  async readTransmission(id) {
    await wait(350)
    const m = me()
    const t = transmissions.find((x) => x.id === id && x.recipient_id === m.id)
    if (!t) throw new Error('TRANSMISSION NOT FOUND OR ALREADY DESTROYED')
    if (t.burn_after_read) {
      transmissions = transmissions.filter((x) => x.id !== id)
      log('DELETE', 'transmissions', id, { burn: true })
    } else if (!t.read_at) {
      t.read_at = new Date().toISOString()
    }
    return clone({ ...t, read_at: t.read_at ?? new Date().toISOString() })
  },

  async deleteTransmission(id) {
    await wait()
    const m = me()
    transmissions = transmissions.filter((x) => !(x.id === id && x.recipient_id === m.id))
  },

  async contacts() {
    await wait()
    const m = me()
    return operatives
      .filter(
        (o) =>
          o.status !== 'EXPUNGED' &&
          o.id !== m.id &&
          (m.tier === 'archon' ||
            o.tier === 'archon' ||
            (m.tier === 'sparrow' && o.id === m.handler_id) ||
            (m.tier === 'handler' && (o.tier === 'handler' || o.handler_id === m.id))),
      )
      .sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.designation.localeCompare(b.designation))
      .map((o) => ({ designation: o.designation, tier: o.tier }))
  },

  async sendTransmission(to, subject, body, burn) {
    await wait(300)
    const m = me()
    const contacts = await demoApi.contacts()
    const them = operatives.find((o) => o.designation === to)
    if (!them || !contacts.some((c) => c.designation === to)) throw new Error('RECIPIENT OUTSIDE YOUR COMPARTMENT')
    const t: Transmission = {
      id: uid(),
      sender_id: m.id,
      recipient_id: them.id,
      sender_designation: m.designation,
      recipient_designation: them.designation,
      subject,
      body,
      burn_after_read: burn,
      read_at: null,
      created_at: new Date().toISOString(),
    }
    transmissions.push(t)
    log('INSERT', 'transmissions', t.id, { to, burn })
  },

  async searchDocuments(q) {
    await wait()
    await ensureBulk()
    const m = me()
    const terms = (q.query ?? '').toLowerCase().split(/\s+/).filter((t) => t && !/^(and|or|the|a|of)$/.test(t)).map((t) => t.replace(/^-|"/g, ''))
    const collection = q.collection === undefined ? 'ARCHON' : q.collection
    const matches = archive.filter((d) => {
      if (!readable(m, d)) return false
      if (collection && d.collection !== collection) return false
      if (q.types?.length && !q.types.includes(d.doc_type)) return false
      if (q.tier && d.min_tier !== q.tier) return false
      const year = new Date(d.created_at).getUTCFullYear()
      if (q.yearFrom && year < q.yearFrom) return false
      if (q.yearTo && year > q.yearTo) return false
      if (q.region && d.region !== q.region.toUpperCase()) return false
      const hay = `${d.control_no} ${d.title} ${stripRedactions(d.body)}`.toLowerCase()
      return terms.every((t) => hay.includes(t))
    })
    matches.sort((a, b) => b.created_at.localeCompare(a.created_at))
    const offset = q.offset ?? 0
    const rows: DocumentHeader[] = matches.slice(offset, offset + (q.limit ?? 50)).map((d) => {
      let text = plainRedacted(redact(d.body, m.tier)).replace(/\s+/g, ' ')
      let snippet = text.slice(0, 220)
      if (terms.length) {
        const i = text.toLowerCase().indexOf(terms[0])
        if (i >= 0) {
          text = text.slice(Math.max(0, i - 80), i + 140)
          snippet = text.replace(new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi'), '«$1»')
        }
      }
      return {
        id: d.id,
        control_no: d.control_no,
        title: d.title,
        doc_type: d.doc_type,
        region: d.region,
        min_tier: d.min_tier,
        created_at: d.created_at,
        collection: d.collection,
        revision: d.revision,
        snippet,
      }
    })
    return { rows, total: matches.length }
  },

  async getArchiveDocument(id) {
    await wait()
    await ensureBulk()
    const m = me()
    const d = archive.find((x) => x.id === id && readable(m, x))
    return d ? redacted(m, d) : null
  },

  async getDocumentByControl(controlNo) {
    await wait()
    await ensureBulk()
    const m = me()
    const d = archive.find((x) => x.control_no === controlNo.toUpperCase() && readable(m, x))
    return d ? redacted(m, d) : null
  },

  async createArchiveDocument(input) {
    await wait(300)
    const m = me()
    if (m.tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    const at = input.created_at ?? new Date().toISOString()
    const d: ArchiveDocument = {
      ...input,
      id: uid(),
      control_no: controlNo(controlPrefix(input.doc_type), at),
      created_at: at,
      tags: [],
      collection: 'ARCHON',
      source: null,
      about_designation: null,
      edited_by: m.designation,
      revision: 1,
      updated_at: new Date().toISOString(),
    }
    archive.push(d)
    log('INSERT', 'archive_documents', d.id)
    return { id: d.id, control_no: d.control_no }
  },

  async updateArchiveDocument(id, patch) {
    await wait(300)
    const m = me()
    if (m.tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    const d = archive.find((x) => x.id === id)
    if (!d) throw new Error('NOT FOUND')
    const list = revisions.get(id) ?? []
    list.unshift({
      revision: d.revision,
      title: d.title,
      body: d.body,
      min_tier: d.min_tier,
      doc_type: d.doc_type,
      region: d.region,
      edited_by: d.edited_by,
      written_at: d.updated_at,
      superseded_at: new Date().toISOString(),
    })
    revisions.set(id, list)
    Object.assign(d, patch, { revision: d.revision + 1, edited_by: m.designation, updated_at: new Date().toISOString() })
    log('UPDATE', 'archive_documents', d.id)
  },

  async deleteArchiveDocument(id) {
    await wait(300)
    if (me().tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    if (!archive.some((x) => x.id === id)) throw new Error('NOT FOUND')
    archive = archive.filter((x) => x.id !== id)
    revisions.delete(id)
    log('DELETE', 'archive_documents', id)
  },

  async listRevisions(id) {
    await wait()
    if (me().tier !== 'archon') return []
    return clone(revisions.get(id) ?? [])
  },

  async listNotifications() {
    await wait()
    const m = me()
    return clone(notifications.filter((n) => n.recipient === m.id).map(({ recipient: _r, ...n }) => n))
  },

  async clearNotifications() {
    await wait()
    const m = me()
    for (let i = notifications.length - 1; i >= 0; i--) if (notifications[i].recipient === m.id) notifications.splice(i, 1)
  },

  watch(_me, onEvent) {
    liveListeners.add(onEvent)
    simulateTraffic()
    return () => liveListeners.delete(onEvent)
  },

  async issueOrder(input) {
    await wait(400)
    const m = me()
    if (m.tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    if (!input.title.trim() || !input.body.trim()) throw new Error('AN ORDER NEEDS A TITLE AND A BODY')
    const target = input.target ? operatives.find((o) => o.designation === input.target!.toUpperCase()) : undefined
    if (input.target && !target) throw new Error(`NO SUCH OPERATIVE: ${input.target}`)
    if (target?.status === 'EXPUNGED') throw new Error(`${target.designation} DOES NOT EXIST`)
    if (!target && input.kind !== 'CABLE') throw new Error('THIS ORDER NEEDS A TARGET DESIGNATION')
    const tx = (to: Operative, subject: string, body: string) =>
      transmissions.push({
        id: uid(),
        sender_id: m.id,
        recipient_id: to.id,
        sender_designation: m.designation,
        recipient_designation: to.designation,
        subject,
        body,
        burn_after_read: false,
        read_at: null,
        created_at: new Date().toISOString(),
      })
    if (input.kind === 'BURN_NOTICE') {
      if (target!.tier === 'archon') throw new Error('ARCHONS ARE NOT BURNED BY NOTICE')
      target!.status = 'COMPROMISED'
      log('UPDATE', 'operatives', target!.id, { status: 'COMPROMISED' })
    } else if (input.kind === 'REASSIGNMENT') {
      if (target!.tier !== 'sparrow') throw new Error('ONLY SPARROWS ARE REASSIGNED')
      const nh = operatives.find((o) => o.designation === (input.new_handler ?? '').toUpperCase())
      if (!nh || nh.tier !== 'handler' || nh.status !== 'ACTIVE') throw new Error('NEW HANDLER MUST BE AN ACTIVE HANDLER')
      target!.handler_id = nh.id
      tx(target!, 'Reassignment', `You now report to ${nh.designation}. ${input.body}`)
      tx(nh, `Reassignment: ${target!.designation}`, `${target!.designation} now reports to you. ${input.body}`)
    } else if (input.kind === 'COMMENDATION') {
      tx(target!, `Commendation: ${input.title}`, input.body)
    } else if (target) {
      tx(target, input.title, input.body)
    }
    const at = new Date().toISOString()
    const d: ArchiveDocument = {
      id: uid(),
      control_no: controlNo(controlPrefix(input.kind), at),
      title: input.title,
      body: input.body,
      min_tier: input.min_tier,
      created_at: at,
      doc_type: input.kind,
      region: 'GLOBAL',
      tags: [],
      collection: 'ARCHON',
      source: null,
      about_designation: target?.designation ?? null,
      edited_by: m.designation,
      revision: 1,
      updated_at: at,
    }
    archive.push(d)
    log('INSERT', 'archive_documents', d.id, { order: input.kind })
    return { id: d.id, control_no: d.control_no }
  },

  async listAudit() {
    await wait()
    if (me().tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    return clone(audit)
  },

  async provisionOperative(input) {
    await wait(500)
    const m = me()
    if (m.tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    const prefix = { archon: 'A', handler: 'H', sparrow: 'S' }[input.tier]
    if (!new RegExp(`^${prefix}-\\d{2,3}$`).test(input.designation)) throw new Error(`DESIGNATION MUST BE ${prefix}-NN`)
    if (operatives.some((o) => o.designation === input.designation)) throw new Error('DESIGNATION ALREADY ISSUED')
    const op: Operative = {
      id: opId(input.designation),
      designation: input.designation,
      callsign: input.tier === 'sparrow' ? null : input.callsign,
      tier: input.tier,
      status: 'ACTIVE',
      handler_id: input.tier === 'sparrow' ? input.handler_id : null,
      recruited_from: input.recruited_from,
      enlisted_at: new Date().toISOString(),
    }
    operatives.push(op)
    log('PROVISION', 'operatives', op.id, { designation: op.designation, tier: op.tier })
    return { designation: op.designation, access_code: DEMO_ACCESS_CODE }
  },

  async revokeOperative(id, action) {
    await wait(400)
    const m = me()
    if (m.tier !== 'archon') throw new Error('INSUFFICIENT CLEARANCE')
    const op = operatives.find((o) => o.id === id)
    if (!op) throw new Error('NO SUCH OPERATIVE')
    if (op.id === m.id) throw new Error('CANNOT ACT ON OWN DESIGNATION')
    if (action === 'expunge') op.status = 'EXPUNGED'
    if (action === 'reinstate') op.status = 'DORMANT'
    log(action.toUpperCase().replace('-', '_'), 'operatives', op.id, { designation: op.designation })
    return action === 'reset-code' ? { access_code: DEMO_ACCESS_CODE } : {}
  },
}
