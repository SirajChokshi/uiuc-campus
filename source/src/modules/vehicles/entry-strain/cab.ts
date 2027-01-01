import { Bundle, soup } from '../cabinfit/rays.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import type { Part } from '../model.ts';
import type { Car } from '../vehicle.ts';

export interface Footing {
  y: number; o: number; z0: number; z1: number;
  flank: number;
  stands: boolean;
  under: number;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const kept = new WeakMap<Part[], Footing>();
const CELL = 0.02;
const CLEAR = 0.5;

export function footingOf(v: Car, p: DoorPlan, seat: number): Footing {
  const m = v.model, parts = m?.lods?.[1] ?? m?.lods?.[0];
  const guess: Footing = { y: clamp(seat - 0.95, 0.4, 0.62), o: p.x, z0: (p.z0 + p.z1) / 2, z1: p.z1 - 0.05, flank: Math.max(p.x, v.spec.w / 2), stands: false, under: p.x };
  if (!parts?.length) return guess;
  let f = kept.get(parts);
  if (!f) {
    try { f = measure(v, parts, p, seat, guess); } catch { f = guess; }
    kept.set(parts, f);
  }
  return f;
}

function measure(v: Car, parts: Part[], p: DoorPlan, seat: number, guess: Footing): Footing {
  const flip = p.side < 0, k = flip ? -1 : 1;
  const za = flip ? -(p.z1 + 1.4) : p.z0, zb = flip ? -p.z0 : p.z1 + 1.4;
  const S = soup(parts, { at: [0, 0, 0], yaw: flip ? Math.PI : 0 }, [p.x - 0.3, 0.15, za], [p.x + 0.6, 2.2, zb]);
  if (!S.n) return guess;
  const f = { ...guess };

  const X = new Bundle(S, 2, 1, 0, za, zb, 0.5, 2.0, 0.1);
  let flank = p.x;
  for (let j = 0; j < X.nv; j++) for (let i = 0; i < X.nu; i++) {
    const c = j * X.nu + i;
    if (k * (X.u0 + i * X.step) > p.z1 + 0.1 && X.start[c + 1] > X.start[c]) flank = Math.max(flank, X.d[X.start[c + 1] - 1]);
  }
  f.flank = clamp(flank, p.x, Math.max(p.x, v.spec.w / 2) + 0.1);

  const top = Math.min(0.9, seat - 0.7), wheels = v.model.wheels ?? [], r = (v.model.wheelR ?? 0.45) + 0.02;
  const lo = Math.max(p.z0, p.hz + CLEAR - 0.15), hi = p.z1 + 0.1;
  const P = new Bundle(S, 2, 1, 0, flip ? -hi : lo, flip ? -lo : hi, 0.24, top + 0.3, CELL);
  const face = (i: number, j: number) => { const c = j * P.nu + i; return P.start[c + 1] > P.start[c] ? P.d[P.start[c + 1] - 1] : 0; };
  const found: { z: number; y: number; o: number }[] = [];
  for (let i = 0; i < P.nu; i += 2) {
    const z = k * (P.u0 + i * CELL);
    if (wheels.some((w) => Math.abs(w.z - z) < r)) continue;
    for (let j = 2; j < P.nv - 10; j++) {
      const y = P.v0 + j * CELL, o = face(i, j);
      if (y < 0.3 || y > top || o < p.x - 0.12 || face(i, j + 1) > o - 0.04) continue;
      let above = 0;
      for (let h = 1; h <= 9; h++) above = Math.max(above, face(i, j + h));
      if (above > o - 0.04) continue;
      found.push({ z, y: y + CELL / 2, o });
    }
  }
  let best: typeof found | null = null, score = Infinity;
  for (const c of found) {
    const same = found.filter((q) => Math.abs(q.y - c.y) < 0.05 && Math.abs(q.o - c.o) < 0.08);
    const zs = [...new Set(same.map((q) => q.z))];
    if (zs.length * 2 * CELL < 0.28) continue;
    const cost = Math.abs(c.y - (seat - 0.95));
    if (cost < score) { score = cost; best = same; }
  }
  for (let i = 0; i < P.nu; i += 2) for (let j = 0; j < P.nv; j += 3) f.under = Math.max(f.under, face(i, j));
  f.under = Math.min(f.under, p.x + 0.2);
  if (!best) return f;
  f.stands = true;
  const ys = best.map((q) => q.y).sort((a, b) => a - b);
  f.y = ys[ys.length >> 1];
  f.o = clamp(best.reduce((a, q) => a + q.o, 0) / best.length, p.x - 0.08, p.x + 0.2);
  f.z0 = Math.min(...best.map((q) => q.z)); f.z1 = Math.max(...best.map((q) => q.z));
  return f;
}
