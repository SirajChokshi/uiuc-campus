

import { awakeTimeout } from './awake.ts';
import { countDecoded } from './bitmap-counter.ts';
import { mayLeave } from './hillclimb/start/stimg-decode.ts';

export const canDecodeAway = () => typeof Worker !== 'undefined' && /Chrome\/\d+/.test(globalThis.navigator?.userAgent ?? '') && mayLeave(globalThis.createImageBitmap);

export interface AwayJob { id: number; blob: Blob; opts: ImageBitmapOptions }
interface Slot { w: Worker; jobs: Map<number, (img: ImageBitmap | null) => void> }

const MOST = 4, LINGER = 5000, PATIENCE = 10000;

let slots: Slot[] = [], next = 0, broken = false, idle: ReturnType<typeof setTimeout> | undefined;

function end(s: Slot) {
  s.w.terminate();
  slots = slots.filter((o) => o !== s);
  for (const done of s.jobs.values()) done(null);
  s.jobs.clear();
}

function slot(): Slot | null {
  if (broken || typeof Worker === 'undefined') return null;
  const least = slots.reduce<Slot | null>((a, b) => (!a || b.jobs.size < a.jobs.size ? b : a), null);
  if (least && (!least.jobs.size || slots.length >= Math.max(1, Math.min(MOST, (navigator.hardwareConcurrency || 4) >> 1)))) return least;
  try {
    const s: Slot = { w: new Worker(new URL('./decode-away-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map() };
    s.w.onmessage = ({ data: { id, img } }: MessageEvent<{ id: number; img?: ImageBitmap }>) => {
      const done = s.jobs.get(id);
      s.jobs.delete(id);
      if (img) countDecoded(img);
      if (done) done(img ?? null); else img?.close();
      if (slots.every((o) => !o.jobs.size)) { clearTimeout(idle); idle = setTimeout(() => slots.forEach(end), LINGER); (idle as { unref?: () => void }).unref?.(); }
    };
    s.w.onerror = (e) => { e.preventDefault(); broken = true; end(s); };
    slots.push(s);
    return s;
  } catch { broken = true; return least; }
}

export async function decodeAway(blob: Blob, opts: ImageBitmapOptions): Promise<ImageBitmap> {
  const s = slot();
  if (s) {
    clearTimeout(idle);
    const img = await new Promise<ImageBitmap | null>((done) => {
      const id = next++, stop = awakeTimeout(() => { broken = true; end(s); }, PATIENCE);
      s.jobs.set(id, (got) => { stop(); done(got); });
      try { s.w.postMessage({ id, blob, opts } satisfies AwayJob); } catch { s.jobs.delete(id); stop(); done(null); }
    });
    if (img) return img;
  }
  return createImageBitmap(blob, opts);
}
