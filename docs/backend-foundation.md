# Backend foundation

Update, 21 October 2026: [Durable jobs and versioned workflows](backend-jobs.md) now add independent calculation processes, persistent leases/retries/cancellation, revision-protected baseline/options, selective receiver reads, comparisons and scoped reports. Start with `START-QUIETSENSE-BACKEND.cmd`. Authentication/login is excluded from this iteration at the user's request. PostgreSQL cutover remains unverified.

Later update: [reviewed imports](backend-imports.md) now add transactional GeoJSON/CSV review and commit, versioned provenance and matched measurement comparisons. PostgreSQL integration tests and backup/restore verification have now passed on the local Docker database. `START-QUIETSENSE-POSTGRES.cmd` starts directly against PostgreSQL; frontend import UI and full pilot cutover remain pending.

This is the first implementation slice of [the Node-first plan](backend-implementation-plan.md). It preserves the current JavaScript model and legacy frontend contracts. The original app still runs with `npm start` on port 8787.

## Run locally

Requires Node.js 22.6 or newer; Node.js 24 is used for verification. From the repository root:

```powershell
npm ci --prefix backend
npm run backend:start
```

Open `http://127.0.0.1:8788`. The existing frontend is served by the new Fastify API. Without `DATABASE_URL`, this development instance uses `runtime/backend/project.json`. It does not write the original `data/project.json`. Use one JSON-mode API process per data directory; PostgreSQL is required for coordination across processes.

`npm run backend:dev` enables source watching. `BACKEND_HOST`, `BACKEND_PORT`, `QUIETSENSE_BACKEND_DATA_DIR` and `QUIETSENSE_PROJECT_ID` configure the instance. Environment files are not loaded automatically.

## Implemented contracts

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/v1/health` | Storage readiness and actual prototype model version; returns 503 if storage/migrations are unavailable. |
| GET | `/api/v1/sites` | Available synthetic and Elmina sites. |
| GET | `/api/v1/sites/{siteId}` | Dataset provenance, geometry counts and model identity. |
| GET | `/api/v1/projects` | The single configured local development project. |
| GET | `/api/v1/projects/{projectId}` | Complete active and archived state under `state`. |
| PATCH | `/api/v1/projects/{projectId}/draft` | Validated draft input and required integer `expectedRevision`; a stale revision returns 409. |
| GET | `/api/v1/openapi.json` | OpenAPI generated from registered route schemas. |
| existing | `/api/*` | Compatibility adapter for current health, study, draft, baseline, preview, option, export and reset flows. |

Draft request example:

```json
{"expectedRevision": 0, "input": {"name": "Draft", "conditions": {}, "elements": [], "town": {}}}
```

The example shows the envelope only: use a complete valid `draft` from the project response for the input. The acoustic model validates supported sites, geometry and numeric ranges. Error responses on versioned routes contain `error.code`, `message`, `details` and `requestId`; responses also carry `x-request-id`. Compatibility routes retain their original response shapes and streaming progress.

## PostgreSQL/PostGIS

Docker and PostgreSQL were not available in the implementation environment. The real-database integration test is present but must be run on a disposable PostgreSQL/PostGIS instance before database cutover.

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

## Import existing studies

Always dry-run first. The importer accepts the local project JSON or a JSON report export, validates lifecycle invariants, and reports source/state hashes, snapshot IDs, model versions, receiver counts, costs and archived studies.

```powershell
npm run backend:import -- data/project.json --dry-run
npm run backend:import -- data/project.json --apply
```

The default is dry-run. Apply writes only to an empty configured target and verifies the imported state hash. Source files stay unchanged. Set `DATABASE_URL` to apply to PostgreSQL, otherwise apply uses the isolated JSON development directory. Do not run an import and API writes concurrently. An existing target is rejected; there is no overwrite switch.

For rollback before cutover, stop the new API and continue running the original app against its unchanged source file. After accepting new writes on the new API, export/reconcile those changes first: a stale source snapshot is not a safe rollback. Hosted D1 export/import is not automated by this slice.

## Verification and remaining work

```powershell
npm run backend:typecheck
npm run backend:test
npm test
```

For real-database checks, create a disposable database and set `TEST_DATABASE_URL` before `backend:test`. That test applies migrations, exercises two-connection revision conflicts and immutable snapshots, checks persistence, and removes only its randomly identified project. It never uses `DATABASE_URL` implicitly.

Still pending: multi-project creation; reviewed import APIs; normalized run/receiver tables; server-side preview coalescing/caching; database backup/restore acceptance, load tests and deployment cutover. Project membership and OIDC/session integration are outside the current requested scope. No research-model or indoor/envelope upgrade is included.
