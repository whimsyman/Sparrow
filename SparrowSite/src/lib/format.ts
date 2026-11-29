import type { DirectiveStatus, OfficialCause, Priority } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

/** 2026-11-29 21:09Z — all station time is UTC. */
export function zulu(iso: string | null | undefined, withTime = true): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  return withTime ? `${date} ${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}Z` : date
}

/** Military date-time group, e.g. 292109Z NOV 26 */
export function dtg(d: Date): string {
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
  return `${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z ${months[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`
}

export const STATUS_LABEL: Record<DirectiveStatus, string> = {
  ISSUED: 'Issued',
  ACKNOWLEDGED: 'Acknowledged',
  IN_PROGRESS: 'In progress',
  CONCLUDED: 'Concluded',
  ABORTED: 'Aborted',
}

export const CAUSE_LABEL: Record<OfficialCause, string> = {
  ACCIDENT: 'Accident',
  ILLNESS: 'Illness',
  NATURAL_CAUSES: 'Natural causes',
  MISADVENTURE: 'Misadventure',
}

export const PRIORITIES: Priority[] = ['ROUTINE', 'PRIORITY', 'IMMEDIATE', 'FLASH']
