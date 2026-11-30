import type { Command, Ctx } from '../session'
import { ShellError } from '../errors'
import { SYS_FILES } from '../sysfiles'

interface Host {
  ip: string
  name: string
  dark?: boolean
  down?: boolean
  base: number
}

const HOSTS: Host[] = SYS_FILES.hosts
  .split('\n')
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => {
    const [ip, name] = l.split(/\s+/)
    return { ip, name, dark: name.startsWith('wren'), down: name.startsWith('osprey'), base: 30 + (ip.charCodeAt(ip.length - 1) % 9) * 11 }
  })

function lookup(target: string): Host {
  const t = target.toLowerCase()
  const h = HOSTS.find((x) => x.ip === t || x.name === t || x.name.split('.')[0] === t)
  if (!h) throw new ShellError(`${target}: Name or service not known (ARCHON transport only; see /sys/hosts)`)
  return h
}

const jitter = (base: number) => (base + Math.random() * base * 0.35).toFixed(1)

const hostNames = () => HOSTS.map((h) => h.name.split('.')[0])

export const netCommands: Command[] = [
  {
    name: 'ping',
    group: 'network',
    summary: 'Probe a relay or core host',
    usage: 'ping [-c N] <host>',
    valueFlags: ['c'],
    async run(ctx) {
      const [target] = ctx.args
      if (!target) throw new ShellError('usage: ping [-c N] <host>')
      const h = lookup(target)
      const n = Math.min(20, Number(ctx.flag('c') ?? 4))
      if (h.dark) {
        ctx.out(`PING ${h.name} (${h.ip}): REFUSED BY POLICY — dark relays do not answer, and are not asked.`, 'warn')
        return
      }
      ctx.out(`PING ${h.name} (${h.ip}) 56(84) bytes of data.`)
      let ok = 0
      for (let i = 1; i <= n && !ctx.cancelled(); i++) {
        await ctx.sleep(450)
        if (h.down) ctx.out(`From ${h.ip} icmp_seq=${i} Destination Host Unreachable (maintenance)`, 'err')
        else {
          ok++
          ctx.out(`64 bytes from ${h.ip}: icmp_seq=${i} ttl=61 time=${jitter(h.base)} ms`)
        }
      }
      ctx.out(`--- ${h.name} ping statistics ---`, 'dim')
      ctx.out(`${n} packets transmitted, ${ok} received, ${Math.round(((n - ok) / n) * 100)}% packet loss`, 'dim')
    },
    complete: () => hostNames(),
  },
  {
    name: 'traceroute',
    aliases: ['trace', 'tracert'],
    group: 'network',
    summary: 'Trace the route to a host through ARCHON transport',
    usage: 'traceroute <host>',
    async run(ctx) {
      const [target] = ctx.args
      if (!target) throw new ShellError('usage: traceroute <host>')
      const h = lookup(target)
      ctx.out(`traceroute to ${h.name} (${h.ip}), 16 hops max, onion-wrapped`)
      const hops = [
        ['10.0.0.1', 'local gateway'],
        ['* * *', 'commercial carrier (masked)'],
        ['* * *', 'commercial carrier (masked)'],
        ['10.47.0.1', 'kestrel.relay.archon'],
        ...(h.dark ? [['* * *', 'no reply (by design)']] : [[h.ip, h.name]]),
      ]
      let t = 2
      for (let i = 0; i < hops.length && !ctx.cancelled(); i++) {
        await ctx.sleep(380)
        const [ip, label] = hops[i]
        t += 4 + Math.random() * 12
        ctx.out(ip.startsWith('*') ? `${String(i + 1).padStart(2)}  ${ip}   ${label}` : `${String(i + 1).padStart(2)}  ${ip.padEnd(13)} ${t.toFixed(1)} ms   ${label}`)
      }
    },
    complete: () => hostNames(),
  },
  {
    name: 'uplink',
    aliases: ['relays', 'netstat'],
    group: 'network',
    summary: 'Relay status',
    usage: 'uplink',
    async run(ctx) {
      await ctx.slow(SYS_FILES.uplink.split('\n'), 70)
    },
  },
  {
    name: 'maxim',
    aliases: ['fortune'],
    group: 'network',
    summary: 'A maxim from the program',
    usage: 'maxim',
    run(ctx) {
      const all = SYS_FILES.maxims.split('\n')
      ctx.out(`“${all[Math.floor(Math.random() * all.length)]}”`, 'hl')
    },
  },
  {
    name: 'burn',
    group: 'network',
    summary: 'Burn the screen (clear, with ceremony)',
    usage: 'burn',
    async run(ctx: Ctx) {
      const lines = ctx.session.getState().lines.slice(-30)
      for (const ch of ['░', '▒', '▓', '█', ' ']) {
        lines.forEach((l) => ctx.session.replace(l.id, l.text.replace(/\S/g, ch), 'warn'))
        await ctx.sleep(90)
      }
      ctx.session.clear()
    },
  },
  {
    name: 'sudo',
    group: 'network',
    hidden: true,
    summary: '',
    usage: 'sudo <anything>',
    run(ctx) {
      ctx.out(`sudo: ARCHON does not delegate, ${ctx.me.designation}. Clearance is a tier, not a password.`, 'err')
    },
  },
  {
    name: 'su',
    group: 'network',
    hidden: true,
    summary: '',
    usage: 'su',
    run: (ctx) => ctx.out('su: identity is bound to your cipher. There is no one else to become.', 'err'),
  },
  {
    name: 'hack',
    aliases: ['exploit', 'nmap', 'hydra', 'metasploit'],
    group: 'network',
    hidden: true,
    summary: '',
    usage: 'hack',
    run: (ctx) => ctx.out('There is nothing to break into. You are already inside.', 'dim'),
  },
  {
    name: 'kael',
    group: 'network',
    hidden: true,
    summary: '',
    usage: 'kael',
    run: (ctx) => ctx.out('Kael does not repeat instructions.', 'hl'),
  },
]
