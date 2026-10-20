# Backend

The working backend is `backend/server.cjs`, with study lifecycle and API logic in `backend/lib/service.mjs`. Start it with `npm start` from the repository root. It serves `frontend/public/` and saves local studies in `data/project.json`.

- `backend/scripts/`: Worker build and geographic-data preparation tools.
- `backend/drizzle/`: hosted D1 schema migrations.
- `backend/dist/`: generated hosted Worker and hosting metadata.
- `backend/tests/`: service, HTTP launcher, dataset and Worker integration tests.

`backend/app/` reserves the proposed FastAPI structure; no FastAPI service is implemented yet. See the [backend development guide](backend-development.md), [API plan](api.md) and [project guide](README.md).
