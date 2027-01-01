import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { DrawnLeaves } from '../api.ts';
import type { City, Door } from '../model.ts';

export function drawnLeaves(city: City, id: string, at: XZ, from: XZ): DrawnLeaves | null | undefined {
  const m = city.models.get(id);
  if (!m?.doors || m.finish) return undefined;
  const on = (o: Door, s: number): XZ => { const e = o.wall.e, k = (o.seat ?? 0) + 0.1; return [e.a[0] + e.tx * s + e.nx * k, e.a[1] + e.tz * s + e.nz * k]; };
  const gap = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  let o: Door | undefined, least = 4;
  for (const d of m.doors) { const g = Math.min(gap(d.src.at, at), gap(on(d, d.s), at)); if (g < least) { least = g; o = d; } }
  if (!o) return null;
  const ways = o.w < 1.5 ? 1 : Math.max(1, Math.round(o.w / 2.2)), width = o.w / ways;
  let best = on(o, o.s - o.w / 2 + width / 2);
  for (let i = 1; i < ways; i++) { const p = on(o, o.s - o.w / 2 + width * (i + 0.5)); if (gap(p, from) < gap(best, from)) best = p; }
  return { at: best, yaw: yawFromDir(o.wall.e.nx, o.wall.e.nz), width, y: o.ground + o.rise, leaf: o.kind === 'garage' ? 'overhead' : o.leaf };
}
