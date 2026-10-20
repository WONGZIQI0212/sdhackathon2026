# Acoustic model development plan

The scaffold changes no numerical calculations. The existing prototype model remains authoritative for current displayed results. Framework migration and acoustic model replacement must be tracked independently.

Use the [FHWA Traffic Noise Model 3.0 technical manual](https://rosap.ntl.bts.gov/view/dot/48763) as the proposed research reference. Reserve `acoustics/models/tnm/` for a versioned implementation and `data/reference/tnm/` for redistributable parameters and source metadata. Reserving these directories does not implement or validate TNM.

Before coding a research model, extract each equation with its page/equation reference, vehicle class, speed domain, reference distance, frequency bands, coefficient units and weighting convention. Check apparent transcription or table inconsistencies against authoritative material. Record every adaptation for Malaysian traffic separately. Do not combine CNOSSOS coefficients with TNM equations without an explicit justified method.

Implement and verify emission, traffic aggregation, geometric propagation, ground influence and shielding as separate stages. Sum independent contributions in linear energy, then convert to decibels. Apply A-weighting exactly once; confirm whether the selected reference spectra already include it. Do not derive precise low-frequency exposure from an overall dBA value.

Reference-method checks establish implementation correctness. They do not establish accuracy for Elmina. Local accuracy requires synchronized traffic and calibrated noise measurements at matched receiver positions and periods. Uncertainty must be based on stated evidence or labeled sensitivity assumptions, never an unsupported fixed confidence interval.

## Prototype numerical update: 0.3.1

Planting path lengths now use segment clipping against the rotated planting rectangle and canopy height, replacing fixed 30-point sampling that could miss narrow planting on a long path. Existing source spectra, attenuation coefficients and applicability limitations remain unchanged. The heatmap adds samples around placed source and mitigation geometry and uses continuous color interpolation. This numerical correction is separate from the proposed research-model migration.

## Quiet starting preset: 0.3.2

An optional ambient condition specifies the A-weighted background level. The existing background octave-band shape is shifted uniformly so its energetic A-weighted sum matches that input. New studies use 40 dB(A) ambient and initial road flows scaled to one thousandth of their previous assumed starting values. Source formulas and mitigation coefficients are unchanged. Inputs without the ambient condition retain the legacy background spectrum. This is a demonstration preset, not calibration to field readings.
