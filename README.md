## Perusahaan Migas BUMN di Kalimantan Timur — Workspace Inspeksi & Integritas Aset

A Next.js App Router application for an anonymized oil-and-gas state-owned enterprise in East Kalimantan.

## Stack

- Next.js App Router, React and TypeScript
- Neon PostgreSQL via `@neondatabase/serverless`
- Cookie-based authentication with server-side session revocation
- Role-based access control for workspace and API operations

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and set the values described below.

3. Start the development server:

   ```bash
   npm run dev
   ```

## Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | Application runtime | Neon **pooled** PostgreSQL URL; hostname contains `-pooler` |
| `AUTH_SECRET` | Application runtime | Random signing key, at least 32 characters |
| `DIRECT_URL` | First-admin seed script | Neon **direct / unpooled** PostgreSQL URL; hostname does not contain `-pooler` |
| `SEED_ADMIN_EMAIL` | First-admin seed script | Initial administrator email |
| `SEED_ADMIN_PASSWORD` | First-admin seed script | Temporary administrator password (12–72 UTF-8 bytes) |

Generate an application secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Keep `.env.local` out of Git. The repository's `.gitignore` already excludes `.env*.local`. Never put credentials in source code, GitHub commits, client-side `NEXT_PUBLIC_*` variables, or PR comments.

## Database-owner setup (Neon PostgreSQL)

The database owner should perform these steps on the **same Neon project and database branch** that the deployed application's `DATABASE_URL` will use.

1. Open Neon Console and select the intended database and branch.
2. Open **SQL Editor** and execute the complete contents of [`database/migrations/004_authentication.sql`](database/migrations/004_authentication.sql). This adds the authentication tables and indexes; it does not modify the existing asset, production, inspection, or corrosion-monitoring tables.
3. Provide the application operator with the Neon connection details through a secure channel. Use the pooled URL for `DATABASE_URL` and the direct (non-pooler) URL for `DIRECT_URL`.
4. On a trusted machine with this repository checked out, create a local `.env.local` containing `DIRECT_URL`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD`. Then run:

   ```bash
   npm install
   npm run db:seed-admin
   ```

   This creates the first active administrator with a bcrypt password hash and requires a password change on first sign-in. The script refuses to create a second initial administrator if an active administrator already exists. Do not run it in Vercel builds or commit the seed credentials.

5. In the Vercel project settings, configure the pooled `DATABASE_URL` and a generated `AUTH_SECRET` for Production, Preview, and Development as appropriate. The database owner should decide which deployment environments are allowed to access the production database. `DIRECT_URL` and seed credentials are not required by the deployed web application.
6. Deploy the application. Sign in with the seeded administrator account and change the temporary password when prompted.

For later accounts, use **User management** in the application. Do not ask users to self-register; an administrator creates accounts and assigns roles.

## Authentication and access control

- Roles: `admin`, `inspector`, and `viewer`.
- Admin: full workspace, operational, system-health, and account-management access.
- Inspector: workspace read access plus inspection import/write and corrosion-monitoring operations.
- Viewer: read-only workspace access.
- Authentication uses an HTTP-only, Secure-in-production, SameSite=Lax cookie. The browser receives a signed session token; only its SHA-256 hash is stored in PostgreSQL.
- Sessions expire after eight hours. Logout revokes the server-side session and clears the cookie.
- Login attempts are rate-limited by client IP; user accounts are temporarily locked after repeated failed password attempts.
- Temporary passwords must be changed at first sign-in.
- Page access is enforced by Next.js middleware, and data APIs independently enforce permissions. UI visibility is not relied on as the security boundary.

### US-14 data correction and change history

The Asset register correction workflow records the reason, old and new values, authenticated user, and timestamp for every asset creation or edit:

- **Correction reason:** creating or editing an asset requires a meaningful reason (10–1000 characters). The API validates the reason; it cannot be omitted or bypassed from a direct request.
- **Before/after snapshot:** every creation stores the new asset snapshot; every correction stores both the prior and resulting asset values.
- **Actor and time:** the audit row stores the authenticated user's UUID and database-generated timestamp. The history viewer displays the user's name/email and local browser time.
- **Continuous asset history:** migration 006 adds an immutable `asset_uid` to each asset (enforced by a database trigger). The audit trail is associated with this stable identifier, so the history remains connected when the visible `asset_id` changes. A second database trigger makes audit rows append-only by rejecting UPDATE and DELETE operations.
- **Atomic write:** asset create/update and its audit row are part of the same SQL statement. If audit storage fails, the asset change fails too.
- **Access:** asset corrections are Admin-only (`manage_assets`); authenticated workspace readers may view history. There is no application endpoint to edit or delete audit entries.
- **Historical boundary:** migration 006 assigns stable IDs to existing assets but does not fabricate past changes. The history starts when the new audit feature is deployed; edits made before that date cannot be reconstructed.

**Database-owner step:** after migrations 001–005 and 004_authentication.sql have been applied to the target Neon branch, run the full `database/migrations/006_data_change_history.sql` in Neon SQL Editor. It adds `assets.asset_uid`, backfills existing assets, creates the `data_change_history` table and indexes, and installs triggers to protect the stable asset identity and append-only audit events. It does not delete or rewrite existing asset/source records. No new Vercel environment variable is required; the app continues to use `DATABASE_URL` and `AUTH_SECRET`.

For the complete migration preflight, exact Neon execution order, Vercel environment checklist, and post-deployment smoke tests, follow [US-14 Database and Vercel Owner Checklist](docs/US14_DATABASE_VERCEL_OWNER_CHECKLIST.md).

### US-17 work programs

The **Work programs** workspace records corrective follow-ups against registered assets:

- **Finding context:** every program is linked to an asset and records the finding/observation that triggered the follow-up. An optional source reference can capture an SAP notification number, TML ID, or inspection reference.
- **Corrective work:** a required work description explains the action to be performed.
- **Responsibility and deadline:** a required PIC (person or team) and target completion date are stored with each program.
- **Execution status:** records use the controlled values `Planned`, `In Progress`, `Completed`, `On Hold`, or `Cancelled`. Overdue open programs are highlighted in the register.
- **Access and persistence:** Admin and Inspector roles can create and update programs through server-protected APIs; Viewer remains read-only and cannot open the Work programs page. Records are stored in Neon and retain creator/updater metadata.
- **Asset integrity:** the work-program asset relationship uses the canonical `assets.asset_id` and follows approved asset-ID changes through the foreign-key cascade established by migration 005.

The current workflow captures the finding description and optional source reference supplied by the user. It does not claim automatic SAP finding synchronization because the existing inspection sources do not expose a single shared finding identifier to this workflow.

**Database-owner step:** after migrations 001–006 and authentication migration 004 are present on the same Neon branch used by Vercel, execute the complete `database/migrations/007_work_programs.sql` in Neon SQL Editor. No new Vercel environment variable is required. Follow [US-17 Database and Vercel Owner Checklist](docs/US17_DATABASE_VERCEL_OWNER_CHECKLIST.md) for the migration sequence, schema verification, and smoke tests.

### US-12 asset data management

The **Asset register** page supports administrator-only asset creation and editing:

- **Add asset:** enter the asset ID, asset name, asset type, area, category, and optional material/operating details.
- **Edit asset:** update the asset's details and category. Administrators may also change the canonical asset ID.
- **Unique asset ID:** `assets.asset_id` is the primary key. The API trims the submitted value, returns HTTP 409 when an ID already exists, and PostgreSQL remains the final uniqueness authority.
- **Allowed categories:** only the exact values `Pipeline` and `Surface Facility` are accepted by the API. The existing database CHECK constraint in migration 001 enforces the same values.
- **Linked records:** migration `005_asset_management.sql` adds `ON UPDATE CASCADE` to the production, inspection, and pipeline-inspection foreign keys. Corrosion monitoring already has this behavior. Changing an asset ID therefore updates linked records instead of leaving them with the old ID.
- **Write access:** only accounts with `manage_assets` (Admin role) can create or edit assets. Inspector and Viewer accounts can still read the asset register.

New manually registered assets are marked `is_sample = FALSE`. Editing an existing record preserves its current sample/source flag.

**Database-owner step:** after confirming the existing asset/source schema migrations are applied (001, 002, and 003), open Neon SQL Editor on the same database branch used by the application.

Before applying migration 005, run these checks:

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

Both queries should return no rows. Resolve any legacy duplicates or invalid categories with the data owner before continuing. Then run the complete `database/migrations/005_asset_management.sql`. The migration is repeatable, makes `asset_id` NOT NULL and non-empty, adds a unique index if the table has no single-column primary/unique key on `asset_id`, adds the allowed-category CHECK constraint if absent, ensures the optional `material_type` column exists, and recreates the three source foreign keys with `ON UPDATE CASCADE`. It does not delete asset or operational rows.

US-12 adds no new Vercel environment variable. The application continues to use the existing `DATABASE_URL` and `AUTH_SECRET`. Deploy the updated application after the PR chain has been merged.

### Equipment-level asset register and inspection categories

The Asset register labels each row as an equipment item and captures its equipment name/type separately from facility type (`Pipeline` or `Surface Facility`). Existing database rows are preserved and should be reviewed with the asset owner if a row currently represents a broad facility grouping.

Inspection records are grouped as `thickness`, `visual`, `drone`, or `painting`. Existing inspection measurements and new SAP imports use `thickness`. Apply `database/migrations/014_inspection_categories.sql` before deploying the updated inspection API. The current source integration only supplies thickness records; the other categories remain empty until their source workflows are connected.

### US-03 account management

Administrators manage user accounts at **User management**:

- **Add account:** provide a name, email, role (`admin`, `inspector`, or `viewer`), and a temporary password. The temporary password is bcrypt-hashed and the new user must change it on first sign-in.
- **Edit role:** administrators can change an active user's role. The user's effective permissions are re-evaluated from the database on subsequent requests.
- **Deactivate account:** requires an explicit confirmation. The API marks the account inactive and revokes all existing sessions so it cannot continue using the application.
- **Reactivate account:** an administrator can re-enable an inactive account; the user must sign in again.
- **Last-admin protection:** the backend serializes account updates and prevents demoting or deactivating the last active administrator. It returns HTTP 409 with code `LAST_ACTIVE_ADMIN`.
- **Change tracking:** account records retain `created_by` and `updated_by`; the management list shows the latest update time and administrator who performed it where available.

All account list/create/update endpoints require `manage_users` permission on the server. Hiding controls in the interface is not treated as authorization.

US-03 uses the existing authentication tables and environment variables from PR #14. **No additional database migration or Vercel variable is required for this story.**

### US-02 page and action permission matrix

| Page or action | Permission | Admin | Inspector | Viewer |
|---|---|:---:|:---:|:---:|
| Dashboard, assessment, asset evaluation, asset register, inspection records, corrosion mitigation and monitoring, production data, asset condition | `read_workspace` | Yes | Yes | Yes |
| Data integration and pipeline CSV import | `import_data` | Yes | Yes | No |
| Reports / alert review and CSV/PDF report export | `review_alerts` | Yes | Yes | No |
| Work programs | `manage_work_programs` | Yes | Yes | No |
| Create or delete corrosion-monitoring readings | `write_monitoring` | Yes | Yes | No |
| Manage user accounts and roles | `manage_users` | Yes | No | No |
| Database/system health endpoint | `view_system_health` | Yes | No | No |
| Add/edit assets | `manage_assets` | Yes | No | No |

Navigation entries and write controls are filtered by the signed-in user's role. This is only the user-interface layer: middleware protects page routes, and API handlers independently return `401` for unauthenticated requests or `403` when the authenticated role lacks the required permission. Read endpoints for assets, inspections, production, pipeline inspections, and monitoring require `read_workspace`; pipeline import requires `import_data`; monitoring create/delete requires `write_monitoring`; user-management endpoints require `manage_users`. Asset create/update endpoints require `manage_assets` on the server.

### Owner/deployment tasks for US-02

US-02 introduces **no additional database migration, database column, or Vercel environment variable**. It relies on the authentication foundation in the preceding PR:

1. Merge/deploy the authentication PR first.
2. Ensure the database owner has already applied `database/migrations/004_authentication.sql`, seeded the first administrator, and that Vercel has the correct pooled `DATABASE_URL` and `AUTH_SECRET`.
3. The initial administrator can create user accounts and assign `admin`, `inspector`, or `viewer` roles from **User management**. No manual SQL role updates are required for subsequent accounts.
4. Review role assignments with the system owner before granting operational permissions. Only assign `admin` to trusted administrators.

## Data import workflows

- CSV import type selection for pipeline inspections or corrosion monitoring, with matching templates, previews, server-side validation, unit normalization, and Neon persistence
- Manual pipeline inspection entry through **New record**
- Typed import history with the authenticated uploader, timestamp, row counts, duplicates, and row-level errors
- Corrosion coupon and inhibitor form with unit conversion, validation, Neon persistence, and numeric readback
- SAP PM and Direct Viewer mappings are prepared, but live synchronization requires partner-approved payloads and credentials

After migrations `005_asset_management.sql` through `009_alert_reviews.sql`, apply `010_inspection_import_history.sql` and `011_import_history_data_type.sql` to enable the CSV import audit log. See [docs/integration-mapping.md](docs/integration-mapping.md) for external source mappings and sync requirements.

### US-19 in-app notifications

The workspace notification bell displays each signed-in user's latest notifications and unread count. Notification records are stored in Neon and scoped to the authenticated user.

- **Overdue alerts:** the notification feed creates an idempotent alert for each overdue, still-open work program and delivers it to active Admin and Inspector accounts.
- **Assignments:** when a work program is created or its PIC changes, an assignment notification is created only when the PIC exactly matches the name or email of an active Admin or Inspector account (case-insensitive). Arbitrary team names are not guessed or mapped to users.
- **Read state:** users can open an individual notification or mark all their notifications as read. The API always filters updates by the authenticated user's ID.
- **Detail links:** notification links navigate to the related work program. The notification feed refreshes on opening and polls periodically while the application is open.

US-19 adds `database/migrations/008_in_app_notifications.sql`. Apply it after the work-program migration 007 on the same Neon branch. No additional Vercel environment variable is required; the application continues to use `DATABASE_URL` and `AUTH_SECRET`. See [the US-19 database and Vercel owner checklist](docs/US19_DATABASE_VERCEL_OWNER_CHECKLIST.md) for migration and smoke-test steps.

## Verification

```bash
npm run type-check
npm test
npm run lint
npm run build
```

The database owner should apply the authentication migration before deploying the authenticated application. No credentials or administrator accounts are included in this repository.
