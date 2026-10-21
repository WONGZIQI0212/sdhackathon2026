import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { ApiError, checkState, checksum, type StudyState, type Snapshot } from '../domain.js';
import type { ProjectRepository } from './repository.js';

export class PostgresRepository implements ProjectRepository {
  kind = 'PostgreSQL/PostGIS';
  readonly pool: Pool;
  constructor(connectionString: string, readonly projectId: string) {
    this.pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
    this.pool.on('error', () => {}); // Per-request errors are reported through the API; do not expose connection strings.
  }
  async initialize(client: PoolClient) {
    await client.query('INSERT INTO projects(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING', [this.projectId, 'QuietSense development project']);
    await client.query('INSERT INTO project_states(project_id,revision,payload) VALUES($1,0,NULL) ON CONFLICT DO NOTHING', [this.projectId]);
  }
  async read(): Promise<StudyState | null> {
    const result = await this.pool.query('SELECT payload FROM project_states WHERE project_id=$1', [this.projectId]);
    const value = result.rows[0]?.payload ?? null; if (value) checkState(value); return value;
  }
  private async projectStudies(client: PoolClient, value: StudyState) {
    await client.query('UPDATE studies SET is_active=false WHERE project_id=$1', [this.projectId]);
    const states = [...Object.values(value.archivedStudies || {}).map(state => ({ state, active: false })), { state: value, active: true }];
    for (const { state, active } of states) {
      const site = state.draft.studyId || 'demo', lifecycle = site + ':' + (state.baseline?.id || 'unlocked');
      const study = await client.query(`INSERT INTO studies(id,project_id,lifecycle_key,site_id,revision,draft,is_active)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(project_id,lifecycle_key)
        DO UPDATE SET revision=excluded.revision,draft=excluded.draft,is_active=excluded.is_active RETURNING id`,
      [randomUUID(), this.projectId, lifecycle, site, state.revision, state.draft, active]);
      const studyId = study.rows[0].id;
      const existing = await client.query('SELECT id,snapshot_hash FROM snapshots WHERE study_id=$1', [studyId]);
      const hashes = new Map(existing.rows.map(row => [row.id, row.snapshot_hash]));
      for (const snapshot of [state.baseline, ...state.scenarios].filter(Boolean) as Snapshot[]) {
        if (hashes.has(snapshot.id) && hashes.get(snapshot.id) !== checksum(snapshot))
          throw new ApiError('IMMUTABLE_SNAPSHOT', 'A saved snapshot cannot be overwritten.', 409);
      }
      // Slot reallocation after deletion must be atomic, including the three-option constraint.
      await client.query("DELETE FROM snapshots WHERE study_id=$1 AND kind='option'", [studyId]);
      if (state.baseline) await this.insertSnapshot(client, studyId, state.baseline, null);
      for (let i = 0; i < state.scenarios.length; i++) await this.insertSnapshot(client, studyId, state.scenarios[i], i + 1);
    }
  }
  private async insertSnapshot(client: PoolClient, studyId: string, snapshot: Snapshot, slot: number | null) {
    await client.query(`INSERT INTO snapshots(project_id,id,study_id,kind,slot,baseline_id,model_version,input_hash,snapshot_hash,payload,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(project_id,id) DO NOTHING`,
    [this.projectId, snapshot.id, studyId, slot === null ? 'baseline' : 'option', slot, slot === null ? null : snapshot.baselineId,
      snapshot.results.modelVersion || 'legacy-unknown', checksum(snapshot.input), checksum(snapshot), snapshot,
      snapshot.createdAt || snapshot.results.calculatedAt || new Date(0).toISOString()]);
  }
  async writeInTransaction(client: PoolClient, value: StudyState, expectedRevision: number | null) {
      checkState(value); await this.initialize(client);
      const result = await client.query('SELECT revision,payload FROM project_states WHERE project_id=$1 FOR UPDATE', [this.projectId]);
      const previous = result.rows[0];
      if (expectedRevision === null ? previous.payload !== null : Number(previous.revision) !== expectedRevision || value.revision !== expectedRevision + 1)
        throw new ApiError(expectedRevision === null ? 'IMPORT_TARGET_EXISTS' : 'REVISION_CONFLICT', 'Target is not empty or study revision changed.', 409);
      await this.projectStudies(client, value);
      await client.query('UPDATE project_states SET revision=$2,payload=$3 WHERE project_id=$1', [this.projectId, value.revision, value]);
      await client.query('UPDATE projects SET updated_at=now() WHERE id=$1', [this.projectId]);
  }
  private async commit(value: StudyState, expectedRevision: number | null) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.writeInTransaction(client, value, expectedRevision);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  async write(value: StudyState, expectedRevision: number) { await this.commit(value, expectedRevision); }
  async importState(value: StudyState) { await this.commit(value, null); }
  async health() { await this.pool.query('SELECT PostGIS_Version()'); await this.pool.query('SELECT revision FROM project_states LIMIT 0'); }
  async close() { await this.pool.end(); }
}
