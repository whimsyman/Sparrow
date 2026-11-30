import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth, useOperative } from '../auth/AuthProvider'
import { api, auth } from '../data/backend'
import type { ShellHost, ShellSession } from './session'
import { useShellState } from './useShellState'

const Editor = lazy(() => import('./Editor').then((m) => ({ default: m.Editor })))

interface ShellContext {
  /** Null until the engine has loaded. */
  session: ShellSession | null
  /** Start loading the engine (idempotent). */
  load(): void
  dropOpen: boolean
  setDropOpen(open: boolean): void
  toggleDrop(): void
}

const Ctx = createContext<ShellContext | null>(null)

/**
 * One shell session per granted terminal, shared by the console page and the drop-down.
 * The engine and its commands are a separate chunk: it loads in the background shortly
 * after sign-in, or at once when the console is opened.
 */
export function ShellProvider({ children }: { children: React.ReactNode }) {
  const me = useOperative()
  const { lock, seal } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [session, setSession] = useState<ShellSession | null>(null)
  const [dropOpen, setDropOpen] = useState(false)
  const toggleDrop = useCallback(() => setDropOpen((v) => !v), [])

  // The session outlives renders; keep its view of the world current through refs.
  const live = useRef({ me, lock, seal, navigate, pathname, dropOpen, setDropOpen, toggleDrop })
  live.current = { me, lock, seal, navigate, pathname, dropOpen, setDropOpen, toggleDrop }

  const loading = useRef(false)
  const load = useCallback(() => {
    if (loading.current) return
    loading.current = true
    const host: ShellHost = {
      get me() {
        return live.current.me
      },
      api,
      auth,
      qc,
      navigate: (to) => live.current.navigate(to),
      lock: () => live.current.lock(),
      seal: () => live.current.seal(),
      closeConsole() {
        if (live.current.dropOpen) live.current.setDropOpen(false)
        else if (live.current.pathname === '/console') live.current.navigate('/desk')
      },
      toggleConsole: () => live.current.toggleDrop(),
    }
    void import('./engine').then(({ createSession }) => setSession(createSession(host)))
  }, [qc])

  // Prefetch when the browser is idle, so the console opens instantly.
  useEffect(() => {
    const t = setTimeout(load, 2500)
    return () => clearTimeout(t)
  }, [load])
  useEffect(() => {
    if (dropOpen || pathname === '/console') load()
  }, [dropOpen, pathname, load])

  // ` toggles the drop-down console from anywhere except a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (live.current.pathname === '/console') return
      e.preventDefault()
      toggleDrop()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleDrop])

  return (
    <Ctx.Provider value={{ session, load, dropOpen, setDropOpen, toggleDrop }}>
      {children}
      {session ? <EditorHost session={session} /> : null}
    </Ctx.Provider>
  )
}

export function useShell(): ShellContext {
  const s = useContext(Ctx)
  if (!s) throw new Error('useShell outside ShellProvider')
  return s
}

function EditorHost({ session }: { session: ShellSession }) {
  const { editor } = useShellState(session)
  if (!editor) return null
  return (
    <Suspense fallback={null}>
      <Editor key={editor.path} req={editor} onDone={(r) => session.finishEdit(r)} />
    </Suspense>
  )
}
