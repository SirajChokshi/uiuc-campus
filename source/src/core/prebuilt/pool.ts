import { STALL, watch, type Watch } from '../stall.ts';
import { decodeCell } from './cells.ts';
import type { Stored } from './format.ts';
import { unpack } from './unpack.ts';

interface Lane { w: Worker; jobs: Map<number, { s: Stored; tree: boolean; ok: (b: unknown) => void; fail: (e: Error) => void }>; stall?: Watch }
let lanes: Lane[] | undefined, next = 0, idle: ReturnType<typeof setTimeout> | undefined;

const here = async (s: Stored, tree: boolean): Promise<unknown> => { const b = await unpack(s); return tree ? decodeCell(b) : b; };

function drop(l: Lane) {
  l.stall?.end(); l.w.terminate();
  lanes = lanes?.filter((o) => o !== l);
  for (const j of l.jobs.values()) here(j.s, j.tree).then(j.ok, j.fail);
  l.jobs.clear();
}

function rest() {
  clearTimeout(idle);
  idle = setTimeout(() => { if (lanes?.every((l) => !l.jobs.size)) { lanes.forEach((l) => l.w.terminate()); lanes = undefined; } }, 20000);
}

function start() {
  const list: Lane[] = [];
  if (typeof Worker === 'undefined') return list;
  try {
    for (let i = 0; i < Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) >> 1)); i++) {
      const l: Lane = { w: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), jobs: new Map() };
      l.w.onmessage = ({ data: { id, out, error } }: MessageEvent<{ id: number; out: ArrayBuffer; error?: string }>) => {
        const j = l.jobs.get(id);
        if (!j) return;
        l.jobs.delete(id);
        if (l.jobs.size) l.stall?.moved(); else { l.stall?.end(); l.stall = undefined; }
        rest();
        if (error === undefined) j.ok(out); else j.fail(new Error(error));
      };
      l.w.onerror = (e) => { e.preventDefault(); drop(l); };
      list.push(l);
    }
  } catch {   }
  return list;
}

export function unpackLater(s: Stored): Promise<ArrayBuffer> {
  if (!s.codec) return Promise.resolve(s.bytes);
  return run(s, false) as Promise<ArrayBuffer>;
}

export const decodeLater = (s: Stored): Promise<unknown> => run(s, true);

function run(s: Stored, tree: boolean): Promise<unknown> {
  lanes ??= start();
  if (!lanes.length) return here(s, tree);
  const l = lanes.reduce((a, b) => (b.jobs.size < a.jobs.size ? b : a));
  return new Promise((ok, fail) => {
    const id = next++;
    l.w.postMessage({ ...s, id, tree });
    l.jobs.set(id, { s, tree, ok, fail });
    l.stall ??= watch(STALL.worker, () => drop(l));
  });
}
