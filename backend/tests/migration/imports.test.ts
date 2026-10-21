import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { engine } from '../../src/engine.js';
import { checksum } from '../../src/domain.js';
import { parseCsv, reviewCsv, reviewGeoJson } from '../../src/imports/validate.js';
import { ReviewedImports } from '../../src/imports/reviewed.js';
import { migrate } from '../../src/db/migrate.js';
import { PostgresRepository } from '../../src/repositories/postgres.js';
import { PostgresJobStore } from '../../src/jobs/store.js';
import { buildApp } from '../../src/app.js';
import { configuration } from '../../src/config.js';

const start = '2026-10-21T08:00:00+08:00', end = '2026-10-21T09:00:00+08:00';
const trafficHeader = 'segment_id,volume_vehicles_per_hour,speed_kmh,heavy_percent,interval_start,interval_end';
const traffic = trafficHeader + `\r\nr1,1200,50,6,${start},${end}\r\n`;
const metadata = { source: 'Explicit synthetic test fixture', sourceDate: '2026-10-21', licence: 'Test-only', method: 'Fixture; not a field survey', valueStatus: 'measured', crs: 'local-metres' };

test('CSV parses quoted commas/newlines and rejects ambiguous units, duplicates, malformed dates and invalid weather', () => {
  const rows = parseCsv('name,value\r\n"line one\nline two","a,""b"""\r\nnext,x');
  assert.equal(rows[0].line, 2); assert.equal(rows[1].line, 4); assert.equal(rows[0].values.value, 'a,"b"');
  assert.throws(() => parseCsv('name,name\na,b'), /unique/);
  assert.throws(() => parseCsv('name,value\n"unterminated,b'), /Unterminated/);
  assert.throws(() => parseCsv('name,value\n"a"b,c'), /closing quote/);
  assert.equal(reviewCsv('traffic', traffic, engine.defaultInput()).errors.length, 0);
  assert.ok(reviewCsv('traffic', traffic.replace('volume_vehicles_per_hour', 'daily_vehicles'), engine.defaultInput()).errors.length);
  assert.ok(reviewCsv('traffic', traffic + `r1,5,50,6,${start},${end}`, engine.defaultInput()).errors.some(e => e.message.includes('Duplicate')));
  assert.ok(reviewCsv('traffic', traffic.replace('r1,', 'unknown,'), engine.defaultInput()).errors.some(e => e.row === 2));
  assert.ok(reviewCsv('traffic', traffic.replaceAll('2026-10-21', '2026-02-30'), engine.defaultInput()).errors.length);
  const weather = `temperature_c,relative_humidity_percent,wind_from_deg,wind_speed_mps,interval_start,interval_end\n28,80,90,12,${start},${end}`;
  assert.ok(reviewCsv('weather', weather, engine.defaultInput()).errors.length);
});

test('geometry and source metadata survive JSONB key reordering without permitting geographic edits', () => {
  const input = engine.studyInput(), reorder = (v: any): any => Array.isArray(v) ? v.map(reorder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reorder(x)])) : v;
  assert.equal(checksum(engine.validate(reorder(input))), checksum(engine.validate(input)));
  const reference = randomUUID(); input.dataReferences = [reference]; input.dataWindow = { start, end };
  const validated = engine.validate(reorder(input)); assert.deepEqual(validated.dataReferences, [reference]); assert.equal(validated.dataWindow.start, '2026-10-21T00:00:00.000Z');
  const altered = structuredClone(input); altered.town.buildings[0].floors++;
  assert.throws(() => engine.validate(altered), /geometry must match/);
  assert.throws(() => engine.validate({ ...input, dataReferences: ['not-an-id'] }), /UUID/);
  const invalid = reviewGeoJson(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', id: 'r', properties: { kind: 'road' }, geometry: { type: 'LineString', coordinates: [[999, 3], [101, 3]] } }] }));
  assert.ok(invalid.errors.length);
});

async function fixture() {
  const url = process.env.TEST_DATABASE_URL!; await migrate(url);
  const id = randomUUID(), directory = await mkdtemp(join(tmpdir(), 'quietsense-reviewed-')), repository = new PostgresRepository(url, id), jobs = new PostgresJobStore(repository.pool, id);
  await repository.write({ revision: 1, draft: engine.defaultInput(), baseline: null, scenarios: [] }, 0);
  const config = { ...configuration({}), projectId: id, dataDirectory: directory, databaseUrl: url };
  const app = await buildApp({ config, repository, jobStore: jobs, enableRunner: false, logger: false }), path = `/api/v1/projects/${id}`;
  return { id, directory, repository, jobs, app, path, imports: new ReviewedImports(repository, directory),
    async close() {
      const client = await repository.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM imported_observations WHERE import_id IN (SELECT id FROM imports WHERE project_id=$1)', [id]);
        await client.query('DELETE FROM spatial_features WHERE dataset_id IN (SELECT dataset_id FROM imports WHERE project_id=$1)', [id]);
        const datasets = (await client.query('DELETE FROM imports WHERE project_id=$1 RETURNING dataset_id', [id])).rows.map(r => r.dataset_id).filter(Boolean);
        await client.query('DELETE FROM dataset_versions WHERE id=ANY($1::text[])', [datasets]);
        for (const table of ['simulation_jobs', 'snapshots', 'studies', 'project_states']) await client.query(`DELETE FROM ${table} WHERE project_id=$1`, [id]);
        await client.query('DELETE FROM projects WHERE id=$1', [id]); await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); await app.close(); await rm(directory, { recursive: true, force: true }); }
    } };
}

test('real reviewed traffic/weather imports apply transactionally and trace through a run, readings and scoped report', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const f = await fixture();
  try {
    const upload = async (kind: string, content: string, expectedRevision: number) => f.app.inject({ method: 'POST', url: f.path + '/imports', payload: { kind, filename: kind + '.csv', content, expectedRevision, metadata } });
    const before = checksum(await f.repository.read()), review = await upload('traffic', traffic, 1);
    assert.equal(review.statusCode, 201, review.body); assert.equal(review.json().status, 'review'); assert.equal(checksum(await f.repository.read()), before);
    const id = review.json().id, raw = await f.app.inject(f.path + `/imports/${id}/original`); assert.equal(raw.body, traffic);
    const commit = (importId: string, expectedRevision: number) => f.app.inject({ method: 'POST', url: f.path + `/imports/${importId}/commit`, payload: { expectedRevision, confirm: 'COMMIT IMPORT' } });
    assert.equal((await commit(id, 1)).statusCode, 200);
    assert.equal((await commit(id, 1)).json().committedRevision, 2, 'same commit retry is idempotent');
    let state = (await f.repository.read())!; assert.equal(state.revision, 2); assert.equal(state.draft.elements[0].volume, 1200); assert.equal(state.draft.conditions.traffic, 100); assert.deepEqual(state.draft.dataReferences, [id]);
    const weather = `temperature_c,relative_humidity_percent,wind_from_deg,wind_speed_mps,interval_start,interval_end\n28,80,90,2,${start},${end}`;
    const weatherId = (await upload('weather', weather, 2)).json().id; assert.equal((await commit(weatherId, 2)).statusCode, 200);
    state = (await f.repository.read())!; assert.equal(state.draft.conditions.windStrength, 2); assert.equal((await f.imports.trace(state.draft))[0].status, 'matches-imported-values');
    const modified = structuredClone(state.draft); modified.elements[0].volume++;
    assert.equal((await f.imports.trace(modified))[0].status, 'overridden-or-inactive');
    const queued = await f.app.inject({ method: 'POST', url: f.path + '/jobs', payload: { kind: 'baseline', expectedRevision: 3, input: state.draft } }); assert.equal(queued.statusCode, 202, queued.body);
    const job = (await f.jobs.claim(5000))!, results = engine.calculate(job.input); await f.jobs.finish(job.id, job.token!, results);
    const locked = await f.app.inject({ method: 'POST', url: f.path + '/baseline', payload: { expectedRevision: 3, jobId: job.id } }); assert.equal(locked.statusCode, 201, locked.body);
    const baseline = (await f.repository.read())!.baseline, point = results.grid[0];
    const header = 'receiver_id,x_m,y_m,height_m,interval_start,interval_end,metric,value_db,device,calibration_date';
    const measurement = [header,
      `g0,${point.x},${point.y},1.5,${start},${end},overall_dBA,${point.dBA - 1},Meter-A,2026-10-01`,
      `g0,${point.x},${point.y},1.5,${start},${end},LAeq,40,Meter-A,2026-10-01`,
      `g0,${point.x + 1},${point.y},1.5,${start},${end},overall_dBA,40,Meter-A,2026-10-01`,
      `g0,${point.x},${point.y},1.5,${start},2026-10-21T10:00:00+08:00,overall_dBA,40,Meter-A,2026-10-01`,
    ].join('\n');
    const measurementsId = (await upload('measurements', measurement, 4)).json().id; assert.equal((await commit(measurementsId, 4)).statusCode, 200);
    const comparison = await f.app.inject(f.path + '/measurement-comparisons?runId=' + job.id); assert.equal(comparison.statusCode, 200, comparison.body);
    assert.deepEqual(comparison.json().coverage, { total: 4, matched: 1, excluded: 3 }); assert.ok(Math.abs(comparison.json().statistics.bias - 1) < 1e-10);
    assert.deepEqual(comparison.json().rows.slice(1).map((r: any) => r.excludedReason), ['METRIC_MISMATCH', 'POSITION_OR_HEIGHT_MISMATCH', 'INTERVAL_MISMATCH']);
    const report = (await f.app.inject(f.path + '/report?receiverId=g0')).json(); assert.equal(report.snapshots[0].modelInputSources.length, 2); assert.ok(report.snapshots[0].dataWindow);
    assert.deepEqual((await f.repository.read())!.baseline, baseline);
    const other = await f.app.inject(`/api/v1/projects/${randomUUID()}/imports/${id}`); assert.equal(other.statusCode, 404);
    assert.equal((await f.app.inject(f.path + '/datasets')).json().length, 3);
  } finally { await f.close(); }
});

test('real GeoJSON review rejects self-intersections and commits immutable queryable spatial versions without activating geometry', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const f = await fixture();
  try {
    const body = (coordinates: number[][], kind = 'building', type = 'Polygon') => ({ kind: 'geojson', expectedRevision: 1, filename: 'context.geojson', metadata: { ...metadata, crs: 'EPSG:4326' },
      content: JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', id: 'feature-1', properties: { kind }, geometry: { type, coordinates: type === 'Polygon' ? [coordinates] : coordinates } }] }) });
    const invalid = await f.app.inject({ method: 'POST', url: f.path + '/imports', payload: body([[101, 3], [101.001, 3.001], [101.001, 3], [101, 3.001], [101, 3]]) });
    assert.equal(invalid.json().status, 'rejected'); assert.equal(invalid.json().errors[0].feature, 1);
    const rejected = await f.app.inject({ method: 'POST', url: f.path + `/imports/${invalid.json().id}/commit`, payload: { expectedRevision: 1, confirm: 'COMMIT IMPORT' } }); assert.equal(rejected.statusCode, 422);
    const before = (await f.repository.read())!.draft;
    const good = await f.app.inject({ method: 'POST', url: f.path + '/imports', payload: body([[101, 3], [101.001, 3.001]], 'road', 'LineString') }); assert.equal(good.json().status, 'review', good.body);
    const committed = await f.app.inject({ method: 'POST', url: f.path + `/imports/${good.json().id}/commit`, payload: { expectedRevision: 1, confirm: 'COMMIT IMPORT' } }); assert.equal(committed.statusCode, 200, committed.body);
    const datasetId = committed.json().datasetId;
    const features = await f.app.inject(f.path + `/datasets/${datasetId}/features?bbox=100,2,102,4&limit=10`); assert.equal(features.statusCode, 200, features.body); assert.equal(features.json().features.length, 1);
    assert.equal((await f.app.inject(f.path + `/datasets/${datasetId}/features?bbox=0,0,1,1`)).json().features.length, 0);
    assert.equal((await f.app.inject(f.path + `/datasets/${datasetId}/features?bbox=2,2,1,1`)).statusCode, 400);
    assert.deepEqual((await f.repository.read())!.draft, before);
  } finally { await f.close(); }
});

test('stale reviews, altered originals, oversized and malformed imports cannot corrupt a real study', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const f = await fixture();
  try {
    const payload = { kind: 'traffic', filename: 'traffic.csv', content: traffic, expectedRevision: 1, metadata };
    const review = (await f.app.inject({ method: 'POST', url: f.path + '/imports', payload })).json();
    const raw = await f.imports.get(review.id), rawPath = join(f.directory, 'imports', raw.raw_file), original = await readFile(rawPath);
    await writeFile(rawPath, 'changed');
    const commit = () => f.app.inject({ method: 'POST', url: f.path + `/imports/${review.id}/commit`, payload: { expectedRevision: 1, confirm: 'COMMIT IMPORT' } });
    assert.equal((await commit()).json().error.code, 'IMPORT_SOURCE_CHANGED'); await writeFile(rawPath, original);
    await f.app.inject({ method: 'PATCH', url: f.path + '/draft', payload: { expectedRevision: 1, input: engine.defaultInput() } });
    assert.equal((await commit()).statusCode, 409); assert.equal((await f.repository.read())!.revision, 2);
    assert.equal((await f.app.inject({ method: 'POST', url: f.path + '/imports', payload: { ...payload, expectedRevision: 2, content: 'x'.repeat(1_000_001) } })).statusCode, 413);
    const bad = await f.app.inject({ method: 'POST', url: f.path + '/imports', payload: { ...payload, expectedRevision: 2, content: traffic.replace('1200', 'not-a-number') } });
    assert.equal(bad.json().status, 'rejected'); assert.equal((await f.repository.read())!.revision, 2);
    assert.equal((await f.repository.pool.query('SELECT count(*)::int AS n FROM imported_observations WHERE import_id=$1', [bad.json().id])).rows[0].n, 0);
  } finally { await f.close(); }
});
