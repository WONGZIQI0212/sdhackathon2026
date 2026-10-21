import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../../src/app.js';
import { configuration } from '../../src/config.js';
import { JsonRepository } from '../../src/repositories/json.js';
import { engine } from '../../src/engine.js';
import { checksum } from '../../src/domain.js';
const Client = createRequire(import.meta.url)('../../../frontend/public/backend-client.js');

test('browser client uses durable APIs for previews/baseline/options/cancellation and recovers interrupted work without auto-saving', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'quietsense-client-')), config = { ...configuration({}), dataDirectory: directory }, repository = new JsonRepository(directory);
  await repository.write({ revision: 1, draft: engine.defaultInput(), baseline: null, scenarios: [] }, 0);
  const app = await buildApp({ config, repository, logger: false }), cache = new Map();
  const storage = { getItem: (k: string) => cache.get(k) || null, setItem: (k: string, v: string) => cache.set(k, v), removeItem: (k: string) => cache.delete(k) };
  let networkInterrupted = false;
  const fetcher = async (url: string, options: any) => {
    if (networkInterrupted && /^\/api\/v1\/jobs\//.test(url)) throw Error('Simulated connection loss');
    const result = await app.inject({ method: options.method, url, headers: options.headers, ...(options.body ? { payload: options.body } : {}) });
    return { ok: result.statusCode < 400, status: result.statusCode, json: async () => result.json() };
  };
  const client = new Client({ fetch: fetcher, storage, pollMs: 10, normalize: (input: any) => engine.validate(input) });
  try {
    assert.equal(await client.connect(), true); assert.equal(client.capabilities.reviewedImports, false);
    const draft = structuredClone(client.state.draft), preview = await client.calculate('preview', draft);
    assert.equal(preview.results.grid.length, 380); assert.equal((await repository.read())!.revision, 1);
    assert.equal(client.remembered().id, preview.id);
    const baseline = await client.calculate('baseline', draft); assert.ok(baseline.baseline); assert.equal(baseline.revision, 2); const original = checksum(baseline.baseline);
    draft.elements.push({ ...engine.defaults('barrier', 500, 430), id: 'wall' });
    const option = await client.calculate('option', draft); assert.equal(option.scenarios.length, 1); assert.equal(checksum(option.baseline), original);
    const controller = new AbortController();
    await assert.rejects(client.calculate('preview', draft, { signal: controller.signal, onJob: () => controller.abort() }), (e: any) => e.code === 'CALCULATION_CANCELLED');
    networkInterrupted = true;
    await assert.rejects(client.calculate('option', draft), /connection loss/); assert.ok(client.remembered());
    networkInterrupted = false;
    const restarted = new Client({ fetch: fetcher, storage, pollMs: 10, normalize: (input: any) => engine.validate(input) });
    await restarted.connect(); const recovered = await restarted.recover(); assert.ok(recovered.results.grid.length); assert.match(recovered.name, /not saved/);
    assert.equal((await repository.read())!.scenarios.length, 1); assert.equal(checksum((await repository.read())!.baseline), original);
    assert.equal((await app.inject(`/api/v1/runs/${recovered.id}/snapshot`)).statusCode, 200);
  } finally { await app.close(); await rm(directory, { recursive: true, force: true }); }
});
