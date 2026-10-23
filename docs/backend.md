# Backend guide

This is the main backend setup, development and operations guide. It consolidates the former foundation, jobs, imports and development guides. The native implementation is Node.js/TypeScript/Fastify in `backend/src/`; PostgreSQL/PostGIS, durable calculations and reviewed imports are implemented. The original Node server and hosted Worker remain supported alternatives.

Use [API reference](api.md) for routes and payloads, [architecture](architecture.md) for source boundaries, and [frontend data workflows](frontend-data-workflows.md) for the interface. The older [implementation plan](plans/backend-implementation.md) is retained as historical planning, not current setup instructions.

## Runtime choices

| Runtime | Start | Default address | Storage |
| --- | --- | --- | --- |
| Native API with PostgreSQL | `START-QUIETSENSE-POSTGRES.cmd` | http://127.0.0.1:8788 | PostgreSQL/PostGIS plus private import files |
| Native development API | `npm run backend:start` | http://127.0.0.1:8788 | `DATABASE_URL` when set; otherwise `runtime/backend/` JSON |
| Legacy local app | `npm start` or `START-QUIETSENSE.cmd` | http://127.0.0.1:8787 | `data/project.json` |
| Optional Worker bundle | `npm run build` generates Worker code only | Deployment setup required separately | Requires a D1 `DB` binding |

These storage paths are independent. Starting another runtime does not automatically copy, seed or reset a study. The PostgreSQL launcher starts/waits for the database, applies migrations and starts the API without importing or seeding existing project data. A local backup/restore exercise has been completed; this does not establish public production readiness.

For local use, double-click `START-QUIETSENSE.cmd` or run `npm start` from the repository root. No hosting configuration or build step is required. Hosting configuration has been removed from the project. The optional Worker build produces code only; future hosted deployment requires platform-specific configuration and a D1 database bound as `DB`.

## Run locally

Requires Node.js 22.6 or newer; Node.js 24 is used for verification. From the repository root:

```powershell
npm ci --prefix backend
npm run backend:start
```

Open `http://127.0.0.1:8788`. The existing frontend is served by the new Fastify API. Without `DATABASE_URL`, this development instance uses `runtime/backend/project.json`. It does not write the original `data/project.json`. Use one JSON-mode API process per data directory; PostgreSQL is required for coordination across processes.

`npm run backend:dev` enables source watching. `BACKEND_HOST`, `BACKEND_PORT`, `QUIETSENSE_BACKEND_DATA_DIR` and `QUIETSENSE_PROJECT_ID` configure the instance. Environment files are not loaded automatically.

## PostgreSQL/PostGIS

With Docker installed, from the repository root:

```powershell
docker compose up -d db
docker compose run --rm api npm --prefix backend run db:migrate
docker compose run --rm api npm --prefix backend run db:seed
docker compose up -d api
```

Compose binds development API/database ports to localhost. Its default password is a local development value; set `POSTGRES_PASSWORD` in the environment if needed. To run the API natively against this database:

```powershell
$env:DATABASE_URL = 'postgresql://quietsense:quietsense-local-only@127.0.0.1:5432/quietsense'
npm run backend:migrate
npm run backend:seed
npm run backend:start
```

Migration application is transactional, serialized with an advisory lock, and checksum checked. Repository writes lock the project-state row, enforce expected revisions and commit compatibility state plus normalized studies/snapshots together. Baseline and option IDs, model versions, complete snapshots and archive payloads are retained. Normalized snapshot hashes reject edits to saved results; option slots are constrained to 1–3 in SQL.

The compatibility JSONB row is a transitional adapter, not the final domain API. Normalized studies, snapshots, versioned datasets and indexed WGS84 spatial features provide the foundation for subsequent routes. The Elmina seed retains OSM attribution and uses a checksum-derived dataset ID. Historical results are imported, never recalculated during migration.

## Browse the database with pgAdmin

Run `docker compose up -d pgadmin` from the repository root and open `http://localhost:5050`. The optional `tools` profile is activated when the pgAdmin service is explicitly requested; it is not started by the normal API/database commands.

Default local pgAdmin login: `admin@example.com`, password `quietsense-admin-local`. The preconfigured server is **Local → QuietSense**. When prompted for the database password, use `quietsense-local-only`, or the `POSTGRES_PASSWORD` used when the database was initialized. pgAdmin runs inside Docker, so its database hostname is `db`, not `127.0.0.1`.

Expand **Databases → quietsense → Schemas → public → Tables**. Right-click a table and choose **View/Edit Data → First 100 Rows**, or open Query Tool and run `SELECT kind, count(*) FROM spatial_features GROUP BY kind;`.

The web port is bound only to `127.0.0.1:5050`. pgAdmin settings persist in a separate Docker volume; existing database records are untouched. Optional Compose `.env` settings `PGADMIN_DEFAULT_EMAIL` and `PGADMIN_DEFAULT_PASSWORD` configure the initial pgAdmin account when its volume is first initialized. This is the database administration tool's login; no QuietSense application login has been added.

Server registration uses the official [pgAdmin container server-definition import](https://www.pgadmin.org/docs/pgadmin4/latest/container_deployment.html). Database passwords are not included in the checked-in server definition. To stop only the browser, run `docker compose stop pgadmin`.

## Import existing studies

Always dry-run first. The importer accepts the local project JSON or a JSON report export, validates lifecycle invariants, and reports source/state hashes, snapshot IDs, model versions, receiver counts, costs and archived studies.

```powershell
npm run backend:import -- data/project.json --dry-run
npm run backend:import -- data/project.json --apply
```

The default is dry-run. Apply writes only to an empty configured target and verifies the imported state hash. Source files stay unchanged. Set `DATABASE_URL` to apply to PostgreSQL, otherwise apply uses the isolated JSON development directory. Do not run an import and API writes concurrently. An existing target is rejected; there is no overwrite switch.

For rollback before cutover, stop the new API and continue running the original app against its unchanged source file. After accepting new writes on the new API, export/reconcile those changes first: a stale source snapshot is not a safe rollback. Hosted D1 export/import is not automated by this slice.

## Code organization

`backend/src/server.ts` starts the process; `app.ts` assembles Fastify, configuration, repositories, error handling, static assets and route modules. Calculation workflow routes live in `src/jobs/routes.ts`, beside the queue store, scheduler and calculation child. Import routes and validators live in `src/imports/`; persistence adapters live in `src/repositories/`; SQL migrations and setup commands live in `src/db/`.

`src/engine.ts` bridges the existing model and legacy lifecycle. The deterministic model remains in `frontend/public/model.js`, shared with the browser and calculation child. `backend/lib/service.mjs` is shared by compatibility routes, the legacy local server and the generated Worker. Keep that shared boundary explicit when changing behavior.

Only implemented source paths are recorded in [project-structure.json](project-structure.json). Empty historical React/Python placeholders are not active application modules. Generated `backend/dist/` is rebuilt from source; do not maintain it manually.

## Calculation workflows

A calculation and a saved snapshot are separate operations: save the draft revision, submit a baseline or preview job, poll it to completion, then explicitly commit the completed job as baseline or option. A preview never silently locks a baseline or saves an option. Baselines are immutable, and each study supports at most three saved options.

The API rejects stale revisions and incompatible site/model/receiver definitions. Saved results retain complete inputs and model versions. Grid receivers use IDs such as `g0`; arbitrary ground points use `p_123.45_456.78`. Derived readings from old model versions are unavailable rather than silently recalculated with the current model.

## Example: lock the current draft

From PowerShell, with an unlocked development project:

```powershell
$apiBase = 'http://127.0.0.1:8788/api/v1'
$projectId = '00000000-0000-4000-8000-000000000001'
$studyState = (Invoke-RestMethod "$apiBase/projects/$projectId").state
$requestBody = @{
  kind = 'baseline'
  expectedRevision = $studyState.revision
  input = $studyState.draft
} | ConvertTo-Json -Depth 100
$simulationJob = Invoke-RestMethod "$apiBase/projects/$projectId/jobs" -Method Post -ContentType 'application/json' -Body $requestBody
do {
  Start-Sleep -Milliseconds 500
  $simulationJob = Invoke-RestMethod "$apiBase/jobs/$($simulationJob.id)"
} while ($simulationJob.status -in @('queued', 'running'))
if ($simulationJob.status -ne 'succeeded') { throw "Calculation ended: $($simulationJob.status)" }
$commitBody = @{ expectedRevision = $studyState.revision; jobId = $simulationJob.id } | ConvertTo-Json
Invoke-RestMethod "$apiBase/projects/$projectId/baseline" -Method Post -ContentType 'application/json' -Body $commitBody
Invoke-RestMethod "$apiBase/projects/$projectId/comparisons?receiverId=g0"
```

For an option, save the changed draft via the existing versioned PATCH endpoint, submit `kind: preview` with its new revision, then POST its completed job to `/options`.

## Execution and recovery guarantees

- Each API scheduler runs one calculation child process at a time, loading the same existing JavaScript engine. The process is terminated on cancellation or the two-minute calculation timeout. Normal API reads/status checks continue while it computes.
- Jobs persist before the 202 response. PostgreSQL claims use `FOR UPDATE SKIP LOCKED`; a random lease token fences heartbeat and completion writes. Each lease lasts 15 seconds and heartbeats every five seconds. Cancellation on another API instance is observed at the next heartbeat.
- Expired leases can be reclaimed after a crash. Failures are retried up to three total attempts, then marked failed. Shutdown stops the process and requeues its unfinished job when its lease is still owned.
- Result receiver counts, identities, six finite bands, overall values, costs and heatmap samples are checked before publishing success. Results and success status are persisted atomically. Cancelled/stale workers cannot publish results. Non-successful runs return 409 when queried for results.
- At most eight queued/running jobs are allowed per project. Reusing an idempotency key for a different request returns 409. This is a bounded queue, not automatic slider-preview coalescing.
- JSON mode provides the same lifecycle for a single API process per data directory. Its writes use unique temporary files and atomic replacement; it does not coordinate independent API processes.

## Reviewed data imports

Imports require PostgreSQL/PostGIS; JSON mode returns `POSTGRES_REQUIRED` (503). Migration `003_reviewed_imports.sql` adds import/observation records. Committed datasets and spatial features retain versions and provenance. Import review and explicit commit are distinct operations, and saved baseline/options remain unchanged.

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

## Reports and frontend integration

The frontend discovers durable-job capability, polls real progress, supports cancellation and recovers completed calculations without automatically saving options. Reviewed traffic, field-reading and GeoJSON imports are available in PostgreSQL mode. The weather backend contract remains available, but weather UI is omitted.

The scoped report API returns structured active-study results for one receiver. The frontend formats a readable HTML report and offers browser printing to PDF. The separate JSON data export retains full backup inputs, results and history. Study reset and full backups still use compatibility routes. These behaviors also work through the appropriate legacy capability fallback.

## Development rules

- Keep endpoints responsible for request validation and HTTP errors, workflow modules for lifecycle decisions, and repositories for transactions and persistence.
- Preserve immutable baselines, explicit option saves, revision checks, cancellation and model/input provenance.
- Keep model calculations independent of databases and network access. Visual geometry does not acquire an unimplemented physical effect merely because it has a material or shape label.
- Add migrations before changing database schemas. Preserve source files and never import into an occupied target as an implicit overwrite.
- Run checks appropriate to the change. Software tests do not establish field accuracy or supplier performance.

## Verification

Run these commands from the repository root:

```powershell
npm run check:structure
npm run backend:typecheck
npm test
npm run backend:test
npm run build
```

Real-database integration tests require a disposable test database:

```powershell
$env:TEST_DATABASE_URL = 'postgresql://quietsense:quietsense-local-only@127.0.0.1:5432/quietsense_test'
npm run backend:test
```

The tests do not implicitly use `DATABASE_URL`. They exercise migrations, revision conflicts, immutable snapshots, restart persistence, jobs and reviewed imports. Use an independently provisioned disposable database; do not point `TEST_DATABASE_URL` at the live project database. Back up private imported source files alongside PostgreSQL.

## Remaining work and limits

The service runs one configured local project. Authentication/membership and multi-user authorization are not implemented. The scheduler lives in the API process and launches calculation children; independently deployed workers are not implemented. Queue/run payloads retain JSONB results; fully normalized receiver tables, retention operations, preview coalescing/caching, shared multi-host file storage and load/pilot deployment acceptance remain future work.

Imported GeoJSON is catalogued, not activated as arbitrary calculation geometry. The acoustic model remains synthetic and uncalibrated. Public-data collection and the separate experimental acoustic validation workspace were removed at the user's request; they are not backend features. Real measurements and acoustic validation remain separate from software readiness.
