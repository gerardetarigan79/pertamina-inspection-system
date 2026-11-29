# PHM Intelligence — Asset Integrity Workspace

A Next.js App Router application for the Pertamina Hulu Mahakam asset-integrity workspace, backed by Neon PostgreSQL.

## Stack

- Next.js App Router, React, and TypeScript
- Neon PostgreSQL via `@neondatabase/serverless`
- Cookie-based authentication and role-based access control
- Lucide React and custom CSS

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set the required values.
3. Start the app with `npm run dev`.

Keep `.env.local` out of Git. Never put credentials in source code, client-side `NEXT_PUBLIC_*` variables, commits, or pull-request comments.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon pooled PostgreSQL URL for application runtime |
| `AUTH_SECRET` | Random session signing key, at least 32 characters |
| `DIRECT_URL` | Unpooled Neon URL for the first-admin seed script |
| `SEED_ADMIN_EMAIL` | Email for the initial administrator |
| `SEED_ADMIN_PASSWORD` | Temporary initial password |

## Database setup

Apply the SQL files in `database/migrations` in numeric order to the same Neon project and branch used by the app. Migration `004_authentication.sql` adds the authentication tables. Migrations `005_inspection_import_history.sql` and `006_import_history_data_type.sql` enable typed import history.

To create the first administrator, set `DIRECT_URL`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD` locally, then run `npm run db:seed-admin`. The script refuses to create a second initial administrator. Do not run it in deployment builds or commit the seed credentials.

## Authentication and access control

- Roles are `admin`, `inspector`, and `viewer`.
- Sessions use an HTTP-only cookie and are revocable server-side.
- Middleware protects pages, and APIs independently check role permissions.
- Temporary passwords must be changed at first sign-in.
- Login attempts are rate-limited and accounts are temporarily locked after repeated failures.

## Data workflows

- CSV import type selection for pipeline inspections or corrosion monitoring, with matching templates, preview, server-side validation, unit normalization, and Neon persistence
- Manual pipeline inspection entry through **New record**
- Typed import history with uploader, timestamp, row counts, duplicates, and row-level errors
- Corrosion coupon and inhibitor form with unit conversion, validation, Neon persistence, and readback
- SAP PM and Direct Viewer field mappings are documented, but live synchronization requires partner-approved payloads and credentials

See [docs/integration-mapping.md](docs/integration-mapping.md) for external source mappings and sync requirements.
