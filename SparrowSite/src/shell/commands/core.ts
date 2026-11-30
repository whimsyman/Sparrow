import type { Command, Ctx } from '../session'
import { dtg, zulu } from '../../lib/format'
import { box, table, wrap } from '../text'
import { SYS_FILES } from '../sysfiles'

const GROUPS: Record<Command['group'], string> = {
  core: 'SESSION',
  files: 'FILES & RECORDS',
  records: 'DOCUMENTS',
  operations: 'OPERATIONS',
  comms: 'COMMUNICATIONS',
  command: 'COMMAND (RESTRICTED)',
  network: 'NETWORK & UTILITIES',
}

const SECTIONS: Record<string, string> = {
  desk: '/desk',
  directives: '/directives',
  transmissions: '/transmissions',
  comms: '/transmissions',
  archive: '/archive',
  registry: '/registry',
  personnel: '/registry',
  command: '/command',
  console: '/console',
}

function uptime(ctx: Ctx) {
  const s = Math.floor((Date.now() - ctx.session.startedAt) / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`
}

export const coreCommands: Command[] = [
  {
    name: 'help',
    aliases: ['?'],
    group: 'core',
    summary: 'List commands available at your clearance',
    usage: 'help [command]',
    run(ctx) {
      const [topic] = ctx.args
      if (topic) {
        const c = ctx.session.commands.get(topic.toLowerCase())
        if (!c) throw new Error(`no help for ${topic}`)
        ctx.out([`${c.name} — ${c.summary}`, `usage: ${c.usage}`, `more:  man ${c.name}`])
        return
      }
      const seen = new Set<Command>()
      const byGroup = new Map<string, Command[]>()
      for (const c of ctx.session.commands.values()) {
        if (seen.has(c) || c.hidden || !ctx.session.allowed(c)) continue
        seen.add(c)
        const list = byGroup.get(c.group) ?? []
        list.push(c)
        byGroup.set(c.group, list)
      }
      for (const [g, label] of Object.entries(GROUPS)) {
        const list = byGroup.get(g)
        if (!list?.length) continue
        ctx.out(label, 'head')
        ctx.out(table(list.sort((a, b) => a.name.localeCompare(b.name)).map((c) => ['  ' + c.name, c.summary])))
        ctx.out('')
      }
      ctx.out('Pipes (|), redirection to ~/ (> >>), sequences (; &&), Tab completion, ↑/↓ history, Ctrl+C, Ctrl+L.', 'dim')
    },
    complete: (c) => [...new Set([...c.session.commands.values()].filter((x) => !x.hidden && c.session.allowed(x)).map((x) => x.name))],
  },
  {
    name: 'man',
    group: 'core',
    summary: 'Manual page for a command',
    usage: 'man <command>',
    run(ctx) {
      const [topic] = ctx.args
      if (!topic) throw new Error('What manual page do you want?')
      const c = ctx.session.commands.get(topic.toLowerCase())
      if (!c) throw new Error(`No manual entry for ${topic}`)
      ctx.out(`${c.name.toUpperCase()}(1)              ARCHON OPERATOR MANUAL              ${c.name.toUpperCase()}(1)`, 'head')
      ctx.out(['', 'NAME', `    ${c.name} — ${c.summary}`, '', 'SYNOPSIS', `    ${c.usage}`])
      if (c.aliases?.length) ctx.out(['', 'ALIASES', `    ${c.aliases.join(', ')}`])
      ctx.out(['', 'CLEARANCE', `    ${(c.min ?? 'sparrow').toUpperCase()} and above`])
      if (c.man) ctx.out(['', 'DESCRIPTION', ...wrap(c.man, 74).map((l) => '    ' + l)])
    },
    complete: (c) => [...new Set([...c.session.commands.values()].filter((x) => !x.hidden).map((x) => x.name))],
  },
  {
    name: 'clear',
    aliases: ['cls'],
    group: 'core',
    summary: 'Clear the screen',
    usage: 'clear',
    run: (ctx) => ctx.session.clear(),
  },
  {
    name: 'history',
    group: 'core',
    summary: 'Command history for this session',
    usage: 'history [-c]',
    man: 'Lists previous commands. -c clears the history. History is kept for this browser tab only.',
    run(ctx) {
      if (ctx.has('c')) {
        ctx.session.history.length = 0
        return
      }
      ctx.out(ctx.session.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`))
    },
  },
  {
    name: 'echo',
    group: 'core',
    summary: 'Print text',
    usage: 'echo [text...]',
    run: (ctx) => ctx.out(ctx.args.join(' ')),
  },
  {
    name: 'date',
    group: 'core',
    summary: 'Station time (UTC) and date-time group',
    usage: 'date',
    run(ctx) {
      const now = new Date()
      ctx.out([`${now.toUTCString().replace('GMT', 'UTC')}`, `DTG ${dtg(now)}`])
    },
  },
  {
    name: 'whoami',
    group: 'core',
    summary: 'Your designation',
    usage: 'whoami',
    run: (ctx) => ctx.out(ctx.me.designation),
  },
  {
    name: 'id',
    group: 'core',
    summary: 'Your identity, tier and handler',
    usage: 'id',
    run(ctx) {
      const m = ctx.me
      ctx.out(
        `uid=${m.designation} tier=${m.tier.toUpperCase()} status=${m.status} handler=${m.handler_designation ?? 'none'} callsign=${m.callsign ?? 'none'} aal=2`,
      )
    },
  },
  {
    name: 'uname',
    group: 'core',
    summary: 'System identification',
    usage: 'uname [-a]',
    run(ctx) {
      ctx.out(ctx.has('a') ? 'ARCHON kestrel-term 6.19.4-sec #7731-ORCON SMP PREEMPT_RT x86_64 KSH-ARCHON/4.11' : 'ARCHON')
    },
  },
  {
    name: 'uptime',
    group: 'core',
    summary: 'Session uptime',
    usage: 'uptime',
    run: (ctx) => ctx.out(`${zulu(new Date().toISOString())}  session up ${uptime(ctx)}  ·  relay KESTREL  ·  1 operator`),
  },
  {
    name: 'motd',
    group: 'core',
    summary: 'Message of the day',
    usage: 'motd',
    run: (ctx) => ctx.out(SYS_FILES.motd),
  },
  {
    name: 'env',
    aliases: ['printenv'],
    group: 'core',
    summary: 'Session environment',
    usage: 'env',
    run: (ctx) => ctx.out(Object.entries(ctx.session.env).map(([k, v]) => `${k}=${v}`)),
  },
  {
    name: 'export',
    group: 'core',
    summary: 'Set a session variable',
    usage: 'export NAME=value',
    run(ctx) {
      for (const a of ctx.args) {
        const m = a.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/)
        if (!m) throw new Error(`invalid assignment: ${a}`)
        if (['USER', 'TIER', 'HOME', 'CLASSIFICATION'].includes(m[1])) throw new Error(`${m[1]}: read-only variable`)
        ctx.session.env[m[1]] = m[2]
      }
    },
  },
  {
    name: 'open',
    aliases: ['goto'],
    group: 'core',
    summary: 'Open a section or record in the main view',
    usage: 'open <section | path>',
    man: 'Sections: desk, directives, transmissions, archive, registry, command. A path such as /archive/ARC-DOC-0007 or /directives/SPR-DIR-2026-0041 opens that record.',
    async run(ctx) {
      const [target] = ctx.args
      if (!target) throw new Error(`usage: ${this.usage}`)
      const section = SECTIONS[target.toLowerCase()]
      if (section) {
        ctx.session.host.navigate(section)
        ctx.out(`→ ${section}`, 'dim')
        return
      }
      const path = ctx.fs.resolve(ctx.session.cwd, target)
      const e = await ctx.fs.stat(path)
      if (!e) throw new Error(`${target}: No such file or directory`)
      const [top] = e.path.split('/').filter(Boolean)
      let to: string | null = null
      if (top === 'archive' && e.kind === 'file') to = `/archive/${(await ctx.fs.archive()).find((d) => d.control_no === e.name)?.id}`
      if (top === 'directives' && e.kind === 'file') to = `/directives/${(await ctx.fs.directives()).find((d) => d.control_no === e.name)?.id}`
      if (top === 'subjects' && e.kind === 'file') to = `/subjects/${(await ctx.fs.subjects()).find((s) => s.codename === e.name)?.id}`
      if (!to && e.kind === 'dir') to = SECTIONS[e.name] ?? null
      if (!to) throw new Error(`${target}: no view for this record`)
      ctx.session.host.navigate(to)
      ctx.out(`→ ${to}`, 'dim')
    },
    complete: () => Object.keys(SECTIONS),
  },
  {
    name: 'lock',
    group: 'core',
    summary: 'Lock the terminal (cipher to resume)',
    usage: 'lock',
    run: (ctx) => ctx.session.host.lock(),
  },
  {
    name: 'seal',
    aliases: ['logout'],
    group: 'core',
    summary: 'Sign out and clear this terminal',
    usage: 'seal',
    async run(ctx) {
      await ctx.slow(['FLUSHING LOCAL STATE ...', 'REVOKING SESSION TOKEN ...', 'SEALED.'], 160, 'warn')
      await ctx.session.host.seal()
    },
  },
  {
    name: 'exit',
    aliases: ['quit'],
    group: 'core',
    summary: 'Close the console',
    usage: 'exit',
    run: (ctx) => ctx.session.host.closeConsole(),
  },
  {
    name: 'status',
    aliases: ['sitrep'],
    group: 'core',
    summary: 'Situation report: directives, comms, relays',
    usage: 'status',
    async run(ctx) {
      const [dirs, tx] = await ctx.task('COMPILING SITREP', Promise.all([ctx.fs.directives(), ctx.fs.transmissions()]))
      const count = (s: string) => dirs.filter((d) => d.status === s).length
      const unread = tx.filter((t) => t.recipient_designation === ctx.me.designation && !t.read_at).length
      const flash = dirs.filter((d) => d.priority === 'FLASH' && d.status !== 'CONCLUDED' && d.status !== 'ABORTED')
      ctx.out(
        box([
          `SITREP  ${dtg(new Date())}  ·  ${ctx.me.designation} (${ctx.me.tier.toUpperCase()})`,
          '',
          `DIRECTIVES   issued ${count('ISSUED')}  ·  acknowledged ${count('ACKNOWLEDGED')}  ·  in progress ${count('IN_PROGRESS')}`,
          `             concluded ${count('CONCLUDED')}  ·  aborted ${count('ABORTED')}`,
          `FLASH        ${flash.length ? flash.map((d) => d.control_no).join(', ') : 'none open'}`,
          `COMMS        ${unread} unread`,
          `UPLINK       KESTREL primary · OSPREY maintenance · WREN dark`,
          `SESSION      up ${uptime(ctx)} · idle lock 10 min`,
        ]),
      )
    },
  },
]
