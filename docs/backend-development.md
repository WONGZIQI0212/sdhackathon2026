# Backend development guide

Status: original FastAPI-oriented guidance; the current migration follows the Node-first [implementation plan](backend-implementation-plan.md). See the runnable [backend foundation](backend-foundation.md). The active backend is the existing Node service in `backend/server.cjs` and `backend/lib/`. No FastAPI service is implemented by this scaffold.

## Boundaries

- Endpoints validate typed requests and map errors to HTTP responses.
- Services own site/scenario lifecycles, comparison rules and simulation orchestration.
- Repositories own persistence; database models stay behind that boundary.
- The acoustic engine accepts a snapshot with explicit units and versions and returns results without database or network access.
- Schemas carry provenance, coordinate conventions and model identity across the API.

## Preserve existing behavior

Keep a locked baseline immutable. Previewing an edit must not save an option. Preserve the current limit of three saved options unless product requirements explicitly change. Use revision checks to prevent a stale edit overwriting newer work. Compare compatible sites, receiver sets, time periods and model versions. Save the complete simulation input snapshot with its result.

Detailed visual assets may represent synthetic design geometry. Only explicitly approved acoustic inputs enter the calculation. Do not infer acoustic shielding from a decorative tree or material name.

## Implementation order and acceptance

1. Create packaging, configuration and the FastAPI entry point with a health endpoint. Document installation and verify startup.
2. Implement site and scenario schemas and repository interfaces. Select storage deliberately; a local database is sufficient for an initial prototype. Introduce migrations before schema changes. PostGIS is optional future work.
3. Add baseline, preview and saved-option workflows with validation, immutable snapshots and expected revisions. Exercise stale writes and restart persistence.
4. Port the current acoustic behavior under its existing prototype identity. Verify numerical parity using fixed fixtures before switching clients.
5. Implement a separately versioned research model after its coefficients, frequency weighting and unit conversions have been independently checked.
6. Integrate React screens, preserve interaction parity, then add deployment configuration.

Begin with synchronous simulations if runtime permits. Do not return a fabricated job identifier or progress. If workers are introduced, specify job state, cancellation, retry and result persistence before exposing an asynchronous API.

Each completed slice needs a runnable command, a documented contract, meaningful regression checks and an explicit statement of remaining limitations. Authentication, multi-user authorization, production deployment and calibrated uncertainty are separate requirements, not implied by these directories.
