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

## Phase 3: Thousands of documents
- A generator that writes thousands of in-world ARCHON documents (1947 to now), cross-referenced to the existing operatives, subjects and directives.
- A separate, clearly labeled **public reading room** of real U.S. government releases (*Foreign Relations of the United States*, which is public domain). It never mixes with the fiction.

## Phase 4: Polish
- Live updates through Supabase Realtime instead of polling.
- Load each page's code only when it's opened (code splitting).
- A layout that works on phones.
- Tests for the security rules, run in CI.
