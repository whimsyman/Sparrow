import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth, useOperative } from '../auth/AuthProvider'
import { api, auth } from '../data/backend'
import { ALL_COMMANDS } from './commands'
import { Editor } from './Editor'
import { ShellSession, type ShellHost } from './session'

const Ctx = createContext<ShellSession | null>(null)

/** One shell session per granted terminal, shared by the console page and the drop-down. */
export function ShellProvider({ children }: { children: React.ReactNode }) {
  const me = useOperative()
  const { lock, seal } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // The session outlives renders; keep its view of the world current through refs.
  const live = useRef({ me, lock, seal, navigate, pathname })
  live.current = { me, lock, seal, navigate, pathname }

  const [session] = useState(() => {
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
        if (session.getState().dropOpen) session.setDropOpen(false)
        else if (live.current.pathname === '/console') live.current.navigate('/desk')
      },
    }
    const session: ShellSession = new ShellSession(host, ALL_COMMANDS)
    return session
  })

  // ` toggles the drop-down console from anywhere except a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (live.current.pathname === '/console') return
      e.preventDefault()
      session.toggleDrop()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session])

  return (
    <Ctx.Provider value={session}>
      {children}
      <EditorHost session={session} />
    </Ctx.Provider>
  )
}

export function useShell(): ShellSession {
  const s = useContext(Ctx)
  if (!s) throw new Error('useShell outside ShellProvider')
  return s
}

export function useShellState(session: ShellSession) {
  return useSyncExternalStore(session.subscribe, session.getState)
}

function EditorHost({ session }: { session: ShellSession }) {
  const { editor } = useShellState(session)
  if (!editor) return null
  return <Editor key={editor.path} req={editor} onDone={(r) => session.finishEdit(r)} />
}
