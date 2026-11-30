-- US-10: review records for threshold alerts.
-- Alerts themselves are derived from inspection data (see app/lib/alerts.ts) and
-- are not stored, so they cannot be duplicated. Only the human review is saved.
-- Additive and non-destructive. Numbered 009 because 006-008 are already used
-- by other open branches.
CREATE TABLE IF NOT EXISTS alert_reviews (
  alert_key       TEXT PRIMARY KEY,                       -- asset_id|inspection_date
  asset_id        TEXT NOT NULL REFERENCES assets(asset_id) ON UPDATE CASCADE ON DELETE CASCADE,
  inspection_date DATE NOT NULL,
  level           TEXT NOT NULL CHECK (level IN ('Critical', 'Attention', 'Monitoring')),
  status          TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Reviewed')),
  review_note     TEXT NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 1000),
  reviewer_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewer_name   TEXT NOT NULL,
  reviewed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT alert_reviews_reviewed_needs_note
    CHECK (status = 'Open' OR char_length(btrim(review_note)) >= 5)
);

CREATE INDEX IF NOT EXISTS alert_reviews_asset_idx ON alert_reviews (asset_id, inspection_date DESC);
CREATE INDEX IF NOT EXISTS alert_reviews_status_idx ON alert_reviews (status, reviewed_at DESC);

COMMENT ON TABLE alert_reviews IS
  'Reviewer notes and Open/Reviewed status for wall-loss threshold alerts. One row per asset and inspection date.';
