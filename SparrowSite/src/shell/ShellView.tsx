import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { LineKind, ShellSession } from './session'
import { useShellState } from './useShellState'
import { pad } from './text'

const KIND: Record<LineKind, string> = {
  in: 'text-ink',
  out: 'text-phos',
  err: 'text-alert',
  sys: 'text-phos-dim',
  ok: 'text-closed',
  dim: 'text-phos-dim',
  warn: 'text-caution',
  head: 'text-ink font-medium',
  hl: 'text-steady',
}

/** Scrollback + prompt. Used by the console page and the drop-down. */
export function ShellView({ session, autoFocus = true, className = '' }: { session: ShellSession; autoFocus?: boolean; className?: string }) {
  const state = useShellState(session)
  const [value, setValue] = useState('')
  const histIdx = useRef<number | null>(null)
  const draft = useRef('')
  const input = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void session.boot()
  }, [session])

  useEffect(() => {
    if (autoFocus && !state.editor) input.current?.focus()
  }, [autoFocus, state.editor, state.busy, state.prompt])

  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [state.lines, state.prompt, state.busy])

  const focus = () => {
    if (window.getSelection()?.toString()) return
    input.current?.focus()
  }

  const onKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    const ctrl = e.ctrlKey || e.metaKey
    if (e.key === 'Enter') {
      e.preventDefault()
      const v = value
      setValue('')
      histIdx.current = null
      session.submit(v)
    } else if (ctrl && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault()
      setValue('')
      session.interrupt()
    } else if (ctrl && e.key.toLowerCase() === 'l') {
      e.preventDefault()
      session.clear()
    } else if (ctrl && e.key.toLowerCase() === 'u') {
      e.preventDefault()
      setValue('')
    } else if (e.key === 'ArrowUp' && !state.prompt) {
      e.preventDefault()
      const h = session.history
      if (!h.length) return
      if (histIdx.current === null) {
        draft.current = value
        histIdx.current = h.length - 1
      } else histIdx.current = Math.max(0, histIdx.current - 1)
      setValue(h[histIdx.current])
    } else if (e.key === 'ArrowDown' && !state.prompt) {
      e.preventDefault()
      if (histIdx.current === null) return
      const h = session.history
      histIdx.current++
      if (histIdx.current >= h.length) {
        histIdx.current = null
        setValue(draft.current)
      } else setValue(h[histIdx.current])
    } else if (e.key === 'Tab') {
      e.preventDefault()
      if (state.prompt || state.busy) return
      const before = value
      const { value: next, options } = await session.complete(before)
      setValue(next)
      if (options.length > 1) {
        session.print(`${session.promptString()} ${before}`, 'in')
        const w = Math.min(28, Math.max(...options.map((o) => o.length)) + 2)
        const per = Math.max(1, Math.floor(78 / w))
        const rows: string[] = []
        for (let i = 0; i < Math.min(options.length, 120); i += per) rows.push(options.slice(i, i + per).map((o) => pad(o, w)).join('').trimEnd())
        if (options.length > 120) rows.push(`… ${options.length - 120} more`)
        session.print(rows, 'dim')
      }
    } else if (e.key === '`' && !value && !state.prompt) {
      e.preventDefault()
      session.host.toggleConsole()
    }
  }

  const label = state.prompt ? state.prompt.label : state.busy ? '' : session.promptString()

  return (
    <div className={`term-surface flex flex-col min-h-0 ${className}`} onClick={focus}>
      <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 sm:px-4 py-3 font-mono text-[12.5px] sm:text-[13px] leading-[1.5]" role="log" aria-live="polite">
        {state.lines.map((l) => (
          <div key={l.id} className={`whitespace-pre-wrap break-words min-h-[1.5em] ${KIND[l.kind]}`}>
            {l.text}
          </div>
        ))}
        <div className="flex items-baseline gap-2">
          {state.busy && !state.prompt ? <span className="text-phos-dim term-blink">▮</span> : null}
          {label ? <span className={`shrink-0 whitespace-pre ${state.prompt ? 'text-caution' : 'text-closed'}`}>{label}</span> : null}
          <input
            ref={input}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              histIdx.current = null
            }}
            onKeyDown={(e) => void onKeyDown(e)}
            type={state.prompt?.secret ? 'password' : 'text'}
            className={`term-input flex-1 min-w-0 caret-phos ${state.busy && !state.prompt ? 'opacity-0' : ''}`}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={state.prompt ? state.prompt.label : 'Command'}
          />
        </div>
      </div>
    </div>
  )
}
