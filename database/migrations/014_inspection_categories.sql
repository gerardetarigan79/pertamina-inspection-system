-- Classify inspection records for the inspection register.
-- Existing SAP thickness measurements are assigned to the thickness category.
ALTER TABLE inspection_records
  ADD COLUMN IF NOT EXISTS inspection_category TEXT NOT NULL DEFAULT 'thickness';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'inspection_records'::regclass
      AND conname = 'inspection_records_category_check'
  ) THEN
    ALTER TABLE inspection_records
      ADD CONSTRAINT inspection_records_category_check
      CHECK (inspection_category IN ('thickness', 'visual', 'drone', 'painting'));
  END IF;
END $$;
