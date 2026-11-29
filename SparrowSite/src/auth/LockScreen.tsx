import { useState } from 'react'
import { useAuth } from './AuthProvider'
import { CipherInput } from './CipherInput'
import { ClassificationBanner } from '../components/chrome/ClassificationBanner'
import { ZuluClock } from '../components/chrome/ZuluClock'

/** Covers everything when the terminal idles. Contents are not rendered underneath. */
export function LockScreen() {
  const { operative, unlock, seal } = useAuth()
  const [cipher, setCipher] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function verify(v: string) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await unlock(v)
    } catch {
      setError('Cipher rejected.')
      setCipher('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-full flex flex-col bg-ground">
      <ClassificationBanner />
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[460px] panel p-6 sm:p-8">
          <div className="flex items-baseline justify-between">
            <span className="label">Terminal locked</span>
            <ZuluClock />
          </div>
          <h1 className="mt-4 font-mono text-[20px] tracking-[0.2em] text-ink">{operative?.designation}</h1>
          <p className="mt-2 text-[13px] text-ink-2">Session idle. Re-enter your cipher to resume, or seal the session.</p>
          <div className="mt-6">
            <CipherInput value={cipher} onChange={setCipher} onComplete={verify} disabled={busy} />
          </div>
          {error ? <p role="alert" className="mt-4 font-mono text-[12px] tracking-[0.1em] uppercase text-alert">{error}</p> : null}
          <div className="mt-6 flex gap-3">
            <button className="btn btn-danger flex-1" onClick={() => void seal()}>
              Seal session
            </button>
            <button className="btn btn-primary flex-1" onClick={() => void verify(cipher)} disabled={busy || cipher.length !== 6}>
              Resume
            </button>
          </div>
        </div>
      </main>
      <ClassificationBanner position="bottom" />
    </div>
  )
}
