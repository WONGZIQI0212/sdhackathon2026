import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { ApiError, checkState, checksum, type StudyState } from '../domain.js';
import type { ProjectRepository } from '../repositories/repository.js';

export function reconciliation(state: StudyState) {
  const summarize = (site: string, study: StudyState) => ({
    site, revision: study.revision, baselineId: study.baseline?.id || null,
    snapshots: [study.baseline, ...study.scenarios].filter(Boolean).map(snapshot => ({
      id: snapshot!.id, baselineId: snapshot!.baselineId || null, hash: checksum(snapshot),
      modelVersion: snapshot!.results.modelVersion || 'legacy-unknown',
      gridReceivers: snapshot!.results.grid.length, buildingReceivers: Object.keys(snapshot!.results.receivers).length,
      cost: snapshot!.results.cost ?? null,
    })),
  });
  return { stateHash: checksum(state), active: summarize(state.draft.studyId || 'demo', state),
    archived: Object.entries(state.archivedStudies || {}).map(([site, study]) => summarize(site, study)) };
}
export async function importLegacy(file: string, repository?: ProjectRepository, apply = false) {
  if ((await stat(file)).size > 100_000_000) throw new ApiError('IMPORT_TOO_LARGE', 'Legacy import is limited to 100 MB.');
  const original = await readFile(file), parsed = JSON.parse(original.toString('utf8').replace(/^\uFEFF/, ''));
  // Exports include report metadata. Preserve all actual state and snapshot content.
  const state: StudyState = { revision: parsed.revision, draft: parsed.draft, baseline: parsed.baseline, scenarios: parsed.scenarios,
    ...(parsed.archivedStudies ? { archivedStudies: parsed.archivedStudies } : {}) };
  checkState(state);
  const report = { mode: apply ? 'apply' : 'dry-run', sourceChecksum: createHash('sha256').update(original).digest('hex'), ...reconciliation(state) };
  if (apply) {
    if (!repository) throw new ApiError('IMPORT_TARGET_REQUIRED', 'Select a target before applying an import.');
    await repository.importState(state);
    const saved = await repository.read();
    if (!saved || checksum(saved) !== report.stateHash) throw new ApiError('RECONCILIATION_FAILED', 'Imported state differs from the source.', 500);
  }
  return report;
}
