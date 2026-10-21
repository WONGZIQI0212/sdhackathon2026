import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { ApiError, checksum, type Input, type Snapshot, type StudyState } from '../domain.js';
import { engine, newProject } from '../engine.js';
import type { ProjectRepository } from '../repositories/repository.js';
import { JobRunner } from './runner.js';
import type { Job, JobStore } from './store.js';
import type { ReviewedImports } from '../imports/reviewed.js';

const revision = { type: 'integer', minimum: 0 };
const uuid = { type: 'string', format: 'uuid' };
const params = (names: string[]) => ({ type: 'object', required: names, properties: Object.fromEntries(names.map(name => [name, ['receiverId', 'optionId'].includes(name) ? { type: 'string', minLength: 1, maxLength: 200 } : uuid])) });
const commitSchema = { type: 'object', additionalProperties: false, required: ['expectedRevision', 'jobId'], properties: { expectedRevision: revision, jobId: uuid } };
const publicJob = (job: Job) => ({ id: job.id, projectId: job.projectId, kind: job.kind, status: job.status, progress: job.progress, attempts: job.attempts,
  inputHash: job.inputHash, modelVersion: job.modelVersion, expectedRevision: job.expectedRevision, baselineId: job.baselineId,
  createdAt: job.createdAt, updatedAt: job.updatedAt, error: job.error || null, runId: job.status === 'succeeded' ? job.id : null });
function validated(input: Input): Input {
  try { return engine.validate(input); } catch (error) { throw new ApiError('INVALID_INPUT', (error as Error).message); }
}
function receiversMatch(a: Input, b: Input) {
  return checksum({ grid: engine.gridPoints(a), buildings: a.town.buildings }) === checksum({ grid: engine.gridPoints(b), buildings: b.town.buildings });
}
const readReceiver = (results: Record<string, any>, id: string, input: Input) => {
 if(id.startsWith('p_') && results.modelVersion !== engine.VERSION)
  throw new ApiError('MODEL_MISMATCH', 'Custom receivers require a snapshot calculated with the current model. Recalculate before comparing.', 409);
 return engine.snapshotReceiver({ input, results }, id);
};

export async function registerWorkflows(app: FastifyInstance, repository: ProjectRepository, jobs: JobStore, projectId: string, enableRunner = true, imports?: ReviewedImports | null) {
  const runner = new JobRunner(jobs);
  if (enableRunner) app.addHook('onReady', async () => runner.start());
  // Registered by app.ts before closing the shared database pool.
  const close = () => runner.stop();
  const assertProject = (id: string) => { if (id !== projectId) throw new ApiError('PROJECT_NOT_FOUND', 'Project not found.', 404); };
  const state = async () => await repository.read() || newProject();
  const findJob = async (id: string) => { const job = await jobs.get(id); if (!job) throw new ApiError('JOB_NOT_FOUND', 'Job not found.', 404); return job; };
  const completed = async (id: string) => { const job = await findJob(id); if (job.status !== 'succeeded' || !job.result) throw new ApiError('RUN_NOT_READY', 'Only complete successful runs have results.', 409); return job; };

  app.post<{ Params: { projectId: string }; Body: { kind: Job['kind']; expectedRevision: number; input: Input } }>('/api/v1/projects/:projectId/jobs', {
    schema: { summary: 'Queue an immutable baseline or preview calculation; poll the returned job', params: params(['projectId']),
      headers: { type: 'object', properties: { 'idempotency-key': { type: 'string', minLength: 1, maxLength: 100 } } },
      body: { type: 'object', additionalProperties: false, required: ['kind', 'expectedRevision', 'input'], properties: { kind: { type: 'string', enum: ['baseline', 'preview'] }, expectedRevision: revision, input: { type: 'object', additionalProperties: true } } } },
  }, async (request, reply) => {
    assertProject(request.params.projectId);
    const current = await state(), input = validated(request.body.input);
    if (current.revision !== request.body.expectedRevision) throw new ApiError('REVISION_CONFLICT', 'Reload the study before calculating.', 409);
    if (checksum(validated(current.draft)) !== checksum(input)) throw new ApiError('DRAFT_MISMATCH', 'Save this draft before submitting its calculation.', 409);
    if (request.body.kind === 'baseline' && current.baseline) throw new ApiError('BASELINE_LOCKED', 'The baseline is already locked.', 409);
    const now = new Date().toISOString();
    const job = await jobs.create({ id: randomUUID(), projectId, kind: request.body.kind, input, inputHash: checksum({ input, modelVersion: engine.VERSION }), modelVersion: engine.VERSION,
      expectedRevision: current.revision, baselineId: current.baseline?.id || null, status: 'queued', progress: 0, attempts: 0, createdAt: now, updatedAt: now,
      ...(request.headers['idempotency-key'] ? { idempotencyKey: String(request.headers['idempotency-key']) } : {}) });
    if (enableRunner) runner.wake();
    return reply.code(202).header('location', '/api/v1/jobs/' + job.id).send(publicJob(job));
  });
  app.get<{ Params: { jobId: string } }>('/api/v1/jobs/:jobId', { schema: { summary: 'Read job progress without downloading result arrays', params: params(['jobId']) } }, async request => publicJob(await findJob(request.params.jobId)));
  app.post<{ Params: { jobId: string } }>('/api/v1/jobs/:jobId/cancel', { schema: { summary: 'Cancel a queued/running job and terminate its calculation process', params: params(['jobId']) } }, async request => {
    await findJob(request.params.jobId); const job = await jobs.cancel(request.params.jobId); runner.cancel(request.params.jobId); return publicJob(job!);
  });
  app.get<{ Params: { runId: string } }>('/api/v1/runs/:runId', { schema: { summary: 'Read a completed run manifest', params: params(['runId']) } }, async request => {
    const job = await completed(request.params.runId), result = job.result!;
    return { ...publicJob(job), gridReceivers: result.grid.length, buildingReceivers: Object.keys(result.receivers).length, cost: result.cost, bandsHz: result.bands, calculatedAt: result.calculatedAt,
      dataWindow: job.input.dataWindow || null, dataReferences: job.input.dataReferences || [], modelInputSources: imports ? await imports.trace(job.input) : [] };
  });
  app.get<{ Params: { runId: string } }>('/api/v1/runs/:runId/snapshot', { schema: { summary: 'Load one completed calculation snapshot for the active map; does not include study history', params: params(['runId']) } }, async request => {
    const job = await completed(request.params.runId);
    return { id: job.id, name: job.input.name, input: job.input, results: job.result!, baselineId: job.baselineId, expectedRevision: job.expectedRevision, createdAt: job.updatedAt };
  });
  app.get<{ Params: { runId: string; receiverId: string } }>('/api/v1/runs/:runId/receivers/:receiverId', { schema: { summary: 'Read only one receiver from a completed run', params: params(['runId', 'receiverId']) } }, async request => {
    const job = await completed(request.params.runId), result = readReceiver(job.result!, request.params.receiverId, job.input);
    if (!result) throw new ApiError('RECEIVER_NOT_FOUND', 'Receiver not found.', 404);
    return { runId: job.id, receiverId: request.params.receiverId, modelVersion: job.modelVersion, inputHash: job.inputHash, units: { overall: 'dB(A)', bands: 'dB', position: 'm' }, result };
  });

  for (const kind of ['baseline', 'options'] as const) {
    app.post<{ Params: { projectId: string }; Body: { expectedRevision: number; jobId: string } }>('/api/v1/projects/:projectId/' + kind, {
      schema: { summary: kind === 'baseline' ? 'Lock a completed baseline run with revision protection' : 'Save a completed matching preview in one of three option slots', params: params(['projectId']), body: commitSchema },
    }, async (request, reply) => {
      assertProject(request.params.projectId);
      const current = await state(), job = await completed(request.body.jobId), baseline = current.baseline;
      if (current.revision !== request.body.expectedRevision || current.revision !== job.expectedRevision || checksum(validated(current.draft)) !== checksum(job.input))
        throw new ApiError('REVISION_CONFLICT', 'The draft changed after this calculation. Recalculate before saving.', 409);
      if (job.modelVersion !== engine.VERSION) throw new ApiError('MODEL_MISMATCH', 'Recalculate with the current model before saving.', 409);
      if (kind === 'baseline') {
        if (baseline) throw new ApiError('BASELINE_LOCKED', 'The baseline is already locked.', 409);
        if (job.kind !== 'baseline' || job.baselineId) throw new ApiError('BASELINE_MISMATCH', 'A baseline calculation is required.', 409);
      } else {
        if (!baseline || job.kind !== 'preview' || job.baselineId !== baseline.id) throw new ApiError('BASELINE_MISMATCH', 'Preview must reference the current locked baseline.', 409);
        if (current.scenarios.length >= 3) throw new ApiError('OPTION_LIMIT', 'Only three saved options are allowed.', 409);
        if (!receiversMatch(baseline.input, job.input) || baseline.results.modelVersion !== job.modelVersion || (baseline.input.studyId || 'demo') !== (job.input.studyId || 'demo'))
          throw new ApiError('INCOMPATIBLE_RUN', 'Options must share the baseline site, model and receiver definitions.', 409);
      }
      const snapshot: Snapshot = { id: job.id, name: kind === 'baseline' ? 'Saved baseline' : job.input.name, input: job.input, results: job.result!, createdAt: new Date().toISOString(), ...(baseline ? { baselineId: baseline.id } : {}) };
      const next: StudyState = { ...current, revision: current.revision + 1, ...(kind === 'baseline' ? { baseline: snapshot } : { scenarios: [...current.scenarios, snapshot] }) };
      await repository.write(next, current.revision);
      return reply.code(201).send({ projectId, revision: next.revision, snapshotId: snapshot.id, baselineId: next.baseline!.id });
    });
  }
  app.delete<{ Params: { projectId: string; optionId: string }; Body: { expectedRevision: number } }>('/api/v1/projects/:projectId/options/:optionId', {
    schema: { summary: 'Remove a saved option with revision protection', params: params(['projectId', 'optionId']), body: { type: 'object', additionalProperties: false, required: ['expectedRevision'], properties: { expectedRevision: revision } } },
  }, async request => {
    assertProject(request.params.projectId); const current = await state();
    if (current.revision !== request.body.expectedRevision) throw new ApiError('REVISION_CONFLICT', 'Reload before removing the option.', 409);
    if (!current.scenarios.some(s => s.id === request.params.optionId)) throw new ApiError('OPTION_NOT_FOUND', 'Option not found.', 404);
    await repository.write({ ...current, revision: current.revision + 1, scenarios: current.scenarios.filter(s => s.id !== request.params.optionId) }, current.revision);
    return { projectId, revision: current.revision + 1 };
  });
  app.get<{ Params: { projectId: string }; Querystring: { receiverId: string } }>('/api/v1/projects/:projectId/comparisons', {
    schema: { summary: 'Compare overall noise and costs at one receiver in the active study', params: params(['projectId']), querystring: { type: 'object', additionalProperties: false, required: ['receiverId'], properties: { receiverId: { type: 'string', minLength: 1, maxLength: 200 } } } },
  }, async request => {
    assertProject(request.params.projectId); const current = await state(), baseline = current.baseline;
    if (!baseline) throw new ApiError('BASELINE_REQUIRED', 'Lock the baseline before comparing options.', 409);
    const base = readReceiver(baseline.results, request.query.receiverId, baseline.input); if (!base) throw new ApiError('RECEIVER_NOT_FOUND', 'Receiver not found.', 404);
    return { projectId, baselineId: baseline.id, receiverId: request.query.receiverId, units: { overall: 'dB(A)', change: 'dB', cost: 'MYR' }, snapshots: [baseline, ...current.scenarios].map(snapshot => {
      if (snapshot !== baseline && (snapshot.baselineId !== baseline.id || !receiversMatch(snapshot.input, baseline.input) || snapshot.results.modelVersion !== baseline.results.modelVersion))
        throw new ApiError('INCOMPATIBLE_RUN', 'Saved runs have incompatible baseline, model or receivers.', 409);
      const result = readReceiver(snapshot.results, request.query.receiverId, snapshot.input); if (!result) throw new ApiError('INCOMPATIBLE_RUN', 'A saved run is missing the selected receiver.', 409);
      return { id: snapshot.id, name: snapshot.name, overall: result.dBA, change: result.dBA - base.dBA, cost: snapshot.results.cost, costChange: snapshot.results.cost - baseline.results.cost };
    }) };
  });
  app.get<{ Params: { projectId: string }; Querystring: { receiverId: string } }>('/api/v1/projects/:projectId/report', {
    schema: { summary: 'Download active-study results for one receiver; excludes archived studies and other receivers', params: params(['projectId']), querystring: { type: 'object', additionalProperties: false, required: ['receiverId'], properties: { receiverId: { type: 'string', minLength: 1, maxLength: 200 } } } },
  }, async (request, reply) => {
    assertProject(request.params.projectId); const current = await state();
    if (!current.baseline) throw new ApiError('BASELINE_REQUIRED', 'Lock the baseline before exporting results.', 409);
    const snapshots = await Promise.all([current.baseline, ...current.scenarios].map(async snapshot => {
      const result = readReceiver(snapshot.results, request.query.receiverId, snapshot.input); if (!result) throw new ApiError('RECEIVER_NOT_FOUND', 'Receiver not found in every snapshot.', 404);
      if (snapshot !== current.baseline && (snapshot.baselineId !== current.baseline!.id || !receiversMatch(snapshot.input, current.baseline!.input) || snapshot.results.modelVersion !== current.baseline!.results.modelVersion))
        throw new ApiError('INCOMPATIBLE_RUN', 'Saved snapshots cannot be compared.', 409);
      return { id: snapshot.id, name: snapshot.name, baselineId: snapshot.baselineId || null, modelVersion: snapshot.results.modelVersion, inputHash: checksum(snapshot.input),
        conditions: snapshot.input.conditions, elements: snapshot.input.elements, cost: snapshot.results.cost, receiver: result,
        dataWindow: snapshot.input.dataWindow || null, dataReferences: snapshot.input.dataReferences || [], modelInputSources: imports ? await imports.trace(snapshot.input) : [] };
    }));
    return reply.header('content-disposition', 'attachment; filename="quietsense-receiver-report.json"').send({ formatVersion: 1, scope: 'active-study-single-receiver', projectId, revision: current.revision,
      siteId: current.draft.studyId || 'demo', baselineId: current.baseline.id, receiverId: request.query.receiverId, generatedAt: new Date().toISOString(),
      provenance: current.baseline.input.town.study?.provenance || { geometryStatus: 'Synthetic demonstration' }, units: { overall: 'dB(A)', bands: 'dB', cost: 'MYR' },
      limitations: 'Uncalibrated screening model. Material performance and costs are planning assumptions, not supplier tests or quotations. Not a certified acoustic assessment.', snapshots });
  });
  return { close };
}
