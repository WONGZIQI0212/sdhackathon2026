# Frontend durable calculations and reviewed imports

## Receiver visibility and arbitrary positions

Ordinary receiver dots are hidden by default. The selected receiver retains a
compact solid-blue location pin with a circular opening and an oval base below its `Receiver` label. The Receivers button optionally
shows the original small, subdued grid dots; the selected marker remains visible
whether the ordinary grid is hidden or shown.

In Receivers selection mode, click a visible dot to select it or click anywhere
else inside the study rectangle to place a custom receiver. Editing interventions
requires Roads / interventions selection mode. Coordinates can also be entered
under Receiver settings. Positions are rounded to 0.01 m and always modeled at
1.5 m above the ground plane, including clicks on building footprints; these are
not roof/floor or surveyed terrain-height receivers.

Custom IDs encode coordinates as `p_<x>_<y>`. A custom reading evaluates the exact
selected point using each immutable snapshot's own inputs, never a newer draft
or interpolated heatmap color. The backend single-receiver, comparison, report
and field-reading comparison endpoints use the same calculation helper. Derived
readings include coordinates, height, model version and `derived: true`; saved
snapshots and the regular heatmap grid are unchanged. Selecting another receiver
does not save a new option or change the baseline. Only the current selection is
shown in the selector; it can be recreated from its report coordinates.

Custom-point evaluation requires the saved result model version to match the
running engine, since older formulas cannot be reproduced by today's code.
Old regular grid readings remain readable. For custom points on old snapshots,
the UI shows no reading and the API returns a model mismatch instead of silently
recomputing history with a different model.

Heatmap previews update automatically after traffic changes, map edits, and
applied element-property changes. The manual Recalculate preview button and
automatic-update checkbox have been removed. Updates are debounced by 700 ms;
stale work is cancelled or ignored. Cancel calculation stops the current task;
the next input edit schedules a new preview. Baseline locking and option saving
remain explicit actions and are never performed by automatic previews.

Implemented 21 October 2026. Weather UI/work is intentionally excluded from this iteration; existing backend weather contracts are retained for compatibility. No application login/authentication is added.

## Start and use

1. Start Docker Desktop, then run `START-QUIETSENSE-POSTGRES.cmd`.
2. Open `http://127.0.0.1:8788` and refresh existing tabs to load the updated scripts.
3. Calculate a preview, lock the baseline, edit interventions and save up to three options as before.
4. The traffic section now shows a task ID, actual status/progress and attempts. **Cancel calculation** stops queued/running work. Clicking cancel pauses automatic previews; re-enable the automatic-update checkbox when ready.
5. At the bottom of the page expand **Data imports & field comparisons** to upload/review traffic counts, field readings or GeoJSON. There is no weather option.

## Calculation behavior

The page discovers backend capabilities through `/api/v1/health`. The Fastify backend advertises its configured project ID, durable jobs and whether PostgreSQL-backed imports are available. The legacy port-8787 and Cloudflare deployments fall back to their existing compatibility contracts when the versioned capability is absent. A readiness/storage error does not silently fall back to a different API.

The browser client in `frontend/public/backend-client.js`:

- Serializes revision-protected draft writes and skips unchanged drafts, avoiding unnecessary revisions during polling/export.
- Submits immutable calculations to `/projects/{projectId}/jobs`, polls `/jobs/{jobId}` and explicitly commits successful baselines/options.
- Loads only the active completed map snapshot from `/runs/{runId}/snapshot`, rather than downloading all archived studies for every preview.
- Cancels superseded previews after edits and checks generation, input and baseline before displaying a result. The existing debounce coalesces rapid edits in the browser.
- Keeps request identity in browser local storage. After a reload it can poll an unfinished task or load a completed matching result. Lost submission responses are retried using the original idempotency key, rather than creating duplicate calculations.
- Recovers results as **Recovered calculation (not saved)**; it never auto-commits a baseline/option after reload. Results from a different revision/baseline are ignored.
- Preserves a conflict until the user reloads; it does not automatically overwrite another editor's changes.

Cancellation requests still go to the backend even when cancellation occurs while task submission is in flight. If the server cannot confirm cancellation, the result is not applied and the task ID remains recoverable. The status panel allows retrying cancellation.

This iteration does not add shared-server result caching or a separate worker deployment. Completed result payloads still include the current engine's receiver arrays for map compatibility.

## Import a traffic file

1. Choose **Traffic counts (CSV)**.
2. Download the blank CSV template and **road IDs**. Use the actual `segment_id` for each road; its display name is insufficient.
3. Fill the file with real or explicitly labelled assumed inputs, including units and timezone-qualified intervals. See [the import format](backend.md#reviewed-data-imports).
4. Select the file and enter source/provider, source date, licence/use permission, collection method and measured/manual/estimated/assumed status.
5. Click **Upload & review**. Errors, warnings, source checksum and the first 20 proposed records appear. Nothing is applied at this step.
6. After checking the report, click **Confirm import**. It is disabled for rejected files, stale study revisions or changed form content. The backend independently enforces these rules transactionally.

Committed traffic records update only their referenced roads and reset the global traffic multiplier to 100%. The page reloads the committed draft and schedules a fresh preview. Saved baseline/options remain unchanged. It never treats a daily total as vehicles/hour.

## Field readings and reports

Choose **Field readings (CSV)** for device/calibration-linked readings. Measurement source status is fixed to measured, but this declaration is not independent certification. Use grid receiver IDs, coordinates in local metres, heights and explicit observation intervals.

**Compare field readings** compares the currently displayed durable run. It shows matched/excluded counts, bias/MAE/RMSE when available and an exclusion reason for every unmatched record. Legacy snapshots without a durable task record require a new preview. LAeq is retained but excluded from comparisons with the current overall_dBA model; it is not converted automatically.

**Export receiver report** downloads the active study's locked baseline/options for the selected grid point, including source references and overrides. The existing top-level full-study export is retained for legacy migration/backup compatibility.

## GeoJSON and history

GeoJSON reviews use WGS84 positions and PostGIS topology checks. Committing creates a separate immutable spatial dataset; it does not replace the fixed Elmina calculation map or historical geometry. The downloaded GeoJSON template is intentionally empty and must be filled with actual features before upload.

**Import history** shows recent traffic, measurement and GeoJSON reviews. Reopening a review does not apply it. Backend weather records are omitted from this UI. PostgreSQL is required for imports; the isolated JSON backend still supports durable calculations, but hides the import panel.

## Verification

Automated checks cover legacy/modern page initialization, review errors and explicit confirmation, form invalidation, escaped source content, serialized revisions, conflict preservation, stale previews, cancellation during submission, lost-response idempotency recovery and reload recovery without auto-saving. A browser-client integration test uses the actual Fastify API and calculation processes for preview, baseline, option, cancellation and interrupted work. Existing model/map/legacy deployment tests remain in place, alongside real PostgreSQL/PostGIS import tests.

Run `npm run backend:typecheck`, `npm run backend:test` with disposable `TEST_DATABASE_URL`, and `npm test`. No automated test imports fabricated measurements into the user's live project.


### Readable reports

Export report downloads a self-contained HTML document with the selected receiver, baseline and option comparisons, octave-band results, scenario assumptions, barrier materials and provenance. Open it in a browser and use Print / Save as PDF. The receiver report in Data imports uses the same readable layout. Export data (JSON) retains the full study backup; the study reset dialog also uses this backup action. Uncalculated drafts are flagged, and reductions are withheld across different model versions, baseline references or receiver coordinates. Barrier prices remain quote-required.
