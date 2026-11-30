# SPARROW roadmap

Goal: make the site feel like a real, classified government system, with a working command terminal, documents you can edit, and thousands of records.

## Phase 1: ARCHON//SHELL terminal (done)
- A full-screen `/console` route, plus a drop-down console on every page, toggled with the `` ` `` key. The code is in `SparrowSite/src/shell/`.
- About 60 commands over a virtual file system (`/archive`, `/directives`, `/subjects`, `/comms`, `/personnel`, `/audit`, `/home`, `/sys`), with pipes, `>` redirects, `;` and `&&`, Tab completion, history, `man` pages and typeahead.
- Archons can file, edit, reclassify and shred archive documents (`newdoc`, `edit`, `classify`, `rm`).
- Every command goes through the same `DataApi` the pages use, so the same security rules (RLS) apply.
- Not done yet: writing access denials to the audit log. That needs a migration to widen `record_access`, so it moves to Phase 2.

## Phase 2: Document system
- Create, edit and reclassify documents from the Archive page and from the terminal.
- Revision history: every save keeps the old version, and you can view or roll back past versions.
- Inline redaction that depends on the reader's clearance.
- More kinds of issuance: cables, burn notices, reassignments and commendations, alongside directives.
- Search in the database (Postgres full-text search with a GIN index), paging, and filters by type, year, classification and region.

## Phase 3: Thousands of documents
- A generator that writes thousands of in-world ARCHON documents (1947 to now), cross-referenced to the existing operatives, subjects and directives.
- A separate, clearly labeled **public reading room** of real U.S. government releases (*Foreign Relations of the United States*, which is public domain). It never mixes with the fiction.

## Phase 4: Polish
- Live updates through Supabase Realtime instead of polling.
- Load each page's code only when it's opened (code splitting).
- A layout that works on phones.
- Tests for the security rules, run in CI.
