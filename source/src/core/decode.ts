import { unpack } from './decode-mesh.ts';
import { STALL, watch, type Watch } from './stall.ts';

interface Slot { w: Worker; jobs: Map<number, { bytes: ArrayBuffer; ok: (b: ArrayBuffer) => void; fail: (e: Error) => void }>; stall?: Watch }

let slots: Slot[] | undefined, idle: ReturnType<typeof setTimeout> | undefined, next = 0;
const LINGER_MS = 20000;

const inline = (bytes: ArrayBuffer) => unpack(new Uint8Array(bytes));

function stop(s: Slot) {
  s.stall?.end(); s.stall = undefined;
  s.w.terminate();
  if (slots) slots = slots.filter((o) => o !== s);
  for (const j of s.jobs.values()) inline(j.bytes).then(j.ok, j.fail);
  s.jobs.clear();
}

function linger() {
  clearTimeout(idle);
  idle = setTimeout(() => { if (slots?.every((s) => !s.jobs.size)) { slots.forEach(stop); slots = undefined; } }, LINGER_MS);
}

function start(): Slot[] {
  const list: Slot[] = [];
  if (typeof Worker === 'undefined') return list;
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1));
  try {
    for (let i = 0; i < n; i++) {
      const s: Slot = { w: new Worker(new URL('./decode-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map() };
      s.w.onmessage = ({ data: { id, out, error } }: MessageEvent<{ id: number; out: ArrayBuffer; error?: string }>) => {
        const j = s.jobs.get(id);
        if (!j) return;
        s.jobs.delete(id);
        if (s.jobs.size) s.stall?.moved(); else { s.stall?.end(); s.stall = undefined; }
        linger();
        if (error === undefined) j.ok(out); else j.fail(new Error(error));
      };
      s.w.onerror = (e) => { e.preventDefault(); stop(s); };
      list.push(s);
    }
  } catch {   }
  return list;
}

function mesh(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  slots ??= start();
  if (!slots.length) return inline(bytes);
  const s = slots.reduce((a, b) => (b.jobs.size < a.jobs.size ? b : a));
  return new Promise((ok, fail) => {
    const id = next++;
    s.w.postMessage({ id, bytes });
    s.jobs.set(id, { bytes, ok, fail });
    s.stall ??= watch(STALL.worker, () => stop(s));
  });
}

function inflate(bytes: ArrayBuffer) {
  const z = new DecompressionStream('deflate-raw'), w = z.writable.getWriter();
  w.write(new Uint8Array(bytes)).then(() => w.close()).catch(() => {});
  return new Response(z.readable).arrayBuffer();
}

export async function decode(bytes: ArrayBuffer, codec: string, rel: string, _read: (path: string) => Promise<ArrayBuffer>): Promise<ArrayBuffer> {
  try {
    if (codec === 'm1') return await mesh(bytes);
    if (codec === 'z') return await inflate(bytes);
  } catch (e) { throw new Error(`${rel}: cannot decode (${(e as Error)?.message ?? e})`); }
  throw new Error(`${rel}: unknown codec ${codec}`);
}
