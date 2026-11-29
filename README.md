# SPARROW

`ABOVE TOP SECRET // ARCHON // SPARROW`

In-universe secure system for SPARROW, the covert program of ARCHON. Lore lives in [SPARROW.md](SPARROW.md).

| Folder | What |
|---|---|
| `SparrowSite/` | Operative terminal — React + TypeScript + Vite, hosted on GitHub Pages |
| `supabase/` | Shared backend — Postgres schema, RLS, seed data, edge functions |
| `SparrowDesktop/` | Desktop client (planned) |
| `SparrowCLI/` | Command-line client (planned) |
| `Downloads/` | Release builds of the clients (not committed; published via GitHub Releases) |

## Running the site locally

```bash
cd SparrowSite
npm install
npm run dev
```

Without Supabase credentials the site runs in **demo mode** (dev server only) with built-in fictional data.
See [SparrowSite/README.md](SparrowSite/README.md) for connecting a real Supabase project.
