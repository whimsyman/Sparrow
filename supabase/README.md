# SPARROW backend (Supabase)

Shared by SparrowSite now and SparrowDesktop / SparrowCLI later.

| Path | What |
|---|---|
| `migrations/` | Schema, row-level security, state machine, audit triggers, RPCs |
| `functions/provision-operative` | Archon-only: create an operative and issue their access code |
| `functions/revoke-operative` | Archon-only: `expunge`, `reinstate`, `reset-code` |
| `scripts/bootstrap.ts` | One-time: create Kael + seed operatives, load fictional records |

## How security works

- Operatives sign in as `<designation>@archon.invalid` with their access code as the password. Nobody ever sees or types an email.
- **Every** table policy requires a TOTP-verified session (`aal2`) and a non-expunged operative. Signing in with only the code gives access to nothing.
- Anonymous access is revoked on all tables and functions.
- Transmission bodies cannot be selected directly. They come only from `read_transmission()`, which destroys burn-after-read messages in the same call.
- Non-Archons can only move directives forward through the state machine, and `CONCLUDED` requires an official cause (enforced in the database).
- `audit_log` is written only by triggers and security-definer functions, and only Archons can read it.

## One-time setup

1. Create a project at supabase.com (any region). Note the **Project URL**, **anon key** and **service_role key** (Project Settings → API).
2. Dashboard → **Authentication → Sign In / Providers**:
   - **Allow new users to sign up:** off
   - **Email → Confirm email:** off
3. Dashboard → **Authentication → Multi-Factor**: **TOTP** enabled (it is by default).
4. From the repo root (`/mnt/games/Sparrow`), push the schema and functions:

```bash
npx supabase login
```
```bash
npx supabase link --project-ref YOUR-PROJECT-REF
```
```bash
npx supabase db push
```
```bash
npx supabase functions deploy provision-operative
```
```bash
npx supabase functions deploy revoke-operative
```

5. Seed operatives and records:

```bash
cd supabase/scripts && npm install && cp .env.example .env
```
Edit `supabase/scripts/.env` with the URL and **service_role** key, then:
```bash
npm run bootstrap
```

The access codes are printed once and saved to `supabase/scripts/access-codes.local.txt`, which is gitignored. Sign in as `A-07` with Kael's code, enroll a cipher in any authenticator app, and you're in. Delete the codes file once you've stored them somewhere safe.

## Keys

- **anon key** → goes in the site (`SparrowSite/.env.local` and the GitHub Actions variables). It is safe to publish because RLS guards everything.
- **service_role key** → only in `supabase/scripts/.env` on your machine. Never commit it, and never put it in the site.

## Backups

`.github/workflows/maintenance.yml` runs every Monday (and on demand from the Actions tab). It exports the whole database with `scripts/backup.ts`, then compresses and encrypts the export with `BACKUP_PASSPHRASE`. The result is kept as a workflow artifact for 90 days. The export also counts as activity, so the free-tier project is never paused for being idle.

The repository is public, so **only the encrypted file is uploaded**. Without the passphrase it is useless. Keep the passphrase in your password manager: if you lose it, every backup is lost with it.

**One-time setup** (GitHub → Settings → Secrets and variables → Actions → *Secrets*):

- `SUPABASE_SERVICE_ROLE_KEY`: the service_role key.
- `BACKUP_PASSPHRASE`: a long random passphrase (20 characters or more).

**Run one now:** Actions → Weekly maintenance → Run workflow.

**Restore:**

```bash
gh run download --name sparrow-backup-YYYY-MM-DD
```
```bash
gpg --decrypt sparrow-backup-YYYY-MM-DD.json.gz.gpg | gunzip > supabase/scripts/backup.json
```
```bash
cd supabase/scripts && node restore.ts backup.json
```
That is a dry run. Add `--apply` to write. Restore works into the same project or into a fresh one that has the migrations applied. Two things are not in any backup, because Supabase never exports them: access codes and cipher enrollments. Operatives that have to be re-created get new codes, written to `access-codes.local.txt`, and they enroll a new cipher at their first sign-in. When the restore finishes, it prints one SQL line to run in the SQL editor.

**Make a local backup any time:**

```bash
cd supabase/scripts && node backup.ts backup.json
```
`backup.json` holds everything unencrypted. Never commit it (it is gitignored), and delete it when you're done.
