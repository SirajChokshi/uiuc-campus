import { bc1, compress, type Codec, type Mip } from '../heroes/blocks.ts';

type Px = Uint8Array | Uint8ClampedArray;
const FAITHFUL = 34;

const spread = (c: number, out: Float32Array, o: number) => {
  const r = c >> 11, g = (c >> 5) & 63, b = c & 31;
  out[o] = (r << 3) | (r >> 2); out[o + 1] = (g << 2) | (g >> 4); out[o + 2] = (b << 3) | (b >> 2);
};

export function fidelity(px: Px, blocks: Uint8Array, w: number, h: number) {
  const P = new Float32Array(12), err = [0, 0, 0], across = Math.ceil(w / 4);
  let n = 0;
  for (let by = 0; by * 4 < h; by++) for (let bx = 0; bx < across; bx++) {
    const o = (by * across + bx) * 8, c0 = blocks[o] | (blocks[o + 1] << 8), c1 = blocks[o + 2] | (blocks[o + 3] << 8);
    spread(c0, P, 0); spread(c1, P, 3);
    for (let c = 0; c < 3; c++) {
      if (c0 > c1) { P[6 + c] = (2 * P[c] + P[3 + c]) / 3; P[9 + c] = (P[c] + 2 * P[3 + c]) / 3; } else { P[6 + c] = (P[c] + P[3 + c]) / 2; P[9 + c] = 0; }
    }
    for (let k = 0; k < 16; k++) {
      const x = bx * 4 + (k & 3), y = by * 4 + (k >> 2);
      if (x >= w || y >= h) continue;
      const p = ((blocks[o + 4 + (k >> 2)] >> ((k & 3) * 2)) & 3) * 3, i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) err[c] += (P[p + c] - px[i + c]) ** 2;
      n++;
    }
  }
  const worst = Math.max(...err) / Math.max(1, n);
  return worst > 0 ? 10 * Math.log10(65025 / worst) : 99;
}

function strips(px: Px, w: number, h: number) {
  const count = Math.min(8, h >> 2), each = 4 * Math.max(1, Math.floor(h / 4 / 16 / count)), out = new Uint8Array(count * each * w * 4);
  for (let k = 0; k < count; k++) {
    const y = Math.min(h - each, (Math.floor(((k + 0.5) / count) * h) & ~3));
    out.set(px.subarray(y * w * 4, (y + each) * w * 4), k * each * w * 4);
  }
  return { out, h: count * each };
}

export function encode(px: Px, w: number, h: number, codec: Codec, srgb: boolean): Mip[] | null {
  if (codec === 'bc1') {
    for (let i = 3; i < px.length; i += 4) if (px[i] < 255) return null;
    const s = strips(px, w, h);
    if (fidelity(s.out, bc1(s.out, w, s.h), w, s.h) < FAITHFUL) return null;
  }
  return compress(px, w, h, codec, srgb);
}
