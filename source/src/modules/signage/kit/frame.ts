
import type { Fill, Filled } from './fill.ts';

interface Lane { w: Worker; jobs: Map<number, (f: Filled | null) => void> }

const LEAST = 128 * 128;
const FORMATS = new Set(['BGRA', 'BGRX', 'RGBA', 'RGBX']);
const LANES: Lane[] = [];
const proven = new Map<string, boolean | null>();
let on: boolean | undefined, jobs = 0, idle: ReturnType<typeof setTimeout> | undefined;

function stop(broke: boolean) {
  if (broke) on = false;
  else if (LANES.some((l) => l.jobs.size)) return;
  for (const l of LANES.splice(0)) { l.w.terminate(); for (const f of l.jobs.values()) f(null); }
}

function lane(): Lane | undefined {
  clearTimeout(idle);
  let l = LANES.reduce<Lane | undefined>((a, q) => (!a || q.jobs.size < a.jobs.size ? q : a), undefined);
  if (l && (!l.jobs.size || LANES.length >= Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)))) return l;
  try { l = { w: new Worker(new URL('./fill-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map() }; }
  catch { stop(true); return; }
  const q = l;
  q.w.onmessage = (e: MessageEvent<{ id: number; out?: Filled }>) => { q.jobs.get(e.data.id)?.(e.data.out ?? null); q.jobs.delete(e.data.id); clearTimeout(idle); idle = setTimeout(stop, 10000, false); };
  q.w.onerror = (e) => { e.preventDefault(); stop(true); };
  LANES.push(q);
  return q;
}

function send(v: VideoFrame, f: Fill, size: number): Promise<Filled | null> | undefined {
  const l = lane();
  if (l) {
    const id = jobs++;
    try {
      l.w.postMessage({ id, img: v, f, size }, [v]);
      return new Promise((done) => { l.jobs.set(id, done); });
    } catch { stop(true); }
  }
  v.close();
}

function frameOf(img: unknown): VideoFrame | undefined {
  on ??= typeof Worker !== 'undefined' && typeof VideoFrame !== 'undefined' && /Chrome\/\d+/.test(navigator.userAgent);
  if (!on || !(img instanceof ImageBitmap) || img.width * img.height < LEAST) return;
  let v: VideoFrame;
  try { v = new VideoFrame(img, { timestamp: 0 }); } catch { on = false; return; }
  const c = v.colorSpace;
  if (FORMATS.has(v.format ?? '') && c.primaries === 'bt709' && c.transfer === 'iec61966-2-1' && v.displayWidth === img.width && v.displayHeight === img.height) return v;
  v.close();
}

const alike = (a: Uint32Array, b: Uint32Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export function fillLater(img: unknown, f: Fill, size: number, mine: () => Filled): Promise<Filled | null> | undefined {
  const v = frameOf(img);
  if (!v) return;
  const format = v.format!, known = proven.get(format);
  if (known) return send(v, f, size);
  if (known === null) { v.close(); return; }
  const here = mine(), there = send(v, f, size);
  if (!there) return Promise.resolve(here);
  proven.set(format, null);
  void there.then((got) => {
    if (got && got.mean === here.mean && alike(got.px, here.px)) proven.set(format, true);
    else stop(true);
  });
  return Promise.resolve(here);
}
