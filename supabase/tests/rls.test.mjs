// Run: cd supabase/tests && npm install && npm test
// Applies the SPARROW migrations to PGlite with Supabase-like auth stubs, then checks the rules.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync, readdirSync } from 'node:fs'

const dir = process.argv[2] ?? new URL("../migrations", import.meta.url).pathname
const db = new PGlite({ extensions: { pgcrypto } })

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema extensions;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create publication supabase_realtime;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`)
for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  if (f.startsWith('20261130')) {
    // seed between migrations, like production (founding records exist before phase 2)
    await db.exec(`
      insert into auth.users values ('00000000-0000-0000-0000-0000000000a7'),('00000000-0000-0000-0000-0000000000b1'),('00000000-0000-0000-0000-0000000000c2'),('00000000-0000-0000-0000-0000000000c3'),('00000000-0000-0000-0000-0000000000b2');
      insert into public.operatives (id, designation, tier, status) values
        ('00000000-0000-0000-0000-0000000000a7','A-07','archon','ACTIVE'),
        ('00000000-0000-0000-0000-0000000000b1','H-01','handler','ACTIVE'),
        ('00000000-0000-0000-0000-0000000000b2','H-02','handler','ACTIVE');
      insert into public.operatives (id, designation, tier, status, handler_id) values
        ('00000000-0000-0000-0000-0000000000c2','S-12','sparrow','ACTIVE','00000000-0000-0000-0000-0000000000b1'),
        ('00000000-0000-0000-0000-0000000000c3','S-03','sparrow','ACTIVE','00000000-0000-0000-0000-0000000000b1');
      insert into public.archive_documents (control_no, title, body, min_tier, created_at) values
        ('ARC-DOC-0007','Standing Order 4 — Official Cause','Every conclusion files an official cause. The courier is [[R|Kael personally]] and the safehouse is [[R:handler|Canal Street 9]].','sparrow','1953-01-15'),
        ('ARC-DOC-0031','Expungement Procedure','Archon only text about zeppelin.','archon','1972-02-29');
    `)
  }
  console.log('apply', f)
  await db.exec(readFileSync(`${dir}/${f}`, 'utf8'))
}

const ids = { 'A-07': 'a7', 'H-01': 'b1', 'H-02': 'b2', 'S-12': 'c2', 'S-03': 'c3' }
async function as(who, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify({ sub: `00000000-0000-0000-0000-0000000000${ids[who]}`, aal: 'aal2', role: 'authenticated' })}', false); set role authenticated;`)
  try {
    return (await db.query(sql, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
let fails = 0
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + JSON.stringify(detail)}`)
  if (!cond) fails++
}
async function expectError(name, fn, re) {
  try {
    const r = await fn()
    check(name, false, r)
  } catch (e) {
    check(name, re.test(e.message), e.message)
  }
}

// redaction
const body = async (who) => (await as(who, `select body from public.read_document(p_control => 'ARC-DOC-0007')`))[0]?.body
let b = await body('S-12')
check('sparrow sees both spans redacted', b && !b.includes('Kael') && !b.includes('Canal') && (b.match(/\[\[X\]\]/g) || []).length === 2, b)
b = await body('H-01')
check('handler sees handler span only', b && !b.includes('Kael') && b.includes('[[R:handler|Canal Street 9]]'), b)
b = await body('A-07')
check('archon sees everything', b && b.includes('[[R|Kael personally]]') && b.includes('Canal'), b)
await expectError('raw body column not selectable', () => as('S-12', 'select body from public.archive_documents'), /permission denied/)
check('header columns selectable', (await as('S-12', 'select control_no from public.archive_documents')).length === 1)
check('archon-only doc hidden from sparrow via read_document', (await as('S-12', `select * from public.read_document(p_control => 'ARC-DOC-0031')`)).length === 0)

// search
let s = await as('S-12', `select * from public.search_documents('official cause')`)
check('search finds document', s.length === 1 && s[0].control_no === 'ARC-DOC-0007' && Number(s[0].total) === 1, s)
check('snippet has no hidden text', !/Kael|Canal/.test(s[0].snippet) && s[0].snippet.includes('«'), s[0].snippet)
check('redacted words are not searchable', (await as('A-07', `select * from public.search_documents('Kael')`)).length === 0)
check('sparrow cannot find archon doc', (await as('S-12', `select * from public.search_documents('zeppelin')`)).length === 0)
check('archon finds archon doc', (await as('A-07', `select * from public.search_documents('zeppelin')`)).length === 1)
s = await as('A-07', `select * from public.search_documents(null, p_year_from => 1960, p_limit => 1)`)
check('filters, paging and total', s.length === 1 && s[0].control_no === 'ARC-DOC-0031' && Number(s[0].total) === 1, s)
check('existing docs reclassified', (await as('A-07', `select doc_type from public.archive_documents where control_no='ARC-DOC-0007'`))[0].doc_type === 'STANDING_ORDER')

// revisions + control numbers
const [created] = await as('A-07', `insert into public.archive_documents (title, body, min_tier, doc_type) values ('Relay note','v1','sparrow','CABLE') returning id, control_no, edited_by`)
check('control number generated from type', /^CBL-\d{4}-[0-9A-F]{5}$/.test(created.control_no) && created.edited_by === 'A-07', created)
await as('A-07', `update public.archive_documents set body = 'v2' where id = $1`, [created.id])
const [after] = await as('A-07', `select revision from public.archive_documents where id = $1`, [created.id])
check('edit bumps revision', after.revision === 2, after)
const revs = await as('A-07', `select revision, body from public.document_revisions where document_id = $1`, [created.id])
check('archon sees old revision', revs.length === 1 && revs[0].body === 'v1', revs)
check('sparrow sees no revisions', (await as('S-12', `select * from public.document_revisions`)).length === 0)
check('sparrow cannot edit', (await as('S-12', `update public.archive_documents set title='x' where id=$1 returning id`, [created.id])).length === 0)
await expectError('control number is permanent', () => as('A-07', `update public.archive_documents set control_no='X' where id=$1`, [created.id]), /PERMANENT/)

// orders
await expectError('sparrow cannot issue orders', () => as('S-12', `select * from public.issue_order('COMMENDATION','S-03','Good','Well done')`), /INSUFFICIENT CLEARANCE/)
const [burn] = await as('A-07', `select * from public.issue_order('BURN_NOTICE','S-03','Burn notice: S-03','Cover compromised in Lisbon.','handler')`)
check('burn notice filed', /^BRN-/.test(burn.control_no), burn)
check('burn notice marks operative compromised', (await as('A-07', `select status from public.operatives where designation='S-03'`))[0].status === 'COMPROMISED')
await as('A-07', `select * from public.issue_order('REASSIGNMENT','S-12','Reassignment: S-12','Effective immediately.','handler','H-02')`)
check('reassignment changes handler', (await as('A-07', `select h.designation from public.operatives o join public.operatives h on h.id=o.handler_id where o.designation='S-12'`))[0].designation === 'H-02')
check('reassignment notifies sparrow', (await as('S-12', `select subject from public.transmissions where recipient_designation='S-12'`)).some((r) => r.subject === 'Reassignment'))
await expectError('cannot burn an archon', () => as('A-07', `select * from public.issue_order('BURN_NOTICE','A-07','x','y')`), /ARCHONS/)
await expectError('memo is not an order', () => as('A-07', `select * from public.issue_order('MEMO','S-12','x','y')`), /NOT AN ISSUABLE/)

// audit of denials
await as('S-12', `select public.record_access('ACCESS_DENIED', '{"command":"audit --all"}'::jsonb)`)
const audit = await as('A-07', `select action, detail from public.audit_log where action = 'ACCESS_DENIED'`)
check('access denial recorded with command', audit.length === 1 && audit[0].detail.command === 'audit --all', audit)
await expectError('arbitrary audit actions rejected', () => as('S-12', `select public.record_access('DELETE_EVERYTHING')`), /REJECTED/)
check('archive edits audited', (await as('A-07', `select count(*)::int n from public.audit_log where entity='archive_documents'`))[0].n >= 2)

// live alerts
await as('H-02', `select public.send_transmission('S-12', 'Window moved', 'Two days earlier.', true)`)
let notes = await as('S-12', `select kind, summary from public.notifications`)
check('transmission notifies recipient', notes.some((n) => n.kind === 'TRANSMISSION' && n.summary === 'From H-02: Window moved  [BURN]'), notes)
check('notification carries no body', !notes.some((n) => n.summary.includes('Two days earlier')))
check('sender is not notified', (await as('H-02', `select * from public.notifications where summary like '%Window moved%'`)).length === 0)
check('others cannot see it', (await as('S-03', `select * from public.notifications where summary like '%Window moved%'`)).length === 0)
await expectError('clients cannot forge alerts', () => as('S-12', `insert into public.notifications (recipient_id, kind, summary) values ('00000000-0000-0000-0000-0000000000c2','TRANSMISSION','fake')`), /permission denied/)
await expectError('notify() is not callable', () => as('S-12', `select public.notify('00000000-0000-0000-0000-0000000000c3','TRANSMISSION',null,'x')`), /permission denied/)
await db.exec(`insert into public.subjects (id, codename, full_name) values ('00000000-0000-0000-0000-00000000005b','HERON','Test Subject')`)
const [directive] = await as('A-07', `insert into public.directives (subject_id, assigned_to, issued_by, priority) values ('00000000-0000-0000-0000-00000000005b','00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000a7','FLASH') returning id, control_no`)
check('new directive notifies sparrow', (await as('S-12', `select * from public.notifications where kind='DIRECTIVE'`)).some((n) => n.summary.includes(directive.control_no)))
check('new directive notifies current handler', (await as('H-02', `select * from public.notifications where kind='DIRECTIVE'`)).length === 1)
await as('S-12', `update public.directives set status = 'ACKNOWLEDGED' where id = $1`, [directive.id])
check('status change notifies issuer', (await as('A-07', `select summary from public.notifications where kind='DIRECTIVE_STATUS'`)).some((n) => n.summary.endsWith('ISSUED → ACKNOWLEDGED')))
check('actor is not notified of own change', (await as('S-12', `select * from public.notifications where kind='DIRECTIVE_STATUS'`)).length === 0)
check('own alerts can be cleared', (await as('S-12', `delete from public.notifications returning id`)).length >= 1 && (await as('S-12', `select * from public.notifications`)).length === 0)
const pub = (await db.query(`select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1`)).rows.map((r) => r.tablename)
check('only safe tables are published', JSON.stringify(pub) === JSON.stringify(['audit_log', 'notifications']), pub)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
