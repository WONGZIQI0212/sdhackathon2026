# Research and spatial data layout

This directory has two roles during transition: the existing Node app writes a
local `project.json` here (ignored), and the future layout reserves research folders.
No local saved study is committed by this scaffold.

- `raw/`: immutable original downloads; ignore contents except its reservation file.
- `processed/elmina/`: curated roads/buildings/green-area GeoJSON and receiver data.
- `samples/`: small explicitly synthetic examples suitable for Git.
- `reference/tnm/`: versioned published FHWA parameter sets and their source metadata.
- `reference/doe/`: Malaysian guidance reference tables and their applicability.
- `schemas/`: data and provenance validation schemas.

The existing attributed OSM input remains in `../datasets/`; current browser geometry
remains in `../frontend/public/elmina.js`. The input extract remains shared; browser geometry is served from the frontend folder.
The previously collected calculation-data pack is separate and is not imported by
this structure change.

When creating `sources.csv`, use columns: source_id,title,url,retrieved_at,version,
license,evidence_class,units,coordinate_reference,limitations,local_path,sha256.
Keep field measurements, public map tags, design data, published coefficients and
simulation assumptions distinguishable. Unknown is null/unknown, not zero.
Never commit credentials, personal survey records or unlicensed developer drawings.
