# US-14 — Database and Vercel owner checklist

This checklist is for the owner/operator of the Neon database and the Vercel project. It complements PR #18 and migration `006_data_change_history.sql`.

## 1. Confirm the release order

The feature depends on authentication, role permissions, and the editable asset register. Merge and retarget the pull requests in this order:

1. PR #14 — authentication foundation (already merged).
2. PR #15 — US-02 role-based page and action access.
3. PR #16 — US-03 administrator account management.
4. PR #17 — US-12 asset creation/editing and asset-ID integrity.
5. PR #18 — US-14 correction reasons and audit history.

After merging each prerequisite, change the next PR's base branch to `main`. Do not merge PR #18 directly into `main` while its prerequisites remain unmerged.

## 2. Neon PostgreSQL — apply the schema

Use the exact Neon project, database, and branch referenced by the target Vercel environment's `DATABASE_URL`. Do not assume that a similarly named Preview, Development, or Production branch is the same database.

Before changing Production, take/confirm a restorable backup or Neon restore point. Prefer applying and testing the migrations in a non-production branch first.

### 2.1 Confirm prerequisite migrations

Confirm that these migrations have already been applied to that same database branch:

- `001_unified_asset_register.sql`
- `002_corrosion_monitoring.sql`
- `003_asset_material_type.sql`
- `004_authentication.sql`

The authenticated application needs the `users` table created by migration 004. Migration 005 expects the asset and source tables created by the earlier project schema.

### 2.2 Preflight before migration 005

If migration 005 has not yet been applied, run these checks in Neon SQL Editor. Each query must return **zero rows**:

```sql
SELECT asset_id, COUNT(*)
FROM assets
GROUP BY asset_id
HAVING COUNT(*) > 1;

SELECT asset_id
FROM assets
WHERE asset_id IS NULL OR BTRIM(asset_id) = '';

SELECT asset_id, department
FROM assets
WHERE department IS NULL
   OR department NOT IN ('Pipeline', 'Surface Facility');
```

Resolve any duplicates, blank IDs, or invalid categories with the asset/data owner before running migration 005. Do not delete or merge operational records just to make the migration pass.

### 2.3 Apply migration 005, then 006

1. If it is not already applied, execute the **complete** `database/migrations/005_asset_management.sql` in Neon SQL Editor. It enforces the asset ID/category rules and makes linked source records follow an approved `asset_id` rename through `ON UPDATE CASCADE`.
2. Execute the **complete** `database/migrations/006_data_change_history.sql` in Neon SQL Editor. Do not copy only selected statements. It:
   - adds and backfills the stable `assets.asset_uid` UUID;
   - creates `data_change_history` with entity ID, change type, reason, old/new JSON snapshots, authenticated user, and database timestamp;
   - adds lookup indexes;
   - prevents an asset's internal `asset_uid` from changing;
   - rejects UPDATE and DELETE operations on audit history.

Migration 006 is additive and does not delete asset/source rows. It cannot recreate edits made before it was applied; the audit trail begins when the feature is deployed.

### 2.4 Verify the migration

Run the following checks. The `asset_uid` column should exist, and the two audit triggers should be listed:

```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'assets'
  AND column_name = 'asset_uid';

SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name = 'data_change_history';

SELECT tgname
FROM pg_trigger
WHERE tgrelid = 'public.assets'::regclass
  AND NOT tgisinternal
ORDER BY tgname;

SELECT tgname
FROM pg_trigger
WHERE tgrelid = 'public.data_change_history'::regclass
  AND NOT tgisinternal
ORDER BY tgname;

SELECT COUNT(*) AS assets_missing_stable_id
FROM assets
WHERE asset_uid IS NULL;

SELECT asset_uid, COUNT(*)
FROM assets
GROUP BY asset_uid
HAVING COUNT(*) > 1;
```

Expected results: one `asset_uid` column with `is_nullable = NO`; one `data_change_history` table; an immutable-UID trigger listed for `assets` and an append-only trigger listed for `data_change_history`; zero assets with a null UID; and no duplicate UID rows.

## 3. Vercel — verify project configuration

US-14 adds **no new Vercel environment variable**. Keep the existing settings:

- `DATABASE_URL`: Neon pooled connection string (the hostname normally contains `-pooler`).
- `AUTH_SECRET`: generated random signing secret, at least 32 characters.

For each environment used by the project (Production, Preview, and Development), verify that `DATABASE_URL` points to the intended Neon project/database/branch and that `AUTH_SECRET` is configured. A Preview deployment that uses a different Neon branch needs the required schema migrations applied to that Preview branch too.

Do not put connection strings, passwords, `AUTH_SECRET`, seed credentials, or other secrets in GitHub comments, source files, browser-visible `NEXT_PUBLIC_*` variables, or this checklist. Vercel owners should inspect deployment build logs in the Vercel project if a deployment is marked Error. A missing runtime database migration and a failed Next.js build are different problems; check the actual build log before changing database settings or source code.

After the PR dependency chain is merged, allow Vercel's Git integration to build the intended branch. Confirm the latest deployment is **Ready** before doing the production smoke test.

## 4. Post-deployment smoke test

Use a controlled test asset and an Admin account:

1. Open **Asset register** and create a test asset with a reason of 10–1000 characters. Confirm the UI reports that the registration reason was recorded.
2. Open **History** on that asset. Confirm the entry shows the reason, Admin name/email, timestamp, and created asset snapshot.
3. Edit one field and enter a distinct correction reason. Confirm the history now shows the old and new values and the authenticated user/time.
4. Save an unchanged asset payload with a reason. Confirm no misleading history event is added for a no-op update.
5. Sign in as Inspector and Viewer. Confirm they can read history, but cannot create or edit assets (the API must return 403 for unauthorized writes).
6. Confirm asset ID changes keep the history connected and linked source records are updated. This specifically depends on migration 005.
7. Confirm audit rows cannot be updated or deleted through the database triggers. Do not test destructive operations against real audit records; use a disposable test branch/transaction.

If any step fails, record the deployment URL/commit, failing step, and sanitized error message. Never include credentials or full connection strings in a report.
