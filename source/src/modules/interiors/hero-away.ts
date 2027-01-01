import { awakeTimeout } from '../../core/awake.ts';
import type { Indices, Series } from './hero-arrays.ts';
import { flattenShade, type ShadeJob, type ShadeOut } from './hero-flatten.ts';
import type { Ask, Reply } from './hero-jobs.ts';
import { measureLight, type LightJob, type LightOut } from './hero-measure.ts';
import { atOnce, type Pace, type Steps } from './hero-pace.ts';

const IDLE = 20000;
const PATIENCE = 15000;
const STRETCH = 2 << 20;

let worker: Worker | null = null, broken = false, next = 0;
let rest: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, { ok: (v: unknown) => void; here: () => void }>();

function close() {
  clearTimeout(rest);
  worker?.terminate(); worker = null;
  for (const w of [...waiting.values()]) w.here();
  waiting.clear();
}
function lose(why: unknown) {
  if (!broken) console.warn('[interiors] preparing light here, the worker failed', why);
  broken = true; close();
}
const idle = () => { clearTimeout(rest); if (worker && !waiting.size) { rest = setTimeout(close, IDLE); (rest as { unref?: () => void }).unref?.(); } };

export function wake() {
  if (broken || typeof Worker === 'undefined') return null;
  if (!worker) try {
    const w = (worker = new Worker(new URL('./hero-worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<Reply>) => {
      const job = waiting.get(e.data.id);
      if (!job) return;
      waiting.delete(e.data.id);
      if (e.data.err) job.here(); else job.ok(e.data.out);
      idle();
    };
    w.onerror = (e) => { e.preventDefault(); lose(e.message); };
    w.onmessageerror = () => lose('unreadable answer');
  } catch (err) { lose(err); return null; }
  idle();
  return worker;
}

const turns = <T>(steps: Steps<T>, pace?: Pace) => (pace && !pace.urgent ? pace.run(steps) : atOnce(steps));

type Job = LightJob | ShadeJob;
function* parcel<J extends Job>(j: J): Steps<{ job: J; moved: ArrayBuffer[] }> {
  const all: (Series['a'] | Indices)[] = [...j.series.map((s) => s.a), ...j.index];
  let size = 0;
  for (const a of all) size += Math.ceil(a.byteLength / 8) * 8;
  const buf = new ArrayBuffer(size), bytes = new Uint8Array(buf), copies: typeof all = [];
  for (let i = 0, at = 0, due = STRETCH; i < all.length; i++) {
    const a = all[i];
    bytes.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    copies.push(new (a.constructor as Float32ArrayConstructor)(buf, at, a.length));
    at += Math.ceil(a.byteLength / 8) * 8;
    if (at >= due) { due = at + STRETCH; yield; }
  }
  const n = j.series.length, job = { ...j, series: j.series.map((s, i) => ({ ...s, a: copies[i] as Series['a'] })), index: copies.slice(n) as Indices[] };
  return { job, moved: [buf, ...('maps' in j ? j.maps.map((m) => m.px.buffer as ArrayBuffer) : [])] };
}

async function ask<J extends Job, T>(make: () => Steps<J>, run: (j: J) => T, pace?: Pace): Promise<T> {
  const j = await turns(make(), pace);
  if (!wake()) return run(j);
  const { job, moved } = await turns(parcel(j), pace), w = wake();
  if (!w) return run(j);
  return new Promise<T>((resolve, reject) => {
    const here = () => { try { resolve(run('maps' in j && j.maps.some((m) => !m.px.length) ? atOnce(make()) : j)); } catch (err) { reject(err); } };
    const id = next++, late = awakeTimeout(() => lose('no answer'), PATIENCE);
    clearTimeout(rest);
    waiting.set(id, { ok: (v) => { late(); resolve(v as T); }, here: () => { late(); here(); } });
    try { w.postMessage(('maps' in job ? { id, light: job } : { id, shade: job }) satisfies Ask, moved); } catch { late(); waiting.delete(id); here(); idle(); }
  });
}

export const measureAway = (make: () => Steps<LightJob>, pace?: Pace): Promise<LightOut> => ask(make, measureLight, pace);
export const flattenAway = (j: ShadeJob, pace?: Pace): Promise<ShadeOut> => ask(function* () { return j; }, flattenShade, pace);
