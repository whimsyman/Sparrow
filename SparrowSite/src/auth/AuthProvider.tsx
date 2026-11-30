import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Stage } from '../data/api'
import { auth } from '../data/backend'
import type { Operative } from '../lib/types'

export const IDLE_LIMIT_MS = 10 * 60 * 1000
const LOCK_KEY = 'archon.terminal.locked'
const STATUS_POLL_MS = 60 * 1000

type FullStage = Stage | 'loading'

interface AuthState {
  stage: FullStage
  operative: Operative | null
  locked: boolean
  /** Shown on the terminal after an involuntary sign-out. */
  terminalNotice: string | null
  signIn(designation: string, code: string): Promise<void>
  completeCipher(): Promise<void>
  unlock(cipher: string): Promise<void>
  /** Lock the terminal now (same as the idle lock). */
  lock(): void
  seal(): Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

function readLocked(): boolean {
  try {
    return sessionStorage.getItem(LOCK_KEY) === '1'
  } catch {
    return false
  }
}
function writeLocked(v: boolean) {
  try {
    if (v) sessionStorage.setItem(LOCK_KEY, '1')
    else sessionStorage.removeItem(LOCK_KEY)
  } catch {
    /* ignore */
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient()
  const [stage, setStage] = useState<FullStage>('loading')
  const [operative, setOperative] = useState<Operative | null>(null)
  const [locked, setLocked] = useState(readLocked)
  const [terminalNotice, setNotice] = useState<string | null>(null)

  const reset = useCallback(
    (notice: string | null) => {
      setOperative(null)
      setStage('signed_out')
      setLocked(false)
      writeLocked(false)
      setNotice(notice)
      qc.clear()
    },
    [qc],
  )

  const grant = useCallback(async () => {
    const op = await auth.whoami()
    if (!op) {
      await auth.signOut()
      reset('ACCESS REVOKED. THIS DESIGNATION IS NO LONGER RECOGNISED.')
      return
    }
    setOperative(op)
    setStage('granted')
    setNotice(null)
  }, [reset])

  // restore
  useEffect(() => {
    let live = true
    auth
      .restore()
      .then(async (s) => {
        if (!live) return
        if (s === 'granted') await grant()
        else setStage(s)
      })
      .catch(() => live && setStage('signed_out'))
    const off = auth.onSignedOut(() => reset(null))
    return () => {
      live = false
      off()
    }
  }, [grant, reset])

  // expungement takes effect mid-session
  useEffect(() => {
    if (stage !== 'granted') return
    const t = setInterval(async () => {
      const op = await auth.whoami()
      if (!op) {
        await auth.signOut()
        reset('ACCESS REVOKED. THIS DESIGNATION IS NO LONGER RECOGNISED.')
      }
    }, STATUS_POLL_MS)
    return () => clearInterval(t)
  }, [stage, reset])

  // idle lock
  const lastActive = useRef(Date.now())
  useEffect(() => {
    if (stage !== 'granted' || locked) return
    lastActive.current = Date.now()
    const bump = () => {
      lastActive.current = Date.now()
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const t = setInterval(() => {
      if (Date.now() - lastActive.current >= IDLE_LIMIT_MS) {
        setLocked(true)
        writeLocked(true)
        void auth.record('TERMINAL_LOCKED')
      }
    }, 5000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump))
      clearInterval(t)
    }
  }, [stage, locked])

  const value: AuthState = {
    stage,
    operative,
    locked,
    terminalNotice,
    async signIn(designation, code) {
      setNotice(null)
      const s = await auth.signIn(designation, code)
      if (s === 'granted') {
        await grant()
        void auth.record('SESSION_GRANTED')
      } else setStage(s)
    },
    async completeCipher() {
      await grant()
      void auth.record('SESSION_GRANTED')
    },
    lock() {
      setLocked(true)
      writeLocked(true)
      void auth.record('TERMINAL_LOCKED')
    },
    async unlock(cipher) {
      await auth.verifyCipher(cipher)
      setLocked(false)
      writeLocked(false)
      void auth.record('TERMINAL_UNLOCKED')
    },
    async seal() {
      await auth.record('SESSION_SEALED').catch(() => {})
      await auth.signOut()
      reset('SESSION SEALED.')
    },
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}

/** Only valid inside the granted shell. */
export function useOperative(): Operative {
  const { operative } = useAuth()
  if (!operative) throw new Error('No operative in context')
  return operative
}
