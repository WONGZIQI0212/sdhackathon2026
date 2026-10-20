# QuietSense

QuietSense is an early-stage noise-planning prototype for Malaysian townships. It helps planners, developers, and residents explore estimated noise across neighborhoods, building floors, and façades, and compare mitigation options before design decisions are finalized.

This README is based on [requirement.md](requirement.md). It distinguishes the intended solution from the current hackathon implementation.

## Selected real study area

The selected area is **City of Elmina by Sime Darby Property**, with the first study focused on **Elmina Central Park and nearby residential streets**. A bundled OpenStreetMap extract supplies 785 building footprints, 379 road sections, and 19 green/water areas in a 2,221 × 1,668 m study window. This project window is not an official park or township boundary.

New installations open the Elmina study by default. For an existing saved study, choose **Elmina Central Park** in **Study area** and click **Open selected study**. Switching preserves the previous study, including its draft, baseline, and options; select it again to return. Click **Calculate & lock baseline** to populate a new study's results. **New study** is a separate, explicitly confirmed action that clears the selected study's active results.

Map geometry is community mapped; traffic, road widths, and missing floor counts remain explicitly labeled assumptions. Noise results use synthetic source spectra and are not field validated. See the [study brief](docs/elmina-study.md) and [dataset documentation](datasets/README.md) for provenance, defaults, limitations, and data-refresh commands.

## Interactive geographic 3D map

The Elmina view uses locally bundled MapLibre GL JS to render geographic OSM roads, building footprints, and park/water polygons. Buildings are extruded using valid OSM `height` tags where present, otherwise the model's floor count × 3 m. Most floor counts remain assumptions. This is mapped context rather than surveyed terrain, a photorealistic model, or SDP GIS/CAD/BIM geometry.

- **Pan:** drag the map. **Orbit/tilt:** right-drag or Control-drag. **Zoom:** scroll, pinch, double-click, or use +/−; the camera supports zoom level 22.
- **Choose a receiver:** leave Select set to Receivers and click a building. The camera zooms to that building. Clicking open space selects the nearest model grid receiver.
- **Inspect closely:** use ◎ to focus the current receiver and ⛶ to expand/restore the map. Floor and façade controls are available in the map's receiver card.
- **Edit a mapped road/intervention:** change Select to Roads / interventions, then click the feature or choose its row in Town elements.
- **Place interventions:** choose bamboo, a tree belt/cluster, a barrier, a tree, or a playground, click Place, then click inside the study window. Placement and effects remain illustrative.
- **Move placed elements:** select an intervention on the map or its row in Town elements. Drag its **↔ Drag to move** handle, or click **Move on map** and then click a new location. Press Escape to cancel click-to-move. Imported OSM road locations remain fixed.
- **Delete elements:** select an element and click **Delete element** on the map, or use its × button in Town elements. **Undo** restores the last move or deletion during the current session. Switch to Scenario view to edit; the locked baseline remains unchanged.
- **Toggle options:** use the checkbox next to a town element. Disabled elements contribute neither noise/attenuation nor scenario cost.
- **Live estimates:** after locking a baseline, traffic, wind, placement, and intervention edits trigger a debounced backend preview. Receiver and frequency selections use the calculated receiver results. Save an option explicitly to keep the preview as a scenario.

The browser needs WebGL/hardware acceleration. The optional street basemap requests standard OpenStreetMap tiles over the internet; the Street map button hides it. Bundled roads, footprints, land-use context, and 3D objects remain available when street tiles are unavailable. Respect the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/); tiles are not downloaded or bundled for offline use. MapLibre licensing is included in `dist/vendor/MAPLIBRE-LICENSE.txt`.

## Problem and purpose

Road traffic and other urban noise sources can affect residential comfort. Exposure varies with distance from roads, floor height, façade direction, barriers, and window conditions. QuietSense adds acoustic comparison to early planning, helping users explore interventions with visible assumptions and uncertainty.

The system supports decisions; it does not replace certified acoustic assessments or professional advice.

## Stakeholders

| Stakeholder | Need |
| --- | --- |
| Property developers | Compare layouts and mitigation options before construction decisions are locked in. |
| Urban planners and local authorities | Identify potentially exposed areas and façades and compare scenarios. |
| Residents and homebuyers | Understand estimates by building, floor, façade, and stated comfort preferences. |
| Acoustic and environmental consultants | Review assumptions and identify where detailed assessment is needed. |
| Project team and administrators | Manage project data, model settings, reference sources, and eventual user access. |

## Requirements and current scope

The hackathon minimum is one neighborhood, road-based noise sources, a baseline map, barrier and planting scenarios, floor/façade comparison for one building, and comparison of up to three options.

| Requirement | Current prototype | Planned extension |
| --- | --- | --- |
| Study-area selection | Bundled Elmina real-map study and a synthetic demonstration. | Arbitrary geographic uploads and additional neighborhoods. |
| Town and building model | Interactive 3D perspective view with imported Elmina footprints, curved roads, green/water areas, planting, and receivers. | Verified building heights and richer spatial imports. |
| Traffic inputs | Editable volume, speed, heavy-vehicle share, and global conditions. | Measured traffic datasets and richer source inputs. |
| Receiver selection | Outdoor grid and building floor/façade receivers. | Indoor receivers and window-condition modeling. |
| Baseline estimate | Locked baseline with octave-band and overall A-weighted results. | More detailed, calibrated acoustic calculations. |
| Intervention scenarios | Roads, barriers, trees, planting belts, bamboo belts, and playground activity. | Window upgrades and additional source/intervention types. |
| Scenario comparison | Baseline and up to three saved options, receiver-level changes, and indicative costs. | Affected-home summaries and broader planning metrics. |
| Sensory preference profile | Outside the current MVP scope. | Explainable comfort rankings based on stated preferences. |
| Uncertainty and assumptions | Model notes, limitations, and an illustrative sensitivity range. | Supported best, central, and worst estimates. |
| Validation view | Automated tests; no field-reading validation workflow. | Comparison with readings, including device and measurement limitations. |
| Report export | JSON export of study inputs, scenarios, receiver results, costs, and limitations. | Concise formatted reports. |

Future preference scores must explain their factors and must not be presented as diagnoses or health assessments.

## Getting started

### Prerequisites

- Node.js 20 or newer.
- A modern web browser.

The local application uses Node.js built-ins and requires no npm packages or API keys.

### Windows

1. Extract or open the complete project folder.
2. Double-click `START-QUIETSENSE.cmd`.
3. Keep the terminal open while using the application.

The launcher starts the backend and opens the browser.

### Windows Command Prompt

Open Command Prompt (`cmd`) and enter:

```cmd
cd /d C:\sdhackathon2
node server.cjs
```

Keep Command Prompt open. Open the address printed after **QuietSense ready**, normally **http://127.0.0.1:8787** (equivalently **http://localhost:8787**). If that port is occupied, the server tries another port, such as `8788`; use the exact address it prints rather than assuming a fixed port. Press **Ctrl+C** to stop the server.

To start the server and automatically open the browser instead:

```cmd
cd /d C:\sdhackathon2
node server.cjs --open
```

If your project is stored elsewhere, replace `C:\sdhackathon2` with its actual folder path. If `node` is not recognized, install Node.js 20 or newer and reopen Command Prompt.

### Terminal

From the project directory, run:

```sh
npm start
```

Alternatively, run `node server.cjs`.

Open **http://127.0.0.1:8787**. If that port is occupied, use the next available address printed in the terminal. Stop the server with `Ctrl+C`.

Calculations and persistence require the backend; opening `dist/index.html` directly does not provide a working study session.

### Troubleshooting localhost

- **Connection refused / site cannot be reached:** start the server and keep its terminal open, then use the address it prints.
- **Port occupied:** use the next available address printed by the launcher. Close unused QuietSense server windows when finished.
- **Old controls after an update:** refresh with **Ctrl+F5**. After backend changes, stop the server with Ctrl+C and start it again.
- **Blank noise results:** check for **Backend connected**, select the Elmina study, and click **Calculate & lock baseline**.
- **3D map unavailable:** use a browser with WebGL and hardware acceleration. Street tiles require internet access; imported geometry remains available without them.

## Barrier material comparison

1. Choose **Barrier**, click **Place barrier**, and click inside the map.
2. Select the barrier on the map or in **Town elements**.
3. Under **Edit barrier → Material**, choose **concrete**, **timber**, or **absorptive**.
4. Set its height and dimensions, then click **Apply element changes**.
5. After locking a baseline, review the automatic preview or click **Recalculate preview**. Save options with different materials and use **Compare all** to compare the same receiver and metric.

These materials use illustrative attenuation factors, not tested product ratings. Building wall, window, glazing, and indoor sound-insulation comparisons are not implemented. The façade receiver reading is an outdoor estimate.

## User workflow

1. **Open the Elmina study or synthetic demonstration.** Review geometry, data sources, assumptions, and receiver locations.
2. **Set assumptions.** Adjust traffic volume, vehicle mix, speed, time period, and simplified wind conditions.
3. **Choose a receiver.** Select a grid location or a building, floor, and façade.
4. **Calculate and lock the baseline.** Preserve reference conditions for scenario comparison.
5. **Add interventions.** Place barriers or planting belts, or adjust road inputs. Apply element changes.
6. **Recalculate a preview.** Inspect estimated changes at the selected receiver and frequency band.
7. **Save and compare options.** Save up to three scenarios against the same baseline and review noise and cost differences.
8. **Export the study.** Download the JSON report with inputs, results, assumptions, and limitations.

A preview is separate from a saved option. Automatic previews are enabled by default after a baseline is locked; turn them off to use Recalculate preview manually. While a calculation is pending, the displayed results remain tied to the last snapshot. Export results before starting a new study, which clears the current study.

The broader requirements also include indoor/window assumptions, comfort preference rankings, and comparison with field readings. These remain planned extensions.

## Architecture and technology

### Current implementation

```text
Browser frontend (HTML, CSS, JavaScript)
                 |
            HTTP / JSON
                 |
          Node.js local server
                 |
      Shared study service and model
                 |
       Local JSON study persistence
```

The server serves the frontend and API from the same origin. It saves the baseline, draft, and scenarios to `data/project.json`, preserving the study across restarts. A hosted Worker build and D1 schema are also included; generating the bundle does not publish the application.

### Architecture proposed in the requirements

```text
Web frontend: map, building/floor view, scenarios
                         |
                    HTTPS / JSON
                         |
                  FastAPI application
                   /             \
          Simulation worker    PostgreSQL / PostGIS
                   |
          GeoJSON, raster results, reports
```

| Layer | Suggested technology | Role |
| --- | --- | --- |
| Frontend | React + TypeScript | Project, receiver, and scenario controls. |
| 2D map | MapLibre GL JS or Leaflet | Roads, buildings, heatmaps, and intervention placement. |
| Optional 3D view | Three.js | Floor and façade visualization. |
| API | Python + FastAPI | Projects, inputs, simulations, comparisons, and reports. |
| Prototype calculation | Python + NumPy/SciPy | Simplified band-based estimates. |
| Spatial database | PostgreSQL + PostGIS | Geometry, project inputs, and scenario results. |
| Map data | OpenStreetMap / GeoJSON | Neighborhood context with required attribution. |
| Optional modeling engine | NoiseModelling | More detailed modeling through a separate Java worker. |
| Visualization | Deck.gl, MapLibre layers, or Plotly | Noise surfaces and comparison charts. |
| Deployment | Docker Compose | Consistent frontend, API, database, and worker environment. |

These are proposed technologies, not installation requirements for the current Node.js prototype. The requirements allow a smaller initial implementation with prepared data and local GeoJSON, adding PostGIS and a separate worker as needed.

## Project structure

```text
.
|-- requirement.md             Requirements and intended architecture
|-- README.md                  Project overview and usage
|-- package.json               Runtime requirements and commands
|-- START-QUIETSENSE.cmd        Windows launcher
|-- server.cjs                 Local HTTP server and JSON storage
|-- lib/service.mjs            Study lifecycle and API logic
|-- dist/                      Browser assets and generated hosted bundle
|   |-- model.js               Simplified acoustic model
|   |-- elmina.js              Bundled geographic study and provenance
|   |-- app.js                 Application interaction
|   |-- city.js                Town visualization
|   |-- map-geometry.js        Geographic conversion and 3D GeoJSON layers
|   |-- vendor/                Bundled MapLibre renderer, CSS, and license
|   `-- server/index.js        Generated hosted Worker bundle
|-- data/project.json          Persisted local study
|-- drizzle/                   Hosted D1 schema migration
|-- scripts/build-worker.cjs    Hosted bundle generator
|-- scripts/import-elmina.cjs   Reproducible geographic dataset converter
|-- datasets/                  Sanitized OSM extract and dataset documentation
`-- tests/                     Model, service, Worker, and launcher tests
```

## Development commands

| Command | Purpose |
| --- | --- |
| `npm start` | Start the local application. |
| `npm test` | Run the automated test suite. |
| `npm run build` | Generate the hosted Worker bundle. |
| `npm run import:elmina` | Recreate the bundled Elmina dataset from the checked-in extract. |

Use Node.js 24 for the complete test suite, which includes a built-in SQLite test of hosted persistence.

Optional server settings are `PORT` (default `8787`) and `QUIETSENSE_DATA_DIR` (default `data` inside the project).

## Assumptions and limitations

- Elmina geometry comes from OpenStreetMap and is unverified. The separate demo uses synthetic geometry. Traffic and source spectra remain assumptions unless replaced with documented inputs.
- Current results are outdoor estimates. Indoor noise, window upgrades, and room acoustics are future work.
- Modeled octave bands are 125, 250, 500, 1,000, 2,000, and 4,000 Hz. Individual bands use unweighted dB; the overall estimate is their logarithmic A-weighted sum in dB(A).
- Barrier and planting effects use simplified source-to-receiver paths, geometry, height, and frequency.
- Wind uses a simplified directional adjustment. Detailed wind physics and full 3D acoustic simulation remain future work.
- The illustrative ±3 dB sensitivity range is not a confidence interval or a validated best/worst bound.
- Costs are editable planning assumptions in Malaysian Ringgit, not quotations.
- Field calibration, full reflections and building shielding, a physical diffraction solver, live sensors, and arbitrary geographic uploads are outside the current MVP. See the dataset documentation for boundary coverage and geometry-import limitations.

## Impact and success criteria

QuietSense aims to provide earlier design feedback, clearer intervention comparisons, more informed home selection, inclusive planning through stated comfort preferences, and transparent communication of evidence and uncertainty.

As defined in the requirements, prototype success means a user can select a building, compare floors and façades, apply at least two interventions, and understand how results depend on assumptions and uncertainty.

Future work includes measured-data validation, explainable comfort profiles, additional neighborhoods, indoor estimates, budget optimization, building information models, and more detailed acoustic engines.


## Reviewed development structure

A directory scaffold for the proposed React/TypeScript + FastAPI architecture is
now reserved under `frontend/`, `backend/`, `data/` and the future test folders.
See [architecture](docs/architecture.md), [backend development guide](docs/backend-development.md)
and [proposed API](docs/api.md). These folders are a development plan, not a completed
migration. The working app still starts with `npm start` using `server.cjs` and `dist/`.

Run `node scripts/check-scaffold.cjs` to check the tracked directory scaffold.
The existing `npm test` command continues to run the current prototype tests.
