-- Extend corrosion_monitoring to represent each operational mitigation workflow.
-- Existing coupon rows are retained and receive the legacy default workflow.
ALTER TABLE corrosion_monitoring
  ADD COLUMN IF NOT EXISTS workflow_type TEXT NOT NULL DEFAULT 'Corrosion Coupon Reading',
  ADD COLUMN IF NOT EXISTS sampling_point TEXT,
  ADD COLUMN IF NOT EXISTS ph NUMERIC(8, 3),
  ADD COLUMN IF NOT EXISTS chloride_mg_l NUMERIC(12, 4),
  ADD COLUMN IF NOT EXISTS dissolved_iron_mg_l NUMERIC(12, 4),
  ADD COLUMN IF NOT EXISTS reading_scope TEXT,
  ADD COLUMN IF NOT EXISTS reference_electrode TEXT,
  ADD COLUMN IF NOT EXISTS potential_mv NUMERIC(12, 4),
  ADD COLUMN IF NOT EXISTS chainage_m NUMERIC(14, 3),
  ADD COLUMN IF NOT EXISTS output_voltage_v NUMERIC(12, 4),
  ADD COLUMN IF NOT EXISTS output_current_a NUMERIC(12, 4);

-- Non-coupon workflows do not have coupon weights, coupon IDs or exposure days.
ALTER TABLE corrosion_monitoring
  ALTER COLUMN coupon_id DROP NOT NULL,
  ALTER COLUMN coupon_initial_g DROP NOT NULL,
  ALTER COLUMN coupon_final_g DROP NOT NULL,
  ALTER COLUMN exposure_days DROP NOT NULL,
  ALTER COLUMN injected_l DROP NOT NULL,
  ALTER COLUMN injection_rate_lpd DROP NOT NULL;

ALTER TABLE corrosion_monitoring
  ADD CONSTRAINT corrosion_monitoring_workflow_type_check
  CHECK (workflow_type IN (
    'Corrosion Inhibitor Injection',
    'Corrosion Coupon Reading',
    'Water sampling',
    'Cathodic Potential Reading',
    'Close Interval Potential Reading',
    'Transformer Rectifier Reading'
  )) NOT VALID;
ALTER TABLE corrosion_monitoring VALIDATE CONSTRAINT corrosion_monitoring_workflow_type_check;

ALTER TABLE corrosion_monitoring
  ADD CONSTRAINT corrosion_monitoring_scope_check
  CHECK (reading_scope IS NULL OR reading_scope IN ('Process Plant', 'Structure')) NOT VALID;
ALTER TABLE corrosion_monitoring VALIDATE CONSTRAINT corrosion_monitoring_scope_check;

CREATE INDEX IF NOT EXISTS idx_corrosion_monitoring_workflow_date
  ON corrosion_monitoring (workflow_type, reading_date DESC);
