import { createHash } from 'node:crypto';

export type Input = Record<string, any>;
export interface Snapshot {
  id: string; name?: string; input: Input; results: Record<string, any>;
  createdAt?: string; baselineId?: string;
}
export interface StudyState {
  revision: number; draft: Input; baseline: Snapshot | null; scenarios: Snapshot[];
  archivedStudies?: Record<string, StudyState>;
}
export class ApiError extends Error {
  constructor(public code: string, message: string, public statusCode = 400) { super(message); }
  get status() { return this.statusCode; } // Existing service maps this field to HTTP responses.
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}';
  return JSON.stringify(value) ?? 'null';
}
export const checksum = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
export function checkState(value: unknown): asserts value is StudyState {
  const state = value as StudyState;
  if (!state || !Number.isSafeInteger(state.revision) || state.revision < 0 || !state.draft?.conditions || !state.draft.town || !Array.isArray(state.draft.elements) || !Array.isArray(state.scenarios) || state.scenarios.length > 3 || !(state.baseline === null || state.baseline?.id))
    throw new ApiError('INVALID_LEGACY_STATE', 'Invalid project state, revision, baseline, or option count.');
  if (state.scenarios.length && !state.baseline) throw new ApiError('INVALID_LEGACY_STATE', 'Options require a baseline.');
  const ids = new Set<string>();
  for (const snapshot of [state.baseline, ...state.scenarios].filter(Boolean) as Snapshot[]) {
    if (typeof snapshot.id !== 'string' || !snapshot.id || ids.has(snapshot.id) || !snapshot.input || !snapshot.results || !Array.isArray(snapshot.results.grid) || !snapshot.results.receivers)
      throw new ApiError('INVALID_LEGACY_STATE', 'Invalid or duplicate saved snapshot.');
    ids.add(snapshot.id);
    const validReceiver = (receiver: any) => receiver && Number.isFinite(receiver.dBA) && Array.isArray(receiver.bands) && receiver.bands.length === 6 && receiver.bands.every(Number.isFinite);
    if (!snapshot.results.grid.every(validReceiver) || !Object.values(snapshot.results.receivers).every(validReceiver))
      throw new ApiError('INVALID_LEGACY_STATE', 'Receiver results require six finite bands and an overall level.');
    if (snapshot !== state.baseline && snapshot.baselineId !== state.baseline?.id) throw new ApiError('INVALID_LEGACY_STATE', 'Option baseline does not match.');
    if (snapshot.createdAt && !Number.isFinite(Date.parse(snapshot.createdAt))) throw new ApiError('INVALID_LEGACY_STATE', 'Invalid snapshot timestamp.');
  }
  for (const archive of Object.values(state.archivedStudies || {})) checkState(archive);
}
export class Gate {
  private tail = Promise.resolve();
  async acquire() {
    let release!: () => void;
    const next = new Promise<void>(resolve => { release = resolve; });
    const previous = this.tail; this.tail = next; await previous; return release;
  }
}
