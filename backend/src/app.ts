import Fastify, { type FastifyError } from 'fastify';
import staticFiles from '@fastify/static';
import swagger from '@fastify/swagger';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { configuration } from './config.js';
import { ApiError, Gate } from './domain.js';
import { engine, legacyApi, newProject } from './engine.js';
import { JsonRepository } from './repositories/json.js';
import { PostgresRepository } from './repositories/postgres.js';
import type { ProjectRepository } from './repositories/repository.js';
import { JsonJobStore, PostgresJobStore, type JobStore } from './jobs/store.js';
import { registerWorkflows } from './jobs/routes.js';
import { calculateInProcess, validateResult } from './jobs/runner.js';
import { registerImportRoutes } from './imports/routes.js';

type Config = ReturnType<typeof configuration>;
const projectParams = { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string', format: 'uuid' } } };
const draftSchema = {
  type: 'object', additionalProperties: false, required: ['expectedRevision', 'input'],
  properties: {
    expectedRevision: { type: 'integer', minimum: 0 },
    input: { type: 'object', required: ['conditions', 'elements', 'town'], additionalProperties: true,
      properties: { conditions: { type: 'object' }, elements: { type: 'array', maxItems: 600 }, town: { type: 'object' } } },
  },
};
export async function buildApp(options: { config?: Config; repository?: ProjectRepository; logger?: boolean; jobStore?: JobStore; enableRunner?: boolean } = {}) {
  const config = options.config || configuration();
  const repository = options.repository || (config.databaseUrl ? new PostgresRepository(config.databaseUrl, config.projectId) : new JsonRepository(config.dataDirectory));
  const jobs = options.jobStore || (repository instanceof PostgresRepository ? new PostgresJobStore(repository.pool, config.projectId) : new JsonJobStore(config.dataDirectory, config.projectId));
  const app = Fastify({ logger: options.logger === false ? false : { redact: ['req.headers.authorization', 'req.headers.cookie'] }, bodyLimit: 5_000_000, genReqId: () => randomUUID(), ajv: { customOptions: { coerceTypes: false } } });
  const operations = new Gate();
  await app.register(swagger, { openapi: { info: { title: 'QuietSense backend foundation', version: '0.1.0' } } });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('x-request-id', request.id).header('cache-control', 'no-store');
    const port = request.raw.socket.localPort || config.port;
    if (request.headers.origin && ![`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(request.headers.origin))
      throw new ApiError('ORIGIN_REJECTED', 'Origin rejected.', 403);
  });
  app.setErrorHandler((rawError, request, reply) => {
    const error = rawError as FastifyError;
    const known = error instanceof ApiError, status = known ? error.statusCode : error.statusCode || 500;
    if (status >= 500) request.log.error({ err: error }, 'Request failed');
    return reply.code(status).send({ error: {
      code: known ? error.code : error.validation ? 'VALIDATION_ERROR' : status === 413 ? 'REQUEST_TOO_LARGE' : status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST',
      message: known || status < 500 ? error.message : 'Request failed.',
      details: error.validation || [], requestId: request.id,
    } });
  });
  app.setNotFoundHandler((request, reply) => reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Resource not found.', details: [], requestId: request.id } }));
  let stopWorkflows = async () => {};
  app.addHook('onClose', async () => { await stopWorkflows(); await repository.close(); });
  const assertProject = (id: string) => { if (id !== config.projectId) throw new ApiError('PROJECT_NOT_FOUND', 'Project not found.', 404); };

  app.get('/api/v1/health', { schema: { summary: 'Readiness of the local API and configured storage', response: { 200: { type: 'object', required: ['ok', 'model', 'storage'], properties: { ok: { type: 'boolean' }, model: { type: 'string' }, storage: { type: 'string' }, projectId: { type: 'string' }, capabilities: { type: 'object', properties: { durableJobs: { type: 'boolean' }, reviewedImports: { type: 'boolean' } } } } } } } }, async () => {
    try { await repository.health(); await jobs.health(); if (repository instanceof PostgresRepository) await repository.pool.query('SELECT id FROM imports LIMIT 0'); } catch { throw new ApiError('STORAGE_UNAVAILABLE', 'Storage is unavailable. Check connection and migrations.', 503); }
    return { ok: true, model: engine.VERSION, storage: repository.kind, projectId: config.projectId, capabilities: { durableJobs: true, reviewedImports: repository instanceof PostgresRepository } };
  });
  app.get('/api/v1/sites', { schema: { summary: 'Available geographic and synthetic sites' } }, async () => engine.studyCatalog());
  app.get<{ Params: { siteId: string } }>('/api/v1/sites/:siteId', { schema: { summary: 'Site metadata and model assumptions', params: { type: 'object', required: ['siteId'], properties: { siteId: { type: 'string' } } } } }, async request => {
    if (!engine.studyCatalog().some((site: { id: string }) => site.id === request.params.siteId)) throw new ApiError('SITE_NOT_FOUND', 'Site not found.', 404);
    const input = engine.studyInput(request.params.siteId);
    return { id: request.params.siteId, name: input.name, buildings: input.town.buildings.length, roads: input.elements.length, provenance: input.town.study?.provenance || { geometryStatus: 'Synthetic demonstration' }, modelVersion: engine.VERSION };
  });
  app.get('/api/v1/projects', { schema: { summary: 'Configured local development project' } }, async () => [{ id: config.projectId, name: 'QuietSense development project', revision: (await repository.read())?.revision ?? 0 }]);
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId', { schema: { summary: 'Read the local project and its active/archived studies', params: projectParams } }, async request => {
    assertProject(request.params.projectId); return { id: config.projectId, state: await repository.read() || newProject() };
  });
  app.patch<{ Params: { projectId: string }; Body: { expectedRevision: number; input: Record<string, unknown> } }>('/api/v1/projects/:projectId/draft', {
    schema: { summary: 'Save a validated draft with an expected revision', params: projectParams, body: draftSchema },
  }, async (request, reply) => {
    assertProject(request.params.projectId); const release = await operations.acquire();
    try {
      const state = await repository.read() || newProject();
      if (state.revision !== request.body.expectedRevision) throw new ApiError('REVISION_CONFLICT', 'Study changed. Reload before saving.', 409);
      const response = await legacyApi(new Request('http://localhost/api/draft', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ input: request.body.input }) }), repository);
      const body = await response.json();
      if (!response.ok) throw new ApiError(response.status === 409 ? 'REVISION_CONFLICT' : 'INVALID_INPUT', body.error, response.status);
      return reply.send({ id: config.projectId, state: body });
    } finally { release(); }
  });
  app.get('/api/v1/openapi.json', { schema: { hide: true } }, async () => app.swagger());
  const reviewedImports = await registerImportRoutes(app, repository, jobs, config.projectId, config.dataDirectory);
  const workflows = await registerWorkflows(app, repository, jobs, config.projectId, options.enableRunner !== false, reviewedImports);
  stopWorkflows = workflows.close;

  // Compatibility adapter: the same service/engine and response bodies used by the current frontend.
  app.route({ method: ['GET', 'POST', 'DELETE'], url: '/api/*', schema: { hide: true }, handler: async (request, reply) => {
    const path = request.raw.url || '/';
    if (path.startsWith('/api/v1/')) throw new ApiError('NOT_FOUND', 'Resource not found.', 404);
    const release = path.startsWith('/api/health') ? () => {} : await operations.acquire();
    let released = false;
    const done = () => { if (!released) { released = true; release(); } };
    reply.raw.once('close', done);
    const controller = new AbortController();
    const abort = () => controller.abort();
    reply.raw.once('close', abort);
    try {
      const response = await legacyApi(new Request('http://localhost' + path, {
        method: request.method, headers: { 'content-type': 'application/json', ...(request.headers.accept ? { accept: request.headers.accept } : {}) },
        ...(['GET', 'DELETE'].includes(request.method) ? {} : { body: JSON.stringify(request.body || {}) }),
      }), repository, async (input, onProgress) => {
        const timeout = setTimeout(abort, 120_000);
        try {
          const result = await calculateInProcess(input, controller.signal, percent => onProgress?.({ percent }));
          validateResult(input, result); return result;
        } finally { clearTimeout(timeout); }
      });
      reply.code(response.status); for (const [key, value] of response.headers) reply.header(key, value);
      if (response.body) {
        const reader = response.body.getReader();
        async function* chunks() { try { for (;;) { const chunk = await reader.read(); if (chunk.done) break; yield chunk.value; } } finally { await reader.cancel().catch(() => {}); done(); } }
        return reply.send(Readable.from(chunks()));
      }
      done(); return reply.send();
    } catch (error) { done(); throw error; }
  } });
  await app.register(staticFiles, { root: config.frontendDirectory, cacheControl: false });
  return app;
}
