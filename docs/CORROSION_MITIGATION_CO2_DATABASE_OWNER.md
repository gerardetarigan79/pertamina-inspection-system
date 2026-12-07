# Corrosion Mitigation and Monitoring / CO₂ Content — Database and Vercel Owner Checklist

The feature branch contains additive Neon migrations:

1. `database/migrations/012_corrosion_mitigation_co2_content.sql`
   - Adds nullable `production_readings.co2_content NUMERIC(10,4)`.
   - Unit is mol% (mole percent). Existing rows remain NULL; do not backfill with guessed values.

2. `database/migrations/013_corrosion_mitigation_workflows.sql`
   - Adds workflow type and optional measurements to `corrosion_monitoring`.
   - Allows nullable coupon/injection measurements for non-coupon/non-injection workflows.
   - Existing records are retained and categorized as Corrosion Coupon Reading.

## Before production

1. Identify the exact Neon project, database, and branch referenced by the Vercel deployment's `DATABASE_URL`. Preview and Production may point to separate Neon branches.
2. Take/confirm a restorable backup or Neon restore point. Test both migrations on a non-production branch first.
3. Apply migrations in order (012 then 013) using the repository's migration mechanism or the Neon SQL editor. Confirm both complete without errors.
4. Verify the schema:
   - `production_readings.co2_content` exists as nullable NUMERIC(10,4).
   - `corrosion_monitoring.workflow_type` and optional reading columns exist.
5. Populate CO₂ content only from an approved source integration or verified import. The app displays NULL as an em dash and currently does not create inferred CO₂ measurements.
6. Repeat the migration and verification for each Neon branch used by Vercel (Preview and Production).

## Vercel

No new Vercel environment variables are required. Existing `DATABASE_URL` access must point to the migrated Neon branch. After merge, confirm the production deployment completes and test:
- Production Data shows CO₂ Content as the rightmost column.
- Corrosion Mitigation and Monitoring loads with all six workflow options.
- New records are persisted and visible after refresh.

Do not put database URLs, passwords, or tokens in GitHub issues, commits, or PR comments.
