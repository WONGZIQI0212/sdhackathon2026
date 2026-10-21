# Project architecture

QuietSense has a static browser application and a native Node.js/TypeScript backend. A legacy Node entrypoint and a generated hosted Worker share compatibility logic. Setup and operation are consolidated in [backend.md](backend.md); request contracts live in [api.md](api.md).

## Source layout

```text
backend/
  src/
    server.ts                Native process entrypoint
    app.ts                   Fastify assembly, base routes and compatibility adapter
    config.ts                Environment and repository paths
    domain.ts                Shared types, errors, checksums and lifecycle checks
    engine.ts                Bridge to the shared calculation/lifecycle modules
    jobs/
      routes.ts              Jobs, runs, baseline/options, comparisons and reports
      runner.ts              Scheduling, child processes, cancellation and leases
      calculator.cjs         Calculation child entrypoint
      store.ts               JSON/PostgreSQL job persistence
    imports/
      routes.ts              Reviewed-import and field-comparison endpoints
      reviewed.ts            Import storage, review, commit and provenance
      validate.ts            CSV/GeoJSON validation
      legacy.ts, cli.ts      Existing-study import and command-line entrypoint
    repositories/            JSON/PostgreSQL project-state adapters
    db/                      PostgreSQL/PostGIS SQL migrations, migrate and seed commands
  lib/service.mjs            Shared legacy study lifecycle
  server.cjs                 Legacy local HTTP entrypoint
  scripts/                   Worker bundle and geographic-data tools
  examples/imports/          Blank CSV headers
  drizzle/                   Hosted D1 migrations, separate from PostgreSQL
  pgadmin/                   Local database-browser server definition
  dist/                      Generated Worker and hosting metadata
  tests/                     Legacy/Worker tests and native integration tests
frontend/
  public/
    index.html, app.js       Page and interaction/state orchestration
    backend-client.js        Capability discovery, revisions and durable-job client
    model.js                 Shared deterministic screening calculation engine
    city.js                  Map interactions and rendering coordination
    map-geometry.js          Coordinate and editable-geometry operations
    neighborhood-3d.js       Detailed scene geometry
    report.js                Readable report formatting
    elmina.js                Bundled geographic dataset
    vendor/                  Third-party browser dependencies and licences
  tests/                     Calculation, rendering, receiver and report checks
docs/
  backend.md                 Main backend setup/development/operations guide
  api.md                     Implemented API inventory
  architecture.md            Current source boundaries
  project-structure.json     Active source/configuration paths
  plans/                     Historical design plans
scripts/check-structure.cjs   Verify implemented paths exist
```

Historical empty React/Python scaffold directories may remain in older checkouts. They are not current runtime modules and are not required by the structure check. Do not add placeholder services to make the working architecture appear more complete.

## Request and calculation flow

The browser discovers native capabilities, saves a validated draft revision, submits a calculation job and polls progress. Successful calculations become saved baselines/options only through explicit commits. The native scheduler launches the shared JavaScript engine in a separate child process so calculations do not block ordinary API reads. Cancellation and lease fencing prevent stopped or obsolete work publishing results.

Route modules validate requests and enforce lifecycle rules. Repositories enforce revision checks and persistence transactions. Saved baseline/options retain complete input/result snapshots and model versions. Reviewed imports retain original private files, checksums and explicit commit records. Imported map context does not automatically replace the bundled study geometry.

The shared model has no database or network access. Browser decoration and detailed rendering remain separate from calculation inputs. A calculated preview does not imply a committed option; the frontend and backend both preserve that distinction.

## Runtime and data separation

Native PostgreSQL/PostGIS is the database-backed runtime; native JSON is a single-process development alternative. Legacy JSON uses a different file. The hosted Worker is generated from shared browser assets and legacy service logic and uses a D1 binding; it does not provide the entire native versioned API. See [runtime choices](backend.md#runtime-choices).

Local state, imported originals, logs, backups and temporary checks stay under ignored runtime/data paths. Generated deployment assets are rebuilt with `npm run build`. Existing source snapshots are not silently recalculated during migration or source reorganization.

## Check the layout

```powershell
npm run check:structure
```

This checks implemented paths in [project-structure.json](project-structure.json). Runtime tests, database integration and model validity are separate concerns.
