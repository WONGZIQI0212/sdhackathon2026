import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../../src/app.js';
import { configuration } from '../../src/config.js';
import { JsonRepository } from '../../src/repositories/json.js';
import { importLegacy } from '../../src/imports/legacy.js';
import { engine, newProject } from '../../src/engine.js';
import { checksum, type StudyState } from '../../src/domain.js';

const directory = () => mkdtemp(join(tmpdir(), 'quietsense-foundation-'));
async function application() {
  const dataDirectory = await directory(), config = { ...configuration({}), dataDirectory };
  const repository = new JsonRepository(dataDirectory);
  return { app: await buildApp({ config, repository, logger: false }), config, repository };
}
test('versioned API and existing UI run against isolated storage with structured errors', async () => {
  const { app, config } = await application();
  try {
    assert.equal((await app.inject('/')).statusCode, 200);
    const health = await app.inject('/api/v1/health'); assert.equal(health.json().ok, true); assert.equal(health.json().model, engine.VERSION);
    assert.equal((await app.inject('/api/health')).json().ok, true);
    assert.equal((await app.inject('/api/v1/sites')).json().length, 2);
    const site = await app.inject('/api/v1/sites/elmina-central-park'); assert.ok(site.json().buildings > 700);
    const missing = await app.inject('/api/v1/sites/missing'); assert.equal(missing.statusCode, 404); assert.equal(missing.json().error.code, 'SITE_NOT_FOUND'); assert.ok(missing.json().error.requestId);
    assert.equal((await app.inject({ url: '/api/v1/health', headers: { origin: 'https://elsewhere.example' } })).statusCode, 403);
    const schema = (await app.inject('/api/v1/openapi.json')).json(); assert.ok(schema.paths['/api/v1/projects/{projectId}/draft']);
    const invalid = await app.inject({ method: 'PATCH', url: `/api/v1/projects/${config.projectId}/draft`, payload: { input: {} } });
    assert.equal(invalid.statusCode, 400); assert.equal(invalid.json().error.code, 'VALIDATION_ERROR');
    const wrongRevisionType = await app.inject({ method: 'PATCH', url: `/api/v1/projects/${config.projectId}/draft`, payload: { expectedRevision: '0', input: engine.defaultInput() } });
    assert.equal(wrongRevisionType.statusCode, 400);
    assert.equal((await app.inject('/api/v1/missing')).statusCode, 404);
  } finally { await app.close(); }
});
test('two edits with the same expected revision produce one success and one conflict, surviving restart', async () => {
  const { app, config } = await application();
  const url = `/api/v1/projects/${config.projectId}/draft`, input = engine.studyInput('demo');
  const results = await Promise.all(['Editor A', 'Editor B'].map(name => app.inject({ method: 'PATCH', url, payload: { expectedRevision: 0, input: { ...input, name } } })));
  assert.deepEqual(results.map(response => response.statusCode).sort(), [200, 409]);
  const saved = (await app.inject(`/api/v1/projects/${config.projectId}`)).json().state;
  assert.equal(saved.revision, 1);
  await app.close();
  const restarted = await buildApp({ config, logger: false });
  try { assert.deepEqual((await restarted.inject('/api/project')).json(), saved); }
  finally { await restarted.close(); }
});
test('legacy dry-run and import preserve archived studies and historical results without recalculation', async () => {
  const dir = await directory(), source = join(dir, 'source.json'), target = new JsonRepository(join(dir, 'imported'));
  const input = engine.defaultInput(), results = engine.calculate(input);
  const snapshot = { id: 'historic-baseline', input, results: { ...results, modelVersion: 'historic-model' }, createdAt: '2026-10-20T00:00:00Z' };
  const state: StudyState = { revision: 17, draft: input, baseline: snapshot, scenarios: [{ ...snapshot, id: 'historic-option', baselineId: snapshot.id }], archivedStudies: { 'elmina-central-park': { ...newProject(), revision: 8 } } };
  await writeFile(source, JSON.stringify({ title: 'Export', ...state })); const original = await readFile(source);
  const dryRun = await importLegacy(source, target); assert.equal(dryRun.mode, 'dry-run'); assert.equal(await target.read(), null);
  const applied = await importLegacy(source, target, true); assert.equal(applied.stateHash, checksum(state));
  assert.deepEqual(await target.read(), state); assert.deepEqual(await readFile(source), original);
  await assert.rejects(importLegacy(source, target, true), /empty target/);
  await writeFile(source, JSON.stringify({ ...state, scenarios: Array(4).fill(state.scenarios[0]) }));
  await assert.rejects(importLegacy(source), /option count/);
  const corrupted = structuredClone(state); corrupted.baseline!.results.grid[0].bands[0] = null;
  await writeFile(source, JSON.stringify(corrupted));
  await assert.rejects(importLegacy(source), /six finite bands/);
});
test('legacy compatibility previews remain unlocked and do not save studies', async () => {
  const { app, repository } = await application();
  try {
    const response = await app.inject({ method: 'POST', url: '/api/preview', headers: { accept: 'application/x-ndjson' }, payload: { input: engine.defaultInput() } });
    const events = response.body.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(events[0].percent, 0); assert.equal(events.at(-1).status, 200); assert.equal(events.at(-1).data.baselineId, null);
    assert.ok(events.at(-1).data.results.noiseSurface); assert.equal(await repository.read(), null);
  } finally { await app.close(); }
});
