# Backend API reference

The native Fastify API implements /api/v1. GET /api/v1/openapi.json and the route schemas are authoritative for exact payloads. See [backend guide](backend.md) for setup, storage, calculation behavior and import examples.

In the tables, {project} means /api/v1/projects/{projectId}. The configured ID is returned by the health endpoint; the default is 00000000-0000-4000-8000-000000000001. Multi-project creation and user authorization are not implemented.

## Service and projects

| Method | Path | Contract |
| --- | --- | --- |
| GET | /api/v1/health | Storage readiness, model version, project ID and capabilities; unavailable storage returns 503 |
| GET | /api/v1/sites | Available site metadata; the main UI no longer exposes a study picker |
| GET | /api/v1/sites/{siteId} | One site's geometry counts, provenance and model identity |
| GET | /api/v1/projects | Configured local project |
| GET | {project} | Complete active/archived state under state |
| PATCH | {project}/draft | Body: complete input and integer expectedRevision; stale revisions return 409 |

## Calculations and saved snapshots

| Method | Path | Contract |
| --- | --- | --- |
| POST | {project}/jobs | kind: baseline or preview, expectedRevision, complete input; draft must be saved first; returns 202 and Location; optional Idempotency-Key |
| GET | /api/v1/jobs/{jobId} | Status, progress, attempts, input hash/model and completed run ID; excludes full result arrays |
| POST | /api/v1/jobs/{jobId}/cancel | Cancel queued/running work; completed work is unchanged |
| GET | /api/v1/runs/{runId} | Completed run manifest |
| GET | /api/v1/runs/{runId}/snapshot | One completed calculation snapshot |
| GET | /api/v1/runs/{runId}/receivers/{receiverId} | One supported receiver; grid, arbitrary ground point or historical building/floor/fa?ade ID |
| POST | {project}/baseline | expectedRevision and completed jobId; baseline locks once |
| POST | {project}/options | expectedRevision and completed compatible preview jobId; maximum three options |
| DELETE | {project}/options/{optionId} | Body: expectedRevision |
| GET | {project}/comparisons?receiverId=... | Active baseline/options comparison at one receiver |
| GET | {project}/report?receiverId=... | Active-study structured report for one receiver; frontend formats readable HTML |

A successful calculation is not automatically saved. Commits check the current draft revision, baseline identity, site, model and receiver definitions. Unknown/incomplete runs cannot return partial results. See [calculation workflows](backend.md#calculation-workflows).

## Reviewed imports and observations

These routes require PostgreSQL/PostGIS and otherwise return POSTGRES_REQUIRED (503).

| Method | Path | Contract |
| --- | --- | --- |
| POST | {project}/imports | kind, expectedRevision, filename, text content and source metadata; preserve original and review only |
| GET | {project}/imports | Latest 50 reviews |
| GET | {project}/imports/{importId} | Review, errors/warnings and proposed records |
| GET | {project}/imports/{importId}/original | Checksum-verified private original |
| POST | {project}/imports/{importId}/commit | expectedRevision and confirm: COMMIT IMPORT; all-or-nothing transaction |
| GET | {project}/datasets | Latest 50 committed imported dataset versions |
| GET | {project}/datasets/{datasetId}/features | GeoJSON page; optional bbox, limit 1?200 and offset 0?100000 |
| GET | {project}/measurements | Up to 1,000 committed active-study/baseline readings |
| GET | {project}/measurement-comparisons?runId=... | Matched readings, exclusions and bias/MAE/RMSE for a completed run |

Supported import kinds are traffic, weather, measurements and geojson. Source date, provider, method, licence, declared value status and coordinate system are required. Limits are 1 MB UTF-8, 5,000 CSV records, or 2,000 GeoJSON features / 50,000 positions. Formats and examples are in [supported formats](backend.md#supported-formats).

Measurements require position/height and interval matching. LAeq is retained but excluded against the current overall_dBA screening output. GeoJSON is catalogued rather than silently activated in the fixed map model. Weather is supported by the backend contract but omitted from the UI.

## Errors and compatibility

Native errors contain error.code, error.message, error.details and error.requestId, with an x-request-id response header. Invalid input uses 400, missing resources 404 and stale revisions/lifecycle conflicts 409. Request-size and local-origin checks do not constitute authentication.

The legacy /api/* adapter preserves existing response shapes and streaming behavior for older clients, study reset/open and full JSON backups. backend/server.cjs and the hosted D1 Worker use that legacy service; they do not implement all native /api/v1 routes. The frontend uses capability discovery rather than assuming both contracts are identical.
