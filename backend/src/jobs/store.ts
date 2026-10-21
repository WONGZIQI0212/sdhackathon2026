import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ApiError, Gate, type Input } from '../domain.js';

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export interface Job {
  id: string; projectId: string; kind: 'baseline' | 'preview'; status: JobStatus;
  input: Input; inputHash: string; modelVersion: string; expectedRevision: number;
  baselineId: string | null; createdAt: string; updatedAt: string;
  attempts: number; progress: number; token?: string; leaseUntil?: number;
  idempotencyKey?: string; result?: Record<string, any>; error?: string;
}
export interface JobStore {
  create(job: Job): Promise<Job>;
  get(id: string): Promise<Job | null>;
  claim(leaseMs: number): Promise<Job | null>;
  pulse(id: string, token: string, leaseMs: number, progress: number): Promise<boolean>;
  finish(id: string, token: string, result?: Record<string, any>, error?: string): Promise<boolean>;
  cancel(id: string): Promise<Job | null>;
  health(): Promise<void>;
}
const MAX_ATTEMPTS = 3, MAX_PENDING = 8;
function existingJob(jobs: Job[], job: Job) {
  const existing = job.idempotencyKey && jobs.find(j => j.idempotencyKey === job.idempotencyKey);
  if (existing) {
    if (existing.inputHash !== job.inputHash || existing.kind !== job.kind || existing.expectedRevision !== job.expectedRevision || existing.baselineId !== job.baselineId)
      throw new ApiError('IDEMPOTENCY_CONFLICT', 'Idempotency key was already used for a different request.', 409);
    return existing;
  }
  if (jobs.filter(j => ['queued', 'running'].includes(j.status)).length >= MAX_PENDING)
    throw new ApiError('QUEUE_LIMIT', 'This project already has eight pending calculations.', 429);
  return null;
}

// Atomic development persistence; deliberately limited to one API process per directory.
export class JsonJobStore implements JobStore {
  private gate = new Gate();
  private file: string;
  constructor(private directory: string, private projectId: string) { this.file = join(directory, 'jobs.json'); }
  private async read(): Promise<Job[]> {
    try { return JSON.parse(await readFile(this.file, 'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
  }
  private async update<T>(action: (jobs: Job[]) => T): Promise<T> {
    const release = await this.gate.acquire();
    try {
      const jobs = await this.read(), result = action(jobs);
      await mkdir(this.directory, { recursive: true });
      const temporary = this.file + '.' + randomUUID() + '.tmp';
      try { await writeFile(temporary, JSON.stringify(jobs), { flag: 'wx' }); await rename(temporary, this.file); }
      finally { await unlink(temporary).catch(e => { if (e.code !== 'ENOENT') throw e; }); }
      return structuredClone(result);
    } finally { release(); }
  }
  async create(job: Job) { return this.update(jobs => { const previous = existingJob(jobs.filter(j => j.projectId === this.projectId), job); if (previous) return previous; jobs.push(job); return job; }); }
  async get(id: string) { return (await this.read()).find(j => j.id === id && j.projectId === this.projectId) || null; }
  async claim(leaseMs: number) {
    // Avoid rewriting an idle store on every poll.
    const eligible = (j: Job) => j.projectId === this.projectId && (j.status === 'queued' || j.status === 'running' && (j.leaseUntil || 0) <= Date.now());
    if (!(await this.read()).some(eligible)) return null;
    return this.update(jobs => {
      for (const job of jobs.filter(eligible)) {
        if (job.attempts >= MAX_ATTEMPTS) { job.status = 'failed'; job.error = 'Worker lease expired after three attempts.'; job.updatedAt = new Date().toISOString(); continue; }
        Object.assign(job, { status: 'running', token: randomUUID(), leaseUntil: Date.now() + leaseMs, attempts: job.attempts + 1, progress: 0, updatedAt: new Date().toISOString() });
        return job;
      }
      return null;
    });
  }
  async pulse(id: string, token: string, leaseMs: number, progress: number) {
    return this.update(jobs => {
      const job = jobs.find(j => j.id === id && j.projectId === this.projectId && j.status === 'running' && j.token === token && (j.leaseUntil || 0) > Date.now());
      if (!job) return false;
      job.leaseUntil = Date.now() + leaseMs; job.progress = progress; job.updatedAt = new Date().toISOString(); return true;
    });
  }
  async finish(id: string, token: string, result?: Record<string, any>, error?: string) {
    return this.update(jobs => {
      const job = jobs.find(j => j.id === id && j.projectId === this.projectId && j.status === 'running' && j.token === token && (j.leaseUntil || 0) > Date.now());
      if (!job) return false;
      job.status = result ? 'succeeded' : job.attempts < MAX_ATTEMPTS ? 'queued' : 'failed';
      job.result = result; job.error = error; job.progress = result ? 100 : 0; delete job.token; delete job.leaseUntil; job.updatedAt = new Date().toISOString(); return true;
    });
  }
  async cancel(id: string) {
    return this.update(jobs => {
      const job = jobs.find(j => j.id === id && j.projectId === this.projectId); if (!job) return null;
      if (['queued', 'running'].includes(job.status)) { job.status = 'cancelled'; delete job.token; delete job.leaseUntil; job.updatedAt = new Date().toISOString(); }
      return job;
    });
  }
  async health() { await this.read(); }
}

export class PostgresJobStore implements JobStore {
  constructor(private pool: Pool, private projectId: string) {}
  private decode(row: any): Job | null {
    return row ? { ...row.payload, status: row.status, attempts: row.attempts, token: row.lease_token || undefined, leaseUntil: row.lease_until ? new Date(row.lease_until).getTime() : undefined } : null;
  }
  async create(job: Job): Promise<Job> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['jobs:' + this.projectId]);
      await client.query('INSERT INTO projects(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING', [this.projectId, 'QuietSense development project']);
      const previous = await client.query("SELECT * FROM simulation_jobs WHERE project_id=$1 AND (status IN ('queued','running') OR idempotency_key=$2)", [this.projectId, job.idempotencyKey || null]);
      const existing = existingJob(previous.rows.map(row => this.decode(row)!), job);
      if (existing) { await client.query('COMMIT'); return existing; }
      await client.query('INSERT INTO simulation_jobs(id,project_id,status,attempts,idempotency_key,payload) VALUES($1,$2,$3,0,$4,$5)', [job.id, this.projectId, 'queued', job.idempotencyKey || null, job]);
      await client.query('COMMIT'); return job;
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }
  async get(id: string) { return this.decode((await this.pool.query('SELECT * FROM simulation_jobs WHERE id=$1 AND project_id=$2', [id, this.projectId])).rows[0]); }
  async claim(leaseMs: number) {
    await this.pool.query("UPDATE simulation_jobs SET status='failed',lease_token=NULL,lease_until=NULL,payload=payload || jsonb_build_object('error','Worker lease expired after three attempts.','updatedAt',now()) WHERE project_id=$1 AND status='running' AND lease_until<=now() AND attempts>=3", [this.projectId]);
    const result = await this.pool.query(`WITH candidate AS (
      SELECT id FROM simulation_jobs WHERE project_id=$1 AND attempts<3 AND (status='queued' OR status='running' AND lease_until<=now())
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1
    ) UPDATE simulation_jobs j SET status='running',attempts=j.attempts+1,lease_token=$2,lease_until=now()+$3*interval '1 millisecond',
      payload=j.payload || jsonb_build_object('progress',0,'updatedAt',now()) FROM candidate WHERE j.id=candidate.id RETURNING j.*`, [this.projectId, randomUUID(), leaseMs]);
    return this.decode(result.rows[0]);
  }
  async pulse(id: string, token: string, leaseMs: number, progress: number) {
    const result = await this.pool.query(`UPDATE simulation_jobs SET lease_until=now()+$4*interval '1 millisecond',payload=payload || jsonb_build_object('progress',$5::int,'updatedAt',now())
      WHERE id=$1 AND project_id=$2 AND lease_token=$3 AND status='running' AND lease_until>now()`, [id, this.projectId, token, leaseMs, progress]);
    return result.rowCount === 1;
  }
  async finish(id: string, token: string, result?: Record<string, any>, error?: string) {
    const update = { ...(result ? { result } : {}), error: error || null, progress: result ? 100 : 0, updatedAt: new Date().toISOString() };
    const response = await this.pool.query(`UPDATE simulation_jobs SET status=CASE WHEN $4::boolean THEN 'succeeded' WHEN attempts<3 THEN 'queued' ELSE 'failed' END,
      lease_token=NULL,lease_until=NULL,payload=payload || $5::jsonb WHERE id=$1 AND project_id=$2 AND lease_token=$3 AND status='running' AND lease_until>now()`, [id, this.projectId, token, !!result, JSON.stringify(update)]);
    return response.rowCount === 1;
  }
  async cancel(id: string) {
    await this.pool.query("UPDATE simulation_jobs SET status='cancelled',lease_token=NULL,lease_until=NULL,payload=payload || jsonb_build_object('updatedAt',now()) WHERE id=$1 AND project_id=$2 AND status IN ('queued','running')", [id, this.projectId]);
    return this.get(id);
  }
  async health() { await this.pool.query('SELECT id FROM simulation_jobs LIMIT 0'); }
}
