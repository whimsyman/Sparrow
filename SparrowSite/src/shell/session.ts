// ARCHON//SHELL session: scrollback, history, prompts, and the command runner.
// One session per signed-in terminal, shared by the console page and the drop-down.

import type { QueryClient } from '@tanstack/react-query'
import type { AuthBackend, DataApi } from '../data/api'
import type { DocType } from '../lib/docs'
import type { Operative, Tier } from '../lib/types'
import { TIER_RANK } from '../lib/types'
import { ShellError } from './errors'
import { Vfs } from './vfs'

export type LineKind = 'in' | 'out' | 'err' | 'sys' | 'ok' | 'dim' | 'warn' | 'head' | 'hl'

export interface Line {
  id: number
  kind: LineKind
  text: string
}

export interface EditRequest {
  /** Shown in the editor title bar. */
  path: string
  body: string
  /** Archive documents also have a title, classification, type and region. */
  title?: string
  tier?: Tier
  docType?: DocType
  region?: string | null
  readOnly?: boolean
}

export interface EditResult {
  body: string
  title?: string
  tier?: Tier
  docType?: DocType
  region?: string | null
}

export interface PromptRequest {
  label: string
  secret: boolean
  resolve(value: string | null): void
}

export interface Flags {
  _: string[]
  [flag: string]: string | boolean | string[]
}

export interface Command {
  name: string
  aliases?: string[]
  /** One line for `help`. */
  summary: string
  usage: string
  /** Long text for `man`. */
  man?: string
  group: 'core' | 'files' | 'records' | 'operations' | 'comms' | 'command' | 'network'
  min?: Tier
  /** Flags that take a value (`-n 5`, `--priority FLASH`). */
  valueFlags?: string[]
  /** Hidden from `help` (easter eggs). */
  hidden?: boolean
  run(ctx: Ctx): Promise<void> | void
  /** Tab completion for argument `index` (0-based, after the command). */
  complete?(ctx: CompleteCtx, index: number, partial: string): Promise<string[]> | string[]
}

export interface CompleteCtx {
  session: ShellSession
  args: string[]
}

export { ShellError } from './errors'

export interface Ctx {
  me: Operative
  api: DataApi
  session: ShellSession
  fs: Vfs
  flags: Flags
  args: string[]
  /** Lines piped in from the previous command, or null at the head of a pipeline. */
  stdin: string[] | null
  out(text?: string | string[], kind?: LineKind): void
  err(text: string): void
  sleep(ms: number): Promise<void>
  /** Print lines one at a time for effect. */
  slow(lines: string[], ms?: number, kind?: LineKind): Promise<void>
  /** Show "label ...", then "label ... OK" / "FAILED" when the work settles. */
  task<T>(label: string, work: Promise<T>): Promise<T>
  ask(label: string, secret?: boolean): Promise<string>
  confirm(label: string): Promise<boolean>
  edit(req: EditRequest): Promise<EditResult | null>
  flag(name: string): string | undefined
  has(name: string): boolean
  /** Throws INSUFFICIENT CLEARANCE below the given tier. */
  require(tier: Tier): void
  cancelled(): boolean
}

export interface ShellHost {
  me: Operative
  api: DataApi
  auth: AuthBackend
  qc: QueryClient
  navigate(to: string): void
  lock(): void
  seal(): Promise<void>
  /** Close the drop-down, or leave the console page. */
  closeConsole(): void
}

interface State {
  lines: Line[]
  cwd: string
  busy: boolean
  prompt: PromptRequest | null
  editor: (EditRequest & { resolve(r: EditResult | null): void }) | null
  dropOpen: boolean
}

const MAX_LINES = 4000
const HISTORY_MAX = 300

export class ShellSession {
  readonly host: ShellHost
  readonly fs: Vfs
  readonly commands = new Map<string, Command>()
  readonly startedAt = Date.now()
  history: string[] = []
  env: Record<string, string>
  private state: State
  private listeners = new Set<() => void>()
  private seq = 1
  private abort = false
  private queue: string[] = []
  private booted = false

  constructor(host: ShellHost, commands: Command[]) {
    this.host = host
    this.fs = new Vfs(host)
    for (const c of commands) {
      this.commands.set(c.name, c)
      for (const a of c.aliases ?? []) this.commands.set(a, c)
    }
    const home = `/home/${host.me.designation}`
    this.env = {
      USER: host.me.designation,
      TIER: host.me.tier.toUpperCase(),
      HOME: home,
      SHELL: '/bin/ksh-archon',
      TERM: 'vt220-sec',
      UPLINK: 'RELAY-7 (KESTREL)',
      CLASSIFICATION: 'ABOVE TOP SECRET // ORCON',
    }
    this.state = { lines: [], cwd: home, busy: false, prompt: null, editor: null, dropOpen: false }
    this.history = loadHistory(host.me.designation)
  }

  // --- store -------------------------------------------------------------
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getState = () => this.state
  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((l) => l())
  }

  get cwd() {
    return this.state.cwd
  }
  setCwd(path: string) {
    this.set({ cwd: path })
  }
  setDropOpen(open: boolean) {
    this.set({ dropOpen: open })
  }
  toggleDrop() {
    this.set({ dropOpen: !this.state.dropOpen })
  }

  print(text: string | string[] = '', kind: LineKind = 'out'): number {
    const parts = (Array.isArray(text) ? text : [text]).flatMap((t) => t.split('\n'))
    let lines = this.state.lines
    let last = 0
    lines = lines.concat(
      parts.map((t) => {
        last = this.seq++
        return { id: last, kind, text: t }
      }),
    )
    if (lines.length > MAX_LINES) lines = lines.slice(lines.length - MAX_LINES)
    this.set({ lines })
    return last
  }
  replace(id: number, text: string, kind?: LineKind) {
    this.set({ lines: this.state.lines.map((l) => (l.id === id ? { ...l, text, kind: kind ?? l.kind } : l)) })
  }
  clear() {
    this.set({ lines: [] })
  }

  promptString(): string {
    const home = this.env.HOME
    const cwd = this.state.cwd === home ? '~' : this.state.cwd.startsWith(home + '/') ? '~' + this.state.cwd.slice(home.length) : this.state.cwd
    return `${this.host.me.designation}@archon:${cwd}$`
  }

  // --- interaction ---------------------------------------------------------
  /** Called by the UI when the operative presses Enter. */
  submit(raw: string) {
    const p = this.state.prompt
    if (p) {
      this.print(`${p.label} ${p.secret ? '•'.repeat(raw.length) : raw}`, 'in')
      this.set({ prompt: null })
      p.resolve(raw)
      return
    }
    if (this.state.busy) {
      // Typeahead: run it when the current command finishes.
      this.queue.push(raw)
      return
    }
    this.print(`${this.promptString()} ${raw}`, 'in')
    const line = raw.trim()
    if (!line) return
    if (this.history[this.history.length - 1] !== line) {
      this.history.push(line)
      if (this.history.length > HISTORY_MAX) this.history.shift()
      saveHistory(this.host.me.designation, this.history)
    }
    void this.execute(line)
  }

  /** Ctrl+C. */
  interrupt() {
    const p = this.state.prompt
    if (p) {
      this.set({ prompt: null })
      this.print(`${p.label} ^C`, 'in')
      p.resolve(null)
      return
    }
    if (this.state.busy) {
      this.abort = true
      this.print('^C', 'dim')
    }
  }

  finishEdit(result: EditResult | null) {
    const ed = this.state.editor
    if (!ed) return
    this.set({ editor: null })
    ed.resolve(result)
  }

  /** Startup banner, printed once per session. */
  async boot() {
    if (this.booted) return
    this.booted = true
    const { me } = this.host
    const ctx = this.makeCtx([], null, null)
    await ctx.slow(
      [
        'ARCHON SECURE OPERATING ENVIRONMENT  ·  KSH-ARCHON 4.11',
        `ESTABLISHING UPLINK ${this.env.UPLINK} ........ CARRIER OK`,
        'NEGOTIATING CIPHER SUITE ........................ AES-GCM/X25519',
        `IDENTITY ${me.designation} · TIER ${me.tier.toUpperCase()} · SESSION AAL2 VERIFIED`,
      ],
      90,
      'dim',
    )
    this.print('')
    this.print('  █▀▀ █▀█ ▄▀█ █▀█ █▀█ █▀█ █ █ █', 'head')
    this.print('  ▄▄█ █▀▀ █▀█ █▀▄ █▀▄ █▄█ ▀▄▀▄▀   ARCHON//SHELL', 'head')
    this.print('')
    this.print('  All input on this terminal is recorded. If you can tell it was SPARROW,', 'dim')
    this.print('  it wasn\'t SPARROW.  Type "help" for commands, "man <cmd>" for detail.', 'dim')
    this.print('')
    try {
      const tx = await this.host.api.listTransmissions()
      const unread = tx.filter((t) => t.recipient_designation === me.designation && !t.read_at).length
      if (unread) this.print(`  You have ${unread} unread transmission${unread === 1 ? '' : 's'}. Type "mail".`, 'warn')
    } catch {
      /* not fatal */
    }
  }

  // --- execution ------------------------------------------------------------
  async execute(line: string) {
    this.set({ busy: true })
    this.abort = false
    try {
      for (const { pipeline, onlyIfOk } of splitSequence(line)) {
        const ok = await this.runPipeline(pipeline)
        if (this.abort) break
        if (!ok && onlyIfOk) break
      }
    } finally {
      this.set({ busy: false })
    }
    if (this.abort) this.queue.length = 0
    const next = this.queue.shift()
    if (next !== undefined) this.submit(next)
  }

  private async runPipeline(source: string): Promise<boolean> {
    const { stages, redirect } = splitPipeline(source)
    let stdin: string[] | null = null
    for (let i = 0; i < stages.length; i++) {
      const last = i === stages.length - 1
      const capture: string[] | null = last && !redirect ? null : []
      const tokens = tokenize(stages[i]).map((t) => this.expand(t))
      if (!tokens.length) continue
      const [name, ...rest] = tokens
      const cmd = this.commands.get(name.toLowerCase())
      if (!cmd) {
        this.print(`ksh: ${name}: command not found`, 'err')
        return false
      }
      if (cmd.min && TIER_RANK[this.host.me.tier] < TIER_RANK[cmd.min]) {
        this.print(`ksh: ${cmd.name}: INSUFFICIENT CLEARANCE (${cmd.min.toUpperCase()} REQUIRED)`, 'err')
        this.recordDenial(stages[i])
        return false
      }
      const flags = parseFlags(rest, cmd.valueFlags ?? [])
      const ctx = this.makeCtx(flags._, flags, stdin, capture)
      try {
        await cmd.run(ctx)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        this.print(`${cmd.name}: ${msg}`, 'err')
        if (/INSUFFICIENT CLEARANCE|Permission denied/i.test(msg)) this.recordDenial(stages[i])
        return false
      }
      if (this.abort) return false
      stdin = capture
    }
    if (redirect && stdin) {
      try {
        await this.fs.writeHome(this.fs.resolve(this.cwd, redirect.path), stdin.join('\n'), redirect.append)
      } catch (e) {
        this.print(`ksh: ${e instanceof Error ? e.message : String(e)}`, 'err')
        return false
      }
    }
    return true
  }

  private lastDenial = new Map<string, number>()
  /** Refused commands go to the audit record (at most once a minute per command). */
  private recordDenial(stage: string) {
    const command = stage.trim().slice(0, 60)
    const now = Date.now()
    if (now - (this.lastDenial.get(command) ?? 0) < 60_000) return
    this.lastDenial.set(command, now)
    this.print('Access attempt entered in the audit record.', 'dim')
    void this.host.auth.record('ACCESS_DENIED', { command }).catch(() => {})
  }

  private expand(token: string): string {
    if (token === '~' || token.startsWith('~/')) token = this.env.HOME + token.slice(1)
    return token.replace(/\$([A-Z_]+)/g, (m, k: string) => this.env[k] ?? m)
  }

  makeCtx(args: string[], flags: Flags | null, stdin: string[] | null, capture: string[] | null = null): Ctx {
    const f = flags ?? { _: args }
    const session = this
    const out = (text: string | string[] = '', kind: LineKind = 'out') => {
      const parts = (Array.isArray(text) ? text : [text]).flatMap((t) => t.split('\n'))
      if (capture) capture.push(...parts)
      else session.print(parts, kind)
    }
    const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, session.abort ? 0 : ms))
    return {
      me: session.host.me,
      api: session.host.api,
      session,
      fs: session.fs,
      flags: f,
      args,
      stdin,
      out,
      err: (text) => session.print(text, 'err'),
      sleep,
      async slow(lines, ms = 45, kind = 'out') {
        for (const l of lines) {
          if (session.abort) return
          out(l, kind)
          if (!capture) await sleep(ms)
        }
      },
      async task(label, work) {
        if (capture) return work
        const id = session.print(`${label} ...`, 'dim')
        try {
          const v = await work
          session.replace(id, `${label} ... OK`, 'dim')
          return v
        } catch (e) {
          session.replace(id, `${label} ... FAILED`, 'err')
          throw e
        }
      },
      ask(label, secret = false) {
        return new Promise((resolve, reject) => {
          session.set({
            prompt: {
              label,
              secret,
              resolve: (v) => (v === null ? reject(new ShellError('INTERRUPTED')) : resolve(v)),
            },
          })
        })
      },
      async confirm(label) {
        const v = await this.ask(`${label} [y/N]`)
        return /^y(es)?$/i.test(v.trim())
      },
      edit(req) {
        return new Promise((resolve) => session.set({ editor: { ...req, resolve } }))
      },
      flag(name) {
        const v = f[name]
        return typeof v === 'string' ? v : undefined
      },
      has(name) {
        return f[name] !== undefined
      },
      require(tier) {
        if (TIER_RANK[session.host.me.tier] < TIER_RANK[tier]) throw new ShellError(`INSUFFICIENT CLEARANCE (${tier.toUpperCase()} REQUIRED)`)
      },
      cancelled: () => session.abort,
    }
  }

  // --- completion -----------------------------------------------------------
  async complete(input: string): Promise<{ value: string; options: string[] }> {
    const amp = input.lastIndexOf('&&')
    const segStart = Math.max(input.lastIndexOf('|') + 1, input.lastIndexOf(';') + 1, amp >= 0 ? amp + 2 : 0)
    const head = input.slice(0, segStart)
    const seg = input.slice(segStart).replace(/^\s+/, '')
    const lead = input.slice(segStart, input.length - seg.length)
    const tokens = tokenize(seg)
    const endsWithSpace = /\s$/.test(seg)
    if (endsWithSpace || !tokens.length) tokens.push('')
    const partial = tokens[tokens.length - 1]

    let options: string[]
    if (tokens.length === 1) {
      options = [...new Set([...this.commands.values()].filter((c) => !c.hidden && this.allowed(c)).flatMap((c) => [c.name, ...(c.aliases ?? [])]))]
        .filter((n) => n.startsWith(partial.toLowerCase()))
        .sort()
    } else {
      const cmd = this.commands.get(tokens[0].toLowerCase())
      const index = tokens.length - 2
      if (cmd?.complete) {
        options = (await cmd.complete({ session: this, args: tokens.slice(1) }, index, partial)).filter((o) =>
          o.toLowerCase().startsWith(partial.toLowerCase()),
        )
      } else {
        options = await this.fs.completePath(this.cwd, partial)
      }
    }
    if (!options.length) return { value: input, options: [] }
    const common = commonPrefix(options)
    const base = head + lead + seg.slice(0, seg.length - partial.length)
    if (options.length === 1) {
      const done = options[0]
      return { value: base + quoteIfNeeded(done) + (done.endsWith('/') ? '' : ' '), options: [] }
    }
    return { value: base + (common.length > partial.length ? common : partial), options }
  }

  allowed(c: Command) {
    return !c.min || TIER_RANK[this.host.me.tier] >= TIER_RANK[c.min]
  }
}

// ---------------------------------------------------------------------------
// parsing
// ---------------------------------------------------------------------------
export function tokenize(src: string): string[] {
  const out: string[] = []
  let cur = ''
  let quote: '"' | "'" | null = null
  let has = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quote) {
      if (c === quote) quote = null
      else if (c === '\\' && quote === '"' && i + 1 < src.length) cur += src[++i]
      else cur += c
    } else if (c === '"' || c === "'") {
      quote = c
      has = true
    } else if (/\s/.test(c)) {
      if (cur || has) out.push(cur)
      cur = ''
      has = false
    } else if (c === '\\' && i + 1 < src.length) {
      cur += src[++i]
    } else cur += c
  }
  if (cur || has) out.push(cur)
  return out
}

/** Split on ; and && outside quotes. */
function splitSequence(line: string): { pipeline: string; onlyIfOk: boolean }[] {
  const parts: { pipeline: string; onlyIfOk: boolean }[] = []
  let cur = ''
  let quote: string | null = null
  let nextOnlyIfOk = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quote) {
      if (c === quote) quote = null
      cur += c
    } else if (c === '"' || c === "'") {
      quote = c
      cur += c
    } else if (c === ';' || (c === '&' && line[i + 1] === '&')) {
      parts.push({ pipeline: cur, onlyIfOk: nextOnlyIfOk })
      nextOnlyIfOk = c === '&'
      if (c === '&') i++
      cur = ''
    } else cur += c
  }
  parts.push({ pipeline: cur, onlyIfOk: nextOnlyIfOk })
  return parts.filter((p) => p.pipeline.trim())
}

function splitPipeline(src: string): { stages: string[]; redirect: { path: string; append: boolean } | null } {
  const stages: string[] = []
  let cur = ''
  let quote: string | null = null
  let redirect: { path: string; append: boolean } | null = null
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quote) {
      if (c === quote) quote = null
      cur += c
    } else if (c === '"' || c === "'") {
      quote = c
      cur += c
    } else if (c === '|') {
      stages.push(cur)
      cur = ''
    } else if (c === '>') {
      const append = src[i + 1] === '>'
      const path = tokenize(src.slice(i + (append ? 2 : 1)))[0]
      if (path) redirect = { path, append }
      break
    } else cur += c
  }
  stages.push(cur)
  return { stages: stages.filter((s) => s.trim()), redirect }
}

function parseFlags(tokens: string[], valueFlags: string[]): Flags {
  const flags: Flags = { _: [] }
  const takes = new Set(valueFlags)
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t === '--') {
      flags._.push(...tokens.slice(i + 1))
      break
    }
    if (t.startsWith('--') && t.length > 2) {
      const [k, v] = t.slice(2).split('=', 2)
      if (v !== undefined) flags[k] = v
      else if (takes.has(k) && i + 1 < tokens.length) flags[k] = tokens[++i]
      else flags[k] = true
    } else if (/^-[a-zA-Z]+$/.test(t)) {
      const letters = t.slice(1)
      for (let j = 0; j < letters.length; j++) {
        const k = letters[j]
        if (takes.has(k)) {
          const rest = letters.slice(j + 1)
          flags[k] = rest || (i + 1 < tokens.length ? tokens[++i] : '')
          break
        }
        flags[k] = true
      }
    } else if (/^-\d+$/.test(t) && takes.has('n')) {
      flags.n = t.slice(1)
    } else flags._.push(t)
  }
  return flags
}

function commonPrefix(xs: string[]): string {
  if (!xs.length) return ''
  let p = xs[0]
  for (const x of xs) while (!x.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1)
  return p
}

function quoteIfNeeded(s: string) {
  return /\s/.test(s) ? `"${s}"` : s
}

function loadHistory(who: string): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(`archon.shell.history.${who}`) ?? '[]') as string[]
  } catch {
    return []
  }
}
function saveHistory(who: string, h: string[]) {
  try {
    sessionStorage.setItem(`archon.shell.history.${who}`, JSON.stringify(h))
  } catch {
    /* history stays in memory */
  }
}
