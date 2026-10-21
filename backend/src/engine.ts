import { createRequire } from 'node:module';
import { api } from '../lib/service.mjs';
import type { Input, StudyState } from './domain.js';
import type { ProjectRepository } from './repositories/repository.js';

// Reuse the exact prototype engine. No formula or historic snapshot is rewritten by this migration.
const require = createRequire(import.meta.url);
export const engine = require('../../frontend/public/model.js');
export const legacyApi = (request: Request, repository: ProjectRepository, calculate?: (input: Input, onProgress?: (progress: any) => void) => Promise<any>): Promise<Response> => api(request, repository, undefined, calculate);
export const newProject = (): StudyState => ({ revision: 0, baseline: null, scenarios: [], draft: engine.studyInput() as Input });
