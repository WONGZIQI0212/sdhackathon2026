# QuietSense: Elmina Central Park study

## Selected scope

- Township: City of Elmina, developed by Sime Darby Property.
- First study: Elmina Central Park and nearby residential streets.
- Selection date: 20 October 2026.
- Study window: WGS84 west/south/east/north `[101.502, 3.172, 101.522, 3.187]`; a project window, not an official park or township boundary.
- Target receivers: park locations and nearby residential façades, with floor counts verified for each building.
- Current status: real OSM geometry integrated; field measurements and observed traffic have not been imported. The bundled dataset contains 785 buildings, 379 road sections, and 19 green/water areas. See [dataset documentation](../datasets/README.md).

Sime Darby Property describes the township and its 300-acre Central Park on its [official City of Elmina page](https://www.simedarbyproperty.com/city-of-elmina). That description identifies the location but is not a survey boundary or a noise dataset.

## Data to collect

| Dataset | Source | Required fields and checks |
| --- | --- | --- |
| Roads, building footprints, and park features | [OpenStreetMap regional extracts through Geofabrik](https://download.geofabrik.de/asia/malaysia-singapore-brunei.html) | Geographic coordinates, feature identifiers, road names, and footprints. Check local coverage, accuracy, currency, and attribution requirements. |
| Verified site and building details | Developer drawings or a site survey | Building use, floors, heights, road widths, barriers, and planting dimensions. Treat unverified values as assumptions. |
| Traffic counts and vehicle mix | [KKR Road Traffic Volume Malaysia](https://rtvm.kkr.gov.my/) or local traffic counts | Relevant road segment, date, observation duration, vehicles/hour, heavy-vehicle percentage, and representative speeds. Confirm coverage and access before relying on a census station. |
| Wind observations | [MET Malaysia](https://api.met.gov.my/) or site observations | Wind speed, direction, timestamp, and station location. Confirm availability of actual wind observations; forecasts are not equivalent to site measurements. |
| Noise measurements | Site survey or acoustic consultant | Receiver coordinates, height, time, duration, instrument and calibration details, overall LAeq, and octave-band levels where available. Use [DOE environmental noise guidance](https://www.doe.gov.my/wp-content/uploads/2021/10/Guidelines-Noise-2019-Rev-3-ARK-V5-FINAL-1.4.2020-2-with-cover.pdf) when designing the measurement workflow. |
| Intervention costs | Supplier quotations and project estimates | Material, dimensions, quantities, date, currency, and installed cost assumptions. |

Store source, collection date, units, and measured/estimated/assumed status with each dataset. Do not infer six octave-band measurements from a single overall dB(A) reading. Do not use a daily traffic total directly as vehicles/hour.

## Implemented integration

The model preserves the bundled study geometry and provenance across drafts, baselines, scenarios, persistence, and exports. Geographic coordinates are converted to documented local metric coordinates; map bounds and receiver spacing follow the selected study. A MapLibre WebGL map renders geographically placed footprints, extruded buildings, curved roads, and park/water polygons, with an optional online street basemap. Buildings use OSM heights when valid and otherwise the model floor count × 3 m. Camera controls support close zoom, pan, orbit, tilt, an expanded map, and direct building receiver selection. Imported roads use finite-line energy integration to avoid multiplying source strength when a road is split into OSM sections.

After the baseline is locked, edits trigger automatic backend previews. Intervention checkboxes exclude disabled objects from rendering, acoustic calculations, and scenario cost. Preview results remain separate from saved options. The basemap is not surveyed terrain or SDP GIS/CAD/BIM data, and source levels, interventions, and costs remain illustrative.

New projects default to Elmina. Opening another area through the study selector preserves the previous study's draft, baseline, and options, and restores them when that area is reopened. The selector retains the synthetic demonstration. New study remains a separate reset action. Cross-study comparisons are rejected by the backend.

The model calculates 660 outdoor grid receivers and 6,352 building floor/façade receivers with the current floor inputs. Only six buildings have OSM floor tags; others assume two floors, visibly disclosed in receiver settings. This is not confirmation of actual building heights.

## Remaining real-data work

1. Check the study window and mapped features on site; assess relevant sources outside the current boundary, which are presently omitted.
2. Replace assumed traffic volumes, speeds, vehicle shares, road widths, and building floor counts with documented observations. Floor changes require a reviewed dataset update and a new study.
3. Collect matching noise and weather observations and add a measurement import/validation workflow.
4. Calibrate or replace synthetic source spectra and assess whether the simplified propagation model is suitable for the intended decisions.

`data/project.json` is application state rather than a general geographic import file. Use the documented dataset converter and start a new study after reviewing geometry changes.

## Proposed comparisons

Keep geometry, receiver positions, and observation period consistent across all options:

1. Baseline: observed site layout with documented traffic and environmental assumptions.
2. Barrier option: a candidate barrier on a verified road-to-receiver path, subject to feasibility review.
3. Planting option: a belt with explicitly stated width, height, and model assumptions.
4. Traffic option: an explicitly assumed reduction in volume or speed; do not describe it as an approved traffic plan.

Select actual buildings before assigning floor counts. The demo's Parkside Residence A and its 16 floors are synthetic and must not be relabeled as an Elmina building.

## Completion criteria

The real-area integration is ready for demonstration when a user can identify the imported roads and buildings, inspect data provenance and assumptions, calculate a baseline, compare the same receivers across up to three options, and export results with the geographic study definition and limitations. Field validation should be reported separately from successful software operation.
