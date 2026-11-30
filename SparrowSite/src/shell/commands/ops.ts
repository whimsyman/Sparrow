import type { Command, Ctx } from '../session'
import { ShellError } from '../errors'
import { formatAudit, formatDirective, formatOperative, formatSubject, txName } from '../vfs'
import { CAUSE_LABEL, PRIORITIES, zulu } from '../../lib/format'
import { normalizeDesignation } from '../../lib/designation'
import type { DirectiveRow, DirectiveStatus, OfficialCause, Priority, Tier } from '../../lib/types'
import { box, table } from '../text'

const CAUSES = Object.keys(CAUSE_LABEL) as OfficialCause[]

async function findDirective(ctx: Ctx, ref: string | undefined): Promise<DirectiveRow> {
  if (!ref) throw new ShellError('missing control number (e.g. SPR-DIR-2026-0041, or just 0041)')
  const all = await ctx.fs.directives()
  const r = ref.toUpperCase()
  const d = all.find((x) => x.control_no === r) ?? all.find((x) => x.control_no.endsWith('-' + r.padStart(4, '0')))
  if (!d) throw new ShellError(`${ref}: no such directive in your compartment`)
  return d
}

async function findOperative(ctx: Ctx, ref: string | undefined) {
  const des = ref ? normalizeDesignation(ref) : null
  if (!des) throw new ShellError('missing designation (e.g. S-12)')
  const o = (await ctx.fs.registry()).find((x) => x.designation === des)
  if (!o) throw new ShellError(`${des}: no such operative on your roster`)
  return o
}

function directiveRows(list: DirectiveRow[]) {
  return table(
    list.map((d) => [d.control_no, d.status, d.priority, d.subject_codename ?? '[REDACTED]', d.assignee_designation ?? '—', zulu(d.window_close, false)]),
    ['CONTROL', 'STATUS', 'PRIORITY', 'SUBJECT', 'ASSIGNED', 'CLOSES'],
  )
}

async function transition(ctx: Ctx, status: DirectiveStatus) {
  const d = await findDirective(ctx, ctx.args[1])
  let cause: { official_cause: OfficialCause; cause_detail: string } | undefined
  if (status === 'CONCLUDED') {
    ctx.out('Standing Order 4: every conclusion files an official cause.', 'warn')
    let c = (ctx.flag('cause') ?? '').toUpperCase() as OfficialCause
    while (!CAUSES.includes(c)) c = (await ctx.ask(`Official cause (${CAUSES.join(' / ')}):`)).trim().toUpperCase().replace(/\s+/g, '_') as OfficialCause
    const detail = ctx.flag('detail') ?? (await ctx.ask('Cover narrative (one line, as the coroner will read it):'))
    if (!detail.trim()) throw new ShellError('a cover narrative is required')
    cause = { official_cause: c, cause_detail: detail.trim() }
  }
  if (status === 'ABORTED' && !(await ctx.confirm(`Abort ${d.control_no}? This cannot be reversed by you.`))) return
  await ctx.task(`${d.control_no}: ${d.status} → ${status}`, ctx.api.setDirectiveStatus(d.id, status, cause))
  ctx.fs.invalidate('directives', 'directive')
  ctx.out(`${d.control_no} is now ${status}.`, 'ok')
}

const DIRECTIVE_SUBS = ['ls', 'show', 'ack', 'start', 'conclude', 'abort']

export const opsCommands: Command[] = [
  {
    name: 'directive',
    aliases: ['directives', 'orders'],
    group: 'operations',
    summary: 'List, show and advance directives',
    usage: 'directive [ls|show|ack|start|conclude|abort] [CONTROL-NO] [--status S]',
    valueFlags: ['status', 'cause', 'detail'],
    man: 'ls lists directives in your compartment (--status filters). show prints one. Sparrows move their own directives forward: ack (ISSUED→ACKNOWLEDGED), start (→IN_PROGRESS), conclude (→CONCLUDED, requires an official cause and a cover narrative; --cause and --detail skip the prompts). Handlers may abort directives assigned to their Sparrows. A control number can be shortened to its last digits.',
    async run(ctx) {
      const sub = (ctx.args[0] ?? 'ls').toLowerCase()
      switch (sub) {
        case 'ls':
        case 'list': {
          let list = await ctx.fs.directives()
          const s = ctx.flag('status')?.toUpperCase()
          if (s) list = list.filter((d) => d.status === s)
          if (!list.length) return ctx.out('No directives in your compartment.', 'dim')
          ctx.out(directiveRows(list))
          return
        }
        case 'show':
          ctx.out(formatDirective(await findDirective(ctx, ctx.args[1])))
          return
        case 'ack':
          return transition(ctx, 'ACKNOWLEDGED')
        case 'start':
          return transition(ctx, 'IN_PROGRESS')
        case 'conclude':
          return transition(ctx, 'CONCLUDED')
        case 'abort':
          return transition(ctx, 'ABORTED')
        default: {
          // `directive 0041` is shorthand for show
          ctx.out(formatDirective(await findDirective(ctx, ctx.args[0])))
        }
      }
    },
    async complete(c, i) {
      if (i === 0) return DIRECTIVE_SUBS
      if (i === 1) return (await c.session.fs.directives()).map((d) => d.control_no)
      return []
    },
  },
  {
    name: 'issue',
    group: 'command',
    min: 'archon',
    summary: 'Issue a directive against a subject',
    usage: 'issue <SUBJECT> <S-NN> [--priority ROUTINE|PRIORITY|IMMEDIATE|FLASH] [--opens N] [--closes N]',
    valueFlags: ['priority', 'opens', 'closes'],
    man: 'Issues a directive. --opens and --closes are days from now (defaults 0 and 14). The assignee must be a Sparrow. You are shown the order and asked to confirm before it is transmitted.',
    async run(ctx) {
      const [codename, who] = ctx.args
      if (!codename || !who) throw new ShellError(`usage: ${this.usage}`)
      const subject = (await ctx.fs.subjects()).find((s) => s.codename.toUpperCase() === codename.toUpperCase())
      if (!subject) throw new ShellError(`${codename}: no such subject (create one with: subject new)`)
      const op = await findOperative(ctx, who)
      if (op.tier !== 'sparrow') throw new ShellError(`${op.designation} is not a Sparrow`)
      if (op.status === 'EXPUNGED') throw new ShellError(`${op.designation} does not exist`)
      const priority = (ctx.flag('priority') ?? 'ROUTINE').toUpperCase() as Priority
      if (!PRIORITIES.includes(priority)) throw new ShellError(`priority must be one of ${PRIORITIES.join(', ')}`)
      const day = 86_400_000
      const opens = new Date(Date.now() + Number(ctx.flag('opens') ?? 0) * day).toISOString()
      const closes = new Date(Date.now() + Number(ctx.flag('closes') ?? 14) * day).toISOString()
      ctx.out(
        box([
          'DIRECTIVE — DRAFT',
          '',
          `SUBJECT    ${subject.codename} (${subject.full_name})`,
          `ASSIGNED   ${op.designation}${op.handler_designation ? ` via ${op.handler_designation}` : ''}`,
          `PRIORITY   ${priority}`,
          `WINDOW     ${zulu(opens)} → ${zulu(closes)}`,
        ]),
      )
      if (!(await ctx.confirm('Transmit this directive?'))) return ctx.out('Draft destroyed.', 'dim')
      const id = await ctx.task(
        'TRANSMITTING',
        ctx.api.issueDirective({ subject_id: subject.id, assigned_to: op.id, priority, window_open: opens, window_close: closes }),
      )
      ctx.fs.invalidate('directives')
      const d = await ctx.api.getDirective(ctx.me, id)
      ctx.out(`Issued ${d?.control_no ?? id}. ${op.designation} has been notified through the directive queue.`, 'ok')
    },
    async complete(c, i) {
      if (i === 0) return (await c.session.fs.subjects()).map((s) => s.codename)
      if (i === 1) return (await c.session.fs.registry()).filter((o) => o.tier === 'sparrow' && o.status !== 'EXPUNGED').map((o) => o.designation)
      return []
    },
  },
  {
    name: 'subject',
    aliases: ['subjects', 'dossier'],
    group: 'operations',
    summary: 'List, show or open subject dossiers',
    usage: 'subject [ls|show <CODENAME>|new]',
    man: 'ls lists subjects you can see (Archons see all; others see subjects tied to their directives). show prints a dossier. new (Archon) opens a new dossier, prompting for each field.',
    async run(ctx) {
      const sub = (ctx.args[0] ?? 'ls').toLowerCase()
      const subjects = await ctx.fs.subjects()
      if (sub === 'ls' || sub === 'list') {
        if (!subjects.length) return ctx.out('No subjects in your compartment.', 'dim')
        ctx.out(table(subjects.map((s) => [s.codename, s.full_name, s.occupation ?? '—']), ['CODENAME', 'NAME', 'OCCUPATION']))
        return
      }
      if (sub === 'new') {
        ctx.require('archon')
        const codename = (await ctx.ask('Codename (one word, uppercase):')).trim().toUpperCase()
        if (!/^[A-Z][A-Z0-9-]{1,23}$/.test(codename)) throw new ShellError('codename must be one word, letters/digits')
        const full_name = (await ctx.ask('Full name:')).trim()
        if (!full_name) throw new ShellError('a name is required')
        const occupation = (await ctx.ask('Occupation:')).trim() || null
        const threat_assessment = (await ctx.ask('Threat assessment (one line):')).trim() || null
        const res = await ctx.edit({ path: `/subjects/${codename} — notes`, body: '' })
        const id = await ctx.task(
          `OPENING DOSSIER ${codename}`,
          ctx.api.createSubject({ codename, full_name, occupation, threat_assessment, notes: res?.body.trim() || null }),
        )
        ctx.fs.invalidate('subjects')
        ctx.out(`Dossier /subjects/${codename} opened (${id.slice(0, 8)}).`, 'ok')
        return
      }
      const code = (sub === 'show' ? ctx.args[1] : ctx.args[0])?.toUpperCase()
      const s = subjects.find((x) => x.codename === code)
      if (!s) throw new ShellError(`${code ?? ''}: no such subject in your compartment`)
      const dirs = (await ctx.fs.directives()).filter((d) => d.subject_id === s.id)
      ctx.out(formatSubject(s, dirs))
    },
    async complete(c, i) {
      if (i === 0) return ['ls', 'show', 'new', ...(await c.session.fs.subjects()).map((s) => s.codename)]
      if (i === 1) return (await c.session.fs.subjects()).map((s) => s.codename)
      return []
    },
  },
  {
    name: 'mail',
    aliases: ['inbox'],
    group: 'comms',
    summary: 'List transmissions',
    usage: 'mail [-a]',
    man: 'Lists your inbox (-a includes sent). * marks unread, ! marks burn-after-read. Open one with "read TX-XXXXXX" (or cat /comms/inbox/TX-XXXXXX).',
    async run(ctx) {
      const all = await ctx.fs.transmissions()
      const list = ctx.has('a') ? all : all.filter((t) => t.recipient_designation === ctx.me.designation)
      if (!list.length) return ctx.out('No transmissions.', 'dim')
      ctx.out(
        table(
          list.map((t) => {
            const inbound = t.recipient_designation === ctx.me.designation
            return [
              `${inbound && !t.read_at ? '*' : ' '}${t.burn_after_read ? '!' : ' '}`,
              txName(t.id),
              inbound ? `from ${t.sender_designation}` : `to ${t.recipient_designation}`,
              zulu(t.created_at),
              t.subject,
            ]
          }),
          ['', 'ID', 'PARTY', 'DTG', 'SUBJECT'],
        ),
      )
    },
  },
  {
    name: 'send',
    aliases: ['transmit', 'tx'],
    group: 'comms',
    summary: 'Send a transmission',
    usage: 'send <DESIGNATION> [--subject "..."] [-m "message"] [--burn]',
    valueFlags: ['subject', 's', 'm'],
    man: 'Sends a transmission to someone in your compartment (see "contacts"). Without -m the editor opens for the body. --burn destroys it on first read.',
    async run(ctx) {
      const to = ctx.args[0] ? normalizeDesignation(ctx.args[0]) : null
      if (!to) throw new ShellError(`usage: ${this.usage}`)
      const contacts = await ctx.fs.contacts()
      if (!contacts.some((c) => c.designation === to)) throw new ShellError(`${to}: RECIPIENT OUTSIDE YOUR COMPARTMENT`)
      const subject = (ctx.flag('subject') ?? ctx.flag('s') ?? (await ctx.ask('Subject:'))).trim()
      if (!subject) throw new ShellError('a subject is required')
      let body = ctx.flag('m')
      if (body === undefined) {
        const res = await ctx.edit({ path: `/comms/outbox/${to}`, body: '' })
        if (!res) return ctx.out('Discarded. Nothing transmitted.', 'dim')
        body = res.body
      }
      if (!body.trim()) throw new ShellError('empty transmission')
      const burn = ctx.has('burn')
      await ctx.task(`ENCRYPTING · ROUTING VIA ${ctx.session.env.UPLINK}`, ctx.api.sendTransmission(to, subject, body, burn))
      ctx.fs.invalidate('transmissions')
      ctx.out(`Transmitted to ${to}${burn ? ' (burn after reading)' : ''}.`, 'ok')
    },
    async complete(c, i) {
      return i === 0 ? (await c.session.fs.contacts()).map((x) => x.designation) : []
    },
  },
  {
    name: 'alerts',
    aliases: ['notifications'],
    group: 'comms',
    summary: 'Your recent alerts (transmissions, directives)',
    usage: 'alerts [clear]',
    man: 'Lists alerts from the last 30 days, newest first. New alerts also appear here and as a notice on screen the moment they arrive. "alerts clear" deletes yours.',
    async run(ctx) {
      if (ctx.args[0] === 'clear') {
        await ctx.task('CLEARING ALERTS', ctx.api.clearNotifications())
        return
      }
      const list = await ctx.api.listNotifications()
      if (!list.length) return ctx.out('No alerts.', 'dim')
      ctx.out(table(list.map((n) => [zulu(n.created_at), n.kind.replace('_', ' '), n.summary]), ['DTG', 'KIND', 'SUMMARY']))
    },
    complete: (_c, i) => (i === 0 ? ['clear'] : []),
  },
  {
    name: 'contacts',
    group: 'comms',
    summary: 'Who you may transmit to',
    usage: 'contacts',
    async run(ctx) {
      const list = await ctx.fs.contacts()
      ctx.out(table(list.map((c) => [c.designation, c.tier.toUpperCase()]), ['DESIGNATION', 'TIER']))
    },
  },
  {
    name: 'who',
    aliases: ['roster', 'personnel'],
    group: 'operations',
    min: 'handler',
    summary: 'Personnel roster',
    usage: 'who',
    async run(ctx) {
      const list = await ctx.fs.registry()
      ctx.out(
        table(
          list.map((o) => [o.designation, o.tier.toUpperCase(), o.status, o.callsign ?? '—', o.handler_designation ?? '—']),
          ['DESIG', 'TIER', 'STATUS', 'CALLSIGN', 'HANDLER'],
        ),
      )
    },
  },
  {
    name: 'finger',
    group: 'operations',
    summary: 'Personnel record for a designation',
    usage: 'finger <DESIGNATION>',
    async run(ctx) {
      const des = ctx.args[0] ? normalizeDesignation(ctx.args[0]) : ctx.me.designation
      if (des === ctx.me.designation) return ctx.out(formatOperative(ctx.me))
      ctx.require('handler')
      ctx.out(formatOperative(await findOperative(ctx, des ?? undefined)))
    },
    async complete(c) {
      try {
        return (await c.session.fs.registry()).map((o) => o.designation)
      } catch {
        return []
      }
    },
  },
  {
    name: 'provision',
    group: 'command',
    min: 'archon',
    summary: 'Create an operative and issue an access code',
    usage: 'provision <A-NN|H-NN|S-NN> [--callsign X] [--handler H-NN] [--origin "..."]',
    valueFlags: ['callsign', 'handler', 'origin'],
    man: 'Creates an operative. The tier comes from the prefix (A archon, H handler, S sparrow). Sparrows need a handler. The access code is shown exactly once.',
    async run(ctx) {
      const des = ctx.args[0] ? normalizeDesignation(ctx.args[0]) : null
      if (!des) throw new ShellError(`usage: ${this.usage}`)
      const tier: Tier = des.startsWith('A') ? 'archon' : des.startsWith('H') ? 'handler' : 'sparrow'
      let handler_id: string | null = null
      if (tier === 'sparrow') {
        const h = ctx.flag('handler') ?? (await ctx.ask('Handler (H-NN):'))
        const ho = await findOperative(ctx, h)
        if (ho.tier !== 'handler') throw new ShellError(`${ho.designation} is not a handler`)
        handler_id = ho.id
      }
      const origin = ctx.flag('origin') ?? ((await ctx.ask('Recruited from (how the world thinks they died):')).trim() || null)
      if (!(await ctx.confirm(`Provision ${des} as ${tier.toUpperCase()}?`))) return
      const res = await ctx.task(
        `PROVISIONING ${des}`,
        ctx.api.provisionOperative({ designation: des, tier, callsign: ctx.flag('callsign') ?? null, handler_id, recruited_from: origin }),
      )
      ctx.fs.invalidate('registry', 'contacts')
      ctx.out(box([`ACCESS CODE — ${res.designation} — SHOWN ONCE`, '', `    ${res.access_code}`, '', 'Deliver by hand. It will not be displayed again.']), 'warn')
    },
  },
  {
    name: 'expunge',
    group: 'command',
    min: 'archon',
    summary: 'Expunge an operative',
    usage: 'expunge <DESIGNATION>',
    async run(ctx) {
      const o = await findOperative(ctx, ctx.args[0])
      ctx.out(`!! Expunging ${o.designation} revokes all access and strikes their record for everyone below Archon.`, 'warn')
      const typed = await ctx.ask(`Type ${o.designation} to confirm:`)
      if (normalizeDesignation(typed) !== o.designation) return ctx.out('Mismatch. Nothing done.', 'dim')
      await ctx.task(`EXPUNGING ${o.designation}`, ctx.api.revokeOperative(o.id, 'expunge'))
      ctx.fs.invalidate('registry', 'contacts')
      ctx.out(`${o.designation} no longer exists.`, 'ok')
    },
  },
  {
    name: 'reinstate',
    group: 'command',
    min: 'archon',
    summary: 'Reinstate an expunged operative (as DORMANT)',
    usage: 'reinstate <DESIGNATION>',
    async run(ctx) {
      const o = await findOperative(ctx, ctx.args[0])
      if (!(await ctx.confirm(`Reinstate ${o.designation}?`))) return
      await ctx.task(`REINSTATING ${o.designation}`, ctx.api.revokeOperative(o.id, 'reinstate'))
      ctx.fs.invalidate('registry', 'contacts')
      ctx.out(`${o.designation} reinstated as DORMANT.`, 'ok')
    },
  },
  {
    name: 'resetcode',
    group: 'command',
    min: 'archon',
    summary: "Issue a new access code (old one stops working)",
    usage: 'resetcode <DESIGNATION>',
    async run(ctx) {
      const o = await findOperative(ctx, ctx.args[0])
      if (!(await ctx.confirm(`Revoke ${o.designation}'s access code and issue a new one?`))) return
      const res = await ctx.task(`REKEYING ${o.designation}`, ctx.api.revokeOperative(o.id, 'reset-code'))
      if (res.access_code) ctx.out(box([`NEW ACCESS CODE — ${o.designation} — SHOWN ONCE`, '', `    ${res.access_code}`]), 'warn')
    },
  },
  {
    name: 'audit',
    group: 'command',
    min: 'archon',
    summary: 'Read the audit record',
    usage: 'audit [-n N] [--actor A-07] [--action X] [--entity Y]',
    valueFlags: ['n', 'actor', 'action', 'entity'],
    async run(ctx) {
      let rows = await ctx.task('READING AUDIT RECORD', ctx.api.listAudit())
      const actor = ctx.flag('actor')?.toUpperCase()
      const action = ctx.flag('action')?.toUpperCase()
      const entity = ctx.flag('entity')?.toLowerCase()
      if (actor) rows = rows.filter((r) => r.actor_designation === actor)
      if (action) rows = rows.filter((r) => r.action.includes(action))
      if (entity) rows = rows.filter((r) => r.entity.includes(entity))
      rows = rows.slice(0, Number(ctx.flag('n') ?? 25))
      if (!rows.length) return ctx.out('No matching entries.', 'dim')
      ctx.out(formatAudit(rows))
    },
  },
]
