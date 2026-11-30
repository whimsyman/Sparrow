# SPARROW roadmap

Goal: make the site feel like a real, classified government system, with a working command terminal, documents you can edit, and thousands of records.

## Phase 1: ARCHON//SHELL terminal (done)
- A full-screen `/console` route, plus a drop-down console on every page, toggled with the `` ` `` key. The code is in `SparrowSite/src/shell/`.
- About 60 commands over a virtual file system (`/archive`, `/directives`, `/subjects`, `/comms`, `/personnel`, `/audit`, `/home`, `/sys`), with pipes, `>` redirects, `;` and `&&`, Tab completion, history, `man` pages and typeahead.
- Archons can file, edit, reclassify and shred archive documents (`newdoc`, `edit`, `classify`, `rm`).
- Every command goes through the same `DataApi` the pages use, so the same security rules (RLS) apply.
- Access denials are written to the audit log as of Phase 2.

## Phase 2: Document system (done)
- Migration `20261130000000_documents.sql`. Tests are in `supabase/tests` (`npm test` runs them against PGlite).
- 15 document types (control numbers prefixed by type, e.g. `CBL-1962-XXXXX`), plus regions and two collections (ARCHON and PUBLIC_RECORD).
- Redaction: `[[R|archon only]]` and `[[R:handler|handlers and up]]`. The database applies it, and the raw body column can't be selected. Redacted words are never indexed for search.
- Revision history on every edit. The Archive page has history, view and restore; the terminal has `revisions`, `diff` and `revert`.
- `search_documents`: full-text search with a GIN index, ranked, with snippets, filters (type, region, year, clearance) and paging.
- Orders through `issue_order`: burn notice (marks the operative COMPROMISED), reassignment (changes the handler and notifies both), commendation, and cable. Available from the Command page's "Issue order" tab and the terminal's `order`.
- Refused terminal commands are written to the audit log (`ACCESS_DENIED`).

## Phase 3: Thousands of documents (done)
- `SparrowSite/src/data/generator.ts` writes in-world ARCHON records deterministically (seed 1947), cross-referenced and fitted to each era. The live archive has 4,000 of them.
- The **public reading room** holds 3,039 real records from 8 FRUS volumes (U.S. State Department, public domain): Intelligence Establishment 1945–50, Intelligence Community 1950–55, Iran 1951–54, Guatemala 1952–54, Cuba 1961–62, 1964–68 v33, 1969–76 v02, and Chile 1969–73. They are kept separate from the fiction and link back to history.state.gov.
- `supabase/scripts/frus_extract.py` turns the volumes into JSONL. `load-documents.ts --generated N | --frus file.jsonl` loads them; it upserts on control number, so it is safe to re-run.
- More volumes: download the XML from github.com/HistoryAtState/frus, add an entry to `VOLUMES` in the extractor, re-extract, and load.

## Phase 4: Polish (done)
- **Live alerts.** Migration `20261201000000_realtime.sql` adds a `notifications` table, filled by triggers on new transmissions and on directive issues and status changes. Each operative sees only their own rows; rows hold summaries only, never message bodies. Only `notifications` and the Archon-only `audit_log` are published to Realtime. The site shows a toast, echoes the alert into the terminal, and puts an unread badge on Transmissions. The terminal has an `alerts` command. Polling dropped to every 2 minutes as a fallback.
- **Code splitting.** Every section, the terminal engine and the demo backend load on demand. The main bundle went from 872 KB to 555 KB (162 KB gzipped), and the sign-in screen no longer loads Markdown or terminal code.
- **Phones.** The classification banner is one line, and tables fold their secondary columns under the title on narrow screens. No page scrolls sideways at 375 px.
- **CI.** `.github/workflows/ci.yml` runs the database tests (41 checks on PGlite) and a type-checked build on every push and pull request.

## Ideas for later
- SparrowCLI: a terminal client that uses the same backend, with sign-in by designation, access code and cipher.
- More public volumes in the reading room. See Phase 3 for how.
- Directive attachments: files stored in Supabase Storage under the same clearance rules.
