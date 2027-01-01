import type { Building, Facade, Polygon, Roof } from '../../../../core/data.ts';
import { inPolygon, boundsOf, ringArea } from '../../../../core/geo.ts';

export interface Mass { poly: Polygon; lo: number; hi: number; top: number; open: boolean; wall: Partial<Facade>; roof: Partial<Roof> }

const SMALL = /chimney|smokestack|silo|spire|steeple|cupola|turret|bell|clock|pennant|antenna/;
const cache = new WeakMap<Building, Mass[]>();
const area = (p: Polygon) => p.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(ringArea(r)), 0);
const valid = (p?: Polygon) => !!p?.[0] && p[0].length > 2;

function mass(poly: Polygon, base: number, lo: number, hi: number, open: boolean, wall: Partial<Facade>, roof: Partial<Roof>): Mass {
  const rise = roof.shape && roof.shape !== 'flat' ? Math.min(roof.height ?? 2.5, 8) * 0.5 : Math.min(roof.parapet ?? 0.4, 1.5);
  return { poly, lo: base + lo, hi: base + hi + rise, top: base + hi, open, wall, roof };
}

export function massesOf(b: Building, ground: number): Mass[] {
  const hit = cache.get(b);
  if (hit) return hit;
  const out: Mass[] = [];
  cache.set(b, out);
  if (!valid(b.polygon)) return out;
  const base = Number.isFinite(b.baseY) ? b.baseY : ground;
  const height = b.height > 0.5 ? b.height : Math.max(1, b.levels || 1) * 3.5;
  const wall: Partial<Facade> = b.facade ?? {}, roof: Partial<Roof> = b.roof ?? {};
  const shelter = b.kind === 'canopy';
  let lowest = Infinity, covered = 0;
  const parts = (b.parts ?? []).filter((p) => valid(p?.polygon) && p.height > Math.max(0, p.minHeight || 0) + 0.3);
  for (const p of parts) {
    const lo = Math.max(0, p.minHeight || 0), kind = (p.kind ?? '').toLowerCase();
    const f = p.facade ?? {};
    const w = f.material && f.material !== wall.material && !f.color ? { ...wall, ...f, color: undefined } : { ...wall, ...f };
    const thin = area(p.polygon) < 6;
    if (thin) continue;
    const porch = kind === 'porch' || shelter;
    out.push(mass(p.polygon, base, porch ? Math.max(lo, p.height - 0.6) : lo, p.height, porch, w, p.roof ?? (SMALL.test(kind) ? {} : roof)));
    if (lo >= 0.5 && !porch && !SMALL.test(kind) && !/tower|penthouse/.test(kind)) lowest = Math.min(lowest, lo);
  }
  if (parts.length) {
    const bb = boundsOf(b.polygon[0]);
    let all = 0;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = bb.minX + ((i + 0.5) / 8) * (bb.maxX - bb.minX), z = bb.minZ + ((j + 0.5) / 8) * (bb.maxZ - bb.minZ);
      if (!inPolygon(b.polygon, x, z)) continue;
      all++;
      if (out.some((m) => !m.open && inPolygon(m.poly, x, z))) covered++;
    }
    covered /= all || 1;
  }
  if (covered < 0.5) {
    const h = Math.min(height, lowest);
    out.unshift(mass(b.polygon, base, shelter ? h - 0.6 : 0, h, shelter, wall, roof));
  }
  return out;
}
