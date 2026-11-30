// Load documents into the archive with the service role. Idempotent: rows are
// upserted on control_no, so re-running with the same input changes nothing.
//
//   cd supabase/scripts
//   node load-documents.ts --generated 4000 [--seed 1947] [--dry-run]
//   node load-documents.ts --frus /path/to/frus.jsonl [--dry-run]
//
// --generated  fictional ARCHON records from SparrowSite/src/data/generator.ts
// --frus       public records extracted by frus_extract.py (Foreign Relations of the
//              United States, U.S. Department of State; public domain)

import { createClient } from '@supabase/supabase-js'
import { existsSync, readFileSync } from 'node:fs'
import { generateArchive } from '../../SparrowSite/src/data/generator.ts'

const args = process.argv.slice(2)
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? (args[i + 1] ?? '') : undefined
}
const dryRun = args.includes('--dry-run')

interface Row {
  control_no: string
  title: string
  body: string
  min_tier: string
  doc_type: string
  region: string | null
  created_at: string
  tags: string[]
  collection: string
  source: string | null
}

let rows: Row[] = []
if (flag('generated') !== undefined) {
  const count = Number(flag('generated') || 4000)
  const seed = Number(flag('seed') ?? 1947)
  rows = generateArchive(count, seed).map((d) => ({ ...d, collection: 'ARCHON', source: null }))
  console.log(`Generated ${rows.length} ARCHON documents (seed ${seed}).`)
} else if (flag('frus')) {
  const path = flag('frus')!
  rows = readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const d = JSON.parse(line)
      return {
        control_no: d.control_no,
        title: d.title,
        body: d.body,
        min_tier: 'sparrow',
        doc_type: 'PUBLIC_RECORD',
        region: d.region,
        created_at: new Date(d.created_at).toISOString(),
        tags: d.tags,
        collection: 'PUBLIC_RECORD',
        source: d.source,
      }
    })
  console.log(`Read ${rows.length} public records from ${path}.`)
} else {
  console.error('Usage: node load-documents.ts --generated 4000 [--seed 1947] | --frus <file.jsonl>  [--dry-run]')
  process.exit(2)
}

const kb = Math.round(rows.reduce((a, r) => a + r.body.length + r.title.length, 0) / 1024)
console.log(`About ${kb} KB of text.`)
if (dryRun) {
  console.log('Dry run: nothing written.')
  process.exit(0)
}

if (existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in supabase/scripts/.env')
  process.exit(1)
}
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const BATCH = 250
let done = 0
for (let i = 0; i < rows.length; i += BATCH) {
  const batch = rows.slice(i, i + BATCH)
  const { error } = await admin.from('archive_documents').upsert(batch, { onConflict: 'control_no' })
  if (error) {
    console.error(`\nFAILED at rows ${i}-${i + batch.length}: ${error.message}`)
    process.exit(1)
  }
  done += batch.length
  process.stdout.write(`\r${done}/${rows.length}`)
}
console.log('\nDone.')
