import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const ALLOWED_ORIGINS = ['https://whimsyman.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173']

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  })
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function jwtClaims(token: string): Record<string, unknown> {
  const payload = token.split('.')[1] ?? ''
  const b64 = payload.replace(/-/g, '+').replace(/_/g, '/')
  return JSON.parse(atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=')))
}

export class Denied extends Error {}

/**
 * Confirms the caller is an active Archon on a cipher-verified (aal2) session.
 * The JWT signature is verified by the platform (verify_jwt = true) and again by getUser().
 */
export async function requireArchon(req: Request, admin: SupabaseClient): Promise<{ id: string; designation: string }> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new Denied('NO CREDENTIAL')

  const { data: userData, error } = await admin.auth.getUser(token)
  if (error || !userData.user) throw new Denied('CREDENTIAL REJECTED')
  if (jwtClaims(token).aal !== 'aal2') throw new Denied('CIPHER NOT VERIFIED')

  const { data: op } = await admin
    .from('operatives')
    .select('id, designation, tier, status')
    .eq('id', userData.user.id)
    .maybeSingle()
  if (!op || op.tier !== 'archon' || op.status === 'EXPUNGED') throw new Denied('INSUFFICIENT CLEARANCE')
  return { id: op.id, designation: op.designation }
}

/** 12 Crockford base32 characters (60 bits), grouped XXXX-XXXX-XXXX. */
export function generateAccessCode(): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  const raw = Array.from(bytes, (b) => alphabet[b & 31]).join('')
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`
}

export function designationEmail(designation: string): string {
  return `${designation.toLowerCase()}@archon.invalid`
}
