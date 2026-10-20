# Backend development scaffold

Status: reserved directories only. No FastAPI service is implemented here yet.
The working backend remains `../server.cjs` and `../lib/service.mjs`.

Start with `../docs/backend-development.md`, then use the proposed contracts in
`../docs/api.md`. Source emission research and a full TNM implementation are separate
from reproducing the current prototype's behavior. Do not describe this scaffold as
validated acoustic software or as a completed Python backend.

The planned `pyproject.toml`, `Dockerfile` and `app/main.py` are intentionally deferred
until an executable FastAPI vertical slice is built. Database choice and workers
must be explicit decisions, rather than implied by empty modules.
