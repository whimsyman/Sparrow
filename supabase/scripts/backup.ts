// Export everything needed to rebuild SPARROW's data into one JSON file.
//
//   cd supabase/scripts
//   node backup.ts <out.json>
//
// Uses SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (from .env, or the environment in CI).
// The file holds every transmission body and unredacted document: treat it as secret.
// The weekly workflow (.github/workflows/maintenance.yml) encrypts it before upload.
//
// Not exportable through the API, and so not in the backup: access codes (password
// hashes) and cipher enrolments. restore.ts issues new codes; ciphers re-enrol at sign-in.

import { createClient } from '@supabase/supabase-js'
import { existsSync, writeFileSync } from 'node:fs'

const out = process.argv[2]
if (!out) {
  console.error('Usage: node backup.ts <out.json>')
  process.exit(2)
}
if (existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

/** Tables in restore order. The archive skips its generated search column. */
export const TABLES: { name: string; select: string; order: string }[] = [
  { name: 'operatives', select: '*', order: 'created_at' },
  { name: 'subjects', select: '*', order: 'created_at' },
  { name: 'directives', select: '*', order: 'created_at' },
  { name: 'transmissions', select: '*', order: 'created_at' },
  {
    name: 'archive_documents',
    select:
      'id, control_no, title, body, min_tier, created_at, doc_type, region, tags, collection, source, about_designation, author_id, edited_by, revision, updated_at',
    order: 'control_no',
  },
  { name: 'document_revisions', select: '*', order: 'id' },
  { name: 'audit_log', select: '*', order: 'id' },
]

const PAGE = 1000

async function dump(t: (typeof TABLES)[number]) {
  const rows: unknown[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from(t.name).select(t.select).order(t.order).range(from, from + PAGE - 1)
    if (error) throw new Error(`${t.name}: ${error.message}`)
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return rows
  }
}

const users: { id: string; email: string | undefined; created_at: string }[] = []
for (let page = 1; ; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
  if (error) throw new Error(`auth users: ${error.message}`)
  users.push(...data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at })))
  if (data.users.length < 1000) break
}

const tables: Record<string, unknown[]> = {}
for (const t of TABLES) tables[t.name] = await dump(t)

const counts = Object.fromEntries([['auth_users', users.length], ...Object.entries(tables).map(([k, v]) => [k, v.length])])
writeFileSync(
  out,
  JSON.stringify({ format: 'sparrow-backup', version: 1, project: new URL(url).host, exported_at: new Date().toISOString(), counts, auth_users: users, tables }),
)
console.log(`Backup written to ${out}`)
for (const [k, v] of Object.entries(counts)) console.log(`${String(v).padStart(7)}  ${k}`)
