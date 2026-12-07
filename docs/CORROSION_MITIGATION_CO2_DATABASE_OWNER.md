## Database migration required for CO₂ content

After this PR is merged, the database owner must apply
`database/migrations/012_corrosion_mitigation_co2_content.sql`
to each Neon branch used by Vercel (Preview and Production).

The migration adds nullable `production_readings.co2_content NUMERIC(10,4)`.
Existing rows remain NULL; populate it only from a verified source. The app
renders unknown values as an em dash and does not assume zero.

No Neon or Vercel credentials are needed in this PR.
