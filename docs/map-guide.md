# Map controls

## Interactive geographic 3D map

The Elmina view uses locally bundled MapLibre GL JS to render geographic OSM roads, building footprints, and park/water polygons. Buildings are extruded using valid OSM `height` tags where present, otherwise the model's floor count × 3 m. Most floor counts remain assumptions. This is mapped context rather than surveyed terrain, a photorealistic model, or SDP GIS/CAD/BIM geometry.

- **Pan:** drag the map. **Orbit/tilt:** right-drag or Control-drag. **Zoom:** scroll, pinch, double-click, or use +/−; the camera supports zoom level 22.
- **Choose a receiver:** leave Select set to Receivers and click a building. The camera zooms to that building. Clicking open space places a custom ground-level receiver at the selected location.
- **Inspect closely:** use ◎ to focus the current receiver and ⛶ to expand/restore the map. Floor and façade controls are available in the map's receiver card.
- **Edit a mapped road/intervention:** change Select to Roads / interventions, then click the feature or choose its row in Town elements.
- **Place interventions:** drag a toolbar element onto the map and release inside the study window. Placement and effects remain illustrative.
- **Move placed elements:** drag the element itself to a new location. Select any placed element and drag its **Rotate** handle to change its angle. Use its **Move** handle or drag the element directly to reposition it again. Press Escape to cancel a drag. Imported OSM road locations remain fixed.
- **Delete elements:** select an element and click **Delete element** on the map, or use its × button in Town elements. A selected placed element also has an on-map **Delete** button beside its Move and Rotate controls. **Undo** restores the last move, rotation, or deletion during the current session. Switch to Scenario view to edit; the locked baseline remains unchanged.
- **Toggle options:** use the checkbox next to a town element. Disabled elements contribute neither noise/attenuation nor scenario cost.
- **Heatmap:** visible by default after calculation. Use **Heatmap** to toggle the noise surface and **Opacity** to adjust its visibility; **Receivers** toggles grid dots separately. Smooth ground-level contours use a continuous color scale with 5 dB reference colors from green through yellow/red to purple (40 to 80+ dB). Point sources such as playgrounds spread outward from their centre; roads, other sources and modeled interventions alter the combined contour shape. Change view uses teal for reductions and red for increases.
- **Calculation status:** a green loading bar with a percentage bubble stays visible during baseline calculation, manual previews, and saving options. Automatic previews after moving or editing elements run in the background without opening the loading bar. Its percentage follows completed ground-surface and receiver evaluations reported by the backend.
- **Live estimates:** after locking a baseline, traffic, wind, placement, and intervention edits trigger a debounced backend preview. Receiver and frequency selections use the calculated receiver results. Save an option explicitly to keep the preview as a scenario.

The browser needs WebGL/hardware acceleration. The optional street basemap requests standard OpenStreetMap tiles over the internet; the Street map button hides it. Bundled roads, footprints, land-use context, and 3D objects remain available when street tiles are unavailable. Respect the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/); tiles are not downloaded or bundled for offline use. MapLibre licensing is included in `frontend/public/vendor/MAPLIBRE-LICENSE.txt`.

## Barrier material comparison

1. Drag **Barrier** from the toolbar onto the map.
2. Select the barrier on the map or in **Town elements**.
3. Under **Material**, choose **Precast concrete**, **Metal acoustic panel**, or **Transparent acoustic barrier**.
4. Set its height and dimensions, then click **Apply element changes**.
5. After locking a baseline, wait for the automatic preview to finish and save an option for each of the three materials. Change only the material of the same barrier; keep its position, height and dimensions, traffic conditions, and selected receiver fixed. Use **Compare all** to compare their estimated noise levels and reductions against the same baseline and metric.

These materials use illustrative attenuation factors, not tested product ratings. Building wall, window, glazing, and indoor sound-insulation comparisons are not implemented. The façade receiver reading is an outdoor estimate.

See [model and rendering updates](model-updates.md) for sampling and display details.
