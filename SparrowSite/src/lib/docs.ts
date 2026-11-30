// Document vocabulary shared by the pages, the terminal and the demo backend.
// Mirrors supabase/migrations/20261130000000_documents.sql.

import type { Tier } from './types'
import { TIER_RANK } from './types'

export type DocType =
  | 'CHARTER'
  | 'STANDING_ORDER'
  | 'PROCEDURE'
  | 'MINUTES'
  | 'MEMO'
  | 'CABLE'
  | 'FIELD_REPORT'
  | 'INTERCEPT'
  | 'ASSESSMENT'
  | 'POST_MORTEM'
  | 'BUDGET'
  | 'BURN_NOTICE'
  | 'REASSIGNMENT'
  | 'COMMENDATION'
  | 'PUBLIC_RECORD'

export const DOC_TYPES: { type: DocType; label: string; prefix: string; dir: string }[] = [
  { type: 'CHARTER', label: 'Charter', prefix: 'CHR', dir: 'charters' },
  { type: 'STANDING_ORDER', label: 'Standing order', prefix: 'SO', dir: 'standing-orders' },
  { type: 'PROCEDURE', label: 'Procedure', prefix: 'PRC', dir: 'procedures' },
  { type: 'MINUTES', label: 'Minutes', prefix: 'MIN', dir: 'minutes' },
  { type: 'MEMO', label: 'Memorandum', prefix: 'MEM', dir: 'memos' },
  { type: 'CABLE', label: 'Cable', prefix: 'CBL', dir: 'cables' },
  { type: 'FIELD_REPORT', label: 'Field report', prefix: 'FLD', dir: 'field-reports' },
  { type: 'INTERCEPT', label: 'Intercept', prefix: 'INT', dir: 'intercepts' },
  { type: 'ASSESSMENT', label: 'Assessment', prefix: 'ASM', dir: 'assessments' },
  { type: 'POST_MORTEM', label: 'Post-mortem', prefix: 'PM', dir: 'post-mortems' },
  { type: 'BUDGET', label: 'Budget', prefix: 'BUD', dir: 'budgets' },
  { type: 'BURN_NOTICE', label: 'Burn notice', prefix: 'BRN', dir: 'burn-notices' },
  { type: 'REASSIGNMENT', label: 'Reassignment', prefix: 'RSN', dir: 'reassignments' },
  { type: 'COMMENDATION', label: 'Commendation', prefix: 'CMD', dir: 'commendations' },
  { type: 'PUBLIC_RECORD', label: 'Public record', prefix: 'PUB', dir: 'public-records' },
]

export const DOC_TYPE_LABEL = Object.fromEntries(DOC_TYPES.map((d) => [d.type, d.label])) as Record<DocType, string>

/** Types an Archon can write by hand (orders and public records are filed by their own flows). */
export const WRITABLE_TYPES: DocType[] = DOC_TYPES.map((d) => d.type).filter(
  (t) => !['BURN_NOTICE', 'REASSIGNMENT', 'COMMENDATION', 'PUBLIC_RECORD'].includes(t),
)

export type OrderKind = 'BURN_NOTICE' | 'REASSIGNMENT' | 'COMMENDATION' | 'CABLE'
export const ORDER_KINDS: { kind: OrderKind; label: string; needsTarget: boolean; effect: string }[] = [
  { kind: 'BURN_NOTICE', label: 'Burn notice', needsTarget: true, effect: 'Marks the operative COMPROMISED and files the notice.' },
  { kind: 'REASSIGNMENT', label: 'Reassignment', needsTarget: true, effect: 'Moves a Sparrow to a new handler and notifies both.' },
  { kind: 'COMMENDATION', label: 'Commendation', needsTarget: true, effect: 'Files the commendation and transmits it to the operative.' },
  { kind: 'CABLE', label: 'Cable', needsTarget: false, effect: 'Files a cable; with a recipient, also transmits it to them.' },
]

export const REGIONS = [
  'GLOBAL',
  'NORTH AMERICA',
  'LATIN AMERICA',
  'WESTERN EUROPE',
  'EASTERN EUROPE',
  'MIDDLE EAST',
  'AFRICA',
  'SOUTH ASIA',
  'EAST ASIA',
  'OCEANIA',
] as const

export const COLLECTIONS = { ARCHON: 'ARCHON records', PUBLIC_RECORD: 'Public reading room' } as const
export type Collection = keyof typeof COLLECTIONS

// ---------------------------------------------------------------------------
// Redaction markup:  [[R|archon only]]  [[R:handler|handlers and up]]  → [[X]] when hidden
// ---------------------------------------------------------------------------
const SPAN = /\[\[R(?::([a-z]+))?\|([^\]]*)\]\]/g

/** Same rules as public.redact() in the database. Used by the demo backend. */
export function redact(body: string, tier: Tier): string {
  return body.replace(SPAN, (m, t: string | undefined) => {
    const need: Tier = t === 'handler' ? 'handler' : t === 'sparrow' ? 'sparrow' : 'archon'
    return TIER_RANK[tier] >= TIER_RANK[need] ? m : '[[X]]'
  })
}

export function stripRedactions(body: string): string {
  return body.replace(SPAN, ' ')
}

/** Plain text: visible spans unwrapped, hidden spans as blocks. */
export function plainRedacted(body: string): string {
  return body.replace(SPAN, '$2').replace(/\[\[X\]\]/g, '█████')
}

/** Withheld-text markers in real declassified records, e.g. [name not declassified]. */
const WITHHELD = /\[([^[\]\n]{0,80}?not declassified)\]/g

/** For the terminal: visible spans as ⟦text⟧, hidden as blocks. */
export function terminalRedacted(body: string): string {
  return body.replace(SPAN, '⟦$2⟧').replace(/\[\[X\]\]/g, '██████████').replace(WITHHELD, '▇▇▇▇▇ [$1]')
}

/** For markdown rendering: turn markers into code spans the renderer styles. */
export function markdownRedacted(body: string): string {
  return body
    .replace(SPAN, (_m, t: string | undefined, text: string) => `\`⟦R:${t ?? 'archon'}|${text.replace(/`/g, "'")}⟧\``)
    .replace(/\[\[X\]\]/g, '`⟦X⟧`')
    .replace(WITHHELD, (_m, label: string) => `\`⟦D|${label}⟧\``)
}

export function controlPrefix(t: DocType): string {
  return DOC_TYPES.find((d) => d.type === t)?.prefix ?? 'DOC'
}

/** Excerpt text without markdown punctuation. Keeps the «» search-hit markers. */
export function cleanSnippet(s: string): string {
  return s.replace(/^\s*#+\s*/gm, '').replace(/[#*_>|`]+|-{3,}/g, ' ').replace(/\s+/g, ' ').trim()
}
