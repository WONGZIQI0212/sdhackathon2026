# Project purpose and scope

## Problem and purpose

Road traffic and other urban noise sources can affect residential comfort. Exposure varies with distance from roads, floor height, façade direction, barriers, and window conditions. QuietSense adds acoustic comparison to early planning, helping users explore interventions with visible assumptions and uncertainty.

The system supports decisions; it does not replace certified acoustic assessments or professional advice.

## Stakeholders

| Stakeholder | Need |
| --- | --- |
| Property developers | Compare layouts and mitigation options before construction decisions are locked in. |
| Urban planners and local authorities | Identify potentially exposed areas and façades and compare scenarios. |
| Residents and homebuyers | Understand estimates by building, floor, façade, and stated comfort preferences. |
| Acoustic and environmental consultants | Review assumptions and identify where detailed assessment is needed. |
| Project team and administrators | Manage project data, model settings, reference sources, and eventual user access. |

## Requirements and current scope

The hackathon minimum is one neighborhood, road-based noise sources, a baseline map, barrier and planting scenarios, floor/façade comparison for one building, and comparison of up to three options.

| Requirement | Current prototype | Planned extension |
| --- | --- | --- |
| Study-area selection | Bundled Elmina real-map study and a synthetic demonstration. | Arbitrary geographic uploads and additional neighborhoods. |
| Town and building model | Interactive 3D perspective view with imported Elmina footprints, curved roads, green/water areas, planting, and receivers. | Verified building heights and richer spatial imports. |
| Traffic inputs | Editable volume, speed, heavy-vehicle share, and global conditions. | Measured traffic datasets and richer source inputs. |
| Receiver selection | Outdoor grid and building floor/façade receivers. | Indoor receivers and window-condition modeling. |
| Baseline estimate | Locked baseline with octave-band and overall A-weighted results. | More detailed, calibrated acoustic calculations. |
| Intervention scenarios | Roads, barriers, trees, planting belts, bamboo belts, and playground activity. | Window upgrades and additional source/intervention types. |
| Scenario comparison | Baseline and up to three saved options, receiver-level changes, and indicative costs. | Affected-home summaries and broader planning metrics. |
| Sensory preference profile | Outside the current MVP scope. | Explainable comfort rankings based on stated preferences. |
| Uncertainty and assumptions | Model notes, limitations, and an illustrative sensitivity range. | Supported best, central, and worst estimates. |
| Validation view | Reviewed field-reading imports and compatible-metric comparisons, with explicit exclusions. | Independent local model calibration and field validation. |
| Report export | Readable HTML reports, print-to-PDF, and a separate full JSON backup. | Further report customization. |

Future preference scores must explain their factors and must not be presented as diagnoses or health assessments.

## Impact and success criteria

QuietSense aims to provide earlier design feedback, clearer intervention comparisons, more informed home selection, inclusive planning through stated comfort preferences, and transparent communication of evidence and uncertainty.

As defined in the requirements, prototype success means a user can select a building, compare floors and façades, apply at least two interventions, and understand how results depend on assumptions and uncertainty.

Future work includes measured-data validation, explainable comfort profiles, additional neighborhoods, indoor estimates, budget optimization, building information models, and more detailed acoustic engines.

See the [user guide](README.md) for normal use and the [backend guide](backend.md) for runtime-specific capabilities. Reviewed field-reading imports and compatible-metric comparisons are implemented in the native PostgreSQL runtime; independent calibration and field validation remain future work.
