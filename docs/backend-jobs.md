# Durable calculations and versioned workflows

Implemented 21 October 2026. This extends the [backend foundation](backend-foundation.md); authentication/login is excluded from this iteration at the user's request.

Update: [reviewed imports and measurement comparisons](backend-imports.md) are now implemented. PostgreSQL integration tests and a live backup/restore exercise have passed. Use `START-QUIETSENSE-POSTGRES.cmd` for the database-backed API. The original JSON launcher remains available.

Frontend update: the [durable calculation and import interface](frontend-data-workflows.md) now uses versioned jobs, polling, cancellation and safe reload recovery automatically on the new backend. Traffic/measurement/GeoJSON review and commit are available in the page; weather UI is excluded.

## Start

Double-click `START-QUIETSENSE-BACKEND.cmd`, or run `npm run backend:start` from the repository root. Open `http://127.0.0.1:8788`.

Default development storage is `runtime/backend/project.json` plus `runtime/backend/jobs.json`. The original `START-QUIETSENSE.cmd`, port 8787 and `data/project.json` remain intact. No automatic import or cutover occurs. Use the foundation's dry-run/apply importer to bring existing studies into an empty target.

With PostgreSQL/PostGIS, set `DATABASE_URL` and run `npm run backend:migrate` before starting. Migration `002_simulation_jobs.sql` adds the persistent queue; existing migrations are unchanged and checksum checked. PostgreSQL integration tests require a disposable `TEST_DATABASE_URL`; they do not fall back to a live database.

## Browse the database with pgAdmin

Run `docker compose up -d pgadmin` from the repository root and open `http://localhost:5050`. The optional `tools` profile is activated when the pgAdmin service is explicitly requested; it is not started by the normal API/database commands.

Default local pgAdmin login: `admin@example.com`, password `quietsense-admin-local`. The preconfigured server is **Local → QuietSense**. When prompted for the database password, use `quietsense-local-only`, or the `POSTGRES_PASSWORD` used when the database was initialized. pgAdmin runs inside Docker, so its database hostname is `db`, not `127.0.0.1`.

Expand **Databases → quietsense → Schemas → public → Tables**. Right-click a table and choose **View/Edit Data → First 100 Rows**, or open Query Tool and run `SELECT kind, count(*) FROM spatial_features GROUP BY kind;`.

The web port is bound only to `127.0.0.1:5050`. pgAdmin settings persist in a separate Docker volume; existing database records are untouched. Optional Compose `.env` settings `PGADMIN_DEFAULT_EMAIL` and `PGADMIN_DEFAULT_PASSWORD` configure the initial pgAdmin account when its volume is first initialized. This is the database administration tool's login; no QuietSense application login has been added.

Server registration uses the official [pgAdmin container server-definition import](https://www.pgadmin.org/docs/pgadmin4/latest/container_deployment.html). Database passwords are not included in the checked-in server definition. To stop only the browser, run `docker compose stop pgadmin`.

## Versioned API routes

All routes below begin with `/api/v1`. The project ID defaults to `00000000-0000-4000-8000-000000000001`; `GET /projects` reports the configured ID. OpenAPI is available at `/api/v1/openapi.json`.

| Method | Route | Contract |
| --- | --- | --- |
| POST | `/projects/{projectId}/jobs` | Body: `kind` (`baseline` or `preview`), `expectedRevision`, complete `input`. Save the draft first. Returns 202 and a Location header. Optional `Idempotency-Key` prevents duplicate submissions for the same revision, input, kind and baseline. |
| GET | `/jobs/{jobId}` | Status, progress, attempts, immutable input hash/model version and run ID after success. Excludes full input and results. |
| POST | `/jobs/{jobId}/cancel` | Cancels queued/running work. A completed job is unchanged. |
| GET | `/runs/{runId}` | Completed run manifest with counts, cost and model identity. |
| GET | `/runs/{runId}/snapshot` | One completed snapshot for the active map or reload recovery; no archived project history. |
| GET | `/runs/{runId}/receivers/{receiverId}` | One receiver only. Grid IDs include `g0`; historical building receiver IDs are also supported by the backend. |
| POST | `/projects/{projectId}/baseline` | Body: `expectedRevision`, `jobId`. Explicitly locks a completed baseline calculation. |
| POST | `/projects/{projectId}/options` | Same body; saves a completed preview matching the current baseline, draft revision, model and receiver definitions. Maximum three options. |
| DELETE | `/projects/{projectId}/options/{optionId}` | Body: `expectedRevision`. Removes an option with compare-and-swap protection. |
| GET | `/projects/{projectId}/comparisons?receiverId=g0` | Active baseline/options: overall levels, changes, costs and cost changes at one receiver. |
| GET | `/projects/{projectId}/report?receiverId=g0` | JSON attachment for the active study and selected receiver, with input assumptions, provenance and model versions. Excludes archived studies and other receiver results. |

Calculating never silently saves a baseline or option. First submit the calculation, poll it to completion, then explicitly commit it. A change to the draft revision requires recalculation before committing, even if the new draft happens to contain the same values. Concurrent commits use repository revision checks; only one writer succeeds.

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

## Compatibility and limits

The frontend now discovers and uses versioned jobs on the Fastify backend. The `/api/*` compatibility adapter remains available for old clients, and its calculations use independent child processes. The original port-8787 server and Cloudflare build retain their existing calculation path through automatic capability fallback. Study switching/reset and full legacy exports still use compatibility routes.

The scheduler currently lives in the API process and launches calculation children; there is no separately deployed long-running worker service yet. PostgreSQL queue records retain canonical inputs/results as JSONB, while saved baselines/options also project into existing normalized snapshot tables. Fully normalized simulation runs/receiver results, result retention/cleanup, automatic preview replacement/caching, reviewed GeoJSON/traffic/weather/measurement imports, field validation, database backup/restore acceptance and pilot cutover remain future work. No supplier test data or cost quotations were fabricated or imported by this change.

## Verification

`npm run backend:typecheck`, `npm run backend:test`, and `npm test` cover engine parity, child cancellation, API responsiveness during a real Elmina calculation, restart persistence, expired-lease recovery, stale completion rejection, retry limits, revision conflicts, concurrent baseline commits, option limits, scoped receiver reads/exports, existing frontend contracts and legacy persistence.

Real PostgreSQL tests cover migration repeatability, two-client exclusive claims, idempotent submissions, cancellation and lease fencing when `TEST_DATABASE_URL` is supplied. Docker/PostgreSQL are now available and these checks have passed; the reviewed-import tests also pass against PostgreSQL/PostGIS. Full frontend/pilot acceptance is still pending.
