import type { DirectiveStatus, OperativeStatus, Priority } from '../../lib/types'

type Tone = 'neutral' | 'caution' | 'steady' | 'closed' | 'alert' | 'seal'

const TONE: Record<Tone, string> = {
  neutral: 'border-rule-strong text-ink-2',
  caution: 'border-caution/60 text-caution',
  steady: 'border-steady/60 text-steady',
  closed: 'border-closed/60 text-closed',
  alert: 'border-alert/70 text-alert',
  seal: 'border-seal bg-seal text-seal-ink',
}

export function Stamp({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: Tone }) {
  return (
    <span
      className={`inline-block border px-1.5 py-[1px] font-mono text-[10.5px] tracking-[0.14em] uppercase whitespace-nowrap ${TONE[tone]}`}
    >
      {children}
    </span>
  )
}

const DIRECTIVE_TONE: Record<DirectiveStatus, Tone> = {
  ISSUED: 'caution',
  ACKNOWLEDGED: 'steady',
  IN_PROGRESS: 'steady',
  CONCLUDED: 'closed',
  ABORTED: 'alert',
}

export function DirectiveStamp({ status }: { status: DirectiveStatus }) {
  return <Stamp tone={DIRECTIVE_TONE[status]}>{status.replace('_', ' ')}</Stamp>
}

const OPERATIVE_TONE: Record<OperativeStatus, Tone> = {
  ACTIVE: 'closed',
  DORMANT: 'neutral',
  COMPROMISED: 'caution',
  EXPUNGED: 'seal',
}

export function OperativeStamp({ status }: { status: OperativeStatus }) {
  return <Stamp tone={OPERATIVE_TONE[status]}>{status}</Stamp>
}

const PRIORITY_TONE: Record<Priority, Tone> = {
  ROUTINE: 'neutral',
  PRIORITY: 'steady',
  IMMEDIATE: 'caution',
  FLASH: 'alert',
}

export function PriorityStamp({ priority }: { priority: Priority }) {
  return <Stamp tone={PRIORITY_TONE[priority]}>{priority}</Stamp>
}
