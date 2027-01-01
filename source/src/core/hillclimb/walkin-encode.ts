
import type { Mip } from '../bc7.ts';
import { kernel, type Kernel, type KernelExports } from '../bc-kernel.ts';
import code from './walkin-encode-wasm.ts';

interface Exports extends KernelExports {
  opaque(d: number, n: number): number;
  arrange(d: number, n: number, how: number): number;
  halve(d: number, w: number, h: number, srgb: number, o: number): void;
  lin(): number; enc(): number;
}

const simd = kernel(code, (x) => {
  const e = x as Exports, lin = new Uint32Array(e.memory.buffer, e.lin(), 256);
  for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = Math.round(Math.fround(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 1024 * (1 << 18)) + (1 << 15); }
  new Uint8Array(e.memory.buffer, e.enc(), 4097).set(Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }));
});

export function encodeLevels(levels: Mip[], apart: boolean): Mip[] | null {
  const k = simd();
  return k && levels.map(({ data, width, height }) => ({ data: k.encode(apart ? 1 : 0, 16, data, width, height), width, height }));
}

const side = (n: number, l: number) => Math.max(1, n >> l);
const rowBytes = (w: number) => Math.ceil(w / 4) * 16;
const align = (n: number) => (n + 15) & ~15;
const DEEP = 4, ROWS = 128;

function room(k: Kernel, bytes: number) {
  const need = k.base + bytes, have = k.x.memory.buffer.byteLength;
  if (need > have) k.x.memory.grow(Math.ceil((need - have) / 65536));
  return new Uint8Array(k.x.memory.buffer);
}

function opaque(k: Kernel, d: Uint8Array) {
  const x = k.x as Exports, step = 1 << 18, mem = room(k, step);
  for (let at = 0; at < d.length; at += step) {
    const n = Math.min(step, d.length - at);
    mem.set(d.subarray(at, at + n), k.base);
    if (!x.opaque(k.base, n >> 2)) return false;
  }
  return true;
}

export interface Strips {
  rows: number;
  take(d: Uint8Array, n: number, solid: boolean, how?: number): boolean;
  end(): Mip[];
}

export function strips(w: number, h: number, srgb: boolean): Strips | null {
  const k = simd();
  if (!k) return null;
  const x = k.x as Exports, kind = srgb ? 0 : 1, out: Mip[] = [];
  for (let l = 0; ; l++) {
    const W = side(w, l), H = side(h, l);
    out.push({ data: new Uint8Array(rowBytes(W) * Math.ceil(H / 4)), width: W, height: H });
    if (W === 1 && H === 1) break;
  }
  let deep = 0;
  while (deep < DEEP && out[deep].height >= 8 && out[deep].width >= 2) deep++;
  if (!deep) return null;
  const rows = Math.min(ROWS, h), px: number[] = [], to: number[] = [];
  let at = 0, y = 0;
  for (let l = 0; l <= deep; l++) { px.push(k.base + at); at = align(at + out[l].width * 4 * Math.max(1, rows >> l)); }
  for (let l = 0; l < deep; l++) { to.push(k.base + at); at = align(at + rowBytes(out[l].width) * Math.ceil(Math.max(1, rows >> l) / 4)); }
  const tail = new Uint8Array(out[deep].width * out[deep].height * 4);
  room(k, at);
  return {
    rows,
    take(d, n, solid, how) {
      const mem = new Uint8Array(x.memory.buffer);
      mem.set(d, px[0]);
      if (how !== undefined) { if (!x.arrange(px[0], n * w, how) && solid) return false; }
      else if (solid && !x.opaque(px[0], n * w)) return false;
      const end = y + n === h;
      for (let l = 0; l <= deep; l++) {
        const { width: W, height: H, data } = out[l], y0 = y >> l, m = end ? H - y0 : n >> l;
        if (m <= 0) break;
        if (l === deep) { tail.set(mem.subarray(px[l], px[l] + m * W * 4), y0 * W * 4); break; }
        x.encode(kind, px[l], W, m, to[l]);
        const per = rowBytes(W);
        data.set(mem.subarray(to[l], to[l] + per * Math.ceil(m / 4)), (y0 >> 2) * per);
        if (m >= 2) x.halve(px[l], W, m, srgb ? 1 : 0, px[l + 1]);
      }
      y += n;
      return true;
    },
    end() { rest(k, out, deep, tail, srgb); return out; },
  };
}

function rest(k: Kernel, out: Mip[], from: number, d: Uint8Array, srgb: boolean) {
  for (let l = from; l < out.length; l++) {
    const { width: W, height: H } = out[l];
    out[l].data = k.encode(srgb ? 0 : 1, 16, d, W, H);
    if (l + 1 < out.length) d = k.halve(d, W, H, srgb ? 1 : 0);
  }
}

export function encodeWhole(d: Uint8Array, w: number, h: number, srgb: boolean, solid: boolean): Mip[] | null {
  const k = simd();
  if (!k || d.length < w * h * 4) return null;
  const s = strips(w, h, srgb);
  if (!s) {
    if (solid && !opaque(k, d)) return null;
    const out: Mip[] = [];
    for (let l = 0; ; l++) {
      const W = side(w, l), H = side(h, l);
      out.push({ data: d, width: W, height: H });
      if (W === 1 && H === 1) break;
    }
    rest(k, out, 0, d, srgb);
    return out;
  }
  for (let y = 0; y < h; y += s.rows) {
    const n = Math.min(s.rows, h - y);
    if (!s.take(d.subarray(y * w * 4, (y + n) * w * 4), n, solid)) return null;
  }
  return s.end();
}
