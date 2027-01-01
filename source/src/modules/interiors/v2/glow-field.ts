
import { clamp, type Grid } from '../geom.ts';
import type { Plan } from '../plan.ts';

export interface Source {
  x: number; z: number;
    y: number;
    reach: number;
    k: number;
}
export interface Lit {
  sources: Source[];
    depth: number;
    mean: number;
    h: number;
}

const lit = new WeakMap<Plan, Map<number, Lit>>();
export const lightWith = (plan: Plan, rooms: Map<number, Lit>) => { lit.set(plan, rooms); };
export const litBy = (plan: Plan) => lit.get(plan);

export function falloff(s: Source, d2: number) {
  const q = 1 / (1 + d2 / (s.reach * s.reach));
  return s.k * q * q;
}

export function contrast(G: Grid, room: Int32Array, rooms: Map<number, Lit>) {
  const n = G.n, E = new Float32Array(n), B = new Float32Array(n), below = new Float32Array(n), side = new Float32Array(n), above = new Float32Array(n);
  const cells = new Map<number, number[]>();
  for (let k = 0; k < n; k++) {
    const i = room[k];
    if (i < 0 || !rooms.has(i)) continue;
    const l = cells.get(i);
    if (l) l.push(k); else cells.set(i, [k]);
  }
  for (const [i, ks] of cells) {
    const L = rooms.get(i)!;
    for (const s of L.sources) {
      const R = s.reach * 5, wide = { ...s, reach: s.reach * 1.8, k: s.k * s.k };
      G.forRect({ x0: s.x - R, z0: s.z - R, x1: s.x + R, z1: s.z + R }, (k) => {
        if (room[k] !== i) return;
        const dx = G.cx(k) - s.x, dz = G.cz(k) - s.z, d2 = dx * dx + dz * dz;
        E[k] += falloff(s, d2); B[k] += falloff(wide, d2);
      });
    }
    const lay = (from: Float32Array, to: Float32Array, dark: number, bright: number, mean: number) => {
      const sorted = Float32Array.from(ks, (k) => from[k]).sort();
      const lo = sorted[Math.floor(ks.length * 0.05)], hi = sorted[Math.min(ks.length - 1, Math.floor(ks.length * 0.97))];
      if (hi <= 1e-4) return false;
      const span = Math.max(hi - lo, hi * 0.45), base = hi - span;
      let sum = 0;
      for (const k of ks) {
        const t = clamp((from[k] - base) / span, 0, 1);
        sum += to[k] = dark + (bright - dark) * t * t * (3 - 2 * t);
      }
      const norm = mean / (sum / ks.length);
      for (const k of ks) to[k] *= norm;
      return true;
    };
    const d = L.depth;
    if (!lay(E, below, 1 - 0.55 * d, 1 + 0.4 * d, L.mean)) continue;
    lay(B, side, 1 - 0.35 * d, 1 + 0.3 * d, L.mean + 0.06);
    for (const k of ks) above[k] = Math.min(1, L.mean + 0.05) + (below[k] - L.mean) * 0.5;
  }
  return { below, side, above };
}

export const RANGE = 2, TALL = 16;

export function bakeGlow(plan: Plan, G: Grid): Uint8Array | null {
  const rooms = lit.get(plan);
  if (!rooms?.size) return null;
  const n = G.n, room = new Int32Array(n).fill(-1);
  for (const r of plan.rooms.slice().sort((a, b) => b.area - a.area)) G.fill(r.poly, (k) => (room[k] = r.i));
  const { below, side, above } = contrast(G, room, rooms);
  for (let pass = 0; pass < 3; pass++) {
    const was = room.slice();
    for (let k = G.w + 1; k < n - G.w - 1; k++) {
      if (was[k] >= 0) continue;
      let q = -1;
      for (const m of [k - 1, k + 1, k - G.w, k + G.w]) if (was[m] > (q < 0 ? -1 : was[q])) q = m;
      if (q >= 0) { room[k] = was[q]; below[k] = below[q]; side[k] = side[q]; above[k] = above[q]; }
    }
  }
  const out = new Uint8Array(n * 4), byte = (v: number) => Math.round(clamp(v / RANGE, 0, 1) * 255);
  for (let k = 0, o = 0; k < n; k++, o += 4) {
    if (!below[k]) { out[o] = out[o + 1] = out[o + 2] = byte(1); continue; }
    out[o] = byte(below[k]); out[o + 1] = byte(side[k]); out[o + 2] = byte(above[k]);
    out[o + 3] = Math.max(8, Math.round(Math.min(1, rooms.get(room[k])!.h / TALL) * 255));
  }
  return out;
}
