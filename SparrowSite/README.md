# SparrowSite

The operative terminal. React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query and Supabase. It deploys to GitHub Pages at `https://sparrow.justloofy.dev/` (custom domain).

## Develop

```bash
npm install
npm run dev
```

Open http://localhost:5173/.

- **No `.env.local`** → **demo mode**. The data is in-memory and fictional, and it works only on the dev server. Sign in as `A-07`, `H-01`, `S-12` or `S-19` with code `0000-0000-0000` and cipher `000000`.
- **With `.env.local`** → the site talks to the real Supabase project. Copy `.env.example` to `.env.local` and fill it in, then follow [../supabase/README.md](../supabase/README.md).

## Sign-in flow

1. Notice to users → acknowledge.
2. Designation (`S-12`) + access code (`XXXX-XXXX-XXXX`).
3. First time: register a TOTP authenticator (cipher issuance). After that: enter the daily cipher.
4. The terminal locks after 10 minutes idle (cipher to resume). **Seal** signs out.

## Deploy

GitHub Actions (`.github/workflows/deploy-site.yml`) builds and publishes on every push to `main` that touches `SparrowSite/`. One-time repo setup:

1. **Settings → Pages → Source:** GitHub Actions.
2. **Settings → Secrets and variables → Actions → Variables:** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

Without those variables the deployed site shows *Uplink not configured*. Demo mode is never available in production builds.
