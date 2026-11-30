import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Lock, Menu, SquareTerminal, X } from 'lucide-react'
import { useAuth, useOperative } from '../auth/AuthProvider'
import { LockScreen } from '../auth/LockScreen'
import { tierLabel } from '../lib/designation'
import { TIER_RANK, type Tier } from '../lib/types'
import { demoMode } from '../lib/supabase'
import { ClassificationBanner } from './chrome/ClassificationBanner'
import { ZuluClock } from './chrome/ZuluClock'
import { ShellProvider, useShell } from '../shell/ShellProvider'
import { DropConsole } from '../shell/DropConsole'
import { LiveFeed } from './LiveFeed'
import { useTransmissions } from '../data/queries'

interface NavItem {
  to: string
  index: string
  label: string
  min: Tier
}

const NAV: NavItem[] = [
  { to: '/desk', index: '01', label: 'Desk', min: 'sparrow' },
  { to: '/directives', index: '02', label: 'Directives', min: 'sparrow' },
  { to: '/transmissions', index: '03', label: 'Transmissions', min: 'sparrow' },
  { to: '/archive', index: '04', label: 'Archive', min: 'sparrow' },
  { to: '/registry', index: '05', label: 'Registry', min: 'handler' },
  { to: '/command', index: '06', label: 'Command', min: 'archon' },
  { to: '/console', index: '07', label: 'Console', min: 'sparrow' },
]

const CAVEAT: Record<string, string> = {
  '/desk': 'STATION',
  '/directives': 'DIRECTIVES',
  '/subjects': 'DOSSIER',
  '/transmissions': 'COMMS',
  '/archive': 'RECORDS',
  '/registry': 'PERSONNEL',
  '/command': 'COMMAND',
  '/console': 'SHELL',
}

export function Shell() {
  const { locked } = useAuth()
  if (locked) return <LockScreen />
  return (
    <ShellProvider>
      <Layout />
    </ShellProvider>
  )
}

function ConsoleToggle() {
  const { toggleDrop } = useShell()
  return (
    <button className="btn !px-3 !py-1.5" onClick={toggleDrop} title="Console (press `)">
      <SquareTerminal size={13} />
      <span className="hidden sm:inline">Shell</span>
    </button>
  )
}

function Layout() {
  const { seal } = useAuth()
  const me = useOperative()
  const { pathname } = useLocation()
  const [navOpen, setNavOpen] = useState(false)

  const caveat = CAVEAT[`/${pathname.split('/')[1]}`]
  const items = NAV.filter((n) => TIER_RANK[me.tier] >= TIER_RANK[n.min])
  const tx = useTransmissions()
  const unread = (tx.data ?? []).filter((t) => t.recipient_designation === me.designation && !t.read_at).length

  return (
    <div className="min-h-full flex flex-col">
      <div className="sticky top-0 z-20">
        <ClassificationBanner caveat={caveat} />
        <header className="bg-ground/95 backdrop-blur-[2px] border-b border-rule">
          <div className="mx-auto max-w-[1280px] px-4 h-12 flex items-center gap-4">
            <button className="md:hidden text-ink-2" onClick={() => setNavOpen((v) => !v)} aria-label="Toggle navigation">
              {navOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <span className="font-mono text-[12px] tracking-[0.28em] text-ink">ARCHON</span>
            <span className="hidden sm:inline text-rule-strong">/</span>
            <span className="hidden sm:inline font-mono text-[12px] tracking-[0.28em] text-ink-2">SPARROW</span>
            {demoMode ? <span className="font-mono text-[10px] tracking-[0.2em] text-caution border border-caution/50 px-1.5">DEMO</span> : null}
            <div className="ml-auto flex items-center gap-4 sm:gap-6">
              <span className="hidden lg:inline">
                <ZuluClock />
              </span>
              <span className="font-mono text-[12px] tracking-[0.16em] text-ink">
                {me.designation}
                <span className="hidden sm:inline text-ink-3"> · {tierLabel(me.tier)}</span>
              </span>
              {pathname === '/console' ? null : <ConsoleToggle />}
              <button className="btn !px-3 !py-1.5" onClick={() => void seal()} title="Sign out and clear this terminal">
                <Lock size={13} />
                <span className="hidden sm:inline">Seal</span>
              </button>
            </div>
          </div>
        </header>
      </div>

      <div className="flex-1 mx-auto w-full max-w-[1280px] flex">
        <nav
          aria-label="Sections"
          className={`${navOpen ? 'block' : 'hidden'} md:block fixed md:sticky top-[70px] md:top-[70px] left-0 z-10 h-[calc(100vh-70px-22px)] w-[220px] shrink-0 border-r border-rule bg-ground md:bg-transparent py-6`}
        >
          <ul>
            {items.map((n) => (
              <li key={n.to}>
                <NavLink
                  to={n.to}
                  onClick={() => setNavOpen(false)}
                  className={({ isActive }) =>
                    `flex items-baseline gap-3 px-5 py-2 font-mono text-[12px] tracking-[0.16em] uppercase border-l-2 ${
                      isActive ? 'border-seal text-ink bg-panel' : 'border-transparent text-ink-3 hover:text-ink-2'
                    }`
                  }
                >
                  <span className="text-[10.5px] text-ink-3">{n.index}</span>
                  {n.label}
                  {n.to === '/transmissions' && unread ? (
                    <span className="ml-auto self-center bg-seal text-seal-ink text-[10px] leading-none px-1.5 py-[3px] tracking-normal" aria-label={`${unread} unread`}>
                      {unread}
                    </span>
                  ) : null}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="absolute bottom-4 left-5 right-5 font-mono text-[10px] leading-relaxed tracking-[0.1em] uppercase text-ink-3">
            Idle lock 10 min
            <br />
            All activity recorded
          </div>
        </nav>

        <main className="flex-1 min-w-0 px-4 sm:px-8 py-8">
          <Outlet />
        </main>
      </div>

      <DropConsole />
      <LiveFeed />

      <div className="sticky bottom-0 z-20">
        <ClassificationBanner caveat={caveat} position="bottom" />
      </div>
    </div>
  )
}
