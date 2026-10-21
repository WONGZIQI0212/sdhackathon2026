import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { engine } from '../engine.js';
import type { Input } from '../domain.js';
import type { JobStore } from './store.js';

export function calculateInProcess(input: Input, signal: AbortSignal, onProgress: (percent: number) => void): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('Calculation stopped.')); return; }
    const child = fork(fileURLToPath(new URL('./calculator.cjs', import.meta.url)), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: [], serialization: 'advanced' });
    let result: Record<string, any> | undefined, failure: Error | undefined;
    const abort = () => { failure = new Error('Calculation stopped.'); child.kill(); };
    signal.addEventListener('abort', abort, { once: true });
    child.on('message', (message: any) => {
      if (message.type === 'progress' && Number.isFinite(message.percent)) onProgress(message.percent);
      if (message.type === 'result') result = message.result;
      if (message.type === 'error') failure = new Error('Calculation failed.');
    });
    child.once('error', error => { failure = error; });
    child.once('close', code => {
      signal.removeEventListener('abort', abort);
      if (failure || code !== 0 || !result) reject(failure || new Error('Calculation worker exited without a result.'));
      else resolve(result);
    });
    child.send(input, error => { if (error) { failure = error; child.kill(); } });
  });
}

export function validateResult(input: Input, result: Record<string, any>) {
  const points = engine.gridPoints(input), expectedReceivers = input.town.buildings.reduce((n: number, b: any) => n + b.floors * engine.FACADES.length, 0);
  const finiteReading = (r: any) => r && Number.isFinite(r.dBA) && r.bands?.length === engine.BANDS.length && r.bands.every(Number.isFinite);
  if (result.modelVersion !== engine.VERSION || !Number.isFinite(result.cost) || !Array.isArray(result.grid) || result.grid.length !== points.length ||
      result.grid.some((p: any, i: number) => p.id !== points[i].id || p.x !== points[i].x || p.y !== points[i].y || !finiteReading(p)) ||
      !result.receivers || Object.keys(result.receivers).length !== expectedReceivers || !Object.values(result.receivers).every(finiteReading))
    throw new Error('Worker produced incomplete or nonfinite results.');
  for (const b of input.town.buildings) for (let floor = 1; floor <= b.floors; floor++) for (const facade of engine.FACADES)
    if (!result.receivers[`${b.id}:${floor}:${facade}`]) throw new Error('Worker omitted a receiver.');
  const surface = result.noiseSurface;
  if (!surface || !Array.isArray(surface.xs) || !Array.isArray(surface.ys) || !surface.xs.every(Number.isFinite) || !surface.ys.every(Number.isFinite) ||
      !Array.isArray(surface.samples) || surface.samples.length !== surface.xs.length * surface.ys.length || surface.samples.some((p: any) => !Array.isArray(p) || p.length !== 7 || !p.every(Number.isFinite)))
    throw new Error('Worker produced an incomplete noise surface.');
}

export class JobRunner {
  private timer?: ReturnType<typeof setInterval>;
  private pending?: Promise<void>;
  private controller?: AbortController;
  private currentId?: string;
  private stopped = false;
  constructor(private store: JobStore, private leaseMs = 15_000) {}
  start() {
    this.timer = setInterval(() => this.wake(), 250); this.timer.unref(); this.wake();
  }
  wake() {
    if (this.stopped || this.pending) return;
    this.pending = this.run().catch(() => { /* Storage readiness is reported by health; next poll retries. */ }).finally(() => { this.pending = undefined; });
  }
  cancel(id: string) { if (this.currentId === id) this.controller?.abort(); }
  private async run() {
    const job = await this.store.claim(this.leaseMs); if (!job) return;
    if (this.stopped) { await this.store.finish(job.id, job.token!, undefined, 'Worker shut down before calculation.'); return; }
    const controller = this.controller = new AbortController(); this.currentId = job.id;
    let progress = 0;
    const heartbeat = setInterval(() => {
      void this.store.pulse(job.id, job.token!, this.leaseMs, progress).then(owns => { if (!owns) controller.abort(); }).catch(() => controller.abort());
    }, Math.max(20, Math.floor(this.leaseMs / 3)));
    const timeout = setTimeout(() => controller.abort(), 120_000);
    try {
      if (job.modelVersion !== engine.VERSION) throw new Error('Queued job model version is unavailable. Resubmit with the current model.');
      const result = await calculateInProcess(job.input, controller.signal, value => { progress = Math.max(progress, Math.min(99, value)); });
      validateResult(job.input, result);
      await this.store.finish(job.id, job.token!, result);
    } catch {
      await this.store.finish(job.id, job.token!, undefined, 'Calculation stopped or failed. Retry limit: three attempts.');
    } finally { clearInterval(heartbeat); clearTimeout(timeout); this.controller = undefined; this.currentId = undefined; }
  }
  async stop() { this.stopped = true; clearInterval(this.timer); this.controller?.abort(); await this.pending; }
}
