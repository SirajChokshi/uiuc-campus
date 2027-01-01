import type { Steps } from '../hero-pace.ts';
import type { Opening } from './peek-opening.ts';
import { decodeThinned, jobKey, unpackBaked } from './peek-baked.ts';
import type { Baked } from './peek-baked-source.ts';
import { pack, reduce, thin, thinnerReady, unpack, type Thinnable, type ThinJob, type Thinned, type ThinOptions } from './peek-thin.ts';

type Result = Thinned;

function away(job: ThinJob, signal: AbortSignal): Promise<Result | undefined> {
  return new Promise((done, fail) => {
    let w: Worker;
    try { w = new Worker(new URL('./peek-large-worker.ts', import.meta.url), { type: 'module' }); } catch { done(undefined); return; }
    const end = () => { w.terminate(); signal.removeEventListener('abort', stop); };
    const stop = () => { end(); fail(signal.reason); };
    signal.addEventListener('abort', stop);
    w.onmessage = (e: MessageEvent<Result>) => { end(); done(e.data); };
    w.onerror = (e) => { e.preventDefault(); end(); console.warn('[interiors] thinning worker failed', e.message); done(undefined); };
    w.postMessage(job);
  });
}

let shipped: Promise<Baked | null> | null = null;
export const offerBaked = (b: Promise<Baked | null> | null) => { shipped = b; };
let watch: ((job: ThinJob, res: Thinned) => void) | null = null;
export const watchThinning = (f: typeof watch) => { watch = f; };

async function recalled(job: ThinJob): Promise<Thinned> {
  try {
    const b = await shipped, bytes = b && unpackBaked(new Uint8Array(b.bytes)).get(jobKey(job, b.code));
    return bytes ? decodeThinned(job, bytes) : null;
  } catch { return null; }
}

export async function thinAway(pieces: Thinnable[], O: Opening[], budget: number, opt: ThinOptions, run: <R>(s: Steps<R>) => Promise<R>, signal: AbortSignal) {
  if (watch) {
    await thinnerReady();
    const job = await run(pack(pieces, O, budget, opt)), kept = structuredClone(job), res = await run(reduce(job));
    watch(kept, res);
    return unpack(pieces, res);
  }
  if (typeof Worker === 'undefined' && !shipped) { await thinnerReady(); return run(thin(pieces, O, budget, opt)); }
  const job = await run(pack(pieces, O, budget, opt)), known = shipped && (await recalled(job));
  if (known) return unpack(pieces, known);
  const res = typeof Worker === 'undefined' ? undefined : await away(job, signal);
  if (res !== undefined) return unpack(pieces, res);
  await thinnerReady();
  return unpack(pieces, await run(reduce(job)));
}
