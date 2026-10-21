import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { ApiError, checksum, type Input, type StudyState } from '../domain.js';
import { engine, newProject } from '../engine.js';
import { PostgresRepository } from '../repositories/postgres.js';
import { checkContent, reviewCsv, reviewGeoJson, type ImportKind, type Review } from './validate.js';

export interface ImportMetadata { source: string; sourceDate: string; licence: string; method: string; valueStatus: 'measured' | 'manual' | 'estimated' | 'assumed'; crs: 'EPSG:4326' | 'local-metres' }
export interface Upload { kind: ImportKind; expectedRevision: number; filename: string; content: string; metadata: ImportMetadata }
const rawHash = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');
const publicRecord = (r: any) => ({ id: r.id, kind: r.kind, status: r.status, expectedRevision: Number(r.expected_revision), siteId: r.site_id, baselineId: r.baseline_id,
  sourceChecksum: r.raw_checksum, filename: r.payload.filename, metadata: r.payload.metadata, rowCount: r.payload.rows.length, errors: r.payload.errors,
  warnings: r.payload.warnings, preview: r.payload.rows.slice(0, 20), datasetId: r.dataset_id, committedRevision: r.committed_revision === null ? null : Number(r.committed_revision), createdAt: r.created_at });

export class ReviewedImports {
  private directory: string;
  constructor(private repository: PostgresRepository, directory: string) { this.directory = join(directory, 'imports'); }
  async get(id: string) {
    const row = (await this.repository.pool.query('SELECT * FROM imports WHERE id=$1 AND project_id=$2', [id, this.repository.projectId])).rows[0];
    if (!row) throw new ApiError('IMPORT_NOT_FOUND', 'Import not found.', 404); return row;
  }
  async describe(id: string) { return publicRecord(await this.get(id)); }
  async list() { return (await this.repository.pool.query('SELECT * FROM imports WHERE project_id=$1 ORDER BY created_at DESC,id LIMIT 50', [this.repository.projectId])).rows.map(publicRecord); }
  async original(id: string) {
    const record = await this.get(id);
    let bytes: Buffer;
    try { bytes = await readFile(join(this.directory, record.raw_file)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ApiError('IMPORT_SOURCE_MISSING', 'The preserved source file is unavailable. Restore private file storage before committing.', 503); throw error; }
    if (rawHash(bytes) !== record.raw_checksum) throw new ApiError('IMPORT_SOURCE_CHANGED', 'The preserved source file checksum no longer matches.', 409);
    return bytes;
  }
  async spatialValidation(review: Review, client: PoolClient) {
    if (!review.rows.length) return;
    const result = await client.query(`SELECT x.row,ST_IsValidReason(ST_SetSRID(ST_GeomFromGeoJSON(x.geometry),4326)) AS reason,
      ST_IsEmpty(ST_GeomFromGeoJSON(x.geometry)) AS empty FROM jsonb_to_recordset($1::jsonb) AS x(row integer,geometry jsonb)`, [JSON.stringify(review.rows)]);
    for (const r of result.rows) if (r.reason !== 'Valid Geometry' || r.empty) review.errors.push({ feature: r.row, message: r.empty ? 'Empty geometry.' : r.reason });
  }
  async upload(body: Upload) {
    checkContent(body.content);
    if (body.kind === 'geojson' && body.metadata.crs !== 'EPSG:4326' || body.kind === 'measurements' && body.metadata.crs !== 'local-metres') throw new ApiError('INVALID_CRS', 'GeoJSON requires EPSG:4326; measurement coordinates require local-metres.');
    const state = await this.repository.read() || newProject();
    if (state.revision !== body.expectedRevision) throw new ApiError('REVISION_CONFLICT', 'Reload before reviewing an import.', 409);
    const review = body.kind === 'geojson' ? reviewGeoJson(body.content) : reviewCsv(body.kind, body.content, state.draft);
    if (body.kind === 'measurements' && body.metadata.valueStatus !== 'measured') review.errors.push({ message: 'Field measurements must be declared measured; simulated records are not field measurements.' });
    const client = await this.repository.pool.connect();
    try { if (body.kind === 'geojson' && !review.errors.length) await this.spatialValidation(review, client); } finally { client.release(); }
    const id = randomUUID(), rawFile = id + (body.kind === 'geojson' ? '.geojson' : '.csv');
    await mkdir(this.directory, { recursive: true }); await writeFile(join(this.directory, rawFile), body.content, { flag: 'wx' });
    const status = review.errors.length ? 'rejected' : 'review';
    try {
      const client = await this.repository.pool.connect();
      try {
        await client.query('BEGIN'); await this.repository.initialize(client);
        await client.query(`INSERT INTO imports(id,project_id,kind,status,expected_revision,baseline_id,site_id,raw_checksum,raw_file,payload)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [id, this.repository.projectId, body.kind, status, state.revision, state.baseline?.id || null, state.draft.studyId || 'demo', rawHash(body.content), rawFile,
          { ...review, filename: body.filename, metadata: body.metadata, draftHash: checksum(state.draft) }]);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    } catch (error) { await unlink(join(this.directory, rawFile)); throw error; }
    return this.describe(id);
  }
  private apply(record: any, current: StudyState, references: any[]): Input {
    const draft = structuredClone(current.draft), rows = record.payload.rows;
    if (!['traffic', 'weather'].includes(record.kind)) return draft;
    const activeOthers = references.filter(r => r.kind !== record.kind);
    if (activeOthers.some(r => r.payload.rows[0]?.start !== rows[0].start || r.payload.rows[0]?.end !== rows[0].end)) throw new ApiError('INTERVAL_MISMATCH', 'Traffic and weather imports must describe the same interval.', 409);
    draft.dataReferences = [...activeOthers.map(r => r.id), record.id];
    draft.dataWindow = { start: rows[0].start, end: rows[0].end };
    if (record.kind === 'traffic') {
      const mapping = new Map<string, any>(rows.map((row: any) => [row.segmentId, row]));
      draft.elements = draft.elements.map((e: any) => { const row = mapping.get(e.id); return !row ? e : { ...e, volume: row.volume, speed: row.speed, heavy: row.heavy,
        trafficSource: { importId: record.id, row: row.row, source: record.payload.metadata.source, valueStatus: record.payload.metadata.valueStatus, volume: row.volume, speed: row.speed, heavy: row.heavy } }; });
      draft.conditions.traffic = 100;
    } else { draft.conditions.windDirection = rows[0].windDirection; draft.conditions.windStrength = rows[0].windStrength; }
    return engine.validate(draft);
  }
  async commit(id: string, expectedRevision: number) {
    await this.original(id); // Fail before changing records if the preserved source is missing/tampered.
    const client = await this.repository.pool.connect();
    try {
      await client.query('BEGIN');
      const record = (await client.query('SELECT * FROM imports WHERE id=$1 AND project_id=$2 FOR UPDATE', [id, this.repository.projectId])).rows[0];
      if (!record) throw new ApiError('IMPORT_NOT_FOUND', 'Import not found.', 404);
      if (record.status === 'committed') {
        if (expectedRevision !== Number(record.expected_revision)) throw new ApiError('REVISION_CONFLICT', 'Use the original reviewed revision when retrying this commit.', 409);
        await client.query('COMMIT'); return publicRecord(record);
      }
      if (record.status !== 'review') throw new ApiError('IMPORT_REJECTED', 'Correct the validation errors and upload a new file.', 422);
      await this.repository.initialize(client);
      const row = (await client.query('SELECT payload,revision FROM project_states WHERE project_id=$1 FOR UPDATE', [this.repository.projectId])).rows[0];
      const current: StudyState = row.payload || newProject();
      if (current.revision !== expectedRevision || current.revision !== Number(record.expected_revision) || checksum(current.draft) !== record.payload.draftHash || (current.baseline?.id || null) !== record.baseline_id)
        throw new ApiError('REVISION_CONFLICT', 'Study changed after review. Upload again against the current revision.', 409);
      const references = (await client.query("SELECT id,kind,payload FROM imports WHERE project_id=$1 AND status='committed' AND id=ANY($2::uuid[])", [this.repository.projectId, current.draft.dataReferences || []])).rows;
      const draft = this.apply(record, current, references), datasetId = 'import-' + record.id;
      await client.query('INSERT INTO dataset_versions(id,checksum,metadata) VALUES($1,$2,$3)', [datasetId, record.raw_checksum,
        { ...record.payload.metadata, importId: record.id, kind: record.kind, filename: record.payload.filename, siteId: record.site_id, window: draft.dataWindow || null }]);
      if (record.kind === 'geojson') {
        await this.spatialValidation(record.payload, client);
        if (record.payload.errors.length) throw new ApiError('INVALID_GEOMETRY', 'PostGIS rejected the reviewed geometry.', 422);
        for (const feature of record.payload.rows) await client.query(`INSERT INTO spatial_features(dataset_id,source_id,kind,geometry,metadata)
          VALUES($1,$2,$3,ST_SetSRID(ST_GeomFromGeoJSON($4),4326),$5)`, [datasetId, feature.sourceId, feature.kind, JSON.stringify(feature.geometry), feature.metadata]);
      } else {
        await client.query(`INSERT INTO imported_observations(import_id,row_number,kind,data)
          SELECT $1,x.row,$2,x.data FROM jsonb_to_recordset($3::jsonb) AS x(row integer,data jsonb)`, [id, record.kind, JSON.stringify(record.payload.rows.map((r: any) => ({ row: r.row, data: r })))]);
      }
      await this.repository.writeInTransaction(client, { ...current, draft, revision: current.revision + 1 }, current.revision);
      await client.query("UPDATE imports SET status='committed',dataset_id=$2,committed_revision=$3,committed_at=now() WHERE id=$1", [id, datasetId, current.revision + 1]);
      await client.query('COMMIT'); return publicRecord({ ...record, status: 'committed', dataset_id: datasetId, committed_revision: current.revision + 1 });
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }
  async measurements() {
    const current = await this.repository.read() || newProject();
    return (await this.repository.pool.query(`SELECT i.id AS import_id,i.payload->'metadata' AS provenance,o.row_number,o.data FROM imported_observations o JOIN imports i ON i.id=o.import_id
      WHERE i.project_id=$1 AND i.kind='measurements' AND i.status='committed' AND i.site_id=$2 AND i.baseline_id IS NOT DISTINCT FROM $3::text
      ORDER BY i.created_at,o.row_number LIMIT 1000`, [this.repository.projectId, current.draft.studyId || 'demo', current.baseline?.id || null])).rows;
  }
  async trace(input: Input) {
    const ids: string[] = input.dataReferences || [];
    if (!ids.length) return [];
    const records = (await this.repository.pool.query("SELECT * FROM imports WHERE project_id=$1 AND id=ANY($2::uuid[]) AND status='committed'", [this.repository.projectId, ids])).rows;
    return ids.map(id => {
      const r = records.find(r => r.id === id); if (!r) return { id, status: 'unavailable' };
      const rows = r.payload.rows, windowMatches = rows[0]?.start === input.dataWindow?.start && rows[0]?.end === input.dataWindow?.end;
      const matches = windowMatches && (r.kind === 'traffic' ? input.conditions.traffic === 100 && rows.every((row: any) => input.elements.some((e: any) => e.id === row.segmentId && e.enabled !== false && e.volume === row.volume && e.speed === row.speed && e.heavy === row.heavy)) : r.kind === 'weather' && input.conditions.windDirection === rows[0].windDirection && input.conditions.windStrength === rows[0].windStrength);
      return { id, status: matches ? 'matches-imported-values' : 'overridden-or-inactive', sourceChecksum: r.raw_checksum, datasetId: r.dataset_id, metadata: r.payload.metadata };
    });
  }
  async datasets() {
    return (await this.repository.pool.query(`SELECT d.id,d.checksum,d.metadata,d.created_at FROM dataset_versions d JOIN imports i ON i.dataset_id=d.id
      WHERE i.project_id=$1 AND i.status='committed' ORDER BY d.created_at DESC LIMIT 50`, [this.repository.projectId])).rows;
  }
  async features(datasetId: string, bbox?: number[], limit = 100, offset = 0) {
    const dataset = (await this.repository.pool.query(`SELECT d.metadata FROM dataset_versions d JOIN imports i ON i.dataset_id=d.id WHERE d.id=$1 AND i.project_id=$2 AND i.status='committed' AND i.kind='geojson'`, [datasetId, this.repository.projectId])).rows[0];
    if (!dataset) throw new ApiError('DATASET_NOT_FOUND', 'Committed spatial dataset not found in this project.', 404);
    const rows = (await this.repository.pool.query(`SELECT source_id,kind,metadata,ST_AsGeoJSON(geometry)::jsonb AS geometry FROM spatial_features
      WHERE dataset_id=$1 AND ($2::double precision IS NULL OR ST_Intersects(geometry,ST_MakeEnvelope($2,$3,$4,$5,4326))) ORDER BY source_id LIMIT $6 OFFSET $7`,
      [datasetId, ...(bbox || [null, null, null, null]), limit, offset])).rows;
    return { type: 'FeatureCollection', datasetId, provenance: dataset.metadata, limit, offset, features: rows.map(r => ({ type: 'Feature', id: r.source_id, geometry: r.geometry, properties: { ...r.metadata, kind: r.kind, source_id: r.source_id } })) };
  }
}
