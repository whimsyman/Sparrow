import type { Command, Ctx } from '../session'
import { ShellError } from '../errors'
import type { Entry } from '../vfs'
import { txName } from '../vfs'
import { zulu } from '../../lib/format'
import type { Tier } from '../../lib/types'
import { cleanSnippet, DOC_TYPES, DOC_TYPE_LABEL, REGIONS, WRITABLE_TYPES, type DocType } from '../../lib/docs'
import { bytes, glob, pad, scramble } from '../text'

const TIERS: Tier[] = ['sparrow', 'handler', 'archon']

/** Dirs whose files have side effects when read; never read implicitly. */
const NO_IMPLICIT_READ = /^\/comms\/inbox(\/|$)/i

async function inputLines(ctx: Ctx, paths: string[]): Promise<string[]> {
  if (!paths.length) {
    if (ctx.stdin) return ctx.stdin
    throw new ShellError('no input (give a file or pipe into this command)')
  }
  const out: string[] = []
  for (const p of paths) out.push(...(await ctx.fs.read(ctx.fs.resolve(ctx.session.cwd, p))).split('\n'))
  return out
}

/** Walk a tree depth-first. Unreadable directories are skipped. */
async function walk(ctx: Ctx, path: string, visit: (e: Entry, depth: number) => Promise<void> | void, depth = 0, max = 6) {
  if (depth > max || ctx.cancelled()) return
  let entries: Entry[]
  try {
    entries = await ctx.fs.list(path)
  } catch {
    return
  }
  for (const e of entries) {
    await visit(e, depth)
    if (e.kind === 'dir') await walk(ctx, e.path, visit, depth + 1, max)
  }
}

function perms(e: Entry, ctx: Ctx): string {
  const rank = { sparrow: 1, handler: 2, archon: 3 }
  const ok = !e.tier || rank[ctx.me.tier] >= rank[e.tier]
  if (e.kind === 'dir') return ok ? 'dr-x------' : 'd---------'
  return ctx.fs.isHome(e.path) ? '-rw-------' : ok ? '-r--------' : '----------'
}

function mark(e: Entry) {
  return `${e.unread ? '*' : ' '}${e.burn ? '!' : ' '}`
}

export async function resolveArchive(ctx: Ctx, arg: string | undefined) {
  if (!arg) throw new ShellError('missing document path or control number')
  const name = arg.split('/').filter(Boolean).pop() ?? arg
  if (arg.includes('/')) {
    const e = await ctx.fs.stat(ctx.fs.resolve(ctx.session.cwd, arg))
    if (!e || e.kind !== 'file' || !/^\/(archive|reading-room)\//i.test(e.path)) throw new ShellError(`${arg}: not an archive document`)
  }
  const doc = await ctx.fs.doc(name)
  if (!doc) throw new ShellError(`${arg}: no such document at your clearance`)
  return doc
}

export function parseType(raw: string | undefined, fallback: DocType): DocType {
  if (!raw) return fallback
  const r = raw.toUpperCase().replace(/-/g, '_')
  const hit = DOC_TYPES.find((d) => d.type === r || d.dir.toUpperCase().replace(/-/g, '_') === r || d.prefix === r)
  if (!hit) throw new ShellError(`unknown type ${raw} (one of: ${WRITABLE_TYPES.join(', ').toLowerCase()})`)
  return hit.type
}

export function parseRegion(raw: string | undefined): string | null {
  if (!raw) return null
  const r = raw.toUpperCase().replace(/[-_]/g, ' ')
  if (!(REGIONS as readonly string[]).includes(r)) throw new ShellError(`unknown region ${raw} (one of: ${REGIONS.join(', ').toLowerCase()})`)
  return r
}

const DOC_TEMPLATE = `## SUMMARY

(One paragraph. What this record establishes.)

## DETAIL

-

## DISTRIBUTION

Archon council. Do not reproduce.`

export const fileCommands: Command[] = [
  {
    name: 'pwd',
    group: 'files',
    summary: 'Print working directory',
    usage: 'pwd',
    run: (ctx) => ctx.out(ctx.session.cwd),
  },
  {
    name: 'cd',
    group: 'files',
    summary: 'Change directory',
    usage: 'cd [path]',
    async run(ctx) {
      const target = ctx.fs.resolve(ctx.session.cwd, ctx.args[0] ?? ctx.session.env.HOME)
      const e = await ctx.fs.stat(target)
      if (!e) throw new ShellError(`${ctx.args[0]}: No such file or directory`)
      if (e.kind !== 'dir') throw new ShellError(`${ctx.args[0]}: Not a directory`)
      await ctx.fs.list(e.path) // permission check
      ctx.session.setCwd(e.path)
    },
  },
  {
    name: 'ls',
    aliases: ['dir', 'll'],
    group: 'files',
    summary: 'List a directory',
    usage: 'ls [-l] [path...]',
    man: 'Lists files. -l shows the long form: permissions, clearance, date, size and a note. In /comms/inbox, * marks unread and ! marks burn-after-read.',
    async run(ctx) {
      const long = ctx.has('l') || ctx.has('a')
      const targets = ctx.args.length ? ctx.args : ['.']
      for (const t of targets) {
        const path = ctx.fs.resolve(ctx.session.cwd, t)
        const e = await ctx.fs.stat(path)
        if (!e) throw new ShellError(`${t}: No such file or directory`)
        const entries = e.kind === 'dir' ? await ctx.fs.list(e.path) : [e]
        if (targets.length > 1) ctx.out(`${e.path}:`, 'head')
        if (!entries.length) {
          ctx.out('(empty)', 'dim')
          continue
        }
        if (long) {
          ctx.out(`total ${entries.length}`, 'dim')
          for (const x of entries)
            ctx.out(
              `${perms(x, ctx)} ${mark(x)} ${pad((x.tier ?? '').toUpperCase(), 8)} ${pad(x.date ? zulu(x.date, false) : '', 10)} ${pad(
                x.size !== undefined ? bytes(x.size) : '',
                7,
              )} ${pad(x.name + (x.kind === 'dir' ? '/' : ''), 20)} ${x.note ?? ''}`.trimEnd(),
            )
        } else if (ctx.stdin !== null || entries.length > 40) {
          ctx.out(entries.map((x) => x.name + (x.kind === 'dir' ? '/' : '')))
        } else {
          const names = entries.map((x) => x.name + (x.kind === 'dir' ? '/' : ''))
          const w = Math.max(...names.map((n) => n.length)) + 2
          const per = Math.max(1, Math.floor(78 / w))
          for (let i = 0; i < names.length; i += per) ctx.out(names.slice(i, i + per).map((n) => pad(n, w)).join('').trimEnd())
        }
      }
    },
  },
  {
    name: 'tree',
    group: 'files',
    summary: 'Show a directory tree',
    usage: 'tree [path] [-L depth]',
    valueFlags: ['L'],
    async run(ctx) {
      const root = ctx.fs.resolve(ctx.session.cwd, ctx.args[0] ?? '.')
      const max = Number(ctx.flag('L') ?? 2) - 1
      ctx.out(root, 'head')
      let files = 0
      let dirs = 0
      await walk(
        ctx,
        root,
        (e, depth) => {
          if (e.kind === 'dir') dirs++
          else files++
          ctx.out(`${'│   '.repeat(depth)}├── ${e.name}${e.kind === 'dir' ? '/' : ''}`)
        },
        0,
        max,
      )
      ctx.out(`\n${dirs} directories, ${files} files`, 'dim')
    },
  },
  {
    name: 'cat',
    aliases: ['type', 'more', 'read'],
    group: 'files',
    summary: 'Print a file or record',
    usage: 'cat [-n] <path...>',
    man: 'Prints files. Opening a transmission in /comms/inbox marks it read; if it is burn-after-read it is destroyed as it is shown, so you are asked to confirm first. "read TX-ID" works from anywhere.',
    async run(ctx) {
      if (!ctx.args.length) {
        if (ctx.stdin) ctx.out(ctx.stdin)
        else throw new ShellError('missing file operand')
        return
      }
      for (const a of ctx.args) {
        let path = ctx.fs.resolve(ctx.session.cwd, a)
        if (/^TX-[0-9A-F]{6}$/i.test(a) && !(await ctx.fs.stat(path))) path = `/comms/inbox/${a}`
        const e = (await ctx.fs.stat(path)) ?? (await ctx.fs.find(ctx.session.cwd, a))
        if (e) path = e.path
        if (e?.burn && NO_IMPLICIT_READ.test(e.path)) {
          ctx.out('!! BURN AFTER READING — this transmission is destroyed the moment it is opened.', 'warn')
          if (!(await ctx.confirm('Open it now?'))) {
            ctx.out('Left sealed.', 'dim')
            continue
          }
        }
        const text = await ctx.fs.read(path)
        const lines = text.split('\n')
        ctx.out(ctx.has('n') ? lines.map((l, i) => `${String(i + 1).padStart(5)}  ${l}`) : lines)
      }
    },
  },
  {
    name: 'head',
    group: 'files',
    summary: 'First lines of input',
    usage: 'head [-n N] [path...]',
    valueFlags: ['n'],
    async run(ctx) {
      const n = Number(ctx.flag('n') ?? 10)
      ctx.out((await inputLines(ctx, ctx.args)).slice(0, n))
    },
  },
  {
    name: 'tail',
    group: 'files',
    summary: 'Last lines of input',
    usage: 'tail [-n N] [path...]',
    valueFlags: ['n'],
    async run(ctx) {
      const n = Number(ctx.flag('n') ?? 10)
      ctx.out((await inputLines(ctx, ctx.args)).slice(-n))
    },
  },
  {
    name: 'wc',
    group: 'files',
    summary: 'Count lines, words and characters',
    usage: 'wc [-l] [path...]',
    async run(ctx) {
      const lines = await inputLines(ctx, ctx.args)
      const words = lines.join(' ').split(/\s+/).filter(Boolean).length
      const chars = lines.join('\n').length
      ctx.out(ctx.has('l') ? String(lines.length) : `${String(lines.length).padStart(7)} ${String(words).padStart(7)} ${String(chars).padStart(8)}`)
    },
  },
  {
    name: 'sort',
    group: 'files',
    summary: 'Sort lines',
    usage: 'sort [-r] [-u] [path...]',
    async run(ctx) {
      let lines = [...(await inputLines(ctx, ctx.args))].sort((a, b) => a.localeCompare(b))
      if (ctx.has('u')) lines = [...new Set(lines)]
      if (ctx.has('r')) lines.reverse()
      ctx.out(lines)
    },
  },
  {
    name: 'uniq',
    group: 'files',
    summary: 'Drop repeated adjacent lines',
    usage: 'uniq [-c] [path...]',
    async run(ctx) {
      const out: [string, number][] = []
      for (const l of await inputLines(ctx, ctx.args)) {
        const last = out[out.length - 1]
        if (last && last[0] === l) last[1]++
        else out.push([l, 1])
      }
      ctx.out(out.map(([l, c]) => (ctx.has('c') ? `${String(c).padStart(7)} ${l}` : l)))
    },
  },
  {
    name: 'grep',
    group: 'files',
    summary: 'Search text for a pattern',
    usage: 'grep [-i] [-n] [-v] [-c] [-l] [-r] <pattern> [path...]',
    man: 'Searches piped input or files. -r searches a directory recursively (inbox transmissions are skipped, because reading them burns them). The pattern is a regular expression. -i ignore case, -n line numbers, -v invert, -c count, -l file names only.',
    async run(ctx) {
      const [pattern, ...paths] = ctx.args
      if (pattern === undefined) throw new ShellError('usage: grep [-invclr] <pattern> [path...]')
      let re: RegExp
      try {
        re = new RegExp(pattern, ctx.has('i') ? 'i' : '')
      } catch {
        throw new ShellError(`invalid pattern: ${pattern}`)
      }
      const invert = ctx.has('v')
      const test = (l: string) => re.test(l) !== invert

      const scan = (label: string | null, lines: string[]) => {
        const hits = lines.map((l, i) => [l, i] as const).filter(([l]) => test(l))
        if (ctx.has('l')) {
          if (hits.length && label) ctx.out(label)
          return
        }
        if (ctx.has('c')) {
          ctx.out(label ? `${label}:${hits.length}` : String(hits.length))
          return
        }
        for (const [l, i] of hits) ctx.out(`${label ? label + ':' : ''}${ctx.has('n') ? i + 1 + ':' : ''}${l}`)
      }

      if (!paths.length) {
        if (!ctx.stdin) throw new ShellError('no input (give a file, use -r, or pipe into grep)')
        scan(null, ctx.stdin)
        return
      }
      for (const p of paths) {
        const path = ctx.fs.resolve(ctx.session.cwd, p)
        const e = await ctx.fs.stat(path)
        if (!e) throw new ShellError(`${p}: No such file or directory`)
        if (e.kind === 'dir') {
          if (!ctx.has('r')) throw new ShellError(`${p}: Is a directory (use -r)`)
          const files: Entry[] = []
          await walk(ctx, e.path, (x) => {
            if (x.kind === 'file' && !NO_IMPLICIT_READ.test(x.path)) files.push(x)
          })
          if (files.length > 150)
            throw new ShellError(`${files.length} files under ${e.path}: too many to read one by one. Use the indexed search instead: search ${pattern}`)
          for (const f of files) {
            if (ctx.cancelled()) return
            try {
              scan(f.path, (await ctx.fs.read(f.path)).split('\n'))
            } catch {
              /* unreadable at this clearance */
            }
          }
        } else {
          if (NO_IMPLICIT_READ.test(e.path)) throw new ShellError(`${p}: refusing to search a sealed transmission (open it with cat)`)
          scan(paths.length > 1 ? e.path : null, (await ctx.fs.read(e.path)).split('\n'))
        }
      }
    },
  },
  {
    name: 'find',
    group: 'files',
    summary: 'Find files by name',
    usage: 'find [path] [-name pattern] [-type f|d]',
    valueFlags: ['name', 'type', 'iname'],
    async run(ctx) {
      const root = ctx.fs.resolve(ctx.session.cwd, ctx.args[0] ?? '.')
      const pat = ctx.flag('name') ?? ctx.flag('iname')
      const re = pat ? glob(pat) : null
      const type = ctx.flag('type')
      await walk(ctx, root, (e) => {
        if (re && !re.test(e.name)) return
        if (type === 'f' && e.kind !== 'file') return
        if (type === 'd' && e.kind !== 'dir') return
        ctx.out(e.path)
      })
    },
  },
  {
    name: 'search',
    aliases: ['query'],
    group: 'records',
    summary: 'Indexed search across every record you can see',
    usage: 'search <terms...> [--type T] [--region R] [--from YYYY] [--to YYYY] [--public] [-n N]',
    valueFlags: ['type', 'region', 'from', 'to', 'n', 'page'],
    man: 'Full-text search of the archive index (titles and text, word stems, ranked), plus subject dossiers and directives. Quoted phrases and -exclusions work: search courier "official cause" -lisbon. --public searches the reading room instead. Redacted text is never indexed. -n sets how many results (default 20), --page pages through them.',
    async run(ctx) {
      const query = ctx.args.join(' ')
      const types = ctx.flag('type') ? [parseType(ctx.flag('type'), 'MEMO')] : null
      const limit = Math.min(100, Number(ctx.flag('n') ?? 20))
      const page = Math.max(1, Number(ctx.flag('page') ?? 1))
      if (!query && !types && !ctx.flag('region') && !ctx.flag('from') && !ctx.flag('to')) throw new ShellError(`usage: ${this.usage}`)
      const res = await ctx.task(
        'QUERYING ARCHIVE INDEX',
        ctx.api.searchDocuments({
          query,
          types,
          collection: ctx.has('public') ? 'PUBLIC_RECORD' : 'ARCHON',
          region: parseRegion(ctx.flag('region')),
          yearFrom: ctx.flag('from') ? Number(ctx.flag('from')) : null,
          yearTo: ctx.flag('to') ? Number(ctx.flag('to')) : null,
          limit,
          offset: (page - 1) * limit,
        }),
      )
      for (const d of res.rows) {
        ctx.out(`${ctx.fs.docPath(d)}  ${d.title}`, 'hl')
        ctx.out(`    ${DOC_TYPE_LABEL[d.doc_type].toUpperCase()} · ${d.min_tier.toUpperCase()}+ · ${d.created_at.slice(0, 4)}${d.region ? ` · ${d.region}` : ''}`, 'dim')
        ctx.out(`    ${cleanSnippet(d.snippet).slice(0, 200).replace(/«/g, '[').replace(/»/g, ']')}`, 'dim')
      }
      let extra = 0
      if (query && !ctx.has('public')) {
        const terms = query.toLowerCase().split(/\s+/).filter((t) => /^[\w-]+$/.test(t))
        const hit = (s: string) => terms.length > 0 && terms.every((t) => s.toLowerCase().includes(t))
        const [subs, dirs] = await Promise.all([ctx.fs.subjects(), ctx.fs.directives()])
        for (const s of subs)
          if (hit(`${s.codename} ${s.full_name} ${s.occupation} ${s.threat_assessment} ${s.notes}`)) {
            extra++
            ctx.out(`/subjects/${s.codename}  ${s.full_name}`, 'hl')
          }
        for (const d of dirs)
          if (hit(`${d.control_no} ${d.subject_codename} ${d.status} ${d.priority} ${d.cause_detail ?? ''}`)) {
            extra++
            ctx.out(`/directives/${d.control_no}  ${d.status} ${d.subject_codename ?? ''}`, 'hl')
          }
      }
      const shown = res.rows.length
      const from = (page - 1) * limit
      ctx.out(
        `${res.total} document${res.total === 1 ? '' : 's'}${shown ? ` (showing ${from + 1}–${from + shown})` : ''}${extra ? `, ${extra} other record${extra === 1 ? '' : 's'}` : ''}.` +
          (from + shown < res.total ? `  More: add --page ${page + 1}` : ''),
        res.total + extra ? 'ok' : 'dim',
      )
    },
  },
  {
    name: 'decrypt',
    group: 'records',
    summary: 'Open a record with a decryption pass',
    usage: 'decrypt <path>',
    man: 'Same as cat, with the cipher pass shown. Purely ceremonial: records are already decrypted for your clearance on the way in.',
    async run(ctx) {
      const [p] = ctx.args
      if (!p) throw new ShellError('usage: decrypt <path>')
      const e = await ctx.fs.find(ctx.session.cwd, p)
      if (!e) throw new ShellError(`${p}: No such file or directory`)
      if (NO_IMPLICIT_READ.test(e.path)) throw new ShellError('use cat for transmissions')
      const lines = (await ctx.fs.read(e.path)).split('\n')
      ctx.out(`KEY EXCHANGE ${ctx.session.env.UPLINK} · AES-256-GCM · nonce ${crypto.getRandomValues(new Uint32Array(1))[0].toString(16)}`, 'dim')
      const shown = lines.slice(0, 40)
      const ids = shown.map((l) => ctx.session.print(scramble(l, 0)))
      for (let step = 1; step <= 12 && !ctx.cancelled(); step++) {
        await ctx.sleep(70)
        shown.forEach((l, i) => ctx.session.replace(ids[i], step === 12 ? l : scramble(l, Math.floor((l.length * step) / 12))))
      }
      if (lines.length > 40) ctx.out(lines.slice(40))
      ctx.out('INTEGRITY VERIFIED · HMAC OK', 'ok')
    },
  },
  {
    name: 'edit',
    aliases: ['nano', 'vi', 'vim', 'emacs'],
    group: 'records',
    summary: 'Edit a document or a file in ~/',
    usage: 'edit <path>',
    man: 'Opens the editor. Archive documents (/archive/... or a control number) can be edited by Archons: title, type, region, classification and text; every save keeps the previous version (see revisions, diff, revert). Others get a read-only view. Anyone can edit files in their home directory (~/), which stay in this browser. Ctrl+S saves, Esc cancels. Redaction markup: [[R|text]] hides text from everyone below Archon; [[R:handler|text]] hides it from Sparrows. Hidden text is removed by the database before it is sent, and is never searchable.',
    async run(ctx) {
      const [p] = ctx.args
      if (!p) throw new ShellError('usage: edit <path>')
      const path = ctx.fs.resolve(ctx.session.cwd, p)
      const controlLike = !p.includes('/') && /^[A-Z]{2,3}-[\w-]+$/i.test(p)
      const homeFile = ctx.fs.isHome(path) ? await ctx.fs.stat(path) : null
      if (ctx.fs.isHome(path) && (homeFile || !controlLike)) {
        const existing = homeFile
        const body = existing ? await ctx.fs.read(existing.path) : ''
        const res = await ctx.edit({ path: existing?.path ?? path, body })
        if (!res) return ctx.out('Discarded.', 'dim')
        await ctx.fs.writeHome(existing?.path ?? path, res.body)
        ctx.out(`Saved ${existing?.path ?? path} (${bytes(res.body.length)}, local only).`, 'ok')
        return
      }
      if (/^\/(archive|reading-room)\//i.test(path) || /^[A-Z]{2,3}-[\w-]+$/i.test(p)) {
        const doc = await resolveArchive(ctx, /^[A-Z]{2,3}-[\w-]+$/i.test(p) ? p : path)
        const canWrite = ctx.me.tier === 'archon' && doc.collection === 'ARCHON'
        const res = await ctx.edit({
          path: ctx.fs.docPath(doc),
          title: doc.title,
          tier: doc.min_tier,
          docType: doc.doc_type,
          region: doc.region,
          body: doc.body,
          readOnly: !canWrite,
        })
        if (!res || !canWrite) return ctx.out(canWrite ? 'Discarded.' : 'Closed (read-only).', 'dim')
        await ctx.task(
          `FILING REVISION ${doc.revision + 1} OF ${doc.control_no}`,
          ctx.api.updateArchiveDocument(doc.id, { title: res.title, body: res.body, min_tier: res.tier, doc_type: res.docType, region: res.region ?? null }),
        )
        ctx.fs.invalidate('archive')
        ctx.out(`${doc.control_no} amended (rev ${doc.revision + 1}). The previous text is kept: revisions ${doc.control_no}`, 'ok')
        return
      }
      throw new ShellError(`${p}: Read-only file system (edit /archive/... or ~/...)`)
    },
  },
  {
    name: 'newdoc',
    aliases: ['mkdoc', 'file'],
    group: 'records',
    summary: 'File a new archive document',
    usage: 'newdoc [--type memo|cable|field-report|...] [--region R] [--tier T] [title...]',
    valueFlags: ['tier', 'type', 'region'],
    min: 'archon',
    man: 'Opens the editor on a new archive document. The control number comes from the type (CBL-2026-XXXXX for a cable, FLD- for a field report, and so on). --tier sets who can read it (default sparrow). Types: charter, standing-order, procedure, minutes, memo, cable, field-report, intercept, assessment, post-mortem, budget.',
    async run(ctx) {
      const tier = (ctx.flag('tier') ?? 'sparrow').toLowerCase() as Tier
      if (!TIERS.includes(tier)) throw new ShellError('tier must be sparrow, handler or archon')
      const docType = parseType(ctx.flag('type'), 'MEMO')
      const region = parseRegion(ctx.flag('region')) ?? 'GLOBAL'
      const res = await ctx.edit({ path: '/archive/(new)', title: ctx.args.join(' '), tier, docType, region, body: DOC_TEMPLATE })
      if (!res) return ctx.out('Discarded. Nothing was filed.', 'dim')
      if (!res.title?.trim()) throw new ShellError('a document needs a title')
      const created = await ctx.task(
        'ASSIGNING CONTROL NUMBER',
        ctx.api.createArchiveDocument({ title: res.title.trim(), body: res.body, min_tier: res.tier ?? tier, doc_type: res.docType ?? docType, region: res.region ?? region }),
      )
      ctx.fs.invalidate('archive')
      ctx.out(`Filed ${ctx.fs.docPath({ collection: 'ARCHON', doc_type: res.docType ?? docType, control_no: created.control_no })} at ${(res.tier ?? tier).toUpperCase()}+.`, 'ok')
    },
    complete: () => [],
  },
  {
    name: 'classify',
    aliases: ['reclassify'],
    group: 'records',
    summary: 'Change who can read a document',
    usage: 'classify <path> <sparrow|handler|archon>',
    min: 'archon',
    async run(ctx) {
      const [p, t] = ctx.args
      const tier = t?.toLowerCase() as Tier
      if (!TIERS.includes(tier)) throw new ShellError('usage: classify <path> <sparrow|handler|archon>')
      const doc = await resolveArchive(ctx, p)
      await ctx.task(`RECLASSIFYING ${doc.control_no}`, ctx.api.updateArchiveDocument(doc.id, { min_tier: tier }))
      ctx.fs.invalidate('archive')
      ctx.out(`${doc.control_no}: ${doc.min_tier.toUpperCase()}+ → ${tier.toUpperCase()}+`, 'ok')
    },
    complete: (_c, i) => (i === 1 ? TIERS : []),
  },
  {
    name: 'rm',
    aliases: ['shred', 'del'],
    group: 'records',
    summary: 'Delete a file, transmission or document',
    usage: 'rm <path>',
    man: 'Removes a file in ~/, a transmission in /comms/inbox, or (Archons) an archive document. Destroying an archive document cannot be undone; you must type its control number to confirm.',
    async run(ctx) {
      const [p] = ctx.args
      if (!p) throw new ShellError('usage: rm <path>')
      const path = ctx.fs.resolve(ctx.session.cwd, p)
      if (ctx.fs.isHome(path)) {
        ctx.fs.removeHome(path)
        return
      }
      const e = await ctx.fs.stat(path)
      if (!e || e.kind !== 'file') throw new ShellError(`${p}: No such file`)
      if (/^\/comms\/inbox\//i.test(e.path)) {
        const t = (await ctx.fs.transmissions()).find((x) => txName(x.id) === e.name)
        if (!t) throw new ShellError(`${p}: No such file`)
        if (!(await ctx.confirm(`Destroy ${e.name} ("${t.subject}")?`))) return
        await ctx.task(`DESTROYING ${e.name}`, ctx.api.deleteTransmission(t.id))
        ctx.fs.invalidate('transmissions')
        return
      }
      if (/^\/archive\//i.test(e.path)) {
        ctx.require('archon')
        const doc = await resolveArchive(ctx, e.path)
        ctx.out(`!! You are about to destroy ${doc.control_no} "${doc.title}". There is no recovery.`, 'warn')
        const typed = await ctx.ask(`Type ${doc.control_no} to confirm:`)
        if (typed.trim().toUpperCase() !== doc.control_no) return ctx.out('Mismatch. Nothing destroyed.', 'dim')
        await ctx.task(`SHREDDING ${doc.control_no}`, ctx.api.deleteArchiveDocument(doc.id))
        ctx.fs.invalidate('archive')
        ctx.out('Destroyed. Entered in the audit record.', 'ok')
        return
      }
      throw new ShellError(`${p}: Read-only file system`)
    },
  },
  {
    name: 'touch',
    group: 'files',
    summary: 'Create an empty file in ~/',
    usage: 'touch <path>',
    async run(ctx) {
      for (const p of ctx.args) {
        const path = ctx.fs.resolve(ctx.session.cwd, p)
        if (!(await ctx.fs.stat(path))) await ctx.fs.writeHome(path, '')
      }
    },
  },
]
