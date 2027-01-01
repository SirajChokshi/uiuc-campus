
import type { Stored } from '../prebuilt/format.ts';
import { STALL, watch, type Watch } from '../stall.ts';
import { unpackSlim } from './tripslim-mesh.ts';

interface Hand { w: Worker; jobs: Map<number, { pieces: Stored[]; ok: (b: ArrayBuffer) => void; fail: (e: Error) => void }>; stall?: Watch; idle?: ReturnType<typeof setTimeout> }
const LINGER_MS = 2000;
let hand: Hand | null = null, broken = typeof Worker === 'undefined', next = 0;

function stop(h: Hand, lost: boolean) {
  h.stall?.end(); clearTimeout(h.idle); h.w.terminate();
  if (hand === h) hand = null;
  if (lost) broken = true;
  for (const j of h.jobs.values()) unpackSlim(j.pieces).then(j.ok, j.fail);
  h.jobs.clear();
}

function start(): Hand | null {
  if (hand || broken) return hand;
  try {
    const h: Hand = { w: new Worker(new URL('./tripslim-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map() };
    h.w.onmessage = ({ data: { id, out, error } }: MessageEvent<{ id: number; out: ArrayBuffer; error?: string }>) => {
      const j = h.jobs.get(id);
      if (!j) return;
      h.jobs.delete(id);
      if (h.jobs.size) h.stall?.moved();
      else { h.stall?.end(); h.stall = undefined; h.idle = setTimeout(() => stop(h, false), LINGER_MS); }
      if (error === undefined) j.ok(out); else j.fail(new Error(error));
    };
    h.w.onerror = (e) => { e.preventDefault(); stop(h, true); };
    return (hand = h);
  } catch { broken = true; return null; }
}

export function unpackAway(pieces: Stored[]): Promise<ArrayBuffer> {
  const h = start();
  if (!h) return unpackSlim(pieces);
  return new Promise((ok, fail) => {
    const id = next++;
    clearTimeout(h.idle);
    h.w.postMessage({ id, pieces });
    h.jobs.set(id, { pieces, ok, fail });
    h.stall ??= watch(STALL.worker, () => stop(h, true));
  });
}
