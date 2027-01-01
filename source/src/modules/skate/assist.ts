import type { DrivenBody } from '../player/api.ts';
import { findEdge, track, type Edge, type Probe } from './ledges.ts';

export function offset(e: Edge, x: number, z: number) {
  const rx = e.x - x, rz = e.z - z;
  return { ahead: rx * e.dx + rz * e.dz, across: rx * e.nx + rz * e.nz };
}

export function scan(p: Probe, x: number, y: number, z: number, dx: number, dz: number, base: number, look: number, opts: { reach: number; up: number; along: number; thorough?: boolean; curbs?: boolean }): Edge | null {
  const stops = look > 1.6 ? [0.5, look * 0.55, look] : [Math.min(0.6, look), look];
  let pick: Edge | null = null, best = Infinity, last = 0;
  for (const d of stops) {
    if (d - last < 0.2) continue;
    last = d;
    const e = findEdge(p, x + dx * d, y, z + dz * d, dx, dz, base, opts);
    if (!e) continue;
    const along = e.dx * dx + e.dz * dz;
    const sc = d * 0.4 + Math.abs((e.x - x - dx * d) * e.nx + (e.z - z - dz * d) * e.nz) + (1 - along) * 2;
    if (sc < best) { best = sc; pick = e; }
    if (along > 0.75) break;
  }
  return pick && abreast(p, pick, x, z);
}

export function abreast(p: Probe, e: Edge, x: number, z: number) {
  const back = { ...e };
  for (let left = Math.min(4, offset(e, x, z).ahead); left > 0.05; left -= 0.5) {
    if (!track(p, back, -Math.min(0.5, left))) break;
    Object.assign(e, back);
  }
  return e;
}

export function follow(p: Probe, e: Edge, x: number, z: number) {
  let d = Math.min(3, -offset(e, x, z).ahead);
  for (; d > 0.05; d -= 0.6) if (!track(p, e, Math.min(d, 0.6))) return false;
  return true;
}

const R = 0.3;

export function topAhead(p: Probe, b: DrivenBody, dx: number, dz: number, up: number, far = 0.25) {
  const f = b.feet, ceil = f.y + up + 0.05, under = p.height(f.x, f.z, f.y + 0.2, 1.5);
  for (const d of [R + 0.08, R + far]) {
    const x = f.x + dx * d, z = f.z + dz * d, h = p.height(x, z, ceil, up + 0.35);
    if (!(h > f.y - 0.2 && h < ceil - 0.03) || h - under < 0.06) continue;
    if (!b.free(f.x + dx * 0.15, h + 0.02, f.z + dz * 0.15) || !b.free(x, h + 0.02, z)) continue;
    return h;
  }
  return NaN;
}

export function wayRound(b: DrivenBody, dx: number, dz: number, prefer: number, far = 0, need = { o: 0 }) {
  const f = b.feet, y = f.y + 0.15, lx = dz, lz = -dx, first = prefer < 0 ? -1 : 1;
  for (let o = 0.14; o < 0.45; o += 0.14) for (let k = 0; k < 2; k++) {
    const s = k ? -first : first, x = f.x + lx * o * s, z = f.z + lz * o * s;
    if (b.free(x, y, z) && b.free(x + dx * (far + 0.5), y, z + dz * (far + 0.5)) && b.free(x + dx * (far + 1.2), y, z + dz * (far + 1.2))) { need.o = o; return s; }
  }
  return 0;
}
