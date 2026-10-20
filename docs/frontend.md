# Frontend

The working browser application lives in `frontend/public/`: HTML, CSS, JavaScript, the shared acoustic model and bundled map libraries. Run `npm start` from the repository root; the backend serves these files on the same origin as the API.

Frontend model and map tests live in `frontend/tests/`. The acoustic model and Elmina dataset are also imported by the backend.

`frontend/src/` reserves the proposed React/TypeScript structure; that migration is future work. See [architecture](architecture.md) and the [project guide](README.md).
