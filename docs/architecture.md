# Reviewed project structure

Status: approved directory scaffold. React/TypeScript and FastAPI implementation is future work. The repository root is the `quietsense/` folder in the proposed tree; an extra nested `quietsense/` directory is unnecessary.

The current application continues to use `server.cjs`, `lib/`, `dist/`, `datasets/`, the existing root package scripts and existing tests. Keep those files until replacement features have been verified. Reserved directories contain `.gitkeep`; named implementation files below are a plan, not empty modules pretending to work.

```text
repository root/
├── README.md, .env.example, .gitignore
├── frontend/
│   ├── README.md
│   └── src/
│       ├── app/                     App.tsx, routes.tsx
│       ├── components/
│       │   ├── map/                 ElminaMap, NoiseLayer, ScenarioLayers
│       │   ├── controls/            traffic, receiver, intervention controls
│       │   ├── comparison/          comparison and result summary
│       │   └── common/
│       ├── scene/                   detailed 3D buildings, trees, materials, picking
│       ├── services/                API client and scenario service
│       ├── state/                   scenarioStore
│       ├── types/                   site, scenario, simulation contracts
│       └── styles/
├── backend/
│   ├── README.md
│   └── app/
│       ├── core/                    configuration and logging
│       ├── api/endpoints/           sites, scenarios, simulations
│       ├── schemas/                 site, scenario, baseline, simulation, result
│       ├── services/                application workflows
│       ├── repositories/            persistence boundary
│       ├── acoustics/
│       │   ├── models/tnm/          versioned emissions and parameters
│       │   └── [planned modules]    engine, traffic, propagation, barriers,
│       │                            buildings, uncertainty
│       └── db/migrations/
├── data/
│   ├── README.md
│   ├── raw/                        immutable source downloads; ignored by default
│   ├── processed/elmina/           roads, buildings, greenery, receivers
│   ├── samples/                    small redistributable demonstration data
│   ├── reference/{tnm,doe}/        licensed reference metadata and parameters
│   └── schemas/                    versioned dataset contracts
├── docs/
│   ├── architecture.md
│   ├── backend-development.md
│   ├── api.md
│   ├── data-appendix.md
│   ├── model-methodology.md
│   ├── assumptions-limitations.md
│   ├── validation-plan.md
│   └── scaffold-manifest.json
├── scripts/check-scaffold.cjs
└── tests/{backend,frontend}/       reserved future tests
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
