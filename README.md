# QuietSense

QuietSense is a noise-planning prototype for Malaysian townships. Explore estimated outdoor noise in Elmina Central Park, compare building floors and facades, and try barriers or planting options.

**Noise maps are updated every few years. Families choose homes in seconds.** QuietSense is a noise digital twin you can stand inside: physics decides the decibels, and you can listen to the result.

## What makes it different

- **🎧 Stand on any spot and listen.** The "Hear this spot" control renders the selected receiver's soundscape in 8D binaural audio (Web Audio HRTF panners): every road and playground plays from its real compass direction and distance around your head. Switch between baseline and barrier scenarios and *hear* the reduction where it happens. Headphones recommended.
- **🌙 Day-to-night scenes.** Selecting the night period switches the whole 3D twin into night mode — moonlight, glowing windows — matching the model's night corrections (playgrounds off, −5 dB roads).
- **🏠 Calm scores per building.** Every floor × façade result the engine already computes rolls into a 0–10 calm score per building, screened against the WHO 45 dB(A) night guideline. See which floors escape the noise under each option.
- **📖 Honest narrative.** "Compare all" adds a plain-language story where **physics decides and the text only explains** — every number quoted is passed through from the calculation result, never generated.
- **✈️ Cinematic fly-in.** The study opens with a sweeping overview-to-street-level flight over the 3D twin.

All additions follow the project's standing rule: visual and audio flourishes never enter the acoustic model — model.js remains the single source of decibels. Listening playback is normalised to a comfortable level; relative loudness between scenarios is preserved.

## Quick start — Windows

1. Install **Node.js 20 or newer** from [nodejs.org](https://nodejs.org/) if it is not already installed.
2. Extract the complete project. Open the folder containing this README, `package.json` and `START-QUIETSENSE.cmd`.
3. Double-click **START-QUIETSENSE.cmd**. The launcher starts the local server and opens your browser.
4. **Keep the terminal window open** while using QuietSense.

**Use the exact address printed after “QuietSense ready” in the terminal.** It is normally http://127.0.0.1:8787. If that port is occupied, the launcher tries the next port. If the browser does not open, copy the printed address into it.

The basic local app needs no npm package installation, API key, Docker, hosting configuration or build step. Use a modern browser with WebGL/hardware acceleration. Optional street-map tiles need internet access; bundled study geometry remains available without them.

Do not open `frontend/public/index.html` directly: calculations and saving require the local server. Press **Ctrl+C** in the terminal when finished.

## First demo

1. Open **Elmina Central Park** under **Study area** if it is not already selected.
2. Review the starting traffic conditions and click **Calculate & lock baseline**. Wait for completion.
3. In the map's **Select** dropdown, choose **Receivers**, then **click a location on the map to select a receiver**. This is the point where noise levels will be evaluated. Keep the same receiver selected when comparing the three barrier materials. Use the building, floor and facade controls to inspect building receivers when needed.
4. Drag a **Barrier** onto the map between a noise source and the selected receiver. Select the barrier and set its position, height and dimensions.
5. Under **Material**, choose **Precast concrete**, click **Apply element changes** and wait for the automatic preview. Enter “Concrete” in **Draft name** and click **Calculate & save option**.
6. Change the same barrier's material to **Metal acoustic panel**, apply the changes and save a second option named “Metal panel”. Repeat with **Transparent acoustic barrier** and save a third option named “Transparent barrier”. Keep the barrier's position, height and dimensions, traffic conditions, and selected receiver unchanged so the material is the only difference.
7. Click **Compare all** to compare all three saved material options with the locked baseline. Use the same receiver and noise metric to compare the estimated noise levels and reductions for each material.
8. Export an HTML report or a JSON backup when finished. You can also try planting interventions in a separate comparison.

The material differences in this demo use synthetic attenuation profiles. Treat the results as illustrative scenario comparisons, not verified product performance.

For a quick comparison before saving, select the barrier and inspect **Barrier price & noise reduction** below its editor. This table compares all three materials at the selected ground receiver against removing that barrier; **Compare all** compares saved options against the locked baseline. Barrier prices require supplier quotations.

These are screening estimates with assumed inputs, not field-validated measurements or a certified acoustic assessment. See the [user guide](docs/README.md) for limitations and [map controls](docs/map-guide.md) for navigation and editing.

## How noise reduction is calculated

**Reduction (dB) = Reference noise level − Barrier scenario noise level**, evaluated at the same receiver using the same noise metric. A positive reduction means the scenario is quieter; for example, 60 dB(A) minus 55 dB(A) gives a 5 dB reduction.

The material comparison table uses the same scenario with only the selected barrier removed as its reference. **Compare all** uses the locked baseline. Barrier effects depend on geometry, frequency and synthetic material factors. See the [model methodology](docs/model-methodology.md#noise-reduction-comparisons) for the formula and assumptions.

## Saving and backups

The basic local app saves studies in `data/project.json` inside the project folder. Restarting the same launcher uses that saved data. Use **Export data (JSON)** to download a study backup before resetting a study or moving the project. An HTML report is for reading and sharing; it is not the full data backup.

## Start from a terminal

Open a terminal in the project folder and run:

```sh
npm start
```

Alternatively, run `node backend/server.cjs`. On Windows, add `--open` to open the browser automatically.

For this workspace, a Windows Command Prompt example is:

```cmd
cd /d C:\sdhackathon2026\sdhackathon2026
node backend/server.cjs --open
```

Replace that path with your extracted project folder. Keep the terminal open and use its printed address.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Node.js is missing or `node` is not recognized | Install Node.js 20+, then reopen the terminal or launcher. |
| Browser cannot connect | Keep the server terminal open and use the exact address it prints. |
| Port 8787 is occupied | Use the next address printed by the launcher. |
| No noise results | Wait for the backend connection, select the study and calculate the baseline. |
| Barrier materials show little or no reduction | Check that the barrier is enabled and blocks the path between the source and receiver. Height and placement affect the result; low source levels or background noise can make differences small. |
| 3D map is blank | Enable hardware acceleration and WebGL in a modern browser. |
| Old controls after an update | Press Ctrl+F5; restart the server if backend files changed. |

## Advanced setup and development

The quick start above runs the basic local app and saves studies in `data/project.json`. No PostgreSQL setup is needed for that workflow.

Reviewed traffic/field-reading/GeoJSON imports and compatible field-reading comparisons require the **native backend with PostgreSQL/PostGIS**. They are implemented features, but are not available in the basic launcher. Follow the [backend guide](docs/backend.md) for Node.js requirements, dependencies, Docker and database setup. Different runtimes use separate storage; switching runtimes does not automatically transfer studies.

| Resource | Contents |
| --- | --- |
| [User guide](docs/README.md) | Study workflow, exports and limitations |
| [Map controls](docs/map-guide.md) | Navigation, receivers and interventions |
| [Backend guide](docs/backend.md) | Native API, PostgreSQL and operations |
| [API reference](docs/api.md) | Implemented request contracts |
| [Architecture](docs/architecture.md) | Source layout and runtime boundaries |
| [Project overview](docs/project-overview.md) | Purpose, stakeholders and scope |
| [Model updates](docs/model-updates.md) | Detailed heatmap and rendering notes |

For development, `npm run check:structure` checks source paths and `npm test` runs frontend/legacy tests. Use Node.js 24 for the complete test suite. Native tests and database requirements are documented in the backend guide. `npm run build` generates optional Worker code; local users do not need it, and hosting configuration is not included.
