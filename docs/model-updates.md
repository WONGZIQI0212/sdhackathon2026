# Model and rendering updates

These notes were moved from the README. See [model methodology](model-methodology.md) for the calculation method and the [user guide](README.md) for normal operation.

Detailed buildings use footprint-contained flat roofs. Duplicate footprints and equal-height shared internal walls are omitted from the detailed rendering, and the standard building extrusion layer is hidden while detailed 3D is enabled. Unverified porch canopies, roof overhangs and rooftop equipment are omitted to reduce clipping. These display adjustments do not edit source study geometry.

New calculations include a finer ground-level noise surface, with extra samples near playground centres. Contours interpolate sound energy between samples; they are visualization of the screening model, not surveyed noise boundaries. Saved older snapshots use their existing receiver grid until a new preview is calculated. The locked baseline remains unchanged.

Model 0.3.1 refines heatmap samples around placed sources, barrier endpoints and planting boundaries. Planting attenuation uses the exact length of the sound path inside the rotated planting rectangle and below its canopy, replacing the former 30-point approximation. Source levels and attenuation coefficients are unchanged. Roads and playgrounds add energy; crossed barriers and planting attenuate it. Disabled elements contribute neither effect. Use Change view to inspect small reductions; a single tree has only a modest modeled effect. Existing locked snapshots retain their original model version and results.

The heatmap can be previewed before locking a baseline. Opening an unlocked study automatically calculates a temporary preview after it loads. Edits update this preview automatically in the background. These previews do not create a baseline or saved option. Once the starting conditions are ready, lock the baseline, edit the town, and use Baseline/Scenario/Change views for comparison. Saving options still requires a locked baseline.

New studies use a quiet starting preset targeting 40-50 dB(A): a 40 dB(A) background with very low assumed starting road traffic. The Background noise control changes this input; new roads/playgrounds and later edits can produce higher values. The display does not clamp the calculated levels. Existing saved studies preserve their original inputs and results; open a new study to use the new starting preset.
