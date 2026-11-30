// One-time setup: creates the seed operatives (Kael first) and loads the fictional
// seed records. Safe to re-run: existing designations, subjects and documents are skipped.
//
//   cd supabase/scripts
//   npm install
//   copy .env.example .env   (fill in URL + service role key)
//   npm run bootstrap
//
// Access codes are printed once and written to access-codes.local.txt (gitignored).
// Hand them out, then delete that file.

import { createClient } from '@supabase/supabase-js'
import { existsSync, writeFileSync } from 'node:fs'
import {
  SEED_DIRECTIVES,
  SEED_DOCUMENTS,
  SEED_OPERATIVES,
  SEED_SUBJECTS,
  SEED_TRANSMISSIONS,
} from '../../SparrowSite/src/data/seed.ts'

if (existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in supabase/scripts/.env')
  process.exit(1)
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const DAY = 86_400_000
const now = Date.now()
const iso = (days: number) => new Date(now + days * DAY).toISOString()

function accessCode(): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => alphabet[b & 31]).join('')
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`
}

function check(error: { message: string } | null, what: string) {
  if (error) {
    console.error(`FAILED: ${what}: ${error.message}`)
    process.exit(1)
  }
}

// --- operatives -------------------------------------------------------------
const ids = new Map<string, string>()
{
  const { data, error } = await admin.from('operatives').select('id, designation')
  check(error, 'read operatives')
  for (const o of data ?? []) ids.set(o.designation, o.id)
}

const issued: string[] = []
for (const op of SEED_OPERATIVES) {
  if (ids.has(op.designation)) {
    console.log(`skip  ${op.designation} (exists)`)
    continue
  }
  const code = accessCode()
  const { data, error } = await admin.auth.admin.createUser({
    email: `${op.designation.toLowerCase()}@archon.invalid`,
    password: code,
    email_confirm: true,
    app_metadata: { designation: op.designation, tier: op.tier },
  })
  check(error, `create identity ${op.designation}`)
  const id = data.user!.id
  ids.set(op.designation, id)

  const { error: insErr } = await admin.from('operatives').insert({
    id,
    designation: op.designation,
    callsign: op.callsign,
    tier: op.tier,
    status: op.status,
    handler_id: op.handler ? ids.get(op.handler) ?? null : null,
    recruited_from: op.recruited_from,
    enlisted_at: new Date(op.enlisted).toISOString(),
  })
  check(insErr, `insert operative ${op.designation}`)

  if (op.status === 'EXPUNGED') {
    await admin.auth.admin.updateUserById(id, { ban_duration: '876000h' })
  } else {
    issued.push(`${op.designation.padEnd(6)} ${code}`)
  }
  console.log(`made  ${op.designation}`)
}

// --- subjects ---------------------------------------------------------------
{
  const { error } = await admin
    .from('subjects')
    .upsert(SEED_SUBJECTS.map((s) => ({ ...s, created_by: ids.get('A-07') })), { onConflict: 'codename', ignoreDuplicates: true })
  check(error, 'subjects')
}
const subjectIds = new Map<string, string>()
{
  const { data, error } = await admin.from('subjects').select('id, codename')
  check(error, 'read subjects')
  for (const s of data ?? []) subjectIds.set(s.codename, s.id)
}

// --- directives -------------------------------------------------------------
{
  const rows = SEED_DIRECTIVES.map((d) => ({
    control_no: d.control_no,
    subject_id: subjectIds.get(d.subject),
    assigned_to: ids.get(d.assigned_to),
    issued_by: ids.get(d.issued_by),
    status: d.status,
    priority: d.priority,
    official_cause: d.official_cause ?? null,
    cause_detail: d.cause_detail ?? null,
    window_open: iso(d.window_open_days),
    window_close: iso(d.window_close_days),
    created_at: iso(d.created_days),
    updated_at: iso(Math.max(d.created_days, Math.min(0, d.window_close_days))),
  }))
  const { error } = await admin.from('directives').upsert(rows, { onConflict: 'control_no', ignoreDuplicates: true })
  check(error, 'directives')
}

// --- transmissions (only into an empty table) -------------------------------
{
  const { count } = await admin.from('transmissions').select('id', { count: 'exact', head: true })
  if (!count) {
    const { error } = await admin.from('transmissions').insert(
      SEED_TRANSMISSIONS.map((t) => ({
        sender_id: ids.get(t.from),
        recipient_id: ids.get(t.to),
        sender_designation: t.from,
        recipient_designation: t.to,
        subject: t.subject,
        body: t.body,
        burn_after_read: t.burn,
        created_at: new Date(now - t.hours_ago * 3_600_000).toISOString(),
      })),
    )
    check(error, 'transmissions')
  }
}

// --- archive ----------------------------------------------------------------
{
  const { error } = await admin.from('archive_documents').upsert(
    SEED_DOCUMENTS.map((d) => ({
      control_no: d.control_no,
      title: d.title,
      body: d.body,
      min_tier: d.min_tier,
      doc_type: d.doc_type,
      region: d.region,
      created_at: new Date(d.created).toISOString(),
    })),
    { onConflict: 'control_no', ignoreDuplicates: true },
  )
  check(error, 'archive')
}

// --- codes ------------------------------------------------------------------
if (issued.length) {
  const text = ['ACCESS CODES — ISSUED ONCE. DISTRIBUTE, THEN DESTROY THIS FILE.', '', ...issued, ''].join('\n')
  writeFileSync('access-codes.local.txt', text)
  console.log('\n' + text)
  console.log('Written to supabase/scripts/access-codes.local.txt')
} else {
  console.log('\nNo new operatives created; no codes issued.')
}
console.log('Bootstrap complete. First sign-in for each operative will require cipher (TOTP) enrollment.')
