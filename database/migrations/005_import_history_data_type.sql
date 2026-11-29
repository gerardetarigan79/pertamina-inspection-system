-- Extend the import audit log to cover each supported CSV data type.
ALTER TABLE inspection_import_history
  ADD COLUMN IF NOT EXISTS data_type TEXT NOT NULL DEFAULT 'Pipeline inspection';
