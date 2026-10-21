# Validation plan

## Source structure check

Run `node scripts/check-structure.cjs` from the repository root. It checks that required implemented directories and source/configuration files exist. This is a layout check, not a service-health or model-accuracy test. Run the project and native backend test commands described in [the backend guide](backend.md#verification).

## Migration checks

Before replacing the current stack, verify site selection, detailed 3D rendering, building/floor/receiver selection, geometry edits, traffic/intervention controls, baseline locking, preview without persistence, saved comparisons, reports and restart persistence. Check stale revision handling and immutable baseline snapshots. Keep fixed compatibility fixtures while porting calculations.

## Acoustic verification

For each implemented formula, record the authoritative equation, coefficient provenance, units and expected worked-example outputs. Check speed/reference-distance conversions, frequency-band alignment, weighting applied once, energetic summation and distance behavior. Verify barrier and ground cases against the chosen method, with supported applicability ranges. Research-model changes must receive a new model version.

## Local validation

Compare predictions with independently collected measurements at matched coordinates, heights, traffic conditions and periods. Use representative receivers and retain instrument/calibration and weather records. Separate calibration data from evaluation data and report sample size, bias and error metrics. A phone reading must be labeled with its limitations and is not equivalent to a calibrated sound level meter.

Report sensitivity to uncertain input assumptions separately from measurement-based model error. Do not label an assumed error band as a statistically validated confidence interval.
