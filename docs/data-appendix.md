# Data organization and provenance

Existing project datasets remain in their current paths. This scaffold does not acquire new Elmina measurements or claim that reserved GeoJSON files exist.

| Directory | Intended content |
| --- | --- |
| `data/raw/` | Original unmodified downloads, excluded by default |
| `data/processed/elmina/` | Documented roads, buildings, greenery and receiver layers |
| `data/samples/` | Small shareable synthetic or licensed fixtures |
| `data/reference/tnm/` | Emission/propagation references and checked parameters |
| `data/reference/doe/` | Assessment categories and guideline provenance |
| `data/schemas/` | Dataset formats, units and coordinate definitions |

Create `data/sources.csv` when source records are populated. Include source identifier, title, URL, retrieval timestamp, version, license, evidence class, units, coordinate reference, limitations, local path and checksum. Raw files should retain original tags and download provenance. Existing application state in `data/project.json` remains ignored; future runtime state should be separated from research datasets.

Keep four evidence classes explicit: public map/reference data, field measurements, authorized design data and simulation assumptions. Missing heights, vehicle shares or speeds must remain unknown or become labeled assumptions. Proposed building geometry belongs to a separate design layer so edits cannot overwrite existing site context.

For OpenStreetMap-derived layers retain [OpenStreetMap attribution and ODbL information](https://www.openstreetmap.org/copyright). A map footprint or inferred height is not a survey. Detailed rendered trees and facade textures do not establish acoustic properties.

Assessment categories should cite the selected schedule and period from the [Malaysian DOE environmental noise guideline](https://www.doe.gov.my/wp-content/uploads/2022/07/Guidelines-for-Environmental-Noise-Limits-and-Control-.pdf). Display comparisons as model screening against a selected reference, with the category recorded in results. No universal threshold or formal compliance determination is implied.

Field records should include coordinates, microphone height, start/end timestamps, LAeq period, available spectra, synchronized traffic composition/speed, weather, instrument identity and calibration. Cost records require a source and date; synthetic costs must say so.
