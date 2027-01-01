import { encodeWith, free, type Encode, type Encoded, type MakeSurface, type Surface } from './library-budget.ts';

export { FULL, free, resetFormat, type Encode, type Encoded } from './library-budget.ts';

export function surface(w: number, h: number, read = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', read ? { willReadFrequently: true } : undefined);
  if (!g) throw new Error('no 2D canvas');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  return { c, g };
}

const wrap = (c: HTMLCanvasElement, g: CanvasRenderingContext2D): Surface => ({ img: c, g, blob: (type, q) => new Promise((ok) => c.toBlob(ok, type, q)) });
const make: MakeSurface = (w, h) => { const { c, g } = surface(w, h); return wrap(c, g); };


const IDLE_MS = 20000, JOB_MS = 8000;
let worker: Worker | null = null, broken = false, seq = 0, idle: ReturnType<typeof setTimeout> | undefined;
const jobs = new Map<number, (e: Encoded | null) => void>();

function stop(dead: boolean) {
  broken ||= dead;
  worker?.terminate(); worker = null;
  for (const f of [...jobs.values()]) f(null);
}

function hire(): Worker | null {
  if (worker || broken) return worker;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !OffscreenCanvas.prototype.convertToBlob || typeof createImageBitmap !== 'function') { broken = true; return null; }
  try {
    worker = new Worker(new URL('./library-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; out?: Encoded; err?: string }>) => jobs.get(data.id)?.(data.out ?? null);
    worker.onerror = (e) => { e.preventDefault(); stop(true); };
    worker.onmessageerror = () => stop(true);
  } catch { broken = true; worker = null; }
  return worker;
}

function away(src: ImageBitmap | Blob): Promise<Encoded | null> {
  const w = hire();
  if (!w) { if (!(src instanceof Blob)) src.close(); return Promise.resolve(null); }
  clearTimeout(idle);
  return new Promise((ok) => {
    const id = ++seq, timer = setTimeout(() => stop(true), JOB_MS);
    jobs.set(id, (e) => {
      clearTimeout(timer); jobs.delete(id);
      if (!jobs.size && worker) idle = setTimeout(() => stop(false), IDLE_MS);
      ok(e);
    });
    try { w.postMessage({ id, src }, src instanceof Blob ? [] : [src]); } catch { jobs.get(id)?.(null); }
  });
}


const ready = new WeakMap<Blob, Encoded>();

export const encodeHere = (c: HTMLCanvasElement) => encodeWith(make, c, c.width, c.height, wrap(c, c.getContext('2d')!));

export async function encodeCanvas(c: HTMLCanvasElement): Promise<Encoded> {
  let e: Encoded | null = null;
  if (hire()) {
    const bmp = await createImageBitmap(c).catch(() => null);
    if (bmp) e = await away(bmp);
  }
  e ??= await encodeHere(c);
  ready.set(e.full, e);
  return e;
}

async function decode(b: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; done(): void }> {
  if (typeof createImageBitmap === 'function') {
    try { const img = await createImageBitmap(b); return { img, w: img.width, h: img.height, done: () => img.close() }; } catch {   }
  }
  const u = URL.createObjectURL(b), img = new Image();
  try {
    img.src = u;
    await img.decode();
    return { img, w: img.naturalWidth || 1024, h: img.naturalHeight || 1024, done: () => URL.revokeObjectURL(u) };
  } catch (e) { URL.revokeObjectURL(u); throw e; }
}

export const encodeBlob: Encode = async (image) => {
  const known = ready.get(image);
  if (known) return known;
  const e = await away(image);
  if (e) return e;
  const d = await decode(image);
  try { return await encodeWith(make, d.img, d.w, d.h); } finally { d.done(); }
};
