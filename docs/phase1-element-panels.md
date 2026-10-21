# Phase 1: element panels

Based on GitHub main commit `addffd2` (backend foundation and frontend relocation).

The active frontend remains in `frontend/public/`. Run `npm start` at the repository root for the existing local application. The new Fastify backend foundation is preserved.

The Town editor has two keyboard-accessible tabs:

- **Town elements:** roads and playgrounds.
- **Noise mitigation:** barriers, single trees, tree belts, bamboo and Other.

Only the palette and inventory are filtered; switching tabs does not disable or remove anything on the map. Each tab remembers its selected element and placement tool. Picking an element on the map opens its category. Valid editor changes are applied before switching; invalid fields keep the current editor open.

The shared bottom editor remains. Roads retain traffic and width fields, mapped road paths remain fixed, barriers expose length/height/material, and planting exposes appropriate belt dimensions or visual canopy diameter. Playgrounds have editable footprint dimensions. Other creates a named rectangular volume or cylinder with editable position, rotation, dimensions, height and cost. These shapes can be moved, rotated, disabled, deleted and restored using the current map workflow.

Custom geometry persists through the existing shared validation and backend draft storage. It has no custom acoustic attenuation/reflection until Phase 2 parameters and formulas are supplied. Playground footprint and tree canopy edits change visual geometry; the existing source/planting assumptions remain in effect. No source coefficients, propagation equations or loading workflow were replaced in Phase 1.

## Verification

The root Node test suite passes 51 of 52 checks, including four new custom-geometry/rendering/storage checks. The remaining split-Unicode HTTP request test returns HTTP 400 on both untouched `addffd2` and this version in the current environment; it is an inherited failure. Syntax checks and the hosted Worker build pass. Browser checks cover category filtering, empty inventory, remembered selection and tool, applying edits on tab switch, rejecting invalid geometry, keyboard tab navigation, shape-dependent fields and playground dimensions. The PostgreSQL-backed Fastify service is preserved but was not provisioned or integration-tested for this frontend task.

## Phase 2 inputs needed

Provide the intended dataset files or URLs, source dates/licenses, vehicle classes and hourly flow/speed inputs, playground activity/source levels, and mitigation properties with units and frequency bands. Include the calculation formulas and references, intended assessment period and receiver height. Define which effects represent absorption, shielding/diffraction or reflection rather than assigning the same reduction to every object. The map calculation indicator and completion message can then be integrated with the actual calculation lifecycle.
