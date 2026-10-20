import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../src/db/migrate.js';
import { PostgresRepository } from '../../src/repositories/postgres.js';
import { engine } from '../../src/engine.js';
import type { StudyState } from '../../src/domain.js';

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
