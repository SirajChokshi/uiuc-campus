import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { dist } from '../graph.ts';
import type { Sites } from '../sites.ts';

interface Front { door: XZ; yaw: number; mode?: string; center?: XZ; width?: number }

const EDGE = 0.8;

export function keepToFronts(sites: Sites, front: ((id: string) => Front | undefined) | undefined) {
  if (!front) return;
  for (const s of sites.shops) {
    const f = front(s.business.id);
    if (!f?.center || !f.width || !s.building || (f.mode !== 'full' && f.mode !== 'office')) continue;
    const [fx, fz] = yawForward(f.yaw), [cx, cz] = f.center;
    const side = (p: XZ) => (p[1] - cz) * fx - (p[0] - cx) * fz, ahead = (p: XZ) => (p[0] - cx) * fx + (p[1] - cz) * fz;
    const at = (u: number, d: number): XZ => [cx - fz * u + fx * d, cz + fx * u + fz * d];
    const half = f.width / 2, u0 = side(s.at), d0 = ahead(s.at), door = side(f.door);
    if (Math.abs(u0) <= half - 0.3 || Math.abs(Math.abs(u0 - door) - 3.5) > 0.05 || Math.abs(d0 - ahead(f.door) - 0.8) > 0.05) continue;
    const doors = sites.geo.buildingsNear(cx, cz, half + 8).flatMap((b) => sites.entrances(b).map((e) => e.at)).filter((e) => dist(e, s.at) < half * 2 + 10);
    const near = sites.shops.filter((o) => o !== s && dist(o.at, s.at) < half * 2 + 8).map((o) => o.at);
    const lim = Math.max(0, half - EDGE);
    let best: XZ | undefined, top = -Infinity;
    for (let k = 0; k <= 16; k++) {
      const u = -lim + (lim * k) / 8, q = at(u, d0);
      if (sites.blocked(q, 0.4) || sites.onRoadway(q)) continue;
      const room = Math.min(4.5, ...doors.map((e) => dist(e, q))), apart = Math.min(4, ...near.map((o) => dist(o, q)));
      const score = room + 0.5 * apart - 0.05 * Math.abs(u - door);
      if (score > top) { top = score; best = q; }
    }
    if (best) s.at = best;
  }
}
