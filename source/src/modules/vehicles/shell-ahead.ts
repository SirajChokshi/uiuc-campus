import type { Model } from './model.ts';
import type { Hull, Shell } from './shell.ts';

const IDLE = 15000;
const PATIENCE = 1500;
const MOST = 2;

export type Job = { hulls: Hull[] };
export type Done = Shell[];

interface Lane { w: Worker; jobs: Map<number, (d: Done | null) => void> }
const lanes: Lane[] = [];
let next = 0, broken = false, timer: ReturnType<typeof setTimeout> | undefined;

function retire() {
  if (lanes.some((l) => l.jobs.size)) return;
  for (const l of lanes) l.w.terminate();
  lanes.length = 0;
}

function fail() {
  broken = true;
  for (const l of lanes) { l.w.terminate(); for (const done of l.jobs.values()) done(null); }
  lanes.length = 0;
}

function lane(): Lane | null {
  if (typeof Worker === 'undefined' || broken) return null;
  let best: Lane | undefined;
  for (const l of lanes) if (!best || l.jobs.size < best.jobs.size) best = l;
  if (best && (!best.jobs.size || lanes.length >= MOST)) return best;
  try {
    const l: Lane = { w: new Worker(new URL('./shell-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map() };
    l.w.onmessage = (e: MessageEvent<{ id: number; done: Done | null }>) => {
      l.jobs.get(e.data.id)?.(e.data.done); l.jobs.delete(e.data.id);
      clearTimeout(timer); timer = setTimeout(retire, IDLE);
      (timer as { unref?: () => void }).unref?.();
    };
    const broke = (e: Event) => { e.preventDefault(); fail(); };
    l.w.onerror = broke; l.w.onmessageerror = broke;
    lanes.push(l);
    return l;
  } catch { broken = true; return null; }
}

function send(job: Job, moved: ArrayBufferLike[], take: (d: Done | null) => void) {
  const l = lane();
  if (!l) return false;
  clearTimeout(timer);
  const id = next++;
  l.jobs.set(id, take);
  l.w.postMessage({ id, job }, moved as ArrayBuffer[]);
  return true;
}

export const canWorkAway = () => typeof Worker !== 'undefined' && !broken;

export function shellsAway(hulls: Hull[], take: (s: Shell[] | null) => void): Promise<void> {
  return new Promise((done) => {
    const late = setTimeout(done, PATIENCE);
    const moved = hulls.flatMap((h) => [h.pos.buffer, h.idx.buffer, ...(h.solid ? [h.solid.wheel.buffer] : [])]);
    if (!send({ hulls }, moved, (s) => { clearTimeout(late); take(s); done(); })) { clearTimeout(late); take(null); done(); }
  });
}

let prepare: ((m: Model) => Promise<unknown>) | null = null;
export const wantShells = (f: ((m: Model) => Promise<unknown>) | null) => { prepare = f; };
export async function withShells(m: Model) { await prepare?.(m); return m; }
