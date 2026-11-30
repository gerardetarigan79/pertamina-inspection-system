-- US-12: enforce asset key/category rules and support safe asset_id edits.
-- Exact uniqueness and category values are enforced by PostgreSQL as well as the API.
-- Existing migration 001 already creates these rules on a new assets table; these checks
-- also cover a legacy assets table that existed before CREATE TABLE IF NOT EXISTS ran.

ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS material_type TEXT;

ALTER TABLE assets
  ALTER COLUMN asset_id SET NOT NULL;

ALTER TABLE assets
  ALTER COLUMN department SET NOT NULL;

DO $$
DECLARE
  asset_id_attnum SMALLINT;
BEGIN
  SELECT attnum INTO asset_id_attnum
  FROM pg_attribute
  WHERE attrelid = 'assets'::regclass
    AND attname = 'asset_id'
    AND NOT attisdropped;

  IF asset_id_attnum IS NULL THEN
    RAISE EXCEPTION 'assets.asset_id column is required before applying US-12 migration';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'assets'::regclass
      AND c.contype IN ('p', 'u')
      AND c.conkey = ARRAY[asset_id_attnum]::SMALLINT[]
  ) THEN
    -- This fails safely if legacy rows contain duplicate IDs; resolve those first.
    CREATE UNIQUE INDEX IF NOT EXISTS assets_asset_id_unique_idx ON assets(asset_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'assets'::regclass
      AND conname = 'assets_asset_id_nonempty_check'
  ) THEN
    ALTER TABLE assets
      ADD CONSTRAINT assets_asset_id_nonempty_check
      CHECK (BTRIM(asset_id) <> '');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'assets'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%department%'
      AND pg_get_constraintdef(c.oid) ILIKE '%Pipeline%'
      AND pg_get_constraintdef(c.oid) ILIKE '%Surface Facility%'
  ) THEN
    -- This fails safely if legacy rows contain categories outside the approved set.
    ALTER TABLE assets
      ADD CONSTRAINT assets_department_allowed_check
      CHECK (department IN ('Pipeline', 'Surface Facility'));
  END IF;
END $$;

-- Updating a canonical asset_id must propagate to every source table that references it.
-- This migration is repeatable: each named constraint is recreated with ON UPDATE CASCADE.
ALTER TABLE production_readings
  DROP CONSTRAINT IF EXISTS production_readings_asset_id_fkey;
ALTER TABLE production_readings
  ADD CONSTRAINT production_readings_asset_id_fkey
  FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON UPDATE CASCADE;

ALTER TABLE inspection_records
  DROP CONSTRAINT IF EXISTS inspection_records_asset_id_fkey;
ALTER TABLE inspection_records
  ADD CONSTRAINT inspection_records_asset_id_fkey
  FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON UPDATE CASCADE;

ALTER TABLE pipeline_inspections
  DROP CONSTRAINT IF EXISTS pipeline_inspections_asset_id_fkey;
ALTER TABLE pipeline_inspections
  ADD CONSTRAINT pipeline_inspections_asset_id_fkey
  FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON UPDATE CASCADE;
