# Reviewed data imports and field comparisons

Implemented 21 October 2026. This extends [durable jobs](backend-jobs.md). Login/authentication remains excluded from the current iteration at the user's request.

Frontend update: [data workflows](frontend-data-workflows.md) now provide an upload/review/confirm interface, history, field comparisons and selected-receiver exports for traffic, measurements and GeoJSON. Weather is excluded from the UI by user instruction; its pre-existing backend contract remains available.

## Run against PostgreSQL

Double-click `START-QUIETSENSE-POSTGRES.cmd`. It locates the Docker CLI, starts/waits for the database, applies checked-in migrations and runs the API at `http://127.0.0.1:8788`. Existing data is not reset, seeded or re-imported. Alternatively set `DATABASE_URL`, run `npm run backend:migrate`, then `npm run backend:start` in the same terminal.

Migration `003_reviewed_imports.sql` adds `imports` and `imported_observations`. Committed versions also appear in `dataset_versions`; reviewed spatial records appear in `spatial_features`. Existing project/snapshot/job tables are retained.

These import endpoints require PostgreSQL/PostGIS. JSON development mode returns `POSTGRES_REQUIRED` (503), rather than pretending to commit data without the necessary spatial validation and transaction support.

## Review before commit

All routes start with `/api/v1/projects/{projectId}`. The default project ID is `00000000-0000-4000-8000-000000000001`.

| Method | Route suffix | Behavior |
| --- | --- | --- |
| POST | `/imports` | Upload original text in a JSON envelope; preserve its UTF-8 bytes and SHA-256; validate and return a review. No draft or dataset changes. |
| GET | `/imports` | Latest 50 import records with provenance, errors and first 20 proposed rows/features. |
| GET | `/imports/{importId}` | Read a specific review. |
| GET | `/imports/{importId}/original` | Download the unchanged original text after checksum verification. |
| POST | `/imports/{importId}/commit` | Explicit confirmation and expected revision. Apply the entire valid import in one transaction; never partially accept invalid records. |
| GET | `/datasets` | Latest 50 committed imported dataset versions and provenance. |
| GET | `/datasets/{datasetId}/features` | GeoJSON page; optional `bbox=west,south,east,north`, `limit=1..200`, `offset=0..100000`. |
| GET | `/measurements` | Up to 1,000 committed readings belonging to the active site and baseline. |
| GET | `/measurement-comparisons?runId={jobId}` | Matched readings, explicit exclusions, bias/MAE/RMSE and sample coverage for a completed versioned run. |

Upload envelope:

```json
{
  "kind": "traffic",
  "expectedRevision": 193,
  "filename": "traffic.csv",
  "content": "segment_id,volume_vehicles_per_hour,speed_kmh,heavy_percent,interval_start,interval_end\n...",
  "metadata": {
    "source": "Actual data provider or document reference",
    "sourceDate": "2026-10-21",
    "licence": "Actual use permission or licence",
    "method": "How these observations were collected or derived",
    "valueStatus": "measured",
    "crs": "local-metres"
  }
}
```

Replace the revision with the one returned by GET `/api/v1/projects/{projectId}`. Valid kinds are `geojson`, `traffic`, `weather`, `measurements`. Source, date, licence, method, value status and coordinate system are required. `valueStatus` is a user declaration (`measured`, `manual`, `estimated`, `assumed`), not certification of accuracy. Measurement imports require `measured`. Do not label generated/sample records as field observations.

Files are limited to **1 MB UTF-8**; CSV to **5,000 records** and GeoJSON to **2,000 features / 50,000 positions**. CSV quoting, escaped quotes, BOMs, CRLF and quoted newlines are supported. Errors identify physical CSV lines or one-based feature numbers. File names are labels only; storage paths are generated UUIDs. Originals are stored outside public web assets, under `runtime/backend/imports`. Docker API deployment persists that directory in `quietsense-backend-files`.

Reviews have status `review` or `rejected`. Rejected files cannot be committed; correct them and upload a new file. To confirm a valid review:

```json
{"expectedRevision":193,"confirm":"COMMIT IMPORT"}
```

POST that body to `/imports/{importId}/commit`. Any study/draft revision change since review returns 409. The same committed import and original reviewed revision can be retried without duplicate changes. Source file absence/checksum mismatch blocks commit. The project revision, dataset, observation/spatial rows and committed status are written in one database transaction. Baselines and saved options remain immutable.

## Supported formats

Blank CSV header templates are in `backend/examples/imports/`. Fill them with actual records and remove no unit labels.

**Traffic:**

```csv
segment_id,volume_vehicles_per_hour,speed_kmh,heavy_percent,interval_start,interval_end
```

`segment_id` must equal an existing road element ID from the current draft, not merely its display name. Duplicate segments are rejected; explicit aggregation is required. Volumes are 0–5,000 vehicles/hour, speeds 10–100 km/h and heavy vehicles 0–100%. Daily totals are not automatically converted. Every record must describe the same interval, with timezone-qualified timestamps such as `2026-10-21T08:00:00+08:00`.

Commit updates only the referenced roads' volume/speed/heavy fields, stores per-road provenance and sets the global traffic multiplier to 100%. Unsurveyed roads retain their prior assumptions. It does not imply that the entire study is measured or calibrated.

**Weather:**

```csv
temperature_c,relative_humidity_percent,wind_from_deg,wind_speed_mps,interval_start,interval_end
```

Supply **one interval-level record**; no automatic averaging of time series. Temperature is limited to -40..60 °C, relative humidity 0..100%, wind direction 0..359°, and wind speed 0..10 m/s (the existing engine's range). The observation interval must match other active traffic/weather source references.

Only wind direction/strength are applied to the existing simplified engine. Temperature and humidity are preserved as observations; they do not silently add unimplemented propagation physics. Wind controls remain absent from the UI as requested.

**Measurements:**

```csv
receiver_id,x_m,y_m,height_m,interval_start,interval_end,metric,value_db,device,calibration_date
```

Coordinates are in the current study's declared local metric coordinate system (`crs: local-metres`); they are not longitude/latitude. Height is above ground. Values are 0..160 dB, with device identity and a valid calibration date on/before the reading. No frequency-band observations are invented from an overall value.

Metrics `overall_dBA` and `LAeq` can be preserved. **LAeq cannot currently be compared to this engine's overall_dBA output** and is explicitly excluded as `METRIC_MISMATCH`. Comparisons of overall_dBA require the same active site/baseline, receiver ID, horizontal position and height within 0.01 m, and identical start/end times matching the run's `dataWindow`. Runs without an observation window cannot be matched. This is still a screening-model comparison, not certified acoustic validation.

Traffic/weather commits attach `dataWindow` and version references to the draft; the engine retains these metadata without changing acoustic formulas. Versioned runs and scoped reports include source hashes, dataset identities, declared status and whether current inputs still match imported values. User-overridden or disabled inputs are labelled `overridden-or-inactive` instead of claiming unchanged measured inputs.

**GeoJSON:**

Use a WGS84 (`crs: EPSG:4326`) FeatureCollection without the obsolete GeoJSON `crs` member. Every feature needs a unique string `id` or `properties.source_id`, plus `properties.kind`:

- `road`: LineString.
- `building`, `green`, `water`: Polygon or MultiPolygon.

Positions are `[longitude, latitude]`, rings must be closed and PostGIS must accept the topology. Self-intersecting/empty geometry is rejected. The committed immutable version can be queried through `/datasets/{datasetId}/features`.

**GeoJSON is catalog-only in this iteration.** It does not replace the fixed Elmina engine dataset, alter baseline geometry or become an acoustic input automatically. Activating arbitrary study geometry requires the later receiver/engine dataset integration.

## PowerShell upload example

After filling a traffic CSV with real rows and existing road IDs:

```powershell
$apiBase = 'http://127.0.0.1:8788/api/v1'
$projectId = '00000000-0000-4000-8000-000000000001'
$currentState = (Invoke-RestMethod "$apiBase/projects/$projectId").state
$uploadBody = @{
  kind = 'traffic'
  expectedRevision = $currentState.revision
  filename = 'traffic.csv'
  content = Get-Content -LiteralPath '.\traffic.csv' -Raw -Encoding UTF8
  metadata = @{
    source = 'Replace with actual source'
    sourceDate = '2026-10-21'
    licence = 'Replace with actual use permission'
    method = 'Replace with actual collection method'
    valueStatus = 'measured'
    crs = 'local-metres'
  }
} | ConvertTo-Json -Depth 20
$importReview = Invoke-RestMethod "$apiBase/projects/$projectId/imports" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($uploadBody))
$importReview | ConvertTo-Json -Depth 20
```

Inspect errors, warnings and proposed changes before explicitly committing:

```powershell
if ($importReview.status -ne 'review') { throw 'Correct the import errors first.' }
$commitBody = @{ expectedRevision = $currentState.revision; confirm = 'COMMIT IMPORT' } | ConvertTo-Json
Invoke-RestMethod "$apiBase/projects/$projectId/imports/$($importReview.id)/commit" -Method Post -ContentType 'application/json' -Body $commitBody
```

Reload the project before submitting a calculation against the new revision. No real-data imports have been fabricated or automatically applied to the live project.

## Verification and remaining work

On 21 October 2026 all 16 backend tests, including PostgreSQL/PostGIS migrations, jobs and reviewed imports, passed without skips. The 50 existing frontend/legacy tests also passed. A live PostgreSQL custom-format backup was restored to a temporary independent database, and project revision/state hash plus spatial/snapshot/job counts matched. The temporary restore database was removed after validation; backup and verification artifacts remain under ignored `runtime/backups`.

Migration 003 was applied to the current local database after backup. The project remains at revision 193, with 1,183 spatial features, unchanged canonical state hash `96c14a396db45541d7cd0b6c42fcc8bafc62cc4da4ada88180c388ba6083f4ab`, and no automatically created imports. Its complete state matches `data/project.json` at verification time.

Still pending: activation of arbitrary spatial datasets; fully normalized simulation run/receiver tables; independently deployed workers; preview coalescing/caching; private object storage/shared file access for multiple hosts; file-retention operations; real surveys/supplier reports and acoustic validation; load/pilot deployment acceptance. File storage must be backed up alongside PostgreSQL after actual imports are added. Authentication/login remains outside the requested scope.
