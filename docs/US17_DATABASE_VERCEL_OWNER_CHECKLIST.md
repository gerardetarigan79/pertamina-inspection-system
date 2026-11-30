# US-17 — Neon database and Vercel owner checklist

This checklist is for the owner/operator of the Neon database and Vercel project. It covers the database-backed **Work programs** workflow added by US-17.

## 1. Merge the prerequisite pull requests in order

The work-program feature is stacked on the current US-14 branch and uses the existing authentication, role permissions, asset register, and audit-history foundation.

Merge and retarget the pull requests in this order:

1. PR #14 — authentication foundation (already merged).
2. PR #15 — US-02 role-based page and action access.
3. PR #16 — US-03 administrator account management.
4. PR #17 — US-12 asset registration and asset-ID integrity.
5. PR #18 — US-14 data correction and change history.
6. PR #19 — US-17 work programs.

After each prerequisite is merged, retarget the next PR to `main`. Do not merge PR #19 directly to `main` before its parent PR #18 and the earlier prerequisites.

## 2. Confirm the Neon target before running SQL

In Neon Console, select the exact project, database, and branch referenced by the Vercel environment's `DATABASE_URL`. Production and Preview can point to different Neon branches; each branch that will serve the feature must have the required schema.

Before changing Production, confirm that a restorable backup or Neon restore point is available. Prefer testing the migration on a non-production branch first.

## 3. Confirm prerequisite migrations

The target database branch must already contain these schemas:

- `001_unified_asset_register.sql` — canonical `assets` table and asset/source relationships.
- `002_corrosion_monitoring.sql` — corrosion monitoring table used by the current application.
- `003_asset_material_type.sql` — asset material classification.
- `004_authentication.sql` — users and session tables.
- `005_asset_management.sql` — unique/non-empty asset ID guarantees and `ON UPDATE CASCADE` for asset-linked source data.
- `006_data_change_history.sql` — stable asset identity used by US-14.

If the application uses a legacy database, resolve the prerequisites with the data owner before proceeding. In particular, do not apply migration 005 until its documented duplicate/blank-ID/category preflight checks pass.

## 4. Apply migration 007

Open Neon SQL Editor on the correct database branch and execute the **complete** contents of:

[`database/migrations/007_work_programs.sql`](../database/migrations/007_work_programs.sql)

The migration creates:

- `work_programs`, with a foreign key to `assets.asset_id`;
- a finding/observation description and optional SAP notification, TML, or inspection reference;
- required corrective work description, PIC, due date, and controlled status;
- creator/updater references to `users` and timestamps;
- indexes for asset/deadline, status/deadline, and most recently updated records.

The asset foreign key uses `ON UPDATE CASCADE` and `ON DELETE RESTRICT`. Renaming a registered asset therefore keeps work programs linked to the new canonical asset ID; deleting an asset that has work programs is blocked.

Migration 007 creates an empty work-program table. It does not fabricate work programs or modify existing asset/inspection records. The application operator must create follow-up records from verified findings.

## 5. Verify the schema after migration

Run these queries in the same Neon branch:

```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'work_programs'
ORDER BY ordinal_position;

SELECT
  tc.constraint_name,
  tc.constraint_type,
  kcu.column_name,
  ccu.table_name AS referenced_table,
  ccu.column_name AS referenced_column
FROM information_schema.table_constraints tc
LEFT JOIN information_schema.key_column_usage kcu
  ON tc.constraint_name = kcu.constraint_name
 AND tc.constraint_schema = kcu.constraint_schema
LEFT JOIN information_schema.constraint_column_usage ccu
  ON tc.constraint_name = ccu.constraint_name
 AND tc.constraint_schema = ccu.constraint_schema
WHERE tc.table_schema = 'public'
  AND tc.table_name = 'work_programs'
ORDER BY tc.constraint_type, tc.constraint_name;

SELECT indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'work_programs'
ORDER BY indexname;
```

Expected: `work_programs` exists with its required fields, primary key, asset/user foreign keys, status and text-length checks, and the three named lookup indexes. The asset foreign key should show `ON UPDATE CASCADE ON DELETE RESTRICT` in its definition.

You can also verify it directly:

```sql
SELECT pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.work_programs'::regclass
  AND contype = 'f';
```

## 6. Vercel environment verification

US-17 adds **no new Vercel environment variable**. Keep the existing:

- `DATABASE_URL` — pooled Neon PostgreSQL URL (normally the hostname contains `-pooler`).
- `AUTH_SECRET` — existing generated application signing secret.

For Production, Preview, and Development as appropriate, confirm that `DATABASE_URL` points to the Neon branch where migration 007 and its prerequisites have been applied. Never put connection strings, passwords, or `AUTH_SECRET` in Git, client-side `NEXT_PUBLIC_*` variables, or PR comments.

After the PR chain is merged, wait for the Vercel Git deployment to reach **Ready**. If a deployment is **Error**, inspect its build logs in the Vercel dashboard. A TypeScript/build failure must be fixed in the application code; a missing `work_programs` table is a database migration issue. Do not assume one is the cause of the other.

## 7. Post-deployment smoke test

Use an Admin or Inspector account and a test asset in a controlled environment:

1. Open **Work programs**. Confirm the asset selector is populated from the Neon asset register.
2. Create a program with a finding description, optional source reference, corrective work description, PIC, deadline, and status.
3. Confirm it appears in the register with the correct asset, PIC, deadline, and status after refreshing the page.
4. Edit the program, change the PIC/deadline/work description, and update its status. Confirm the changes persist after refresh.
5. Use a past due date with a status such as Planned or In Progress in a test record. Confirm it is marked overdue. Confirm Completed and Cancelled programs are not counted as overdue.
6. Confirm Admin and Inspector can create/edit, while Viewer cannot access the page or write through the API (the server should return 403).
7. In a disposable test branch, change an asset ID that has a work program. Confirm the work program remains linked to the renamed asset. Confirm deleting an asset with a linked work program is rejected.
8. Confirm a work program can be associated with a real finding by recording its finding details and source reference. The current feature records these details manually; it does not claim automatic SAP finding synchronization.

If a step fails, provide the deployment URL/commit and a sanitized error message. Do not include credentials or full connection strings.
