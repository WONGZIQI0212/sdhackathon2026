# Elmina map extract

`elmina-osm.json` contains mapped ways and their coordinates from OpenStreetMap, retrieved through:

https://www.openstreetmap.org/api/0.6/map?bbox=101.502,3.172,101.522,3.187

The west/south/east/north study window is `[101.502, 3.172, 101.522, 3.187]` in WGS84 longitude/latitude degrees. It covers Elmina Valley Central Park, Elmina Urban Park, and adjacent residential streets. It is a project study window, not an official boundary of the park or the City of Elmina township.

Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Preserve attribution and applicable database licensing obligations when redistributing these data or derived databases. The extract omits contributor account metadata. Geometry and tags are community mapped and may be incomplete, outdated, or inaccurate.

## Regenerate the application dataset

From the project root:

```sh
npm run import:elmina
npm run build
```

The importer creates `frontend/public/elmina.js` from the checked-in JSON. No external service or API key is needed at runtime. Restart the local server and open a new study after changing the dataset; existing snapshots retain their original geometry and results, but editing a study with a different dataset version is not supported.

To refresh the original extract in PowerShell:

```powershell
Invoke-WebRequest -Uri 'https://www.openstreetmap.org/api/0.6/map?bbox=101.502,3.172,101.522,3.187' -OutFile elmina-study-osm.xml
./backend/scripts/prepare-osm.ps1 -InputFile elmina-study-osm.xml
npm run import:elmina
npm run build
```

Review geometry and counts before using a refreshed dataset. The converter currently handles OSM ways, not multipolygon relations or polygon holes. Buildings and areas crossing the study boundary are excluded; road paths are restricted to runs of vertices inside the window. External roads are omitted, so edge receivers may underestimate exposure. This is a focused screening dataset rather than a complete geographic model.

## Coordinates and assumptions

The importer converts geographic coordinates to a local equirectangular metric system, with its origin at the northwest corner, X increasing east, and Y increasing south. The dataset records the origin, reference latitude, earth radius, and bounding box so the conversion can be reproduced. This local approximation is for the small study window and is not a surveyed national grid.

The current converted dataset contains 785 building footprints, 379 road sections, 19 green/water areas, and a 75 m receiver grid with 660 points. Building levels are present in OSM for only six imported buildings. All other buildings use an explicit two-floor assumption; all model floors are 3 m high. Floor and façade positions are screening approximations, not surveyed window locations.

The extract templates retain assumed volumes of 900 vehicles/hour for major road classes and 150 for other mapped roads; speeds are assumed at 50 and 30 km/h respectively, heavy-vehicle shares at 6% and 2%, and widths at 14 and 7 m. These are demonstration values, not Elmina traffic observations or approved speed limits. Edit road traffic and cost values in the application when better inputs are available. The global traffic multiplier applies to all road sections.

No measured noise, local traffic survey, calibrated source spectrum, weather observations, or supplier costs are included. Imported road geometry uses finite-line energy integration; other acoustic adjustments remain simplified. Exported results retain geometry, source references, assumptions, and the model version.

From model 0.3.2, new application studies initialize a deliberately quiet simulation preset: road volumes are scaled to 0.9 vehicles/hour for major roads and 0.15 for other mapped roads, plus a 40 dB(A) background. The initial calculated heatmap targets 40-50 dB(A). These low rates are demonstration inputs, not measured Elmina traffic. The source extract remains unchanged. Added roads and playgrounds retain their normal editable source defaults and can raise levels above 50 dB(A). Existing saved inputs and locked snapshots are not rewritten.
