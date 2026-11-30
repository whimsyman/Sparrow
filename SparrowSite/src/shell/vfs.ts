// Virtual file system over the SPARROW data API. Every read goes through the
// same DataApi (and therefore the same row-level security) as the pages.
//
//   /archive/<type>/<CONTROL-NO> archive documents, one folder per document type
//   /reading-room/<CONTROL-NO>   public records
//   /directives/<CONTROL-NO>     directives in your compartment
//   /subjects/<CODENAME>         subject dossiers
//   /comms/inbox/<TX-ID>         transmissions to you (reading one may burn it)
//   /comms/sent/<TX-ID>          transmissions you sent (headers only)
//   /personnel/<DESIGNATION>     roster (handler+)
//   /audit/log                   audit record (archon)
//   /home/<YOU>/                 scratch files, kept in this browser only
//   /sys/                        system files

import type { ShellHost } from './session'
import { ShellError } from './errors'
import type { ArchiveDocument, AuditEntry, DirectiveRow, DocumentHeader, Operative, Subject, Tier, TransmissionHeader } from '../lib/types'
import { DOC_TYPES, DOC_TYPE_LABEL, terminalRedacted, type DocType } from '../lib/docs'
import { TIER_RANK } from '../lib/types'
import { CAUSE_LABEL, zulu } from '../lib/format'
import { box, wrap } from './text'
import { SYS_FILES } from './sysfiles'

export interface Entry {
  name: string
  path: string
  kind: 'dir' | 'file'
  size?: number
  date?: string | null
  /** Short status shown by `ls -l`. */
  note?: string
  /** Minimum tier to enter or read. */
  tier?: Tier
  burn?: boolean
  unread?: boolean
}

const ROOT: { name: string; tier: Tier; note: string }[] = [
  { name: 'archive', tier: 'sparrow', note: 'records, by type' },
  { name: 'reading-room', tier: 'sparrow', note: 'public records' },
  { name: 'directives', tier: 'sparrow', note: 'operations' },
  { name: 'subjects', tier: 'sparrow', note: 'dossiers' },
  { name: 'comms', tier: 'sparrow', note: 'transmissions' },
  { name: 'personnel', tier: 'handler', note: 'roster' },
  { name: 'audit', tier: 'archon', note: 'audit record' },
  { name: 'home', tier: 'sparrow', note: 'local scratch' },
  { name: 'sys', tier: 'sparrow', note: 'system' },
]

export const txName = (id: string) => `TX-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`

export class Vfs {
  private host: ShellHost
  constructor(host: ShellHost) {
    this.host = host
  }

  private get me(): Operative {
    return this.host.me
  }

  // --- cached data (shares React Query's cache with the pages) -------------
  private q<T>(key: string[], fn: () => Promise<T>): Promise<T> {
    return this.host.qc.fetchQuery({ queryKey: key, queryFn: fn, staleTime: 10_000 })
  }
  /** Up to 500 headers of one type, newest first. */
  docsOfType = (t: DocType) =>
    this.q(['archive', 'dir', t], () => this.host.api.searchDocuments({ types: [t], limit: 200 }).then(async (first) => {
      const rows = [...first.rows]
      for (let off = 200; off < Math.min(first.total, 500); off += 200)
        rows.push(...(await this.host.api.searchDocuments({ types: [t], limit: 200, offset: off })).rows)
      return { rows, total: first.total }
    }))
  publicDocs = () => this.q(['archive', 'dir', 'PUBLIC'], () => this.host.api.searchDocuments({ collection: 'PUBLIC_RECORD', limit: 200 }))
  doc = (controlNo: string) => this.q(['archive', 'doc', controlNo.toUpperCase()], () => this.host.api.getDocumentByControl(controlNo))
  directives = () => this.q(['directives'], () => this.host.api.listDirectives(this.me))
  subjects = () => this.q(['subjects'], () => this.host.api.listSubjects())
  transmissions = () => this.q(['transmissions'], () => this.host.api.listTransmissions())
  registry = () => this.q(['registry'], () => this.host.api.registry(this.me))
  audit = () => this.q(['audit'], () => this.host.api.listAudit())
  contacts = () => this.q(['contacts'], () => this.host.api.contacts())

  invalidate(...keys: string[]) {
    for (const k of keys) void this.host.qc.invalidateQueries({ queryKey: [k] })
  }

  // --- paths ----------------------------------------------------------------
  resolve(cwd: string, p: string): string {
    const parts = (p.startsWith('/') ? p : `${cwd}/${p}`).split('/')
    const out: string[] = []
    for (const part of parts) {
      if (!part || part === '.') continue
      if (part === '..') out.pop()
      else out.push(part)
    }
    return '/' + out.join('/')
  }

  private split(path: string): string[] {
    return path.split('/').filter(Boolean)
  }

  private cleared(tier: Tier) {
    return TIER_RANK[this.me.tier] >= TIER_RANK[tier]
  }

  private deny(path: string): never {
    throw new ShellError(`${path}: Permission denied (clearance)`)
  }

  /** Entry for a path, with its canonical spelling. Null if it does not exist. */
  async stat(path: string): Promise<Entry | null> {
    const parts = this.split(path)
    if (!parts.length) return { name: '/', path: '/', kind: 'dir' }
    const parent = '/' + parts.slice(0, -1).join('/')
    let siblings: Entry[]
    try {
      siblings = await this.list(parent)
    } catch (e) {
      if (e instanceof ShellError && /Permission denied/.test(e.message)) throw e
      return null
    }
    const name = parts[parts.length - 1].toLowerCase()
    const hit = siblings.find((s) => s.name.toLowerCase() === name)
    if (hit) return hit
    // /archive/<CONTROL-NO> and /archive/<type>/<CONTROL-NO> resolve even past the listing cap.
    const top = parts[0].toLowerCase()
    if ((top === 'archive' && parts.length <= 3) || (top === 'reading-room' && parts.length === 2)) {
      const d = await this.doc(parts[parts.length - 1])
      if (d) return docEntry((n, extra) => ({ name: n, path: this.docPath(d), kind: 'file', ...extra }), d)
    }
    return null
  }

  /** Resolve a path, falling back to a bare control number (cat CBL-1962-4A7K1 from anywhere). */
  async find(cwd: string, arg: string): Promise<Entry | null> {
    const e = await this.stat(this.resolve(cwd, arg))
    if (e || arg.includes('/') || !/^[A-Z]{2,3}-[\w-]+$/i.test(arg)) return e
    return this.stat(`/archive/${arg}`)
  }

  docPath(d: Pick<ArchiveDocument, 'collection' | 'doc_type' | 'control_no'>) {
    if (d.collection === 'PUBLIC_RECORD') return `/reading-room/${d.control_no}`
    return `/archive/${DOC_TYPES.find((t) => t.type === d.doc_type)?.dir ?? 'memos'}/${d.control_no}`
  }

  async list(path: string): Promise<Entry[]> {
    const p = this.split(path).map((s) => s.toLowerCase())
    const at = (name: string, extra: Partial<Entry> = {}): Entry => ({
      name,
      path: '/' + [...this.split(path), name].join('/'),
      kind: 'file',
      ...extra,
    })

    if (p.length === 0) return ROOT.map((r) => at(r.name, { kind: 'dir', tier: r.tier, note: r.note }))
    const top = ROOT.find((r) => r.name === p[0])
    if (!top) throw new ShellError(`${path}: No such file or directory`)
    if (!this.cleared(top.tier)) this.deny(path)

    switch (p[0]) {
      case 'archive': {
        if (p.length === 1)
          return DOC_TYPES.filter((d) => d.type !== 'PUBLIC_RECORD').map((d) => at(d.dir, { kind: 'dir', note: d.label }))
        const dt = DOC_TYPES.find((d) => d.dir === p[1])
        if (!dt || p.length > 2) break
        return (await this.docsOfType(dt.type)).rows.map((d) => docEntry(at, d))
      }
      case 'reading-room':
        if (p.length > 1) break
        return (await this.publicDocs()).rows.map((d) => docEntry(at, d))
      case 'directives':
        if (p.length > 1) break
        return (await this.directives()).map((d) =>
          at(d.control_no, { date: d.created_at, note: `${d.status.padEnd(12)} ${d.priority.padEnd(9)} ${d.subject_codename ?? '[REDACTED]'}` }),
        )
      case 'subjects':
        if (p.length > 1) break
        return (await this.subjects()).map((s) => at(s.codename, { date: s.created_at, note: s.occupation ?? '' }))
      case 'comms': {
        if (p.length === 1)
          return [at('inbox', { kind: 'dir', note: 'received' }), at('sent', { kind: 'dir', note: 'sent (headers only)' })]
        if (p.length > 2 || (p[1] !== 'inbox' && p[1] !== 'sent')) break
        const all = await this.transmissions()
        const mine = all.filter((t) =>
          p[1] === 'inbox' ? t.recipient_designation === this.me.designation : t.sender_designation === this.me.designation,
        )
        return mine.map((t) =>
          at(txName(t.id), {
            date: t.created_at,
            burn: t.burn_after_read,
            unread: p[1] === 'inbox' && !t.read_at,
            note: `${p[1] === 'inbox' ? 'FROM ' + t.sender_designation : 'TO ' + t.recipient_designation}  ${t.subject}`,
          }),
        )
      }
      case 'personnel':
        if (p.length > 1) break
        return (await this.registry()).map((o) => at(o.designation, { date: o.enlisted_at, note: `${o.tier.toUpperCase().padEnd(8)} ${o.status}` }))
      case 'audit':
        if (p.length > 1) break
        return [at('log', { note: 'audit record (latest 250)' })]
      case 'home': {
        if (p.length === 1) return [at(this.me.designation, { kind: 'dir', note: 'your scratch space' })]
        if (p[1] !== this.me.designation.toLowerCase()) this.deny(path)
        if (p.length > 2) break
        const files = readHome(this.me.designation)
        return Object.entries(files).map(([name, f]) => at(name, { size: f.body.length, date: f.at, note: 'local' }))
      }
      case 'sys':
        if (p.length > 1) break
        return Object.entries(SYS_FILES).map(([name, body]) => at(name, { size: body.length }))
    }
    if (await this.isFile(path)) throw new ShellError(`${path}: Not a directory`)
    throw new ShellError(`${path}: No such file or directory`)
  }

  private async isFile(path: string) {
    try {
      const e = await this.stat(path)
      return e?.kind === 'file'
    } catch {
      return false
    }
  }

  /** Read a file. Reading an inbox transmission marks it read, and destroys it if burn-after-read. */
  async read(path: string): Promise<string> {
    const e = await this.stat(path)
    if (!e) throw new ShellError(`${path}: No such file or directory`)
    if (e.kind === 'dir') throw new ShellError(`${path}: Is a directory`)
    const p = this.split(e.path).map((s) => s.toLowerCase())
    switch (p[0]) {
      case 'archive':
      case 'reading-room': {
        const d = await this.doc(e.name)
        if (!d) break
        return formatDocument(d).join('\n')
      }
      case 'directives': {
        const d = (await this.directives()).find((x) => x.control_no === e.name)
        if (!d) break
        return formatDirective(d).join('\n')
      }
      case 'subjects': {
        const s = (await this.subjects()).find((x) => x.codename === e.name)
        if (!s) break
        const dirs = (await this.directives()).filter((d) => d.subject_id === s.id)
        return formatSubject(s, dirs).join('\n')
      }
      case 'comms': {
        const t = (await this.transmissions()).find((x) => txName(x.id) === e.name)
        if (!t) break
        if (p[1] === 'sent') return formatTxHeader(t, '[BODY NOT RETAINED AT SENDER]').join('\n')
        const full = await this.host.api.readTransmission(t.id)
        this.invalidate('transmissions')
        return formatTxHeader(full, full.body, full.burn_after_read ? 'THIS TRANSMISSION HAS BEEN DESTROYED.' : null).join('\n')
      }
      case 'personnel': {
        const o = (await this.registry()).find((x) => x.designation === e.name)
        if (!o) break
        return formatOperative(o).join('\n')
      }
      case 'audit':
        return formatAudit(await this.audit()).join('\n')
      case 'home':
        return readHome(this.me.designation)[e.name]?.body ?? ''
      case 'sys':
        return SYS_FILES[e.name]
    }
    throw new ShellError(`${path}: No such file or directory`)
  }

  homeDir() {
    return `/home/${this.me.designation}`
  }

  isHome(path: string) {
    return path.toLowerCase().startsWith(this.homeDir().toLowerCase() + '/')
  }

  async writeHome(path: string, body: string, append = false) {
    if (!this.isHome(path)) throw new ShellError(`${path}: Read-only file system (write to ~/ instead)`)
    const name = path.slice(this.homeDir().length + 1)
    if (!name || name.includes('/')) throw new ShellError(`${path}: Invalid file name`)
    const files = readHome(this.me.designation)
    const prev = append ? (files[name]?.body ?? '') : ''
    files[name] = { body: prev ? `${prev}\n${body}` : body, at: new Date().toISOString() }
    writeHomeFiles(this.me.designation, files)
  }

  removeHome(path: string) {
    const files = readHome(this.me.designation)
    const name = Object.keys(files).find((n) => n.toLowerCase() === path.slice(this.homeDir().length + 1).toLowerCase())
    if (!name) throw new ShellError(`${path}: No such file`)
    delete files[name]
    writeHomeFiles(this.me.designation, files)
  }

  async completePath(cwd: string, partial: string): Promise<string[]> {
    const slash = partial.lastIndexOf('/')
    const dirPart = slash >= 0 ? partial.slice(0, slash + 1) : ''
    const base = slash >= 0 ? partial.slice(slash + 1) : partial
    const dir = this.resolve(cwd, dirPart || '.')
    try {
      const entries = await this.list(dir)
      return entries
        .filter((e) => e.name.toLowerCase().startsWith(base.toLowerCase()))
        .map((e) => dirPart + e.name + (e.kind === 'dir' ? '/' : ''))
    } catch {
      return []
    }
  }
}

// ---------------------------------------------------------------------------
// formatting
// ---------------------------------------------------------------------------
export function formatDocument(d: ArchiveDocument): string[] {
  const marking = d.collection === 'PUBLIC_RECORD' ? 'PUBLIC RECORD // UNCLASSIFIED' : `ABOVE TOP SECRET // ARCHON // SPARROW // ${d.min_tier.toUpperCase()}+`
  return [
    ...box([
      marking,
      '',
      `CONTROL   ${d.control_no}`,
      `TITLE     ${d.title}`,
      `TYPE      ${DOC_TYPE_LABEL[d.doc_type].toUpperCase()}${d.region ? `  ·  ${d.region}` : ''}`,
      `DATED     ${zulu(d.created_at, false)}`,
      `ACCESS    ${d.min_tier.toUpperCase()} AND ABOVE`,
      `REVISION  ${d.revision}${d.edited_by ? `  ·  last edit ${d.edited_by}` : ''}`,
      ...(d.about_designation ? [`CONCERNS  ${d.about_designation}`] : []),
      ...(d.source ? [`SOURCE    ${d.source}`] : []),
    ]),
    '',
    ...wrap(terminalRedacted(d.body)),
    '',
    `── END OF ${d.control_no} ──`,
  ]
}

function docEntry(at: (name: string, extra?: Partial<Entry>) => Entry, d: DocumentHeader | ArchiveDocument): Entry {
  return at(d.control_no, { date: d.created_at, tier: d.min_tier, note: d.title })
}

export function formatDirective(d: DirectiveRow): string[] {
  return [
    ...box([
      `DIRECTIVE ${d.control_no}`,
      '',
      `SUBJECT     ${d.subject_codename ?? '[REDACTED]'}`,
      `ASSIGNED    ${d.assignee_designation ?? '[REDACTED]'}`,
      `ISSUED BY   ${d.issuer_designation ?? '[REDACTED]'}`,
      `STATUS      ${d.status}`,
      `PRIORITY    ${d.priority}`,
      `WINDOW      ${zulu(d.window_open)}  →  ${zulu(d.window_close)}`,
      `ISSUED      ${zulu(d.created_at)}`,
      `UPDATED     ${zulu(d.updated_at)}`,
      ...(d.official_cause ? [`OFFICIAL    ${CAUSE_LABEL[d.official_cause].toUpperCase()}`] : []),
    ]),
    ...(d.cause_detail ? ['', 'COVER NARRATIVE:', ...wrap(d.cause_detail)] : []),
  ]
}

export function formatSubject(s: Subject, dirs: DirectiveRow[]): string[] {
  return [
    ...box([`DOSSIER // ${s.codename}`, '', `NAME        ${s.full_name}`, `OCCUPATION  ${s.occupation ?? '—'}`, `OPENED      ${zulu(s.created_at, false)}`]),
    '',
    'THREAT ASSESSMENT:',
    ...wrap(s.threat_assessment ?? '—'),
    '',
    'NOTES:',
    ...wrap(s.notes ?? '—'),
    '',
    `DIRECTIVES (${dirs.length}):`,
    ...(dirs.length ? dirs.map((d) => `  ${d.control_no}  ${d.status.padEnd(12)} ${d.assignee_designation ?? '[REDACTED]'}`) : ['  none in your compartment']),
  ]
}

export function formatTxHeader(
  t: Pick<TransmissionHeader, 'sender_designation' | 'recipient_designation' | 'subject' | 'created_at' | 'burn_after_read'>,
  body: string,
  footer: string | null = null,
): string[] {
  return [
    ...box([
      `TRANSMISSION${t.burn_after_read ? '  //  BURN AFTER READING' : ''}`,
      '',
      `FROM     ${t.sender_designation}`,
      `TO       ${t.recipient_designation}`,
      `DTG      ${zulu(t.created_at)}`,
      `SUBJECT  ${t.subject}`,
    ]),
    '',
    ...wrap(body),
    ...(footer ? ['', footer] : []),
  ]
}

export function formatOperative(o: Operative): string[] {
  return box([
    `PERSONNEL // ${o.designation}`,
    '',
    `TIER        ${o.tier.toUpperCase()}`,
    `STATUS      ${o.status}`,
    `CALLSIGN    ${o.callsign ?? '—'}`,
    `HANDLER     ${o.handler_designation ?? '—'}`,
    `ENLISTED    ${zulu(o.enlisted_at, false)}`,
    `ORIGIN      ${o.recruited_from ?? '[STRUCK]'}`,
  ])
}

export function formatAudit(rows: AuditEntry[]): string[] {
  return rows.map(
    (a) =>
      `${zulu(a.at)}  ${(a.actor_designation ?? 'SYSTEM').padEnd(7)} ${a.action.padEnd(18)} ${a.entity.padEnd(18)} ${
        a.detail ? JSON.stringify(a.detail) : ''
      }`.trimEnd(),
  )
}

// ---------------------------------------------------------------------------
// home directory (this browser only)
// ---------------------------------------------------------------------------
type HomeFiles = Record<string, { body: string; at: string }>

const homeKey = (who: string) => `archon.shell.home.${who}`

function readHome(who: string): HomeFiles {
  try {
    const raw = localStorage.getItem(homeKey(who))
    if (raw) return JSON.parse(raw) as HomeFiles
  } catch {
    /* fall through */
  }
  return {
    'README': {
      body: 'Scratch space. Files here stay in this browser and are never transmitted.\nTry: grep -ri cause /archive > ~/notes   ·   edit ~/notes',
      at: new Date().toISOString(),
    },
  }
}

function writeHomeFiles(who: string, files: HomeFiles) {
  try {
    localStorage.setItem(homeKey(who), JSON.stringify(files))
  } catch {
    throw new ShellError('LOCAL STORAGE UNAVAILABLE')
  }
}
