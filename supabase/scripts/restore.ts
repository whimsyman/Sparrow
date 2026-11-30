// Restore a backup made by backup.ts. Dry run by default.
//
//   cd supabase/scripts
//   gpg --decrypt sparrow-backup.json.gz.gpg | gunzip > backup.json     (weekly CI backups)
//   node restore.ts backup.json            # dry run: shows what would happen
//   node restore.ts backup.json --apply    # writes to the project in .env
//
// Works into the same project (after data loss) or a fresh one with the migrations
// applied (npx supabase db push). Rows are upserted, so re-running is safe.
//
// What cannot come back, because the API never exports it:
//   * access codes: operatives missing from auth get a NEW code, written once to
//     access-codes.local.txt (gitignored). Existing sign-ins keep their codes.
//   * cipher enrolments: anyone re-created here enrols a new cipher at first sign-in.

import { createClient } from '@supabase/supabase-js'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const [file, ...rest] = process.argv.slice(2)
const apply = rest.includes('--apply')
if (!file) {
  console.error('Usage: node restore.ts <backup.json> [--apply]')
  process.exit(2)
}
const backup = JSON.parse(readFileSync(file, 'utf8'))
if (backup.format !== 'sparrow-backup') {
  console.error('Not a SPARROW backup file.')
  process.exit(1)
}

if (existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in supabase/scripts/.env')
  process.exit(1)
}
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const target = new URL(url).host

console.log(`Backup of ${backup.project}, taken ${backup.exported_at}`)
console.log(`Target project: ${target}${target === backup.project ? ' (same project)' : ' (DIFFERENT project)'}`)
for (const [k, v] of Object.entries(backup.counts as Record<string, number>)) console.log(`${String(v).padStart(7)}  ${k}`)

type Row = Record<string, unknown>
const T = backup.tables as Record<string, Row[]>

// Existing auth users in the target.
const existing = new Set<string>()
for (let page = 1; ; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
  if (error) throw new Error(`auth users: ${error.message}`)
  data.users.forEach((u) => existing.add(u.id))
  if (data.users.length < 1000) break
}
const missing = (backup.auth_users as { id: string; email: string }[]).filter((u) => !existing.has(u.id))
console.log(`\n${missing.length} operative sign-in(s) to re-create (they will get new access codes).`)

const maxSerial = Math.max(99, ...T.directives.map((d) => Number(String(d.control_no).split('-').pop()) || 0))

if (!apply) {
  console.log('\nDry run: nothing written. Add --apply to restore.')
  process.exit(0)
}

function accessCode(): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => alphabet[b & 31]).join('')
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`
}

const codes: string[] = []
const designationOf = new Map(T.operatives.map((o) => [o.id as string, o.designation as string]))
for (const u of missing) {
  const code = accessCode()
  const { error } = await admin.auth.admin.createUser({ id: u.id, email: u.email, password: code, email_confirm: true })
  if (error) throw new Error(`create ${u.email}: ${error.message}`)
  codes.push(`${(designationOf.get(u.id) ?? u.email).padEnd(6)} ${code}`)
}

async function upsert(table: string, rows: Row[], onConflict: string) {
  for (let i = 0; i < rows.length; i += 250) {
    const { error } = await admin.from(table).upsert(rows.slice(i, i + 250), { onConflict })
    if (error) throw new Error(`${table} rows ${i}+: ${error.message}`)
  }
  console.log(`${String(rows.length).padStart(7)}  ${table}`)
}

// Handlers reference other operatives: restore without them first, then link.
await upsert('operatives', T.operatives.map((o) => ({ ...o, handler_id: null })), 'id')
await upsert('operatives', T.operatives.filter((o) => o.handler_id), 'id')
await upsert('subjects', T.subjects, 'id')
await upsert('directives', T.directives, 'id')
await upsert('transmissions', T.transmissions, 'id')
await upsert('archive_documents', T.archive_documents, 'id')
await upsert('document_revisions', T.document_revisions.map(({ id: _id, ...r }) => r), 'document_id,revision')

// The audit log has no natural key; only restore it into an empty log.
const { count } = await admin.from('audit_log').select('id', { count: 'exact', head: true })
if (!count) {
  const rows = T.audit_log.map(({ id: _id, ...r }) => r)
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from('audit_log').insert(rows.slice(i, i + 500))
    if (error) throw new Error(`audit_log: ${error.message}`)
  }
  console.log(`${String(rows.length).padStart(7)}  audit_log`)
} else console.log('      -  audit_log (target already has entries; left as is)')

if (codes.length) {
  writeFileSync('access-codes.local.txt', `NEW ACCESS CODES AFTER RESTORE — DISTRIBUTE, THEN DESTROY THIS FILE.\n\n${codes.join('\n')}\n`)
  console.log(`\nNew access codes for ${codes.length} operative(s) written to supabase/scripts/access-codes.local.txt`)
}
console.log(`\nRestore complete. Two manual steps in the Supabase SQL editor:
  1. select setval('public.directive_serial', ${maxSerial});   -- so new directive numbers don't collide
  2. Check Authentication settings (sign-ups off, TOTP on) if this is a new project.`)
