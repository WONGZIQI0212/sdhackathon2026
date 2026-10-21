# Barrier material comparison

The barrier editor compares three published product examples at the same selected
barrier position, rotation, length, height and grid receiver. It shows price status
and synthetic receiver noise reductions. Published product ratings appear in a
separate expandable reference, with specification and source links. They do not
drive the simulation. The examples are not interchangeable generic material
certifications.

Sources checked 2026-10-22:

| Material / product | Published specification and rating | Source |
| --- | --- | --- |
| Precast concrete / Aljema PAC-1 100/100 | 100 mm structural + 100 mm porous concrete; DLR 46 dB, UNE-EN 1793-2 | https://www.prefabricadosaljema.com/pantallas-acusticas/ |
| Metal / KAMCO Temporary Noise Barrier | 35 mm panel, 25 mm glasswool; STC 30; catalogue cites TÜV SÜD PSB Singapore testing | https://pgfglobal.com.my/wp-content/uploads/2025/07/KAMCO-Temporary-Noise-Barrier.pdf |
| Transparent / Alfakel ALFA PMMA | 15 mm PMMA; Rw 33 dB; manufacturer cites ISO 717-1 | https://www.alfakel.it/en/industrial-soundproofing/transparent-anti-noise-barriers-in-glass-and-pmma-alfa-glass/ |

These are manufacturer-published claims, not independently audited measurements.
The KAMCO example is temporary construction-site equipment, not a verified
permanent highway installation specification. DLR, STC and Rw are distinct metrics;
the UI does not rank them or subtract them from receiver levels.

No matching installed quotations were verified. All three prices are null and
display as `Quote required`. No assumed per-square-metre rates or automatic
material price changes remain. The barrier editor no longer exposes a manual
planning-cost input, and its inventory row also shows `Quote required`.
New barriers use 0 internally for compatibility with existing storage, not a
claim of free supply. Existing draft costs are preserved and may include past
assumptions; they are not verified quotations. Town totals remain sums of stored
planning costs and exclude unpriced items.

The `Other` custom-mitigation placement button has been removed from the palette.
Previously saved custom geometry remains readable, editable and removable;
no existing project data is deleted by this UI change. Barrier, tree and planting
tools retain their existing behavior.

## Synthetic simulation: model 0.3.4

At the user's request, the map now uses explicit synthetic material parameters.
Version 0.3.3 used a common geometry estimate; 0.3.4 intentionally distinguishes
materials for hackathon scenario exploration. It is not a validated TNM model.

| Material | Synthetic factor | Per-barrier, per-band attenuation cap |
| --- | --- | --- |
| Precast concrete | 1.0 | 15 dB |
| Metal acoustic panel | 0.8 | 12 dB |
| Transparent acoustic barrier | 2/3 | 10 dB |

The ordering, factors, caps, and geometry expression below are project assumptions,
not measured values, manufacturer specifications, FHWA coefficients, or a claim
that concrete outperforms metal/glass in all installations. Product DLR/STC/Rw
values are not converted into these factors.

For each source, attenuation applies only if the source-to-receiver line crosses
the enabled wall and the wall top exceeds the line of sight. Let `h` be the
positive clearance above that sight line and `k=0..5` the octave-band index:

```text
geometry[k] = 2.5 + 3 * log2(1 + h / 1 metre) + 0.9 * k
barrierAttenuation[k] = min(materialCap, geometry[k] * materialFactor)
```

This retains the existing simplified height/frequency expression. A short,
misplaced, disabled or insufficiently high wall does not get an automatic fixed
15/12/10 dB reduction. Other source and ground assumptions remain unchanged;
planting still uses the existing simplified path model. Combined intervention
attenuation retains the existing 22 dB per-source/per-band cap; this is also a
project assumption. Multiple barrier interaction and full diffraction/reflection
are not solved. Noise from all sources and background is summed as energy, so
the overall receiver reduction is not the same as a per-band material cap.

The comparison changes only this barrier's material and evaluates the same
receiver; reduction is versus removing only this barrier, keeping all other
inputs fixed. Values can coincide if the wall does not intercept a contributing
path, other noise dominates, combined caps are reached, or differences are below
display precision. The model does not force a visible difference in those cases.

### Reference and its limits

[FHWA Noise Barrier Design Handbook, sections 3.4 and 3.5](https://www.fhwa.dot.gov/Environment/noise/noise_barriers/design_construction/design/design03.cfm)
provides the physical/design context: line-of-sight obstruction, geometry,
diffraction, material transmission versus actual insertion loss, and energy
addition. Section 3.5.1/Table 4 describes 5 dB(A) as simple, 10 as attainable,
15 as very difficult, and 20 as nearly impossible. This informs the broad scale
of this demonstration only. It does **not** specify our material ordering,
the 12 dB metal cap, any of our factors, or the height/frequency expression.
Its overall A-weighted design guidance is not a source for our per-band values.

For a pitch: "We use a simplified screening model with synthetic material
profiles, informed by FHWA barrier-design principles. The differences are
illustrative; supplier/field validation is still required."

Historical snapshots are not rewritten. Cross-version comparisons must continue
to use backend compatibility checks; recalculate compatible snapshots for a new
comparison instead of relabeling old results.
Legacy timber and plain-steel IDs remain readable; only an already-selected legacy
material appears alongside the three current choices in its material selector.
Their synthetic factor/cap pairs are respectively 0.72/10 dB and 0.8/12 dB.
