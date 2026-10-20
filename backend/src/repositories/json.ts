import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ApiError, Gate, checkState, type StudyState } from '../domain.js';
import type { ProjectRepository } from './repository.js';

// Development storage. One API process per data directory; PostgreSQL coordinates multiple processes.
export class JsonRepository implements ProjectRepository {
  kind = 'development JSON';
  private gate = new Gate();
  private file: string;
  constructor(private directory: string) { this.file = join(directory, 'project.json'); }
  async read(): Promise<StudyState | null> {
    try { const value = JSON.parse(await readFile(this.file, 'utf8')); checkState(value); return value; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
  }
  private async persist(value: StudyState) {
    await mkdir(this.directory, { recursive: true });
    const temporary = this.file + '.' + randomUUID() + '.tmp';
    try { await writeFile(temporary, JSON.stringify(value), { flag: 'wx' }); await rename(temporary, this.file); }
    finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  }
  async write(value: StudyState, expectedRevision: number) {
    checkState(value); const release = await this.gate.acquire();
    try {
      const previous = await this.read();
      if ((previous?.revision ?? 0) !== expectedRevision || value.revision !== expectedRevision + 1)
        throw new ApiError('REVISION_CONFLICT', 'Study changed. Reload before saving.', 409);
      await this.persist(value);
    } finally { release(); }
  }
  async importState(value: StudyState) {
    checkState(value); const release = await this.gate.acquire();
    try { if (await this.read()) throw new ApiError('IMPORT_TARGET_EXISTS', 'Import requires an empty target.', 409); await this.persist(value); }
    finally { release(); }
  }
  async health() { await this.read(); }
  async close() {}
}
