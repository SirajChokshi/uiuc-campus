import type { XZ } from '../../../../../../core/data.ts';
import { inPolygon } from '../../../../../../core/geo.ts';
import { dist } from '../../../../graph.ts';
import type { Stop } from '../../../../packs/jobs/roads.ts';
import type { Facade, SpotSpec } from '../../api.ts';
import { clear, onFacade } from '../../scout/scout.ts';
import type { Wall } from '../wall.ts';

const SPIKE = /chimney|smokestack|silo|spire|steeple|cupola|turret|bell|clock|antenna/;

export function roofBuried(f: Facade, a: number, b: number) {
  const over = (f.building.parts ?? []).filter((q) => q.polygon?.[0] && q.height > f.height + 2.5 && (q.minHeight || 0) <= f.height + 1 && !SPIKE.test(q.kind ?? ''));
  if (!over.length) return false;
  for (let i = 0; i <= 6; i++) {
    const p = onFacade(f, a + ((b - a) * i) / 6, -1.5);
    if (over.some((q) => inPolygon(q.polygon, p[0], p[1]))) return true;
  }
  return false;
}

function offLine(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

export function callerSpot(w: Wall, s: Stop, spots: readonly SpotSpec[], far = 1): XZ | undefined {
  const sites = w.roads.sites, f = w.f;
  const u = (p: XZ) => ((p[0] - f.at[0]) * f.along[0] + (p[1] - f.at[1]) * f.along[1]) * w.dir;
  const o = (p: XZ) => (p[0] - f.at[0]) * f.out[0] + (p[1] - f.at[1]) * f.out[1];
  const us = spots.map((q) => u(q.at)), lo = Math.min(...us), hi = Math.max(...us);
  const depth = Math.max(2.5, Math.min(8, o(s.center) - s.width / 2 - 3));
  const doors = sites.entrances(f.building);
  for (const gap of [7, 10, 5]) for (const k of [far, -far]) {
    const p = clear(sites, onFacade(f, w.dir * (k > 0 ? hi + gap : lo - gap), depth), 0.6);
    if (!p || o(p) < 1 || o(p) > o(s.center) - 2) continue;
    if (doors.some((d) => dist(d.at, p) < 2)) continue;
    if (spots.every((q) => dist(q.at, p) > 5 && offLine(p, s.center, q.at) > 4.5)) return p;
  }
  return undefined;
}
