-- Add the type column when upgrading a database that already ran migration 006.
ALTER TABLE inspection_import_history
  ADD COLUMN IF NOT EXISTS data_type TEXT NOT NULL DEFAULT 'Pipeline inspection';
