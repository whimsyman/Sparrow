import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useOperative } from '../auth/AuthProvider'
import { api } from '../data/backend'
import { dtg } from '../lib/format'
import type { Notification } from '../lib/types'
import { useShell } from '../shell/ShellProvider'

const LABEL: Record<Notification['kind'], string> = {
  TRANSMISSION: 'Incoming transmission',
  DIRECTIVE: 'Directive issued',
  DIRECTIVE_STATUS: 'Directive update',
}

const TTL = 9000

/**
 * Live alerts: listens for new transmissions and directive changes (Supabase Realtime),
 * refreshes the affected views, shows a toast and echoes the alert into the terminal.
 */
export function LiveFeed() {
  const me = useOperative()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { session } = useShell()
  const shell = useRef(session)
  shell.current = session
  const [toasts, setToasts] = useState<(Notification & { at: number })[]>([])

  useEffect(
    () =>
      api.watch(me, (e) => {
        if (e.type === 'audit') {
          void qc.invalidateQueries({ queryKey: ['audit'] })
          return
        }
        const n = e.notification
        if (n.kind === 'TRANSMISSION') void qc.invalidateQueries({ queryKey: ['transmissions'] })
        else {
          void qc.invalidateQueries({ queryKey: ['directives'] })
          if (n.ref) void qc.invalidateQueries({ queryKey: ['directive', n.ref] })
        }
        setToasts((t) => [{ ...n, at: Date.now() }, ...t].slice(0, 4))
        shell.current?.print(`[${LABEL[n.kind].toUpperCase()}] ${n.summary}`, 'warn')
      }),
    // Re-subscribe only when the operative changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me.id],
  )

  useEffect(() => {
    if (!toasts.length) return
    const t = setInterval(() => setToasts((xs) => xs.filter((x) => Date.now() - x.at < TTL)), 1000)
    return () => clearInterval(t)
  }, [toasts.length])

  if (!toasts.length) return null
  const dismiss = (id: number) => setToasts((xs) => xs.filter((x) => x.id !== id))

  return (
    <div className="fixed right-3 sm:right-5 bottom-[34px] z-50 flex flex-col gap-2 w-[min(380px,calc(100vw-24px))]" role="status" aria-live="polite">
      {toasts.map((n) => (
        <div key={n.id} className="panel border-seal shadow-[0_10px_30px_rgba(0,0,0,0.55)] term-drop">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-seal text-seal-ink font-mono text-[10.5px] tracking-[0.18em] uppercase">
            <span className="inline-block w-1.5 h-1.5 bg-seal-ink term-blink" aria-hidden />
            {LABEL[n.kind]}
            <span className="ml-auto opacity-80">{dtg(new Date(n.created_at)).split(' ')[0]}</span>
            <button onClick={() => dismiss(n.id)} aria-label="Dismiss" className="hover:opacity-70">
              <X size={12} />
            </button>
          </div>
          <button
            className="w-full text-left px-3 py-2.5 text-[13px] text-ink hover:bg-panel-2"
            onClick={() => {
              dismiss(n.id)
              navigate(n.kind === 'TRANSMISSION' ? '/transmissions' : n.ref ? `/directives/${n.ref}` : '/directives')
            }}
          >
            {n.summary}
            <span className="block mt-1 font-mono text-[10.5px] tracking-[0.12em] uppercase text-ink-3">Open →</span>
          </button>
        </div>
      ))}
    </div>
  )
}
