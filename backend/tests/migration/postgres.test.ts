import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../src/db/migrate.js';
import { PostgresRepository } from '../../src/repositories/postgres.js';
import { engine } from '../../src/engine.js';
import type { StudyState } from '../../src/domain.js';
import { PostgresJobStore, type Job } from '../../src/jobs/store.js';

// Point only at a disposable test database. No test connects to DATABASE_URL implicitly.
test('real PostgreSQL/PostGIS migrations, concurrent CAS, normalized snapshots, and restart persistence', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const url = process.env.TEST_DATABASE_URL!; await migrate(url); await migrate(url);
  const id = randomUUID(), first = new PostgresRepository(url, id), second = new PostgresRepository(url, id);
  try {
    await first.health(); const input = engine.defaultInput();
    const draft: StudyState = { revision: 1, draft: input, baseline: null, scenarios: [] };
    const raced = await Promise.allSettled([first.write(draft, 0), second.write(draft, 0)]);
    assert.equal(raced.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal((await second.read())?.revision, 1);
    const results = engine.calculate(input), baseline = { id: randomUUID(), input, results, createdAt: new Date().toISOString() };
    await first.write({ ...draft, revision: 2, baseline }, 1);
    const normalized = await first.pool.query('SELECT payload FROM snapshots WHERE project_id=$1', [id]);
    assert.deepEqual(normalized.rows[0].payload, baseline);
    await assert.rejects(first.write({ ...draft, revision: 3, baseline: { ...baseline, results: { ...results, cost: 99 } } }, 2), /cannot be overwritten/);
    assert.equal((await second.read())?.revision, 2);
  } finally {
    await first.pool.query('DELETE FROM snapshots WHERE project_id=$1', [id]);
    await first.pool.query('DELETE FROM studies WHERE project_id=$1', [id]);
    await first.pool.query('DELETE FROM project_states WHERE project_id=$1', [id]);
    await first.pool.query('DELETE FROM projects WHERE id=$1', [id]);
    await first.close(); await second.close();
  }
});

test('real PostgreSQL jobs use exclusive claims, idempotent submission, cancellation and lease fencing', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const url = process.env.TEST_DATABASE_URL!; await migrate(url);
  const projectId = randomUUID(), repository = new PostgresRepository(url, projectId), other = new PostgresRepository(url, projectId);
  const first = new PostgresJobStore(repository.pool, projectId), second = new PostgresJobStore(other.pool, projectId);
  try {
    await first.health(); const now = new Date().toISOString(), input = engine.defaultInput();
    const job: Job = { id: randomUUID(), projectId, kind: 'preview', input, inputHash: 'test-input', modelVersion: engine.VERSION, expectedRevision: 0, baselineId: null, status: 'queued', attempts: 0, progress: 0, createdAt: now, updatedAt: now, idempotencyKey: 'submit-once' };
    const submissions = await Promise.all([first.create(job), second.create({ ...job, id: randomUUID() })]);
    assert.equal(submissions[0].id, submissions[1].id);
    const claims = await Promise.all([first.claim(5000), second.claim(5000)]); assert.equal(claims.filter(Boolean).length, 1);
    const claim = claims.find(Boolean)!; assert.equal(await first.pulse(claim.id, claim.token!, 5000, 42), true);
    assert.equal(await second.finish(claim.id, randomUUID(), { invalid: true }), false);
    await second.cancel(claim.id); assert.equal(await first.finish(claim.id, claim.token!, { invalid: true }), false);
    assert.equal((await first.get(claim.id))!.status, 'cancelled');
    const recover = await first.create({ ...job, id: randomUUID(), idempotencyKey: 'recover' });
    const expired = (await first.claim(5000))!;
    await repository.pool.query("UPDATE simulation_jobs SET lease_until=now()-interval '1 second' WHERE id=$1", [recover.id]);
    const reclaimed = (await second.claim(5000))!; assert.equal(reclaimed.attempts, 2); assert.notEqual(reclaimed.token, expired.token);
    assert.equal(await first.finish(expired.id, expired.token!, { invalid: true }), false);
    assert.equal(await second.finish(reclaimed.id, reclaimed.token!, engine.calculate(input)), true);
    assert.equal((await first.get(recover.id))!.status, 'succeeded');
  } finally {
    await repository.pool.query('DELETE FROM simulation_jobs WHERE project_id=$1', [projectId]);
    await repository.pool.query('DELETE FROM projects WHERE id=$1', [projectId]);
    await repository.close(); await other.close();
  }
});
