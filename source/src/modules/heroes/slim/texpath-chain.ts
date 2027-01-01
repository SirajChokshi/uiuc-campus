
import type { Kernel } from '../../../core/bc-kernel.ts';
import { simdKernel } from '../../../core/slim/encoder.ts';

export type ChainCodec = 'bc1' | 'bc4' | 'bc5';
interface Mip { data: Uint8Array; width: number; height: number }
interface Exports {
  memory: WebAssembly.Memory;
  encode(kind: number, d: number, w: number, h: number, o: number): void;
  halve(d: number, w: number, h: number, mode: number, o: number): void;
  order(d: number, n: number, swap: number, solid: number): number;
  bleed(d: number, w: number, h: number, known: number, mean: number): void;
  halvecut(d: number, w: number, h: number, o: number): void;
}

export interface Rows {
  width: number; height: number;
  swap: boolean;
  solid: boolean;
  fill(into: Uint8Array, y: number, rows: number): Promise<void> | void;
}

const KIND: Record<ChainCodec, [number, number]> = { bc1: [1, 8], bc4: [4, 8], bc5: [5, 16] };
const STRIP = 1 << 20;
const MOST = 12 << 20;
const up = (n: number) => (n + 15) & ~15;
const half = (n: number) => Math.max(1, n >> 1);

function room(k: Kernel, bytes: number) {
  const have = k.x.memory.buffer.byteLength, need = k.base + bytes;
  if (need > have) k.x.memory.grow(Math.ceil((need - have) / 65536));
  return new Uint8Array(k.x.memory.buffer);
}

let busy = false;

export async function chainOf(src: Rows, codec: ChainCodec, srgb: boolean): Promise<Mip[] | null | undefined> {
  const k = simdKernel(), { width: w, height: h } = src;
  if (!k || busy || w < 4 || h < 4) return undefined;
  const [kind, size] = KIND[codec], x = k.x as unknown as Exports, mode = srgb ? 1 : 0;
  const line = w * 4, per = Math.ceil(w / 4) * size;
  const rows = Math.min(h, Math.max(4, Math.floor(STRIP / line / 4) * 4));
  const W = half(w), H = half(h), first = W * H * 4, second = half(W) * half(H) * 4;
  const a = k.base, out = a + up(rows * line), one = out + up(Math.max(Math.ceil(rows / 4) * per, Math.ceil(W / 4) * Math.ceil(H / 4) * size)), two = one + up(first);
  const total = two + up(second) - a;
  if (total > MOST) return undefined;
  busy = true;
  try {
    const mem = room(k, total);
    const top = new Uint8Array(per * Math.ceil(h / 4));
    for (let y = 0; y < h; y += rows) {
      const n = Math.min(rows, h - y), len = Math.ceil(n / 4) * per;
      await src.fill(mem.subarray(a, a + n * line), y, n);
      if (!x.order(a, w * n, src.swap ? 1 : 0, src.solid ? 1 : 0)) return codec === 'bc1' ? null : undefined;
      x.encode(kind, a, w, n, out);
      top.set(mem.subarray(out, out + len), (y / 4) * per);
      const made = Math.min(n >> 1, H - (y >> 1));
      if (made > 0) x.halve(a, w, made * 2, mode, one + (y >> 1) * W * 4);
    }
    const mips: Mip[] = [{ data: top, width: w, height: h }];
    let from = one, to = two;
    for (let cw = W, ch = H; ;) {
      const len = Math.ceil(cw / 4) * Math.ceil(ch / 4) * size;
      x.encode(kind, from, cw, ch, out);
      mips.push({ data: mem.slice(out, out + len), width: cw, height: ch });
      if (cw === 1 && ch === 1) return mips;
      x.halve(from, cw, ch, mode, to);
      [from, to] = [to, from]; cw = half(cw); ch = half(ch);
    }
  } finally { busy = false; }
}

export function bleedFast(d: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8Array | null {
  const k = w > 1 && !busy ? simdKernel() : null;
  if (!k) return null;
  const res = new Uint8Array(d.subarray(0, w * h * 4));
  let r = 0, g = 0, b = 0, sum = 0;
  for (let y = 0, o = 0; y < h; y++) {
    let R = 0, G = 0, B = 0, S = 0;
    for (let x = 0; x < w; x++, o += 4) { const a = res[o + 3]; if (a >= 64) { R += res[o] * a; G += res[o + 1] * a; B += res[o + 2] * a; S += a; } }
    r += R; g += G; b += B; sum += S;
  }
  if (!sum) return res;
  const mean = ((r / sum) | 0) | (((g / sum) | 0) << 8) | (((b / sum) | 0) << 16);
  const band = Math.max(16, Math.floor(STRIP / (w * 4))), most = Math.min(h, band + 6) * w, known = k.base + up(most * 4);
  const mem = room(k, known - k.base + most), x = k.x as unknown as Exports;
  for (let y = 0; y < h; y += band) {
    const end = Math.min(h, y + band), y0 = Math.max(0, y - 3), y1 = Math.min(h, end + 3);
    mem.set(d.subarray(y0 * w * 4, y1 * w * 4), k.base);
    x.bleed(k.base, w, y1 - y0, known, mean);
    res.set(mem.subarray(k.base + (y - y0) * w * 4, k.base + (end - y0) * w * 4), y * w * 4);
  }
  return res;
}

export function halveCutFast(d: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8Array | null {
  const k = simdKernel();
  if (!k || busy) return null;
  const W = half(w), H = half(h), res = new Uint8Array(W * H * 4), x = k.x as unknown as Exports;
  const rows = Math.min(H * 2, Math.max(2, Math.floor(STRIP / (w * 4) / 2) * 2)), at = k.base + up(rows * w * 4);
  const mem = room(k, at - k.base + (rows / 2) * W * 4);
  for (let y = 0; y < H; y += rows / 2) {
    const n = Math.min(rows / 2, H - y), src = Math.min(h - y * 2, n * 2);
    mem.set(d.subarray(y * 2 * w * 4, (y * 2 + src) * w * 4), k.base);
    x.halvecut(k.base, w, src, at);
    res.set(mem.subarray(at, at + n * W * 4), y * W * 4);
  }
  return res;
}
