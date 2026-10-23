# QuietSense user guide

## Quick start

1. Install **Node.js 20+** from [nodejs.org](https://nodejs.org/).
2. Extract the complete project and double-click **START-QUIETSENSE.cmd** in the project root.
3. **Keep the terminal open** and use the exact address printed after **QuietSense ready**. The default is http://127.0.0.1:8787; an occupied port causes the launcher to try the next one.

No npm package installation, API key, Docker, hosting configuration or build step is required for the basic local app. Do not open index.html directly. Press **Ctrl+C** in the terminal to stop the server.

See the [root README](../README.md) for terminal commands and troubleshooting. PostgreSQL and native API setup are separate, advanced workflows in the [backend guide](backend.md).

## Selected real study area

The selected area is **City of Elmina by Sime Darby Property**, with the first study focused on **Elmina Central Park and nearby residential streets**. A bundled OpenStreetMap extract supplies 785 building footprints, 379 road sections, and 19 green/water areas in a 2,221 × 1,668 m study window. This project window is not an official park or township boundary.

New installations open the Elmina study by default. For an existing saved study, choose **Elmina Central Park** in **Study area** and click **Open selected study**. Switching preserves the previous study, including its draft, baseline, and options; select it again to return. Click **Calculate & lock baseline** to populate a new study's results. **New study** is a separate, explicitly confirmed action that clears the selected study's active results.

Map geometry is community mapped; traffic, road widths, and missing floor counts remain explicitly labeled assumptions. Noise results use synthetic source spectra and are not field validated. See the [study brief](elmina-study.md) and [dataset documentation](datasets.md) for provenance, defaults, limitations, and data-refresh commands.

## User workflow

1. **Open the Elmina study or synthetic demonstration.** Review geometry, data sources, assumptions, and receiver locations.
2. **Set assumptions.** Adjust traffic volume, vehicle mix, speed, time period, and simplified wind conditions.
3. **Choose a receiver.** Select a grid location or a building, floor, and façade.
4. **Calculate and lock the baseline.** Preserve reference conditions for scenario comparison.
5. **Add interventions.** Place barriers or planting belts, or adjust road inputs. Apply element changes.
6. **Wait for the automatic preview.** Inspect estimated changes at the selected receiver and frequency band.
7. **Save and compare options.** Save up to three scenarios against the same baseline and review noise and cost differences.
8. **Export the study.** Download a readable HTML report, or use Export data (JSON) for a complete backup.

A preview is separate from a saved option. Heatmap previews update automatically during editing; locking a baseline and saving options remain explicit actions. While a calculation is pending, displayed results stay tied to the last calculated snapshot. Export a backup before resetting a study.

Reviewed field-reading imports and compatible-metric comparisons are implemented in the native PostgreSQL runtime; see [data imports and comparisons](frontend-data-workflows.md). Indoor/window modeling and comfort preference rankings remain planned extensions. Independent field validation and calibration are still future work.

## Map controls and barrier materials

See [map controls](map-guide.md) for navigation, receivers, intervention editing, heatmap controls and barrier material comparisons. Previews update automatically after edits; saving a baseline or option remains an explicit action.

## Data imports and field comparisons

The native PostgreSQL backend supports reviewed traffic, field-reading and GeoJSON imports, plus comparisons of field readings with compatible model metrics. These features require the advanced runtime and are unavailable in the basic local launcher. See [frontend data workflows](frontend-data-workflows.md) and the [backend guide](backend.md).

Importing measured readings does not establish independent model validation. Incompatible metrics are explicitly excluded; LAeq is not automatically converted to the model's overall_dBA metric. GeoJSON imports do not replace the fixed Elmina calculation geometry.

## Assumptions and limitations

- Elmina geometry comes from OpenStreetMap and is unverified. The separate demo uses synthetic geometry. Traffic and source spectra remain assumptions unless replaced with documented inputs.
- Current results are outdoor estimates. Indoor noise, window upgrades, and room acoustics are future work.
- Modeled octave bands are 125, 250, 500, 1,000, 2,000, and 4,000 Hz. Individual bands use unweighted dB; the overall estimate is their logarithmic A-weighted sum in dB(A).
- Barrier and planting effects use simplified source-to-receiver paths, geometry, height, and frequency.
- Wind uses a simplified directional adjustment. Detailed wind physics and full 3D acoustic simulation remain future work.
- The illustrative ±3 dB sensitivity range is not a confidence interval or a validated best/worst bound.
- Costs are editable planning assumptions in Malaysian Ringgit, not quotations.
- Field calibration, full reflections and building shielding, a physical diffraction solver, live sensors, and arbitrary geographic uploads are outside the current MVP. See the dataset documentation for boundary coverage and geometry-import limitations.

## Further documentation

- [Project overview](project-overview.md): purpose, stakeholders, current scope and future work.
- [Elmina datasets](datasets.md): provenance, assumptions and geometry coverage.
- [Model methodology](model-methodology.md): calculation approach.
- [Model and rendering updates](model-updates.md): detailed sampling, planting and display notes.
- [Architecture](architecture.md): source layout and runtime boundaries.
- [Backend guide](backend.md) and [API reference](api.md): developer setup and interfaces.

The application uses static HTML/CSS/JavaScript with MapLibre/Three.js and a shared calculation model. The native API uses TypeScript/Fastify with PostgreSQL/PostGIS or isolated development JSON. The basic local launcher remains available. Optional Worker code can be built separately, but hosting configuration is not included.
