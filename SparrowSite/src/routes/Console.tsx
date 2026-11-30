import { useShell } from '../shell/ShellProvider'
import { ShellView } from '../shell/ShellView'

export function Console() {
  const session = useShell()
  return (
    <div className="-mx-4 sm:-mx-8 -my-8 h-[calc(100vh-92px)] min-h-[420px] flex flex-col border-l border-rule">
      <div className="flex items-center gap-3 px-3 sm:px-4 py-1.5 bg-term border-b border-rule font-mono text-[11px] tracking-[0.16em] uppercase text-phos-dim">
        <span className="text-phos">ARCHON//SHELL</span>
        <span>tty1</span>
        <span className="hidden sm:inline">· {session.env.UPLINK}</span>
        <span className="ml-auto hidden md:inline">help · man &lt;cmd&gt; · Tab completes · ` opens the console on any page</span>
      </div>
      <ShellView session={session} className="flex-1" />
    </div>
  )
}
