import { awakeTimeout } from '../../../core/awake.ts';
import { CAUSTIC_RANGE } from './water-leap-waves.ts';

const PATIENCE = 8000;

export interface Baker {
  onmessage: ((e: MessageEvent<Uint8Array>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  postMessage(n: number): void;
  terminate(): void;
}

const spawn = (): Baker => new Worker(new URL('./water-leap-worker.ts', import.meta.url), { type: 'module' }) as unknown as Baker;

export function calmTexels(n: number) {
  const d = new Uint8Array(n * n * 4);
  new Uint32Array(d.buffer).fill(((Math.round(255 / CAUSTIC_RANGE) << 24) | (128 << 8) | 128) >>> 0);
  return d;
}

export function bakeWaves(n: number, here: (n: number) => Uint8Array, start: () => Baker = spawn, patience = PATIENCE): Promise<Uint8Array> {
  return new Promise((done) => {
    let w: Baker;
    try { w = start(); } catch { done(here(n)); return; }
    let over = false;
    const end = (d?: Uint8Array) => {
      if (over) return;
      over = true; timer(); w.terminate();
      done(d?.length === n * n * 4 ? d : here(n));
    };
    const timer = awakeTimeout(end, patience);
    w.onmessage = (e) => end(e.data);
    w.onerror = (e) => { e.preventDefault?.(); end(); };
    w.postMessage(n);
  });
}

export interface Budget {
  steps: number;
  march: number;
  aniso: number;
}

const BUDGETS: Record<string, Budget> = {
  ultra: { steps: 26, march: 9, aniso: 4 },
  high: { steps: 20, march: 7, aniso: 2 },
};

export const budgetOf = (q: string): Budget | null => (Object.hasOwn(BUDGETS, q) ? BUDGETS[q] : null);
