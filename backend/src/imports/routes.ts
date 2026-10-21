import type { FastifyInstance } from 'fastify';
import { ApiError } from '../domain.js';
import { PostgresRepository } from '../repositories/postgres.js';
import type { ProjectRepository } from '../repositories/repository.js';
import type { JobStore } from '../jobs/store.js';
import { ReviewedImports, type Upload } from './reviewed.js';
const uuid = { type: 'string', format: 'uuid' };
const params = { type: 'object', required: ['projectId'], properties: { projectId: uuid, importId: uuid } };
const revision = { type: 'integer', minimum: 0 };

export async function registerImportRoutes(app: FastifyInstance, repository: ProjectRepository, jobs: JobStore, projectId: string, directory: string) {
  const imports = repository instanceof PostgresRepository ? new ReviewedImports(repository, directory) : null;
  const service = (id: string) => {
    if (id !== projectId) throw new ApiError('PROJECT_NOT_FOUND', 'Project not found.', 404);
    if (!imports) throw new ApiError('POSTGRES_REQUIRED', 'Reviewed imports require PostgreSQL/PostGIS. Start this backend with DATABASE_URL.', 503);
    return imports;
  };
  app.post<{ Params: { projectId: string }; Body: Upload }>('/api/v1/projects/:projectId/imports', {
    schema: { summary: 'Preserve original GeoJSON/CSV and return validation errors plus proposed changes; does not apply data', params, body: {
      type: 'object', additionalProperties: false, required: ['kind', 'expectedRevision', 'filename', 'content', 'metadata'], properties: {
        kind: { type: 'string', enum: ['geojson', 'traffic', 'weather', 'measurements'] }, expectedRevision: revision,
        filename: { type: 'string', minLength: 1, maxLength: 120, pattern: '^[^/\\\\]+\\.(csv|geojson|json)$' }, content: { type: 'string', minLength: 1 },
        metadata: { type: 'object', additionalProperties: false, required: ['source', 'sourceDate', 'licence', 'method', 'valueStatus', 'crs'], properties: {
          source: { type: 'string', minLength: 1, maxLength: 300 }, sourceDate: { type: 'string', format: 'date' }, licence: { type: 'string', minLength: 1, maxLength: 500 },
          method: { type: 'string', minLength: 1, maxLength: 500 }, valueStatus: { type: 'string', enum: ['measured', 'manual', 'estimated', 'assumed'] }, crs: { type: 'string', enum: ['EPSG:4326', 'local-metres'] },
        } },
      },
    } },
  }, async (request, reply) => reply.code(201).send(await service(request.params.projectId).upload(request.body)));
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/imports', { schema: { summary: 'List the latest 50 import reviews and source metadata', params } }, request => service(request.params.projectId).list());
  app.get<{ Params: { projectId: string; importId: string } }>('/api/v1/projects/:projectId/imports/:importId', { schema: { summary: 'Read one review, errors and first 20 proposed records', params } }, request => service(request.params.projectId).describe(request.params.importId));
  app.get<{ Params: { projectId: string; importId: string } }>('/api/v1/projects/:projectId/imports/:importId/original', { schema: { summary: 'Download the unchanged private source file after verifying its checksum', params } }, async (request, reply) => {
    const original = await service(request.params.projectId).original(request.params.importId);
    return reply.type('application/octet-stream').header('content-disposition', 'attachment; filename="import-source.txt"').send(original);
  });
  app.post<{ Params: { projectId: string; importId: string }; Body: { expectedRevision: number; confirm: string } }>('/api/v1/projects/:projectId/imports/:importId/commit', {
    schema: { summary: 'Explicitly commit a reviewed immutable dataset and compatible draft changes in one transaction', params, body: { type: 'object', additionalProperties: false, required: ['expectedRevision', 'confirm'], properties: { expectedRevision: revision, confirm: { type: 'string', const: 'COMMIT IMPORT' } } } },
  }, request => service(request.params.projectId).commit(request.params.importId, request.body.expectedRevision));
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/measurements', { schema: { summary: 'Read at most 1,000 committed field readings for the active study/baseline', params } }, request => service(request.params.projectId).measurements());
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/datasets', { schema: { summary: 'List committed imported dataset versions and provenance', params } }, request => service(request.params.projectId).datasets());
  app.get<{ Params: { projectId: string; datasetId: string }; Querystring: { bbox?: string; limit?: string; offset?: string } }>('/api/v1/projects/:projectId/datasets/:datasetId/features', {
    schema: { summary: 'Read a page of a reviewed spatial dataset with an optional WGS84 bounding box', params: { ...params, required: ['projectId', 'datasetId'], properties: { ...params.properties, datasetId: { type: 'string', pattern: '^import-[0-9a-f-]{36}$' } } },
      querystring: { type: 'object', additionalProperties: false, properties: { bbox: { type: 'string', maxLength: 100 }, limit: { type: 'string', pattern: '^[0-9]{1,3}$' }, offset: { type: 'string', pattern: '^[0-9]{1,6}$' } } } },
  }, request => {
    const source = service(request.params.projectId), bbox = request.query.bbox?.split(',').map(v => v.trim() ? Number(v) : NaN), limit = Number(request.query.limit ?? 100), offset = Number(request.query.offset ?? 0);
    if (bbox && (bbox.length !== 4 || !bbox.every(Number.isFinite) || bbox[0] < -180 || bbox[2] > 180 || bbox[1] < -90 || bbox[3] > 90 || bbox[0] >= bbox[2] || bbox[1] >= bbox[3])) throw new ApiError('INVALID_BBOX', 'bbox must be west,south,east,north in EPSG:4326.');
    if (limit < 1 || limit > 200 || offset > 100000) throw new ApiError('INVALID_PAGE', 'Use limit 1–200 and offset 0–100000.');
    return source.features(request.params.datasetId, bbox, limit, offset);
  });
  app.get<{ Params: { projectId: string }; Querystring: { runId: string } }>('/api/v1/projects/:projectId/measurement-comparisons', {
    schema: { summary: 'Compare only matched positions/heights/intervals/metrics; disclose excluded readings', params, querystring: { type: 'object', additionalProperties: false, required: ['runId'], properties: { runId: uuid } } },
  }, async request => {
    const source = service(request.params.projectId), job = await jobs.get(request.query.runId);
    if (!job) throw new ApiError('JOB_NOT_FOUND', 'Job not found.', 404);
    if (job.status !== 'succeeded' || !job.result) throw new ApiError('RUN_NOT_READY', 'A completed run is required.', 409);
    const readings = await source.measurements(), current = await repository.read();
    const sameStudy = (job.input.studyId || 'demo') === (current?.draft.studyId || 'demo') && (job.kind === 'baseline' ? job.id === current?.baseline?.id : job.baselineId === (current?.baseline?.id || null));
    const rows = readings.map(row => {
      const data = row.data, receiver = job.result!.grid.find((r: any) => r.id === data.receiverId) || (Object.hasOwn(job.result!.receivers, data.receiverId) ? job.result!.receivers[data.receiverId] : null);
      const reason = !sameStudy ? 'STUDY_OR_BASELINE_MISMATCH' : !receiver ? 'RECEIVER_NOT_FOUND' : data.metric !== 'overall_dBA' ? 'METRIC_MISMATCH' :
        !job.input.dataWindow ? 'MODEL_INTERVAL_UNSPECIFIED' : data.start !== job.input.dataWindow.start || data.end !== job.input.dataWindow.end ? 'INTERVAL_MISMATCH' :
          Math.hypot(data.x - receiver.x, data.y - receiver.y) > .01 || Math.abs(data.z - (receiver.z || 1.5)) > .01 ? 'POSITION_OR_HEIGHT_MISMATCH' : null;
      return { importId: row.import_id, row: row.row_number, device: data.device, calibrationDate: data.calibrationDate, provenance: row.provenance,
        receiverId: data.receiverId, measured: data.value, modelled: reason ? null : receiver.dBA, difference: reason ? null : receiver.dBA - data.value, excludedReason: reason };
    });
    const matched = rows.filter(r => r.difference !== null), differences = matched.map(r => r.difference!);
    return { runId: job.id, modelVersion: job.modelVersion, inputHash: job.inputHash, units: 'dB(A)', differencesUnit: 'dB', sampleLimit: 1000,
      coverage: { total: rows.length, matched: matched.length, excluded: rows.length - matched.length }, statistics: matched.length ? {
        bias: differences.reduce((s, n) => s + n, 0) / matched.length, mae: differences.reduce((s, n) => s + Math.abs(n), 0) / matched.length,
        rmse: Math.sqrt(differences.reduce((s, n) => s + n * n, 0) / matched.length),
      } : null, limitations: 'Screening estimates only. Model output is overall_dBA, not validated LAeq. A source declared measured is not independently certified. Matching requires position/height within 0.01 m and identical intervals.', rows,
      modelInputSources: await source.trace(job.input) };
  });
  return imports;
}
