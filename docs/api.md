# API inventory and proposed contract

Status: design notes. `/api/v1` below is a proposal and is not implemented.

The current Node application exposes health, studies, project and report reads, and actions for opening a study, editing a draft, locking a baseline, previewing, saving/deleting scenarios and resetting. The current `backend/server.cjs` implementation remains authoritative for exact paths and payloads during migration.

## Proposed versioned API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/health` | Service readiness metadata |
| GET | `/api/v1/sites` | Available sites |
| GET | `/api/v1/sites/{site_id}` | Site and dataset metadata |
| POST | `/api/v1/sites/{site_id}/scenarios` | Create a draft |
| GET | `/api/v1/scenarios/{scenario_id}` | Read a scenario and revision |
| PATCH | `/api/v1/scenarios/{scenario_id}` | Edit with expected revision |
| POST | `/api/v1/scenarios/{scenario_id}/baseline` | Lock the baseline once |
| POST | `/api/v1/scenarios/{scenario_id}/preview` | Calculate without saving an option |
| POST | `/api/v1/scenarios/{scenario_id}/options` | Save a comparison option |
| GET | `/api/v1/scenarios/{scenario_id}/options` | List saved options |
| DELETE | `/api/v1/scenarios/{scenario_id}/options/{option_id}` | Remove an option |
| GET | `/api/v1/scenarios/{scenario_id}/report` | Retrieve comparison results |

Finalize JSON schemas and status codes in the first implementation slice. A scenario identifier must be distinct from a saved-option identifier. Reject stale expected revisions as conflicts. Baseline changes require an explicit new lifecycle rather than silently rewriting prior comparisons.

Every result should carry scenario/input revision, model identifier/version, parameter and dataset versions, receiver coordinates and height, time period, units and weighting, assumptions and validation status. Use timezone-aware timestamps and record the local assessment period explicitly. Errors should have a stable code, message, structured details and request identifier.

Initial simulation responses may be synchronous. A job resource is a later contract only if a real job system is implemented. These notes do not define authentication or claim access control exists.
