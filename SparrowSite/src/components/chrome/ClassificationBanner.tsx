export const BASE_MARKING = 'ABOVE TOP SECRET // ARCHON // SPARROW // ORCON'
/** Shown before authentication: nothing classified is on screen yet. */
export const PREAUTH_MARKING = 'RESTRICTED SYSTEM // AUTHORIZED ACCESS ONLY'
/** Phone-width marking: same meaning, fits one line. */
const SHORT_MARKING = 'ATS // ARCHON // SPARROW'
const SHORT_PREAUTH = 'RESTRICTED // AUTHORIZED ONLY'

interface Props {
  caveat?: string
  position?: 'top' | 'bottom'
  preauth?: boolean
}

export function ClassificationBanner({ caveat, position = 'top', preauth = false }: Props) {
  return (
    <div
      role="note"
      aria-label="Classification marking"
      className={`w-full text-center font-mono text-[10.5px] sm:text-[11px] tracking-[0.16em] sm:tracking-[0.22em] uppercase py-[3px] px-3 sm:px-4 select-none whitespace-nowrap overflow-hidden text-ellipsis leading-[15px] ${
        position === 'top' ? 'border-b' : 'border-t'
      } ${preauth ? 'bg-panel-2 text-ink-2 border-rule' : 'bg-seal text-seal-ink border-black/40'}`}
    >
      <span className="hidden sm:inline">{preauth ? PREAUTH_MARKING : BASE_MARKING}</span>
      <span className="sm:hidden">{preauth ? SHORT_PREAUTH : SHORT_MARKING}</span>
      {caveat && !preauth ? ` // ${caveat}` : ''}
    </div>
  )
}
