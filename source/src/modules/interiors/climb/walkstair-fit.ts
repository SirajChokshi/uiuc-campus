import type { Polygon, XZ } from '../../../core/data.ts';
import { inPoly, rectOf } from '../geom.ts';
import { agree, beyond, sideOf } from './walkstair-spec.ts';

export function landOf(w: { at: XZ; n: XZ; width: number; landing: number; well: XZ[] }): XZ[] {
  const sides = w.well.map((p) => sideOf(w, p[0], p[1])), lo = Math.min(-w.width / 2, ...sides), hi = Math.max(w.width / 2, ...sides);
  return [beyond(w, 0, lo), beyond(w, 0, hi), beyond(w, w.landing, hi), beyond(w, w.landing, lo)];
}

export const CLEAR = 0.8;

export function crowdedBy<T extends { room: { polygon: Polygon } }>(w: { at: XZ; n: XZ; width: number; landing: number; well: XZ[]; level?: boolean }, rooms: readonly T[]): T | null {
  if (!rooms.length) return null;
  for (const ring of w.level ? [landOf(w)] : [w.well, landOf(w)]) {
    const b = rectOf(ring), count = new Map<T, number>();
    let all = 0, hit = 0;
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
      const x = b.x0 + ((i + 0.5) * (b.x1 - b.x0)) / 10, z = b.z0 + ((j + 0.5) * (b.z1 - b.z0)) / 10;
      if (!inPoly([ring], x, z)) continue;
      all++;
      const r = rooms.find((q) => inPoly(q.room.polygon, x, z));
      if (r) { hit++; count.set(r, (count.get(r) ?? 0) + 1); }
    }
    if (all && 1 - hit / all < CLEAR) return [...count].sort((m, n) => n[1] - m[1])[0][0];
  }
  const [x, z] = beyond(w, Math.min(1, w.landing / 2));
  return rooms.find((q) => inPoly(q.room.polygon, x, z)) ?? null;
}

export function disagreeing<T>(list: readonly T[], level: (t: T) => number, y: (t: T) => number): Map<T, number> {
  const pins = new Map<number, number>(), out = new Map<T, number>();
  for (const t of list) {
    const pin = pins.get(level(t));
    if (pin === undefined) pins.set(level(t), y(t));
    else if (!agree(pin, y(t))) out.set(t, pin);
  }
  return out;
}
