# PHM Intelligence

A Next.js workspace for asset, inspection, production, and corrosion-monitoring data backed by Neon.

## Stack

- Next.js App Router
- React and TypeScript
- Neon serverless PostgreSQL
- Lucide React and custom CSS

## Run locally

```bash
npm install
npm run dev
```

## Database configuration

Set `DATABASE_URL` to the Neon connection string. Apply the SQL files in
`database/migrations` in order before using the database-backed views. Keep
secrets in environment variables and out of source control.

## Current data workflows

- Pipeline inspection CSV preview, validation, import, and manual record entry
- CSV import type selection for pipeline inspections or corrosion monitoring,
  with a matching template and row preview
- Neon-backed, typed import history (apply migrations `004` and `005`)
- Importer name is an audit label until authentication is connected; it is not
  verified against a user account
- Corrosion coupon and inhibitor form with unit conversion and Neon persistence
- SAP PM and Direct Viewer placeholders until partner access and approved
  payloads are available

See [docs/integration-mapping.md](docs/integration-mapping.md) for external
source field mappings and the information needed before enabling sync.
