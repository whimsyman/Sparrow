// Operatives never see an email address. Each designation maps to a hidden
// auth identity on a reserved, non-routable domain (RFC 2606 ".invalid").

const DESIGNATION_RE = /^([ASH])-?(\d{1,3})$/i
/** Crockford base32 (no I, L, O, U) — readable aloud, hard to mistype. */
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function normalizeDesignation(raw: string): string | null {
  const m = raw.trim().match(DESIGNATION_RE)
  if (!m) return null
  return `${m[1].toUpperCase()}-${m[2].padStart(2, '0')}`
}

export function designationToEmail(designation: string): string {
  return `${designation.toLowerCase()}@archon.invalid`
}

/** Normalise user input into XXXX-XXXX-XXXX as they type. */
export function formatAccessCode(raw: string): string {
  const clean = raw
    .toUpperCase()
    .replace(/[OI L]/g, (c) => (c === 'O' ? '0' : c === ' ' ? '' : '1'))
    .replace(new RegExp(`[^${CODE_ALPHABET}]`, 'g'), '')
    .slice(0, 12)
  return clean.match(/.{1,4}/g)?.join('-') ?? ''
}

export function isCompleteAccessCode(code: string): boolean {
  return /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(code)
}

export function tierLabel(tier: string): string {
  return tier === 'archon' ? 'ARCHON' : tier === 'handler' ? 'HANDLER' : 'SPARROW'
}

/** New archive control number, e.g. ARC-2026-K7Q2 (random suffix, Crockford base32). */
export function newArchiveControlNo(): string {
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_ALPHABET[b & 31]).join('')
  return `ARC-${new Date().getUTCFullYear()}-${suffix}`
}
