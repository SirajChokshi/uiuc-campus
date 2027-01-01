import type * as THREE from 'three';
import { MARK, SLOTS } from '../../dooranim/mark.ts';
import { bufOf, idxOf, S } from '../../dooranim/scan.ts';
import { FINISH, FINISH_STEP } from '../../finish.ts';
import { RIG, vehicleGeometry, type P3 } from '../../mesh.ts';
import type { Part } from '../../model.ts';

export { bufOf, idxOf, S };

export interface Cut {
  parts: Part[];
  from: Part[];
  mid: P3; size: P3;
  hull: Float32Array;
}

export const readable = (p: Part) => {
  const a = p.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined;
  return !!a?.data && a.data.stride === S && !!p.geo.index;
};

export const finishOf = (w: number) => Math.floor((w + 0.5) / FINISH_STEP);
export const isLamp = (b: Float32Array, o: number) => { const w = b[o + 12], f = finishOf(w); return f === FINISH.lamp || w - f * FINISH_STEP > 0.5; };
export const shellAt = (b: Float32Array, o: number) => (b[o + 18] === RIG.fixed || b[o + 18] === RIG.door) && finishOf(b[o + 12]) !== FINISH.wheel;
export const fixedAt = (b: Float32Array, o: number) => b[o + 18] === RIG.fixed && b[o + 16] < MARK;

export function leafAt(b: Float32Array, o: number) {
  const code = b[o + 18];
  if (code === RIG.fixed) return b[o + 16] >= MARK && b[o + 16] < MARK + SLOTS.length ? b[o + 16] - MARK : -1;
  if (code !== RIG.door || Math.abs(b[o + 16]) < 0.2) return -1;
  return b[o + 15] > 0 ? 1 : 0;
}

export const glazedAt = (b: Float32Array, o: number) => b[o + 11] < 1.5 && b[o + 9] < 0.1 && !isLamp(b, o);

const DIRS: P3[] = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) DIRS.push([x, y, z]);

export function measure(parts: Part[], from: Part[]): Cut | null {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const most = Math.max(0, ...parts.map((p) => idxOf(p.geo).length));
  parts = parts.filter((p) => !p.skin || idxOf(p.geo).length >= most * 0.08);
  const solid = parts.filter((p) => !p.glass), use = solid.length ? solid : parts;
  for (const p of use) {
    const b = bufOf(p.geo);
    for (let o = 0; o < b.length; o += S) for (let k = 0; k < 3; k++) { const v = b[o + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  }
  if (!(hi[0] >= lo[0])) return null;
  const mid: P3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], size: P3 = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const half = size.map((s) => Math.max(s / 2, 0.02));
  const best = new Float32Array(DIRS.length).fill(-Infinity), hull = new Float32Array(DIRS.length * 3);
  for (const p of use) {
    const b = bufOf(p.geo), stride = S * Math.max(1, Math.floor(b.length / S / 1500));
    for (let o = 0; o < b.length; o += stride) {
      const x = b[o] - mid[0], y = b[o + 1] - mid[1], z = b[o + 2] - mid[2], u = x / half[0], v = y / half[1], w = z / half[2];
      for (let i = 0; i < DIRS.length; i++) {
        const d = DIRS[i], s = u * d[0] + v * d[1] + w * d[2];
        if (s > best[i]) { best[i] = s; hull[i * 3] = x; hull[i * 3 + 1] = y; hull[i * 3 + 2] = z; }
      }
    }
  }
  return { parts, from, mid, size, hull };
}

export function unhinge(b: Float32Array) {
  for (let o = 0; o < b.length; o += S) {
    b[o + 12] = finishOf(b[o + 12]) * FINISH_STEP;
    b[o + 15] = b[o + 16] = b[o + 17] = b[o + 18] = 0;
  }
}

export function backed(p: Part, grey = 0.035): Part {
  const b = bufOf(p.geo), I = idxOf(p.geo), n = b.length / S, all = new Float32Array(b.length * 2);
  all.set(b); all.set(b, b.length);
  for (let o = b.length; o < all.length; o += S) {
    for (let j = 0; j < 3; j++) { all[o + j] -= all[o + 3 + j] * 0.008; all[o + 3 + j] = -all[o + 3 + j]; all[o + 6 + j] = grey; }
    all[o + 9] = 0.75; all[o + 10] = 0; all[o + 11] = 0; all[o + 12] = all[o + 12] ? FINISH.trim * FINISH_STEP : 0;
  }
  const idx = n * 2 > 65535 ? new Uint32Array(I.length * 2) : new Uint16Array(I.length * 2);
  idx.set(I);
  for (let i = 0; i < I.length; i += 3) { idx[I.length + i] = I[i] + n; idx[I.length + i + 1] = I[i + 2] + n; idx[I.length + i + 2] = I[i + 1] + n; }
  return { geo: vehicleGeometry(all, idx), skin: p.skin };
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
