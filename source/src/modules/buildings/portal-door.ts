import type { XZ } from '../../core/data.ts';
import { yawFromDir } from '../../core/geo.ts';
import type { Drawn } from '../../core/portal-doors.ts';
import { pt2 } from './mesh.ts';
import type { City, Door } from './model.ts';

export function drawnDoor(city: City, id: string, at: XZ, from: XZ = at): Drawn | null {
  const m = city.models.get(id);
  if (!m) return null;
  if (!m.detail || m.finish) city.detail(m);
  const gap = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  let o: Door | undefined, bd = 4;
  for (const d of m.doors ?? []) {
    const g = Math.min(gap(d.src.at, at), gap(pt2(d.wall.e, d.s, d.seat ?? 0), at));
    if (g < bd) { bd = g; o = d; }
  }
  if (o?.declared) return { ...o.declared };
  if (!o) return null;
  if (o.declared) return { ...o.declared };
  const e = o.wall.e, off = (o.seat ?? 0) + 0.1;
  const base = { y: o.ground + o.rise, yaw: yawFromDir(e.nx, e.nz), leaf: o.leaf as string, color: o.color, height: o.h };
  if (o.leaf === 'open' || o.leaf === 'overhead') return { ...base, at: pt2(e, o.s, off), width: o.w };
  const n = o.w < 1.5 ? 1 : Math.max(2, 2 * Math.round(o.w / 2.2)), k = n === 1 ? 1 : 2, w = (o.w / n) * k, left = o.s - o.w / 2;
  const rel = (from[0] - e.a[0]) * e.tx + (from[1] - e.a[1]) * e.tz, mid = (i: number) => left + (i + 0.5) * w;
  let best = Math.min(n / k - 1, Math.floor(n / k / 2));
  for (let i = 0; i < n / k; i++) if (Math.abs(mid(i) - rel) < Math.abs(mid(best) - rel) - 0.3) best = i;
  return { ...base, at: pt2(e, mid(best), off), width: w, leaves: k, hinge: -1 };
}
