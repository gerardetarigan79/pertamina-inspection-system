# External data integration contract

The partner connectors are not configured in this repository. The routes at
`/api/sap/inspections` and `/api/direct-viewer` return HTTP 501 until the
partner endpoint, credentials, and approved field definitions are available.
Do not add credentials to source control.

The current normalized mappings are implemented in `app/lib/ingest.ts`:

| Source | Source field | Application field | Standard unit / rule |
| --- | --- | --- | --- |
| SAP PM | `equipment_id` | `asset_id` | Must match a registered Surface Facility asset |
| SAP PM | `inspection_date` | `inspection_date` | ISO `YYYY-MM-DD` |
| SAP PM | `tml_id` | `tml_id` | Stable thickness measurement location |
| SAP PM | `nominal_wt_mm`, `measured_wt_mm` | nominal/measured thickness | Millimetres |
| SAP PM | `corrosion_type`, `corrosion_depth_mm`, `corrosion_length_mm`, `corrosion_width_mm` | corrosion finding | Dimensions in millimetres |
| SAP PM | `notification_no`, `inspector_team`, `method` | notification, team, method | Text |
| Direct Viewer | `asset_tag` | `asset_id` | Must match the registered asset ID |
| Direct Viewer | `reading_date` | `reading_date` | ISO `YYYY-MM-DD` |
| Direct Viewer | `pressure_bar`, `temperature_c` | operating pressure, temperature | bar and Celsius |
| Direct Viewer | `gas_mmscfd`, `water_bwpd`, `oil_bopd` | production readings | MMSCFD, BWPD, BOPD |

Before enabling synchronization, obtain partner-approved sample payloads and
confirm: authentication method, pagination/date-window behavior, rate limits,
field nullability, units, timezone, asset identifier crosswalk, and source-side
record keys. Sync must be idempotent on `(asset_id, inspection_date, tml_id)`
for SAP and `(asset_id, reading_date)` for Direct Viewer. Unmatched asset IDs
must be reported and skipped rather than inserted as new assets.

## Expected payload shape

Each adapter currently expects an array of objects using the raw field names
shown above. `mergeInspections` and `mergeProduction` normalize these contracts,
check the asset register, and report unlinked IDs. The application does not yet
call partner services or persist those merge results automatically.
