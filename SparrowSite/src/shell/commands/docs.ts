import type { Command, CompleteCtx, Ctx } from '../session'
import { ShellError } from '../errors'
import { ORDER_KINDS, type OrderKind } from '../../lib/docs'
import { normalizeDesignation } from '../../lib/designation'
import { zulu } from '../../lib/format'
import type { ArchiveDocument, Revision, Tier } from '../../lib/types'
import { box, table } from '../text'
import { resolveArchive } from './files'

type Version = Pick<Revision, 'revision' | 'title' | 'body' | 'min_tier' | 'doc_type' | 'region' | 'edited_by'>

async function versions(ctx: Ctx, doc: ArchiveDocument): Promise<Version[]> {
  const revs = await ctx.task(`READING HISTORY OF ${doc.control_no}`, ctx.api.listRevisions(doc.id))
  return [{ ...doc }, ...revs]
}

function pick(all: Version[], ref: string | undefined, label: string): Version {
  if (ref === undefined || ref === 'current' || ref === 'head') return all[0]
  const n = Number(ref.replace(/^r(ev)?/i, ''))
  const v = all.find((x) => x.revision === n)
  if (!v) throw new ShellError(`${label}: no revision ${ref} (have ${all.map((x) => x.revision).join(', ')})`)
  return v
}

/** Line diff (LCS). Small documents only, which is all the archive holds. */
function diffLines(a: string[], b: string[]): { op: ' ' | '-' | '+'; line: string }[] {
  const n = a.length
  const m = b.length
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: { op: ' ' | '-' | '+'; line: string }[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ op: ' ', line: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ op: '-', line: a[i++] })
    else out.push({ op: '+', line: b[j++] })
  }
  while (i < n) out.push({ op: '-', line: a[i++] })
  while (j < m) out.push({ op: '+', line: b[j++] })
  return out
}

const ORDER_ALIASES: Record<string, OrderKind> = {
  burn: 'BURN_NOTICE',
  'burn-notice': 'BURN_NOTICE',
  reassign: 'REASSIGNMENT',
  reassignment: 'REASSIGNMENT',
  commend: 'COMMENDATION',
  commendation: 'COMMENDATION',
  cable: 'CABLE',
}

const ORDER_BODY: Record<OrderKind, (t: string) => string> = {
  BURN_NOTICE: (t) => `${t} is compromised. Effective immediately:\n\n- No handler will acknowledge contact.\n- All safehouses known to ${t} are abandoned.\n- Open directives are reassigned.\n\nReason: `,
  REASSIGNMENT: () => 'Effective on receipt. Prior compartment is closed; do not contact your former handler.',
  COMMENDATION: () => 'Entered on the record of the Council. It will not be spoken of.',
  CABLE: () => 'FROM: COUNCIL SECRETARIAT\nPRECEDENCE: ROUTINE\n\n1. ',
}

const docComplete = (c: CompleteCtx, partial: string) => c.session.fs.completePath(c.session.cwd, partial)

export const docCommands: Command[] = [
  {
    name: 'revisions',
    aliases: ['revs', 'log'],
    group: 'records',
    min: 'archon',
    summary: 'Revision history of a document',
    usage: 'revisions <document>',
    man: 'Lists every saved version of a document, newest first. Each edit keeps the previous text. See also: diff, revert.',
    async run(ctx) {
      const doc = await resolveArchive(ctx, ctx.args[0])
      const all = await versions(ctx, doc)
      const revs = all.slice(1) as Revision[]
      ctx.out(`${doc.control_no} — ${doc.title}`, 'head')
      ctx.out(
        table(
          [
            [`rev ${doc.revision}`, 'current', doc.edited_by ?? '—', zulu(doc.updated_at), doc.min_tier.toUpperCase() + '+', doc.title],
            ...revs.map((r) => [`rev ${r.revision}`, '', r.edited_by ?? '—', zulu(r.written_at), r.min_tier.toUpperCase() + '+', r.title]),
          ],
          ['REV', '', 'BY', 'WRITTEN', 'ACCESS', 'TITLE'],
        ),
      )
      if (!revs.length) ctx.out('No earlier versions.', 'dim')
    },
    complete: (c, i, partial) => (i === 0 ? docComplete(c, partial) : []),
  },
  {
    name: 'diff',
    group: 'records',
    min: 'archon',
    summary: 'Compare two revisions of a document',
    usage: 'diff <document> <rev> [rev|current]',
    man: 'Shows what changed between two versions, line by line: - removed, + added. The second revision defaults to the current text.',
    async run(ctx) {
      const doc = await resolveArchive(ctx, ctx.args[0])
      if (!ctx.args[1]) throw new ShellError(`usage: ${this.usage}`)
      const all = await versions(ctx, doc)
      const a = pick(all, ctx.args[1], 'from')
      const b = pick(all, ctx.args[2], 'to')
      ctx.out(`--- ${doc.control_no} rev ${a.revision}${a.edited_by ? ` (${a.edited_by})` : ''}`, 'err')
      ctx.out(`+++ ${doc.control_no} rev ${b.revision}${b.edited_by ? ` (${b.edited_by})` : ''}`, 'ok')
      for (const [k, x, y] of [
        ['title', a.title, b.title],
        ['type', a.doc_type, b.doc_type],
        ['access', a.min_tier, b.min_tier],
        ['region', a.region ?? '—', b.region ?? '—'],
      ] as const)
        if (x !== y) ctx.out(`@ ${k}: ${x} → ${y}`, 'warn')
      const lines = diffLines(a.body.split('\n'), b.body.split('\n'))
      let changed = 0
      lines.forEach((l, i) => {
        if (l.op === ' ') {
          const near = lines.slice(Math.max(0, i - 2), i + 3).some((x) => x.op !== ' ')
          if (near) ctx.out(`  ${l.line}`, 'dim')
          return
        }
        changed++
        ctx.out(`${l.op} ${l.line}`, l.op === '+' ? 'ok' : 'err')
      })
      if (!changed) ctx.out('Text identical.', 'dim')
    },
    complete: (c, i, partial) => (i === 0 ? docComplete(c, partial) : []),
  },
  {
    name: 'revert',
    group: 'records',
    min: 'archon',
    summary: 'Restore an earlier revision of a document',
    usage: 'revert <document> <rev>',
    man: 'Restores title, type, region, access and text from an earlier revision. The current text is not lost: it becomes a revision itself.',
    async run(ctx) {
      const doc = await resolveArchive(ctx, ctx.args[0])
      if (!ctx.args[1]) throw new ShellError(`usage: ${this.usage}`)
      const all = await versions(ctx, doc)
      const v = pick(all, ctx.args[1], 'revert')
      if (v.revision === doc.revision) return ctx.out('That is the current revision.', 'dim')
      if (!(await ctx.confirm(`Restore ${doc.control_no} to rev ${v.revision} ("${v.title}")?`))) return
      await ctx.task(
        `RESTORING REV ${v.revision}`,
        ctx.api.updateArchiveDocument(doc.id, { title: v.title, body: v.body, min_tier: v.min_tier, doc_type: v.doc_type, region: v.region }),
      )
      ctx.fs.invalidate('archive')
      ctx.out(`${doc.control_no} restored from rev ${v.revision} (now rev ${doc.revision + 1}).`, 'ok')
    },
  },
  {
    name: 'order',
    aliases: ['orders-issue'],
    group: 'command',
    min: 'archon',
    summary: 'Issue a burn notice, reassignment, commendation or cable',
    usage: 'order <burn|reassign|commend|cable> [DESIGNATION] [--to H-NN] [--tier T] [--title "..."]',
    valueFlags: ['to', 'tier', 'title'],
    man: 'Issues an order, files it in the archive and applies its effect in one step. burn S-NN marks the operative COMPROMISED. reassign S-NN --to H-NN moves a Sparrow to a new handler and notifies both. commend S-NN files a commendation and transmits it. cable [S-NN] files a cable and, with a recipient, transmits it. The editor opens for the text; you confirm before anything is issued. --tier sets who can read the filed record (default handler).',
    async run(ctx) {
      const kind = ORDER_ALIASES[(ctx.args[0] ?? '').toLowerCase()]
      if (!kind) throw new ShellError(`usage: ${this.usage}`)
      const spec = ORDER_KINDS.find((k) => k.kind === kind)!
      const target = ctx.args[1] ? normalizeDesignation(ctx.args[1]) : null
      if (ctx.args[1] && !target) throw new ShellError(`${ctx.args[1]}: not a designation`)
      if (spec.needsTarget && !target) throw new ShellError(`${spec.label.toLowerCase()} needs a designation`)
      const newHandler = kind === 'REASSIGNMENT' ? normalizeDesignation(ctx.flag('to') ?? (await ctx.ask('New handler (H-NN):'))) : null
      if (kind === 'REASSIGNMENT' && !newHandler) throw new ShellError('a reassignment needs --to H-NN')
      const tier = (ctx.flag('tier') ?? 'handler').toLowerCase() as Tier
      if (!['sparrow', 'handler', 'archon'].includes(tier)) throw new ShellError('tier must be sparrow, handler or archon')
      const defaultTitle =
        kind === 'BURN_NOTICE' ? `Burn notice: ${target}` : kind === 'REASSIGNMENT' ? `Reassignment: ${target} to ${newHandler}` : kind === 'COMMENDATION' ? `Commendation: ${target}` : 'Cable — '
      const res = await ctx.edit({ path: `/orders/${spec.label.toLowerCase()}`, title: ctx.flag('title') ?? defaultTitle, tier, body: ORDER_BODY[kind](target ?? '') })
      if (!res) return ctx.out('Draft destroyed. Nothing was issued.', 'dim')
      ctx.out(
        box([
          `${spec.label.toUpperCase()} — READY TO ISSUE`,
          '',
          `TITLE      ${res.title}`,
          ...(target ? [`CONCERNS   ${target}`] : []),
          ...(newHandler ? [`NEW HANDLER ${newHandler}`] : []),
          `FILED AT   ${(res.tier ?? tier).toUpperCase()}+`,
          `EFFECT     ${spec.effect}`,
        ]),
        kind === 'BURN_NOTICE' ? 'warn' : 'out',
      )
      if (!(await ctx.confirm('Issue this order?'))) return ctx.out('Draft destroyed. Nothing was issued.', 'dim')
      const filed = await ctx.task(
        `ISSUING ${spec.label.toUpperCase()}`,
        ctx.api.issueOrder({ kind, target, title: res.title ?? defaultTitle, body: res.body, min_tier: res.tier ?? tier, new_handler: newHandler }),
      )
      ctx.fs.invalidate('archive', 'registry', 'transmissions', 'contacts')
      ctx.out(`Filed ${ctx.fs.docPath({ collection: 'ARCHON', doc_type: kind, control_no: filed.control_no })}.`, 'ok')
    },
    complete: async (c, i) => {
      if (i === 0) return Object.keys(ORDER_ALIASES).filter((k) => !k.includes('-') && !k.endsWith('ment') && !k.endsWith('ation'))
      if (i === 1) {
        try {
          return (await c.session.fs.registry()).filter((o) => o.status !== 'EXPUNGED').map((o) => o.designation)
        } catch {
          return []
        }
      }
      return []
    },
  },
]
