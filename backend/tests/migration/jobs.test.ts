import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { buildApp } from '../../src/app.js';
import { configuration } from '../../src/config.js';
import { JsonJobStore, type Job } from '../../src/jobs/store.js';
import { calculateInProcess, validateResult } from '../../src/jobs/runner.js';
import { engine } from '../../src/engine.js';
import { checksum } from '../../src/domain.js';

async function fixture(enableRunner = false) {
  const directory = await mkdtemp(join(tmpdir(), 'quietsense-jobs-')), config = { ...configuration({}), dataDirectory: directory };
  const jobs = new JsonJobStore(directory, config.projectId), app = await buildApp({ config, jobStore: jobs, logger: false, enableRunner });
  const path = `/api/v1/projects/${config.projectId}`, input = engine.defaultInput();
  const saved = await app.inject({ method: 'PATCH', url: path + '/draft', payload: { expectedRevision: 0, input } }); assert.equal(saved.statusCode, 200);
  return { app, jobs, config, directory, path, input, close: async () => { await app.close(); await rm(directory, { recursive: true, force: true }); } };
}

test('independent calculation process preserves engine results and terminates on cancellation', async () => {
  const input = engine.defaultInput(), progress: number[] = [];
  const result = await calculateInProcess(input, new AbortController().signal, p => progress.push(p));
  validateResult(input, result);
  const expected = engine.calculate(input);
  assert.deepEqual(result.grid, expected.grid); assert.deepEqual(result.receivers, expected.receivers); assert.equal(result.cost, expected.cost);
  assert.equal(progress[0], 0); assert.equal(progress.at(-1), 100);
  const bad = structuredClone(result); bad.grid[0].bands[0] = Infinity; assert.throws(() => validateResult(input, bad), /incomplete or nonfinite/);
  const controller = new AbortController(), pending = calculateInProcess(engine.studyInput(), controller.signal, () => {}); controller.abort();
  await assert.rejects(pending, /stopped/);
});

test('jobs persist across restart, fence stale workers, retry expired leases and preserve cancellation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'quietsense-leases-')), projectId = randomUUID();
  try {
    const store = new JsonJobStore(dir, projectId), input = engine.defaultInput(), now = new Date().toISOString();
    const job: Job = { id: randomUUID(), projectId, kind: 'preview', status: 'queued', input, inputHash: checksum(input), modelVersion: engine.VERSION, expectedRevision: 0, baselineId: null, attempts: 0, progress: 0, createdAt: now, updatedAt: now, idempotencyKey: 'same-request' };
    await store.create(job); assert.equal((await store.create({ ...job, id: randomUUID() })).id, job.id);
    await assert.rejects(store.create({ ...job, expectedRevision: 1 }), /Idempotency key/);
    const first = (await store.claim(5))!; await delay(15);
    const restarted = new JsonJobStore(dir, projectId), second = (await restarted.claim(5000))!;
    assert.equal(second.id, first.id); assert.equal(second.attempts, 2); assert.notEqual(second.token, first.token);
    assert.equal(await restarted.finish(first.id, first.token!, { invalid: true }), false);
    assert.equal(await restarted.pulse(second.id, second.token!, 5000, 33), true);
    await restarted.cancel(second.id); assert.equal(await restarted.finish(second.id, second.token!, { invalid: true }), false);
    assert.equal((await restarted.get(job.id))!.status, 'cancelled'); assert.equal(await restarted.claim(50), null);
    const retry = { ...job, id: randomUUID(), idempotencyKey: 'retry' }; await store.create(retry);
    for (let attempt = 1; attempt <= 3; attempt++) { const claim = (await store.claim(5000))!; assert.equal(claim.attempts, attempt); await store.finish(claim.id, claim.token!, undefined, 'test failure'); }
    assert.equal((await store.get(retry.id))!.status, 'failed'); assert.equal(await store.claim(50), null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('versioned job workflow commits immutable baseline, rejects stale runs and limits options transactionally', async () => {
  const f = await fixture();
  try {
    async function queue(kind: 'baseline' | 'preview', rev: number) {
      const response = await f.app.inject({ method: 'POST', url: f.path + '/jobs', payload: { kind, expectedRevision: rev, input: f.input } });
      assert.equal(response.statusCode, 202, response.body); return response.json().id;
    }
    async function finish(id: string) { const claimed = (await f.jobs.claim(5000))!; assert.equal(claimed.id, id); await f.jobs.finish(id, claimed.token!, engine.calculate(f.input)); }
    const baselineId = await queue('baseline', 1); await finish(baselineId);
    const locked = await f.app.inject({ method: 'POST', url: f.path + '/baseline', payload: { expectedRevision: 1, jobId: baselineId } }); assert.equal(locked.statusCode, 201, locked.body);
    const original = (await f.app.inject('/api/project')).json().baseline;
    assert.equal((await f.app.inject(`/api/v1/runs/${baselineId}/receivers/g0`)).statusCode, 200);
    assert.equal((await f.app.inject(`/api/v1/runs/${baselineId}/receivers/missing`)).statusCode, 404);
    const point=engine.pointReceiver(f.input,512.34,481.98);
    const atPoint=await f.app.inject(`/api/v1/runs/${baselineId}/receivers/${point.id}`);
    assert.equal(atPoint.statusCode,200,atPoint.body);
    assert.equal(atPoint.json().result.x,point.x);
    assert.equal(atPoint.json().result.dBA,engine.evaluate(original.input,point).dBA);
    assert.equal((await f.app.inject(`/api/v1/runs/${baselineId}/receivers/p_99999_0`)).statusCode,404);
    const stale = await queue('preview', 2); await finish(stale);
    await f.app.inject({ method: 'PATCH', url: f.path + '/draft', payload: { expectedRevision: 2, input: f.input } });
    const rejected = await f.app.inject({ method: 'POST', url: f.path + '/options', payload: { expectedRevision: 3, jobId: stale } }); assert.equal(rejected.statusCode, 409);
    for (let rev = 3; rev <= 5; rev++) {
      const id = await queue('preview', rev); await finish(id);
      const saved = await f.app.inject({ method: 'POST', url: f.path + '/options', payload: { expectedRevision: rev, jobId: id } }); assert.equal(saved.statusCode, 201, saved.body);
    }
    const fourth = await queue('preview', 6); await finish(fourth);
    assert.equal((await f.app.inject({ method: 'POST', url: f.path + '/options', payload: { expectedRevision: 6, jobId: fourth } })).json().error.code, 'OPTION_LIMIT');
    const comparisons = await f.app.inject(f.path + '/comparisons?receiverId=g0'); assert.equal(comparisons.statusCode, 200); assert.equal(comparisons.json().snapshots.length, 4);
    const report = await f.app.inject(f.path + '/report?receiverId=g0'); assert.equal(report.json().scope, 'active-study-single-receiver'); assert.equal(report.json().snapshots.length, 4);
    assert.equal(report.json().archivedStudies, undefined); assert.ok(report.headers['content-disposition']); assert.equal(report.json().snapshots[0].receiver.id, 'g0'); assert.equal(report.json().snapshots[0].results, undefined);
    assert.deepEqual((await f.app.inject('/api/project')).json().baseline, original);
    const pointReport=await f.app.inject(f.path+'/report?receiverId='+point.id);
    assert.equal(pointReport.statusCode,200,pointReport.body);
    assert.equal(pointReport.json().snapshots.length,4);
    for(const snapshot of pointReport.json().snapshots){assert.equal(snapshot.receiver.x,point.x);assert.equal(snapshot.receiver.y,point.y);assert.equal(snapshot.receiver.z,1.5);assert.equal(snapshot.receiver.derived,true);}
    const pointComparison=await f.app.inject(f.path+'/comparisons?receiverId='+point.id);
    assert.equal(pointComparison.statusCode,200,pointComparison.body);
    assert.equal(pointComparison.json().snapshots.length,4);
    assert.deepEqual((await f.app.inject('/api/project')).json().baseline,original);
    assert.equal((await f.app.inject('/api/v1/openapi.json')).json().paths['/api/v1/jobs/{jobId}'].get.summary.includes('progress'), true);
  } finally { await f.close(); }
});

test('HTTP runner publishes real progress/results; cancellation and queue limits expose no partial runs', async () => {
  const f = await fixture(true);
  try {
    const queued = await f.app.inject({ method: 'POST', url: f.path + '/jobs', headers: { 'idempotency-key': 'calculate' }, payload: { kind: 'baseline', expectedRevision: 1, input: f.input } });
    const id = queued.json().id; assert.equal(queued.statusCode, 202); assert.equal(queued.json().input, undefined);
    const duplicate = await f.app.inject({ method: 'POST', url: f.path + '/jobs', headers: { 'idempotency-key': 'calculate' }, payload: { kind: 'baseline', expectedRevision: 1, input: f.input } }); assert.equal(duplicate.json().id, id);
    let status = 'queued'; const deadline = Date.now() + 15_000;
    while (!['succeeded', 'failed'].includes(status) && Date.now() < deadline) { await delay(30); status = (await f.app.inject('/api/v1/jobs/' + id)).json().status; }
    assert.equal(status, 'succeeded'); assert.equal((await f.app.inject('/api/v1/runs/' + id)).json().gridReceivers, 380);
    assert.equal((await f.app.inject('/api/project')).json().baseline, null, 'calculations must not auto-commit a baseline');
    assert.equal((await f.app.inject({ method: 'POST', url: `/api/v1/jobs/${id}/cancel` })).json().status, 'succeeded');
    const largeInput = engine.studyInput();
    assert.equal((await f.app.inject({ method: 'PATCH', url: f.path + '/draft', payload: { expectedRevision: 1, input: largeInput } })).statusCode, 200);
    const runningId = (await f.app.inject({ method: 'POST', url: f.path + '/jobs', payload: { kind: 'preview', expectedRevision: 2, input: largeInput } })).json().id;
    let runningStatus = 'queued'; const runningDeadline = Date.now() + 5000;
    while (runningStatus === 'queued' && Date.now() < runningDeadline) { await delay(10); runningStatus = (await f.app.inject('/api/v1/jobs/' + runningId)).json().status; }
    assert.equal(runningStatus, 'running');
    assert.equal((await f.app.inject('/api/v1/health')).statusCode, 200, 'API remains responsive during a real Elmina calculation');
    assert.equal((await f.app.inject({ method: 'POST', url: `/api/v1/jobs/${runningId}/cancel` })).json().status, 'cancelled');
    assert.equal((await f.app.inject('/api/v1/runs/' + runningId)).statusCode, 409);
  } finally { await f.close(); }
  const paused = await fixture();
  try {
    const enqueue = () => paused.app.inject({ method: 'POST', url: paused.path + '/jobs', payload: { kind: 'preview', expectedRevision: 1, input: paused.input } });
    const first = (await enqueue()).json(); assert.equal((await paused.app.inject('/api/v1/runs/' + first.id)).statusCode, 409);
    const active = (await paused.jobs.claim(5000))!;
    assert.equal((await paused.app.inject({ method: 'POST', url: `/api/v1/jobs/${active.id}/cancel` })).json().status, 'cancelled');
    for (let i = 0; i < 8; i++) assert.equal((await enqueue()).statusCode, 202);
    assert.equal((await enqueue()).statusCode, 429);
    assert.equal((await paused.app.inject('/api/v1/jobs/' + randomUUID())).statusCode, 404);
  } finally { await paused.close(); }
});

test('concurrent baseline commits accept one run and preserve the winning snapshot', async () => {
  const f = await fixture();
  try {
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const response = await f.app.inject({ method: 'POST', url: f.path + '/jobs', payload: { kind: 'baseline', expectedRevision: 1, input: f.input } });
      ids.push(response.json().id);
      const claimed = (await f.jobs.claim(5000))!; await f.jobs.finish(claimed.id, claimed.token!, engine.calculate(f.input));
    }
    const results = await Promise.all(ids.map(jobId => f.app.inject({ method: 'POST', url: f.path + '/baseline', payload: { expectedRevision: 1, jobId } })));
    assert.deepEqual(results.map(r => r.statusCode).sort(), [201, 409]);
    const winner = results.find(r => r.statusCode === 201)!.json().snapshotId;
    const state = (await f.app.inject('/api/project')).json(); assert.equal(state.baseline.id, winner); assert.equal(state.revision, 2);
  } finally { await f.close(); }
});
