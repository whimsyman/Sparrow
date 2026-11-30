import { lazy, Suspense } from 'react'
import { useLocation } from 'react-router'
import { useShell } from './ShellProvider'

const ShellView = lazy(() => import('./ShellView').then((m) => ({ default: m.ShellView })))

export function ConsoleLoading() {
  return <div className="term-surface flex-1 px-4 py-3 font-mono text-[12.5px] text-phos-dim">ESTABLISHING UPLINK…</div>
}

/** Drop-down console, toggled with ` from any page. */
export function DropConsole() {
  const { session, dropOpen, setDropOpen } = useShell()
  const { pathname } = useLocation()
  if (!dropOpen || pathname === '/console') return null
  return (
    <div className="fixed left-0 right-0 top-[70px] z-40 h-[60vh] min-h-[280px] flex flex-col border-b-2 border-seal shadow-[0_12px_40px_rgba(0,0,0,0.6)] term-drop">
      <div className="flex items-center gap-3 px-3 py-1 bg-term border-b border-rule font-mono text-[11px] tracking-[0.14em] uppercase text-phos-dim">
        <span>ARCHON//SHELL · tty2</span>
        <span className="ml-auto hidden sm:inline">press ` to close</span>
        <button className="hover:text-phos ml-auto sm:ml-0 px-1" onClick={() => setDropOpen(false)} aria-label="Close console">
          ✕
        </button>
      </div>
      {session ? (
        <Suspense fallback={<ConsoleLoading />}>
          <ShellView session={session} className="flex-1" />
        </Suspense>
      ) : (
        <ConsoleLoading />
      )}
    </div>
  )
}
