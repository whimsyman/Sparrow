import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { CipherInput } from '../auth/CipherInput'
import { ClassificationBanner } from '../components/chrome/ClassificationBanner'
import { ZuluClock } from '../components/chrome/ZuluClock'
import { auth } from '../data/backend'
import type { EnrollTicket } from '../data/api'
import { DEMO_ACCESS_CODE, DEMO_CIPHER } from '../data/demoConstants'
import { formatAccessCode, isCompleteAccessCode, normalizeDesignation } from '../lib/designation'
import { demoMode, uplinkConfigured } from '../lib/supabase'

const FAIL_KEY = 'archon.terminal.failures'
const MAX_FAILS = 3
const LOCKOUT_MS = 60_000

function terminalId(): string {
  // Stable per browser tab; purely cosmetic.
  try {
    const k = 'archon.terminal.id'
    let id = sessionStorage.getItem(k)
    if (!id) {
      id = `TRM-${Math.floor(1000 + Math.random() * 9000)}-${'KXRVQ'[Math.floor(Math.random() * 5)]}`
      sessionStorage.setItem(k, id)
    }
    return id
  } catch {
    return 'TRM-0000-X'
  }
}

function readFails(): { count: number; until: number } {
  try {
    return JSON.parse(sessionStorage.getItem(FAIL_KEY) ?? '') as { count: number; until: number }
  } catch {
    return { count: 0, until: 0 }
  }
}
function writeFails(v: { count: number; until: number }) {
  try {
    sessionStorage.setItem(FAIL_KEY, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}

export function Terminal() {
  const { stage, terminalNotice } = useAuth()
  const tid = useMemo(terminalId, [])
  const [acknowledged, setAcknowledged] = useState(false)

  if (stage === 'granted') return <Navigate to="/desk" replace />

  return (
    <div className="min-h-full flex flex-col">
      <ClassificationBanner preauth />
      <main className="flex-1 flex items-start sm:items-center justify-center px-4 py-10">
        <div className="w-full max-w-[560px]">
          <div className="flex items-baseline justify-between mb-3">
            <span className="label">{tid}</span>
            <ZuluClock />
          </div>

          <div className="panel">
            {stage === 'loading' ? (
              <div className="p-8 font-mono text-[12px] tracking-[0.14em] uppercase text-ink-3">Establishing link…</div>
            ) : stage === 'needs_cipher' ? (
              <CipherStep />
            ) : stage === 'needs_enroll' ? (
              <EnrollStep />
            ) : !acknowledged ? (
              <WarningStep onAcknowledge={() => setAcknowledged(true)} />
            ) : (
              <CredentialStep />
            )}
          </div>

          {terminalNotice ? (
            <p role="status" className="mt-4 font-mono text-[11.5px] tracking-[0.12em] uppercase text-alert">
              {terminalNotice}
            </p>
          ) : null}

          {!uplinkConfigured && !demoMode ? (
            <p className="mt-4 font-mono text-[11.5px] tracking-[0.12em] uppercase text-alert">Uplink not configured.</p>
          ) : null}

          {demoMode ? (
            <p className="mt-4 font-mono text-[11px] leading-relaxed text-ink-3 border border-dashed border-rule px-3 py-2">
              DEV DEMO · no Supabase project configured · designations A-07, H-01, S-12, S-19 (enrollment) ·
              code {DEMO_ACCESS_CODE} · cipher {DEMO_CIPHER}
            </p>
          ) : null}
        </div>
      </main>
      <ClassificationBanner preauth position="bottom" />
    </div>
  )
}

function WarningStep({ onAcknowledge }: { onAcknowledge(): void }) {
  return (
    <div className="p-6 sm:p-8">
      <h1 className="font-mono text-[13px] tracking-[0.2em] uppercase text-ink">Notice to users</h1>
      <div className="mt-4 space-y-3 text-[13.5px] leading-relaxed text-ink-2">
        <p>You are accessing a restricted information system. Use is limited to individuals holding a current designation.</p>
        <p>
          All activity on this system is recorded and may be reviewed at any time without notice. There is no expectation of
          privacy. Use of this system constitutes consent to monitoring.
        </p>
        <p>Unauthorized access will be treated as a threat and resolved accordingly.</p>
      </div>
      <button className="btn btn-primary mt-7 w-full" onClick={onAcknowledge} autoFocus>
        Acknowledge
      </button>
    </div>
  )
}

function CredentialStep() {
  const { signIn } = useAuth()
  const [designation, setDesignation] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [fails, setFails] = useState(readFails)
  const [now, setNow] = useState(Date.now())
  const lockedOut = fails.until > now

  useEffect(() => {
    if (!lockedOut) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [lockedOut])

  const normalized = normalizeDesignation(designation)
  const ready = Boolean(normalized) && isCompleteAccessCode(code) && !busy && !lockedOut

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!ready || !normalized) return
    setBusy(true)
    setError(null)
    try {
      await signIn(normalized, code)
      writeFails({ count: 0, until: 0 })
    } catch (err) {
      const count = fails.count + 1
      const next = count >= MAX_FAILS ? { count: 0, until: Date.now() + LOCKOUT_MS } : { count, until: 0 }
      writeFails(next)
      setFails(next)
      setNow(Date.now())
      setCode('')
      setError(err instanceof Error && err.message === 'UPLINK NOT CONFIGURED' ? err.message : 'Authentication failed. Attempt recorded.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="p-6 sm:p-8 reveal" noValidate>
      <h1 className="font-mono text-[13px] tracking-[0.2em] uppercase text-ink">Identify</h1>
      <div className="mt-6 space-y-5">
        <label className="block">
          <span className="label block mb-1.5">Designation</span>
          <input
            className="field uppercase tracking-[0.2em]"
            autoFocus
            autoComplete="username"
            spellCheck={false}
            placeholder="X-00"
            value={designation}
            onChange={(e) => setDesignation(e.target.value.toUpperCase().slice(0, 5))}
          />
        </label>
        <label className="block">
          <span className="label block mb-1.5">Access code</span>
          <input
            className="field tracking-[0.25em]"
            type="password"
            autoComplete="current-password"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX"
            value={code}
            onChange={(e) => setCode(formatAccessCode(e.target.value))}
          />
        </label>
      </div>

      {error ? <p role="alert" className="mt-5 font-mono text-[12px] tracking-[0.1em] uppercase text-alert">{error}</p> : null}
      {lockedOut ? (
        <p role="alert" className="mt-5 font-mono text-[12px] tracking-[0.1em] uppercase text-alert">
          Terminal held. Retry in {Math.ceil((fails.until - now) / 1000)}s.
        </p>
      ) : null}

      <button type="submit" className="btn btn-primary mt-7 w-full" disabled={!ready}>
        {busy ? 'Verifying…' : 'Authenticate'}
      </button>
    </form>
  )
}

function CipherStep() {
  const { completeCipher, seal } = useAuth()
  const [cipher, setCipher] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function verify(v: string) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await auth.verifyCipher(v)
      await completeCipher()
    } catch {
      setError('Cipher rejected.')
      setCipher('')
      setBusy(false)
    }
  }

  return (
    <div className="p-6 sm:p-8 reveal">
      <h1 className="font-mono text-[13px] tracking-[0.2em] uppercase text-ink">Daily cipher</h1>
      <p className="mt-2 text-[13px] text-ink-2">Enter the six-digit cipher shown on your issued device.</p>
      <div className="mt-6">
        <CipherInput value={cipher} onChange={setCipher} onComplete={verify} disabled={busy} />
      </div>
      {error ? <p role="alert" className="mt-4 font-mono text-[12px] tracking-[0.1em] uppercase text-alert">{error}</p> : null}
      <div className="mt-6 flex gap-3">
        <button className="btn flex-1" onClick={() => void seal()} disabled={busy}>
          Abort
        </button>
        <button className="btn btn-primary flex-1" onClick={() => void verify(cipher)} disabled={busy || cipher.length !== 6}>
          {busy ? 'Verifying…' : 'Verify'}
        </button>
      </div>
    </div>
  )
}

function EnrollStep() {
  const { completeCipher, seal } = useAuth()
  const [ticket, setTicket] = useState<EnrollTicket | null>(null)
  const [cipher, setCipher] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    auth.startEnroll().then(setTicket, (e) => setError(e instanceof Error ? e.message : 'ENROLLMENT UNAVAILABLE'))
  }, [])

  async function verify(v: string) {
    if (!ticket || busy) return
    setBusy(true)
    setError(null)
    try {
      await auth.finishEnroll(ticket.factorId, v)
      void auth.record('CIPHER_ENROLLED')
      await completeCipher()
    } catch {
      setError('Cipher rejected. Check the device clock and try again.')
      setCipher('')
      setBusy(false)
    }
  }

  return (
    <div className="p-6 sm:p-8 reveal">
      <h1 className="font-mono text-[13px] tracking-[0.2em] uppercase text-ink">Cipher issuance</h1>
      <p className="mt-2 text-[13px] text-ink-2 leading-relaxed">
        No cipher device is registered to this designation. Register an authenticator now. This image is shown once and is
        not retained.
      </p>

      <div className="mt-6 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-6 items-start">
        <div className="w-[180px] h-[180px] bg-white p-2 border border-rule">
          {ticket ? <img src={ticket.qr} alt="Cipher enrollment code" className="w-full h-full [image-rendering:pixelated]" /> : null}
        </div>
        <div className="min-w-0">
          <span className="label block">Manual key</span>
          <p className="mt-1 font-mono text-[12.5px] text-ink break-all leading-relaxed select-all">{ticket?.secret ?? '—'}</p>
          <p className="mt-3 text-[12px] text-ink-3">Any TOTP authenticator. Six digits, thirty-second interval.</p>
        </div>
      </div>

      <div className="mt-6">
        <span className="label block mb-1.5">Confirm first cipher</span>
        <CipherInput value={cipher} onChange={setCipher} onComplete={verify} disabled={!ticket || busy} autoFocus={false} />
      </div>
      {error ? <p role="alert" className="mt-4 font-mono text-[12px] tracking-[0.1em] uppercase text-alert">{error}</p> : null}
      <div className="mt-6 flex gap-3">
        <button className="btn flex-1" onClick={() => void seal()} disabled={busy}>
          Abort
        </button>
        <button className="btn btn-primary flex-1" onClick={() => void verify(cipher)} disabled={!ticket || busy || cipher.length !== 6}>
          {busy ? 'Registering…' : 'Register'}
        </button>
      </div>
    </div>
  )
}
