BEGIN;

-- Give each field/area its own Lapangan A, B, ... sequence.
WITH area_labels AS (
  SELECT area, 'Lapangan ' || chr((64 + row_number() OVER (ORDER BY area))::integer) AS label
  FROM (SELECT DISTINCT area FROM assets WHERE area IS NOT NULL AND btrim(area) <> '') areas
)
UPDATE assets a
SET area = l.label
FROM area_labels l
WHERE a.area = l.area;

-- Pipeline assets have their own Pipeline A, B, ... sequence.
WITH labels AS (
  SELECT asset_uid, 'Pipeline ' || chr((64 + row_number() OVER (ORDER BY asset_id))::integer) AS label
  FROM assets
  WHERE department = 'Pipeline'
)
UPDATE assets a
SET asset_name = l.label
FROM labels l
WHERE a.asset_uid = l.asset_uid;

-- All non-pipeline assets share a separate Asset A, B, ... sequence.
WITH labels AS (
  SELECT asset_uid, 'Asset ' || chr((64 + row_number() OVER (ORDER BY asset_id))::integer) AS label
  FROM assets
  WHERE department <> 'Pipeline'
)
UPDATE assets a
SET asset_name = l.label
FROM labels l
WHERE a.asset_uid = l.asset_uid;

-- Scrub the same identifying names from historical asset audit snapshots.
ALTER TABLE data_change_history DISABLE TRIGGER USER;

UPDATE data_change_history h
SET old_values = CASE WHEN h.old_values IS NULL THEN NULL ELSE
      jsonb_set(
        jsonb_set(h.old_values, '{asset_name}', to_jsonb(a.asset_name), false),
        '{area}', to_jsonb(a.area), false
      ) END,
    new_values = CASE WHEN h.new_values IS NULL THEN NULL ELSE
      jsonb_set(
        jsonb_set(h.new_values, '{asset_name}', to_jsonb(a.asset_name), false),
        '{area}', to_jsonb(a.area), false
      ) END
FROM assets a
WHERE h.entity_type = 'asset'
  AND h.entity_id = a.asset_uid::text;

ALTER TABLE data_change_history ENABLE TRIGGER USER;

-- Prevent future asset records from reintroducing real names in these fields.
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_anonymized_labels_check;
ALTER TABLE assets ADD CONSTRAINT assets_anonymized_labels_check CHECK (
  area ~ '^Lapangan [A-Z]+$'
  AND (
    (department = 'Pipeline' AND asset_name ~ '^Pipeline [A-Z]+$')
    OR
    (department <> 'Pipeline' AND asset_name ~ '^Asset [A-Z]+$')
  )
);

COMMIT;