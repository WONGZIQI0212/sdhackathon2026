# Backend

The working backend is `backend/server.cjs`, with study lifecycle and API logic in `backend/lib/service.mjs`. Start it with `npm start` from the repository root. It serves `frontend/public/` and saves local studies in `data/project.json`.

- `backend/scripts/`: Worker build and geographic-data preparation tools.
- `backend/drizzle/`: hosted D1 schema migrations.
- `backend/dist/`: generated hosted Worker and hosting metadata.
- `backend/tests/`: service, HTTP launcher, dataset and Worker integration tests.

`backend/app/` reserves the proposed FastAPI structure; no FastAPI service is implemented yet. See the [backend development guide](backend-development.md), [API plan](api.md) and [project guide](README.md).

## Node/TypeScript foundation

The initial implementation of the [backend implementation plan](backend-implementation-plan.md) now lives in `backend/src/`. It includes a Fastify API, revision-aware repositories, PostgreSQL/PostGIS migrations, legacy import/reconciliation, generated OpenAPI and compatibility routes for the working frontend. See [setup and verification](backend-foundation.md). Run `npm ci --prefix backend`, then `npm run backend:start` from the repository root. The development API listens on port 8788 and defaults to isolated storage under `runtime/backend/`. PostgreSQL cutover, durable jobs and authenticated shared use remain pending.
