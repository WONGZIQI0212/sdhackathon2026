# Reviewed project structure

Status: approved directory scaffold. React/TypeScript and FastAPI implementation is future work. The repository root is the `quietsense/` folder in the proposed tree; an extra nested `quietsense/` directory is unnecessary.

The current application continues to use `backend/server.cjs`, `backend/lib/`, `frontend/public/`, `datasets/`, the existing root package scripts and existing tests. Browser assets live in `frontend/public/`, server code and tooling in `backend/`, and all Markdown documentation in `docs/`. Reserved directories contain `.gitkeep`; named implementation files below are a plan, not empty modules pretending to work.

```text
.
|-- package.json               Shared commands and runtime requirements
|-- START-QUIETSENSE.cmd        Windows launcher
|-- frontend/
|   |-- public/                Working HTML, CSS, JS, model and map assets
|   |-- tests/                 Model and map tests
|   `-- src/                   Reserved React/TypeScript scaffold
|-- backend/
|   |-- server.cjs             HTTP server and local JSON storage
|   |-- lib/service.mjs        Study lifecycle and API logic
|   |-- scripts/               Worker build and geographic-data tools
|   |-- drizzle/               Hosted D1 migrations
|   |-- dist/                  Generated hosted Worker bundle
|   |-- tests/                 API, launcher, dataset and Worker tests
|   `-- app/                   Reserved FastAPI scaffold
|-- docs/                      All Markdown documentation and study images
|-- data/                      Local study storage and research data folders
|-- datasets/                  Sanitized OSM extract
`-- scripts/check-scaffold.cjs Scaffold verification
```

`scaffold-manifest.json` lists every reserved directory and the proposed filenames. Add `frontend/package.json`, Vite configuration, `backend/pyproject.toml`, Dockerfile and root `docker-compose.yml` when their runnable implementations exist. The scaffold deliberately does not advertise startup commands for an unimplemented stack.

## Review decisions

The supplied tree provides a sound starting separation between presentation, workflow, calculation and data. Four additions make future implementation clearer:

1. `frontend/src/scene/` owns the detailed 3D renderer separately from map and panel components. Decorative geometry must not silently become measured acoustic geometry.
2. `backend/app/repositories/` separates storage operations from scenario rules. API endpoints validate requests; services orchestrate; repositories persist.
3. Explicit baseline and result schemas preserve immutable comparison inputs and model metadata. Results must identify the input revision, model version and parameter/data versions.
4. `data/reference/`, `data/schemas/` and receiver datasets record coefficient provenance, units and coordinate conventions.

The acoustic engine receives a complete immutable input snapshot and returns a deterministic result. It must not fetch HTTP resources, read application database state or mutate scenarios during calculation. Keep different acoustic methods in separate versioned implementations; do not mix their coefficients silently.

## Migration sequence

First implement a runnable FastAPI health/site slice and typed schemas. Next implement scenario persistence, baseline locking and revision conflicts. Port the existing prototype calculation with compatibility fixtures before replacing it. Then migrate the frontend while preserving the detailed view and scenario interactions. Add Docker Compose only when both services run. Introduce background jobs only when measured runtime requires them.

Implementing a reference-based TNM model is a separate model upgrade with independent numerical checks and local validation. A framework migration alone does not improve acoustic accuracy.

Coordinates exchanged as GeoJSON use WGS84 longitude/latitude. Calculations require a documented metric projection and vertical convention. Distinguish ground elevation, receiver height above ground and building height; do not treat a surface model as bare-earth elevation.

## Current migration foundation

The newer [backend implementation plan](backend-implementation-plan.md) selects Node.js/TypeScript/Fastify with PostgreSQL/PostGIS for the first migration. Its initial runnable implementation is in `backend/src/`; see [backend-foundation.md](backend-foundation.md). The existing FastAPI directory reservations describe the earlier proposal and are not an active Python service. The original Node launcher remains available while the isolated development API runs on port 8788.
