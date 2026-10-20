## 1. Stakeholders

 Stakeholder  Need 
------
 Property developers  Compare site layouts and noise-mitigation options early, before construction decisions are locked in. 
 Urban planners and local authorities  Identify areas and building façades that may experience higher noise exposure; compare planning scenarios. 
 Residents and homebuyers  Understand estimated noise conditions by building, floor, façade, and stated lifestyle preferences. 
 Acoustic and environmental consultants  Review assumptions, use results as an early screening tool, and identify where detailed assessment is needed. 
 Project team  system administrator  Manage project data, model settings, reference sources, and user access. 

The system supports decisions; it does not replace certified acoustic assessments or professional advice.

## 2. Context

In dense Malaysian townships, road traffic, delivery motorcycles, construction, and building-related wind noise can affect residents’ comfort. Noise exposure can differ significantly across a single building floor height, façade direction, distance from roads, barriers, and window assumptions all matter.

Conventional early planning tools often emphasize visual appearance, traffic, and sunlight. QuietSense adds an early-stage acoustic comparison so teams can explore noise conditions and mitigation options before committing to a design.

The prototype focuses on one neighborhood and a limited set of modeled sources and interventions. It combines map or building data, traffic assumptions, simplified acoustic calculations, and optional sound readings. Its outputs are estimates with visible assumptions and uncertainty—not certified measurements.

## 3. Requirement Overview

 Requirement  Description 
------
 Study-area selection  Let the user select a neighborhood or upload prepared geographic data. 
 Town and building model  Display roads, building footprints, green areas, and available building height or floor data. 
 Traffic-source inputs  Support vehicle volume, vehicle mix, speed, and time period. Allow clearly labeled synthetic assumptions when measured counts are unavailable. 
 Building and receiver selection  Let users select a building, floor, façade, and—where data permits—an indoor receiver. 
 Baseline noise estimate  Calculate and display estimated noise levels by map location, floor, façade, and frequency band. 
 Intervention scenarios  Let users add or change options such as barriers, planting belts, traffic reduction, or window upgrades. 
 Scenario comparison  Compare baseline and up to three options, including estimated noise change, affected homes, and indicative cost where inputs exist. 
 Sensory preference profile  Let users prioritize quiet, remote work, or other comfort preferences, and explain how those preferences influence a comfort score. Do not present it as a diagnosis or health assessment. 
 Uncertainty and assumptions  Show best, central, and worst estimates where supported, along with model limitations, input sources, and the model version. 
 Validation view  Compare model estimates with available field readings and disclose the device and measurement limitations. 
 Report export  Generate a concise report containing the selected area, assumptions, scenarios, results, and limitations. 

### Hackathon minimum

Build one neighborhood, road-based noise sources, a baseline map, barrier and planting scenarios, floorfaçade comparison for one building, and a comparison of three options. Treat detailed wind physics, room acoustics, budget optimization, and full 3D simulation as later work.

## 4. Solution Architecture

```text
┌───────────────────────────────────────────┐
│ Web frontend                              │
│ Map • Buildingfloor view • Scenarios     │
└─────────────────────┬─────────────────────┘
                      │ HTTPS  JSON
┌─────────────────────▼─────────────────────┐
│ FastAPI application                       │
│ Projects • Data import • Scenarios        │
│ Results • Comparison • Reports            │
└──────────┬───────────────────┬────────────┘
           │                   │
┌──────────▼──────────┐  ┌─────▼───────────────┐
│ Simulation worker   │  │ PostgreSQLPostGIS  │
│ Prototype model or  │  │ Projects, geometry, │
│ NoiseModelling      │  │ inputs, results     │
└──────────┬──────────┘  └─────────────────────┘
           │
┌──────────▼────────────────────────────────┐
│ GeoJSON  raster results  report files   │
└───────────────────────────────────────────┘
```

The frontend handles map interaction and result visualization. FastAPI manages projects, inputs, scenario requests, and result delivery. A worker runs calculations so longer simulations do not block API requests. PostGIS stores spatial data and scenario records.

For a hackathon, use a prepared dataset and a small Python simulation module. NoiseModelling can be evaluated as a more complete calculation engine, but it is a separate Java-based system and should be integrated as a worker process rather than assumed to be a Python package.

## 5. System Flow

1. Create project The user selects a study area or opens the prepared demo neighborhood.
2. Load context The application loads roads, buildings, green areas, and any available building heights.
3. Set assumptions The user reviews or edits traffic flow, vehicle mix, speed, time period, wind assumptions, and window condition.
4. Choose receivers The user selects a building, floor, façade, or map grid.
5. Calculate baseline The simulation estimates outdoor and—if configured—indoor levels by frequency band.
6. Add interventions The user places or configures a barrier, planting belt, traffic adjustment, or window option.
7. Recalculate and compare The app shows baseline and scenario results, ranges, and changes by floor or location.
8. Review comfort preferences The user can view a preference-based comfort ranking, with the score’s factors disclosed.
9. Validate and export The user compares estimates with available readings and exports a report with assumptions and limitations.

## 6. Innovation Highlights

- Floor- and façade-level comparison Shows how estimated exposure may vary within the same building.
- Frequency-aware results Displays selected frequency bands alongside an overall indicator, making low-frequency estimates visible rather than hiding everything in one number.
- Intervention sandbox Lets users compare mitigation choices before design or construction decisions.
- Uncertainty shown in the interface Communicates ranges and assumptions instead of implying false precision.
- Resident preference matching Helps users explore options based on stated comfort preferences, without labeling people or making medical claims.
- Planning and resident perspectives in one tool Supports early design decisions and understandable home comparisons from the same project model.

## 7. Technology Stack

 Layer  Suggested technology  Role 
---------
 Frontend  React + TypeScript  User interface, project and scenario controls 
 2D map  MapLibre GL JS or Leaflet  Roads, buildings, heatmaps, and intervention placement 
 3D building view  Three.js  Optional façade and floor visualization 
 API  Python + FastAPI  Project, simulation, comparison, and report endpoints 
 Prototype calculation  Python + NumPySciPy  Simplified band-based estimates and scenario calculations 
 Spatial database  PostgreSQL + PostGIS  Store and query buildings, roads, study areas, and results 
 Map data  OpenStreetMap  GeoJSON  Neighborhood features, with required attribution 
 Optional modeling engine  NoiseModelling  More detailed environmental noise modeling; integrate through a separate worker 
 Visualization  Deck.gl, MapLibre layers, or Plotly  Noise surfaces, floor comparisons, and charts 
 Deployment  Docker Compose  Run frontend, API, database, and worker consistently 

For the smallest prototype, React, MapLibre, FastAPI, Python, and local GeoJSON are enough. Add PostGIS and a separate worker when you need persistence or longer calculations.

## 8. Impact & Benefits

- Earlier design feedback Highlights potential noise concerns while layouts and mitigation choices can still be changed.
- Better option comparison Makes the trade-offs between interventions easier to understand.
- More informed home selection Gives residents and homebuyers an estimate by floor and façade, with assumptions visible.
- More inclusive planning Adds stated sensory comfort preferences to planning discussions.
- Transparent evidence and uncertainty Helps users distinguish modeled estimates from measured data and certified assessments.
- Reusable planning workflow The same architecture can later support more neighborhoods, measured traffic data, building information models, and more detailed acoustic engines.

Success for the prototype means a user can select a building, compare floors and façades, apply at least two interventions, and understand how the results depend on assumptions and uncertainty.