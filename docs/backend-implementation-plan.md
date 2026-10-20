# QuietSense backend implementation plan

Prepared: 21 October 2026. Status: initial Node/TypeScript foundation implemented; PostgreSQL/PostGIS cutover and later phases remain pending.

## 1. Objective and assumptions

Upgrade QuietSense from a local demonstration into a reliable backend for a small team studying Elmina Central Park and nearby residential streets. Preserve the working 3D frontend, immutable baselines, up to three saved options, receiver comparisons, and documented assumptions.

Planning assumptions: one backend developer, access to frontend support, and a small pilot rather than a public city-wide service. GIS and acoustic review are separate contributions. Timings below are engineering estimates, not commitments, and exclude waiting for SDP datasets, traffic surveys, supplier reports, and field measurements.

Software readiness and acoustic validity are separate outcomes. A database and production API do not make the current illustrative model a verified planning engine.

## 2. What already exists

| Area | Current implementation | Work needed |
| --- | --- | --- |
| HTTP service | `server.cjs` serves assets and serializes API requests. | Modular routes, structured errors, documented contracts, request logging, and deployment configuration. |
| Study lifecycle | `lib/service.mjs` handles drafts, locked baselines, previews, three saved scenarios, study switching, and JSON exports. | Project identifiers, ownership, transactions, conflict handling, and durable job references. |
| Local storage | Atomic writes of the whole active project and archived studies to `data/project.json`. | Database records, migrations, backups, and safe concurrent updates. Atomic file replacement alone does not coordinate independent server processes. |
| Hosted storage | D1 schema stores a study as a single payload with a revision counter. | Decide the new hosting target; D1 is not a PostgreSQL/PostGIS instance. |
| Calculations | Synchronous JavaScript model in `dist/model.js`; calculations run inside request processing. | Dedicated worker execution, job lifecycle, cancellation, caching, and reproducible model versions. |
| Geographic context | Bundled OSM extract and generated Elmina dataset; fixed dataset identity and validation. | Versioned spatial records and reviewed import workflows rather than editing browser assets. |
| User access | No user accounts or per-project authorization. | Authentication and project-level viewer/editor/admin permissions before shared deployment. |
| Soundproofing | Outdoor estimates and illustrative barrier materials. | Tested assembly data and a separately validated indoor/envelope model. |
| Validation | Automated software tests. | Measured-data imports, matched comparisons, and acoustic validation. |

## 3. Recommended architecture

Use a modular application with one API service and one calculation worker. Keep the current JavaScript engine initially; do not rewrite the frontend or acoustic formulas during the database migration.

```text
Existing MapLibre frontend
          |
    /api/v1 over HTTPS
          |
Node.js + TypeScript API (Fastify)
   |             |                 |
   |         Job submission     Import/export files
   |             |                 |
PostgreSQL + PostGIS          Private file storage
   |
Durable simulation jobs
   |
Dedicated Node.js calculation worker
   |
Versioned existing acoustic engine
   |
Results stored by run and receiver
```

| Component | Proposed choice | Reason |
| --- | --- | --- |
| API | Node.js, TypeScript, Fastify | Retains the current runtime and supports schema-based route validation and serialization. |
| Database | PostgreSQL + PostGIS | Relational project/scenario records plus spatial storage, indexes, and queries. |
| Database access | Parameterized PostgreSQL queries and checked-in SQL migrations | Keeps spatial SQL explicit; no assumption that an ORM supports every geometry operation. |
| Simulation | Existing JavaScript engine in a dedicated worker process | Preserves current behavior while removing CPU work from API request handling. |
| Initial job persistence | PostgreSQL jobs table | Avoids introducing Redis solely for the first pilot. Implement the lease/retry guarantees below. |
| File storage | Local directory in development; private object storage in deployment | Keep raw imports and generated reports outside database payloads. |
| Development environment | Docker Compose for API, worker, and PostgreSQL/PostGIS | Reproducible local services; confirm Docker/WSL2 availability on the Windows development machine first. |
| Authentication | An established OIDC identity provider and server-validated sessions | Avoid implementing password storage and account recovery as part of the acoustic prototype. Select the provider before shared deployment. |

Fastify documents its [schema validation](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/), and PostGIS documents [spatial storage and indexes](https://postgis.net/docs/index.html). Node provides [worker threads for CPU-intensive JavaScript](https://nodejs.org/api/worker_threads.html); a separate worker process is the initial deployment boundary in this plan.

### Relationship to requirement.md

The requirements propose FastAPI and Python. The Node recommendation is an intentional staged departure to reuse the working JavaScript model and reduce migration risk. The target capabilities and data contracts remain the same.

If a Python API is a firm project requirement, use FastAPI with the same database and API contracts, retaining the JavaScript engine behind a worker interface until a Python engine passes parity tests. Do not maintain two independently changing acoustic implementations. FastAPI's [background task guidance](https://fastapi.tiangolo.com/tutorial/background-tasks/) distinguishes lightweight background actions from heavy computation that benefits from separate worker tooling.

## 4. Database design

Use UUID identifiers, foreign keys, created/updated timestamps, and explicit ownership relationships. Use JSONB for documented flexible inputs and snapshots, not as a replacement for every relational or spatial table.

| Table/group | Main contents |
| --- | --- |
| `users`, `projects`, `project_members` | Identity subject, project owner, member role, project settings. |
| `studies` | Project, name, current dataset version, current draft revision, active baseline reference. |
| `dataset_versions` | Source, source date, import time, licence, checksum, coordinate system, quality and assumption notes. |
| `spatial_features` | Versioned roads, building footprints, green/water features, source IDs, geometry, height/floor provenance. |
| `draft_versions` | Study revision, traffic/weather assumptions, intervention placements, enabled flags, optional envelope choices, author. |
| `snapshots` | Immutable baseline or saved-option input snapshot, dataset/model version, input hash, baseline reference, saved option slot. |
| `simulation_jobs`, `simulation_runs` | Job state, immutable input reference, retries, lease, timestamps, engine version, result manifest, error details. |
| `receivers` | Dataset/version-specific grid or building-floor-façade identity and position. |
| `receiver_results` | Run, receiver, outdoor/indoor classification, six band values and their units, overall dBA, applicable model metadata. |
| `traffic_observations`, `weather_observations` | Source segment/station, time period, units, collection method, observed versus assumed status. |
| `field_measurements` | Location, receiver height, time interval, LAeq and available bands, device and calibration records. |
| `material_assemblies`, `assembly_band_data` | Later phase: tested complete assemblies, band-specific performance, test conditions, references and costs. |
| `imports`, `report_exports`, `audit_events` | Files and checksums, processing status, errors, provenance, export versions, important user actions. |

### Required invariants

- A baseline is immutable. Changing the reference dataset or starting a new baseline creates a new study version; it never overwrites a completed baseline.
- Every saved option references the same study version, receiver definition, and baseline as its comparison.
- Enforce the three-option rule transactionally: lock the study row during allocation and use unique option slots 1–3. A frontend counter alone is insufficient.
- Saving a draft requires its expected revision. Return a conflict rather than silently overwriting another editor's work.
- Store a canonical input snapshot and hash with each run. Include geometry/dataset version, receiver definitions, model version, and all assumptions in the hash.
- A source ID such as OSM way ID is not a globally unique internal identifier without its provider and dataset version.
- A disabled element remains in the draft for undo/editing, but does not contribute noise, attenuation, or active scenario cost.
- A deleted draft element does not disappear from historical baseline/option snapshots. Keep undo behavior explicit: the current UI supports session-only undo; durable undo is a separate feature.
- Store geographic context in a declared CRS. Use an appropriate documented metric CRS for calculation and measurement distances. Do not treat longitude/latitude degrees as metres; review the existing local coordinate conversion during import migration.
- Record provenance per important attribute: footprint, floors, height, traffic, weather, material performance, and cost can have different sources and confidence levels.

The current Elmina configuration has 660 grid and 6,352 floor/façade receivers: 7,012 receiver records and 42,072 individual band values per complete run. Avoid returning every historical run and archived study in every API response.

## 5. API design

Introduce `/api/v1`. Retain compatibility adapters for the existing `/api/*` routes while migrating the frontend; remove adapters only after end-to-end acceptance.

| API area | Proposed routes/behavior |
| --- | --- |
| Projects | `GET/POST /projects`; `GET/PATCH /projects/{projectId}`; explicit archive/restore. |
| Studies | `GET/POST /projects/{projectId}/studies`; `GET /studies/{studyId}`. |
| Spatial context | `GET /studies/{studyId}/features?bbox=...&datasetVersion=...`; paginated or tiled geometry as volume grows. |
| Drafts | `GET/PATCH /studies/{studyId}/draft`; include expected revision and validated element operations. |
| Baseline | `POST /studies/{studyId}/baseline-jobs`; return `202` with job/run ID. |
| Preview | `POST /studies/{studyId}/preview-jobs`; bind the request to a draft revision and canonical snapshot. |
| Saved options | `POST /studies/{studyId}/options`; save a completed run that exactly matches the requested snapshot and baseline. |
| Jobs | `GET /jobs/{jobId}`; `POST /jobs/{jobId}/cancel`. Poll initially; add server-sent events only if useful. |
| Results | `GET /runs/{runId}/receivers/{receiverId}`; filtered grid/building/band queries instead of whole-project payloads. |
| Comparisons | `GET /studies/{studyId}/comparisons?receiverId=...&metric=...`; reject mismatched baselines or datasets. |
| Imports | `POST /studies/{studyId}/imports`; return validation reports, preview, and explicit import commit. |
| Measurements | Import/list matched field records and query model-versus-measurement comparisons. |
| Reports | `POST /studies/{studyId}/report-jobs`; download a completed export after permission checks. |
| Materials, later | List versioned assemblies; assign envelope inputs to building façades and scenario snapshots. |

All write routes need input validation and ownership checks. Return structured error codes, request IDs, and consistent statuses: invalid input, authentication required, forbidden project access, missing resource, revision conflict, oversized upload, and unavailable worker.

Generate API documentation from maintained schemas. Never accept executable validation schemas from uploaded files.

## 6. Simulation jobs and live previews

1. Validate permissions, geometry references, input units, study version, and requested revision.
2. Store the immutable run input and a queued job in one transaction; return immediately.
3. A dedicated worker claims a job using a short database transaction, then releases the transaction before computing.
4. Record a lease, heartbeat, attempt count, timeout, and cancellation state. A crashed worker's expired lease allows controlled retry.
5. Execute the existing versioned engine. Cancellation must also stop or terminate computation, not merely hide its result in the browser.
6. Write results to a staging run, validate completeness and finite values, and publish success atomically. Partial runs are never available as completed results.
7. Use idempotent completion and lease ownership checks so a retried/stale worker cannot publish a duplicate or overwrite a newer result.
8. The frontend applies a preview only if its study, baseline, and draft revision still match. Receiver selection can then query already calculated results immediately.

PostgreSQL documents [`SKIP LOCKED` for queue-like consumers](https://www.postgresql.org/docs/16/sql-select.html). It is one building block; crash recovery, leases, retries, and idempotency remain application responsibilities.

Coalesce rapid slider/drag edits, replace obsolete queued previews, and limit concurrent jobs per project/user. Cancel or ignore obsolete running previews. Cache only identical canonical input/model/dataset/receiver hashes. Establish measured latency targets before adding worker capacity or another queue service.

## 7. Real Elmina data pipeline

### First supported imports

- GeoJSON roads, building footprints, parks/water, and a declared study boundary.
- CSV traffic counts with segment mapping, observation dates, duration, vehicle mix, speed, and units.
- CSV field readings with coordinates, receiver height, measurement interval, device/calibration information, and whichever metrics were actually collected.
- Versioned weather inputs or manual documented assumptions.

For each import: retain the original file; calculate a checksum; inspect file and feature limits; validate CRS, geometry, IDs and units; report errors with row/feature references; show proposed changes; then commit an immutable dataset version. Reject or quarantine invalid features rather than silently accepting them.

Ask SDP for available GIS/CAD/BIM geometry, building heights/floors, road layouts, and relevant survey references. Confirm usable formats, CRS, permission to use, and redistribution restrictions. Start with reviewed GeoJSON exports; native CAD/BIM ingestion is a separate later integration.

Preserve OSM attribution and dataset licensing. Distinguish mapped, measured, user-entered, estimated, and assumed values throughout the API, map, calculations, and reports. A daily traffic total must not be imported as vehicles/hour. A single overall dBA observation does not provide six octave-band measurements.

## 8. Building materials and construction decisions: separate phase

The current barrier material selector does not model building soundproofing. Treat this as a distinct product and acoustic-model extension after the core backend is reliable.

Required inputs include complete wall/window/glazing assemblies, band-specific tested performance, test references and conditions, façade areas, window/opening fractions, window state, room geometry/absorption assumptions, installation/leakage assumptions, and dated costs. Do not invent performance from material names or use a single STC/Rw number as a subtraction from overall outdoor dBA.

Have an acoustic specialist review the outdoor-to-indoor method, transmission through mixed façade components, room effects, and limitations. Label results unavailable when required data is missing. Keep building shielding/reflections and indoor transmission distinct: improving glazing does not automatically reduce the outdoor façade level.

Deliver a versioned assembly library, building/façade assignments, indoor receiver results clearly separated from outdoor results, and option comparisons with noise change, cost, and disclosed assumptions. Validate with suitable measured or independently reviewed cases before using it for construction recommendations.

## 9. Security, operations, and testing

- Authenticate shared deployments; authorize every project, dataset, job, result, and download. Test direct object-ID access across users. Optional PostgreSQL row security is additional defense, not a replacement for API checks; its [policies and role behavior](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) need explicit testing.
- Use parameterized queries, server-owned validation schemas, upload limits, timeouts, resource quotas, and private file access. Handle CSRF appropriately if authentication uses cookies.
- Keep secrets outside the repository. Separate development, staging, and production configuration and databases.
- Add structured logs, request/job IDs, queue depth and calculation timings, error monitoring, readiness/liveness checks, and audit records without logging credentials or private measurement files.
- Test migrations and a real backup restore. Define recovery objectives and retention with the project team before deployment.
- Retain current acoustic fixtures and introduce database integration, authorization, concurrency, job recovery/cancellation, import validation, and frontend compatibility tests.
- Specifically test concurrent baseline requests and attempts to save a fourth option, stale slider previews, two editors moving/deleting the same object, duplicate submissions, and recovery after worker/database restarts.
- Validate measured versus modeled values only for matched positions, heights, intervals, metrics, and units. Report bias/MAE/RMSE with sample coverage and measurement limitations; do not turn the existing illustrative ±3 dB display into a statistical confidence interval.

## 10. Phased implementation and completion gates

| Phase | Tasks and deliverables | Completion gate | Effort estimate |
| --- | --- | --- | --- |
| 0. Contracts and migration safety | Inventory current APIs and input/result schemas; retain representative JSON fixtures; choose runtime path; define project roles and data rules. Back up current JSON and any D1 data. | Existing studies export successfully; migration, rollback, and comparison fixtures are documented. | 1–2 developer days |
| 1. Database foundation | Create backend structure, PostgreSQL/PostGIS development services, migrations, project/study/version tables, repository layer, and initial Elmina import. Import JSON studies and their archived areas, preserving baseline/option IDs and results. | Row counts, costs, receiver IDs, bands and snapshots match the originals; dry-run import is repeatable; original files remain intact. | 4–6 days |
| 2. API and access | Implement versioned project/draft/scenario APIs, validation, project membership, authentication integration, revision conflicts, transactional baseline/three-option rules, compatibility adapters. | Two editors cannot silently overwrite changes; another user cannot read or edit a project without membership. | 4–6 days |
| 3. Simulation worker | Durable jobs, snapshot hashing, worker execution, leases/retries, cancellation, atomic results, live-preview coalescing, selective receiver reads. | The API remains responsive during calculations; jobs recover after restart; stale previews never replace current results. | 5–7 days |
| 4. Data and reports | Reviewed GeoJSON/traffic/measurement imports, source tracking, comparison endpoints, scoped JSON export and a concise report format. | A real input record can be traced from import through a specific model run to exported results; malformed imports do not corrupt a study. | 3–5 days |
| 5. Pilot deployment | Compose setup, environment configuration, chosen API/worker/database host, TLS, monitoring, backup/restore test, end-to-end and load checks, Windows/local startup documentation. | A pilot user can log in, open Elmina, edit/move/delete an intervention, calculate, compare three options, and export; restart and restore checks pass. | 4–6 days |
| 6. Envelope/material extension | Obtain reviewed assembly data, specify and implement the indoor model, add façade/room inputs, extend comparison/report UI, validate reference cases. | Indoor and outdoor outputs are distinct and traceable; missing inputs block unsupported predictions. | Additional 8–15 days after required data/method are available |

Phases 0–5 total approximately **21–32 focused developer days**. Allow roughly **5–8 calendar weeks** for a small-team pilot with reviews, integration, and contingency; the estimate can increase with authentication/provider constraints or data quality. Field surveys and acoustic validation do not have a reliable schedule until access and methods are agreed. Phase 6 is additional work.

## 11. Migration and rollback sequence

1. Copy existing local JSON and export hosted D1 data if that deployment is in use. Do not delete or mutate the originals.
2. Import into a staging database and produce a mapping manifest from legacy IDs to database records, including archived studies.
3. Preserve historic run values and their model version; do not recalculate old baselines silently with a new engine.
4. Compare inputs, receiver counts/identities, band values, overall levels, costs, baseline references, and all saved options.
5. Run frontend contract tests against compatibility routes. Add database mode behind configuration while retaining the original local mode during development.
6. At cutover, pause writes, take a final backup, import the final snapshot, verify it, and switch the API URL/storage mode. Avoid unsynchronized dual writes.
7. Define rollback before allowing new production writes: either return immediately to the preserved snapshot before new writes occur, or reconcile/export the new database changes first. A stale JSON file alone is not a valid rollback after new edits.

## 12. Immediate implementation backlog

- [x] Use the Node-first path for this migration; reuse the existing acoustic engine unchanged.
- [ ] Create `backend/` with API, database, jobs, imports, reports, and access modules; extract a versioned engine package from `dist/model.js` without changing outputs.
- [ ] Add PostgreSQL/PostGIS development configuration and initial SQL migrations.
- [ ] Define project/study identifiers, revision checks, snapshot schemas, and option-slot constraints.
- [ ] Write the legacy JSON importer with dry-run, provenance, archived-study support, and a reconciliation report.
- [ ] Implement database-backed project/draft/baseline/option operations with compatibility routes.
- [ ] Add the durable job worker and revision-aware live-preview flow.
- [ ] Add authentication/authorization and tests before any shared or public deployment.
- [ ] Add reviewed real-data imports and scoped reporting.
- [ ] Complete backup restore, worker recovery, and pilot acceptance checks.

The first implementation milestone should be **the existing Elmina workflow running against PostgreSQL/PostGIS with unchanged historical results**. Add the job worker next; building-envelope predictions follow after the core system and supporting acoustic data are ready.

## Implementation progress

The first runnable foundation is documented in [backend-foundation.md](backend-foundation.md). `backend/src/` implements Fastify, versioned health/site/project/draft contracts, generated OpenAPI, structured errors, revision checks, JSON/PostgreSQL repository adapters, transactional SQL migrations, Elmina spatial seeding and a dry-run-first legacy importer. Original `/api/*` workflows are served through a compatibility adapter. The local development API uses port 8788 and isolated JSON storage unless `DATABASE_URL` is set.

The original app and its historical results remain intact. PostgreSQL/PostGIS and Docker were unavailable on the development machine, so the real-database integration test is explicitly skipped unless `TEST_DATABASE_URL` is supplied. The database-backed Elmina completion gate has not yet been claimed. Worker jobs, authentication/project membership, reviewed import APIs, production operations and cutover remain subsequent work.
