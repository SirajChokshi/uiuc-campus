import type { Block, Lamp, Space } from '../interior/bake.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Grid {
  cell: number; w: number; h: number; room: Int16Array;
  cx(k: number): number; cz(k: number): number; idx(x: number, z: number): number;
  each(x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void, r?: number): void;
}

export function daylightCurve(G: Float32Array, cells: Int32Array, glazed: number) {
  const n = cells.length;
  let mean = 0, peak = 0;
  for (const k of cells) { mean += G[k]; if (G[k] > peak) peak = G[k]; }
  mean /= n;
  if (peak <= 1e-5) return () => 0;
  const top = clamp(mean + (peak - mean) * 0.65, 0.6, 5), gain = 1.3 * (0.7 + 0.3 * glazed) / top;
  const step = Math.max(1, Math.floor(n / 256)), sample: number[] = [];
  for (let i = 0; i < n; i += step) sample.push(G[cells[i]]);
  sample.sort((a, b) => a - b);
  const hi = Math.max(sample[Math.floor(sample.length * 0.92)], peak * 0.5), lo = Math.min(hi * 0.8, Math.max(sample[Math.floor(sample.length * 0.08)], hi * 0.25));
  const curve = (g: number) => { const v = g * gain; return v < 1 ? v : 1 + 0.4 * (1 - Math.exp((1 - v) / 0.4)); };
  const most = curve(hi), least = most * 0.26;
  return (g: number) => {
    const t = clamp((g - lo) / Math.max(hi - lo, 1e-5), 0, 1.4);
    const shaped = least + (most * 1.08 - least) * (t <= 1 ? t * t * (1.6 - 0.6 * t) : 1 + (t - 1) * 0.5);
    return Math.min(curve(g), Math.max(shaped, curve(g) * 0.4));
  };
}

export function roofLight(g: Grid, S: Space, cells: Int32Array, clear: Float32Array, D: Float32Array, spread: (A: Float32Array) => Float32Array) {
  let far = 0;
  for (const k of cells) if (clear[k] > far) far = clear[k];
  const half = clamp(far, 1.5, 12), depth = S.h / (2 * half);
  const open = clamp(1.2 - depth * 0.3, 0.85, 1.15), reach = clamp(half * 0.9, 1.5, 9);
  const lid = new Float32Array(g.room.length);
  for (const k of cells) {
    const t = clamp(clear[k] / reach, 0, 1);
    lid[k] = open * (0.35 + 0.75 * (1 - (1 - t) * (1 - t)));
  }
  const soft = spread(lid), e = Math.max(1, Math.round(1.2 / g.cell));
  for (const k of cells) {
    const o = k * 4, i = k % g.w, r = g.room[k];
    const at = (m: number, ok: boolean) => (ok && m >= 0 && m < lid.length && g.room[m] === r ? soft[m] : soft[k]);
    const gx = at(k + e, i + e < g.w) - at(k - e, i >= e), gz = at(k + e * g.w, true) - at(k - e * g.w, true);
    const l = Math.hypot(gx, gz), s = (0.62 * Math.min(1, l / 0.12)) / Math.max(l, 1e-6);
    const was = D[o], add = soft[k], all = was + add;
    D[o] = Math.min(1.35, Math.max(was, add) + 0.3 * Math.min(was, add));
    D[o + 1] = (D[o + 1] * was + gx * s * add) / all; D[o + 2] = (D[o + 2] * was + gz * s * add) / all;
  }
}

export function galleryLights(g: Grid, S: Space, r: number, cells: Int32Array, clear: Float32Array): Lamp[] {
  let far = 0;
  for (const k of cells) if (clear[k] > far) far = clear[k];
  const inset = clamp(far * 0.4, 1, 3.2), gap = clamp(6 + S.h * 0.2, 6, 9), out: Lamp[] = [];
  for (const k of cells) {
    if (Math.abs(clear[k] - inset) > Math.max(g.cell, 0.3)) continue;
    const x = g.cx(k), z = g.cz(k);
    if (out.some((f) => (f.x - x) ** 2 + (f.z - z) ** 2 < gap * gap)) continue;
    out.push({ x, z, y: Math.min(S.h, 4), hw: 0.3, hd: 0.3, room: r });
    if (out.length > 60) break;
  }
  return out;
}

function nearest(list: Lamp[], x: number, z: number, max: number) {
  let a: Lamp | null = null, b: Lamp | null = null, da = max * max, db = da;
  for (const f of list) {
    const d = (f.x - x) ** 2 + (f.z - z) ** 2;
    if (d < da) { b = a; db = da; a = f; da = d; } else if (d < db) { b = f; db = d; }
  }
  return { a, b, da, db };
}

export function castShadows(g: Grid, rooms: Space[], blocks: Block[], byRoom: Lamp[][], shade: Float32Array) {
  for (const o of blocks) {
    const at = g.idx(o.x, o.z);
    const r = at < 0 ? -1 : g.room[at];
    if (r < 0 || o.h < 0.35 || Math.max(o.hw, o.hd) < 0.08) continue;
    const { a, b, da, db } = nearest(byRoom[r], o.x, o.z, 8);
    if (!a) continue;
    const S = rooms[r], top = Math.max(2.3, Math.min(S.h, 5)), oh = Math.min(o.h, 1.8, top * 0.6), grow = (0.75 * oh) / (top - oh);
    const deep = (o.solid < 0.5 ? 0.4 : 0.6) * clamp(0.6 + o.h * 0.5, 0.7, 1.1);
    const twin = b ? da / Math.max(db, 1e-3) : 0;
    for (let q = 0; q < (twin > 0.5 ? 2 : 1); q++) {
      const f = q ? b! : a, d0 = deep * (q ? 0.5 * twin : 0.9 - 0.25 * twin);
      let tx = (o.x - f.x) * grow, tz = (o.z - f.z) * grow;
      const len = Math.hypot(tx, tz);
      if (len < 0.12) continue;
      const L = Math.min(len, 2.2);
      tx *= L / len; tz *= L / len;
      const pen = Math.max(0.12 + L * 0.22, g.cell * 0.6), m = pen * 1.5;
      const ex = Math.abs(o.c) * o.hw + Math.abs(o.s) * o.hd + Math.abs(tx) / 2 + m, ez = Math.abs(o.s) * o.hw + Math.abs(o.c) * o.hd + Math.abs(tz) / 2 + m;
      const mx = o.x + tx / 2, mz = o.z + tz / 2, inv = 1 / (L * L);
      g.each(mx - ex, mz - ez, mx + ex, mz + ez, (k, x, z) => {
        const t = clamp(((x - o.x) * tx + (z - o.z) * tz) * inv, 0, 1), dx = x - o.x - tx * t, dz = z - o.z - tz * t;
        const w = pen * (0.7 + 0.8 * t);
        const ux = Math.max(0, Math.abs(dx * o.c - dz * o.s) - o.hw + w * 0.3), uz = Math.max(0, Math.abs(dx * o.s + dz * o.c) - o.hd + w * 0.3);
        const fall = clamp(1 - Math.sqrt(ux * ux + uz * uz) / w, 0, 1);
        if (fall <= 0) return;
        const v = 1 - d0 * (1 - 0.55 * t) * fall * fall * (3 - 2 * fall);
        if (v < shade[k]) shade[k] = v;
      }, r);
    }
  }
}
