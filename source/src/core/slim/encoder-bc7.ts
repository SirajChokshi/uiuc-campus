
import { bcKernels } from '../bc-kernel.ts';
import code from './encoder-bc7-wasm.ts';

interface Aid { memory: WebAssembly.Memory; heap(): number; lin(): number; enc(): number; decode(s: number, w: number, h: number, o: number): void; halve(d: number, w: number, h: number, srgb: number, o: number): void }

let made: Aid | null | undefined;
function aid(): Aid | null {
  if (!bcKernels.enabled) return null;
  if (made !== undefined) return made;
  made = null;
  try {
    const x = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(code), (c) => c.charCodeAt(0))), {}).exports as unknown as Aid;
    new Float64Array(x.memory.buffer, x.lin(), 256).set(Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }));
    new Uint8Array(x.memory.buffer, x.enc(), 4097).set(Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }));
    made = x;
  } catch { made = null; }
  return made;
}

function strips(x: Aid, d: Uint8Array, line: number, rows: number, step: number, per: number, out: Uint8Array, f: (at: number, n: number, to: number) => void) {
  const band = Math.min(rows, Math.max(step, Math.floor((1 << 19) / Math.max(line, per / step) / step) * step));
  const base = x.heap(), to = base + ((band * line + 15) & ~15), need = to + Math.ceil(band / step) * per, have = x.memory.buffer.byteLength;
  if (need > have) x.memory.grow(Math.ceil((need - have) / 65536));
  const mem = new Uint8Array(x.memory.buffer);
  for (let y = 0, o = 0; y < rows; y += band) {
    const n = Math.min(band, rows - y), len = Math.min(Math.ceil(n / step) * per, out.length - o);
    mem.set(d.subarray(y * line, (y + n) * line), base);
    f(base, n, to);
    out.set(mem.subarray(to, to + len), o);
    o += len;
  }
  return out;
}

export function decodeAid(src: Uint8Array, w: number, h: number): Uint8Array | null {
  const x = aid();
  return x && strips(x, src, Math.ceil(w / 4) * 16, Math.ceil(h / 4), 1, w * 16, new Uint8Array(w * h * 4), (at, n, to) => x.decode(at, w, n * 4, to));
}

export function halveAid(data: Uint8Array, w: number, h: number, srgb: boolean): Uint8Array | null {
  const x = aid();
  if (!x) return null;
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1);
  return strips(x, data, w * 4, H === 1 ? h : H * 2, H === 1 ? h : 2, W * 4, new Uint8Array(W * H * 4), (at, n, to) => x.halve(at, w, n, srgb ? 1 : 0, to));
}



type Encode = (d: Uint8Array, w: number, h: number) => Uint8Array;
interface Row { px: Int32Array; blocks: Uint8Array }
let recent = new Map<number, Row>(), recentKey = '';
const KEPT = 8 << 20;
const drop = () => { recent = new Map(); recentKey = ''; };

const words = (d: Uint8Array) => (d.byteOffset & 3 ? null : new Int32Array(d.buffer, d.byteOffset, d.length >> 2));
function mark(px: Int32Array, at: number, n: number) {
  let m = 0;
  for (let i = 0, step = Math.max(1, (n / 61) | 0); i < n; i += step) m = Math.imul(m ^ px[at + i], 0x9e3779b1) ^ (m >>> 15);
  return m;
}
function equal(a: Int32Array, b: Int32Array, at: number) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[at + i]) return false;
  return true;
}

export function encodeOnce(encode: Encode, d: Uint8Array, w: number, h: number, apart: boolean): Uint8Array {
  const out = encode(d, w, h), px = words(d);
  if (!px || w & 3 || h & 3) return out;
  const key = `${w}|${apart}`, n = w * 4;
  if (key !== recentKey || (recent.size + h / 4) * n * 4 > KEPT) drop();
  if (h * w * 4 > KEPT) return out;
  recentKey = key;
  for (let y = 0; y < h / 4; y++) recent.set(mark(px, y * n, n), { px: px.slice(y * n, y * n + n), blocks: out.slice(y * n, y * n + n) });
  return out;
}

export function encodeAgain(encode: Encode, d: Uint8Array, w: number, h: number, apart: boolean): Uint8Array {
  const known = recent, px = words(d), fits = known.size > 0 && recentKey === `${w}|${apart}` && !(h & 3);
  drop();
  if (!fits || !px) return encode(d, w, h);
  const n = w * 4, out = new Uint8Array(w * h);
  let from = 0;
  const fill = (to: number) => { if (to > from) out.set(encode(d.subarray(from * n * 4, to * n * 4), w, (to - from) * 4), from * n); };
  for (let y = 0; y < h / 4; y++) {
    const r = known.get(mark(px, y * n, n));
    if (!r || !equal(r.px, px, y * n)) continue;
    fill(y); out.set(r.blocks, y * n); from = y + 1;
  }
  fill(h / 4);
  return out;
}
