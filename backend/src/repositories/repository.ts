import type { StudyState } from '../domain.js';
export interface ProjectRepository {
  kind: string;
  read(): Promise<StudyState | null>;
  write(value: StudyState, expectedRevision: number): Promise<void>;
  importState(value: StudyState): Promise<void>;
  health(): Promise<void>;
  close(): Promise<void>;
}
