
import { gunzipSync, inflateSync } from 'three/examples/jsm/libs/fflate.module.js';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';

export const prompt = { on: false };

export const promptIn = (ctx: Ctx) => (prompt.on = ctx.config.params.has('prompt'));

export const inflateNow = (b: ArrayBuffer) => inflateSync(new Uint8Array(b));
export const gunzipNow = (b: Uint8Array) => gunzipSync(b);

export function deferScenery() {
  const E: Any = cut.engine;
  if (!prompt.on || !E) return;
  const settle = E.settle.bind(E);
  let job: Promise<void> | null = null, next: [number, number] | null = null;
  const run = () => {
    if (job || !next) return;
    const [x, z] = next; next = null;
    job = Promise.resolve(settle(x, z)).catch(() => {}).finally(() => { job = null; run(); });
  };
  E.settle = (x: number, z: number) => { next = [x, z]; run(); return Promise.resolve(); };
  (globalThis as Any).__caughtUp = async () => { while (job) await job; };
}
