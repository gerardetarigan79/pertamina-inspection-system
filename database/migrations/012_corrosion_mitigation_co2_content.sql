-- Add optional CO2 content to daily production readings without changing existing rows.
-- Unit: mol percent (mol%). NULL means the source has not supplied a value.
ALTER TABLE production_readings
  ADD COLUMN IF NOT EXISTS co2_content NUMERIC(10, 4);
