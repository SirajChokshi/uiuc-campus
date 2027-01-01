import type { XZ } from '../../../core/data.ts';
import { clamp, dist, Path, type Obstacles, type RoadGraph } from '../nav.ts';

export const TOP = 1.05;
export const topSpeed = (sprint: number) => Math.min(sprint * TOP, 9.4);

export const RELIEF = {
  every: [0, 16, 11, 8, 9, 7],
  until: [0, 30, 45, 60, 65, 70],
  most: [0, 2, 3, 5, 6, 7],
};
export const NEAREST = 26, DISTANT = 66;

type Ground = Pick<Obstacles, 'free' | 'clear' | 'sees' | 'inBounds' | 'inBuilding' | 'findPath'>;
type Ways = Pick<RoadGraph, 'snap' | 'ahead' | 'route'>;

export function course(g: Ways, o: Ground, x: number, z: number, fx: number, fz: number, len: number): Path {
  const s = g.snap(x, z, 6);
  if (s && Math.abs(s.dx * fx + s.dz * fz) > 0.8) {
    const end = g.ahead(s, s.dx * fx + s.dz * fz > 0, len, true);
    const pts = end && dist(x, z, end.x, end.z) > len * 0.6 ? g.route(s, end) : [];
    if (pts.length > 1) {
      const way = new Path([[x, z], ...pts.slice(1)]), q = way.at(15);
      if (way.len < len * 1.4 && ((q.x - x) * fx + (q.z - z) * fz) / (dist(x, z, q.x, q.z) || 1) > 0.8) return way;
    }
  }
  const pts: XZ[] = [[x, z]];
  let px = x, pz = z, head = Math.atan2(fz, fx), run = 0;
  const base = head;
  while (run < len) {
    let went = false;
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3]) {
      const a = head + turn, off = Math.atan2(Math.sin(a - base), Math.cos(a - base));
      if (Math.abs(off) > 1.7) continue;
      const nx = px + Math.cos(a) * 8, nz = pz + Math.sin(a) * 8;
      if (!o.free(nx, nz, 0.5, false) || !o.clear(px, pz, nx, nz, 0.4)) continue;
      px = nx; pz = nz; head = a; run += 8; went = true; pts.push([px, pz]);
      break;
    }
    if (!went) break;
  }
  return new Path(pts.length > 1 ? pts : [[x, z], [x + fx, z + fz]]);
}

export interface Eyes { x: number; z: number; cx: number; cz: number }

export function hidden(o: Ground, e: Eyes, x: number, z: number) {
  const d = dist(e.x, e.z, x, z);
  if (d < 10) return false;
  const ux = -(z - e.z) / d, uz = (x - e.x) / d;
  for (const k of [0, 1.5, -1.5]) if (o.sees(e.x, e.z, x + ux * k, z + uz * k) || o.sees(e.cx, e.cz, x + ux * k, z + uz * k)) return false;
  return !o.sees(e.x + ux * 2.5, e.z + uz * 2.5, x, z) && !o.sees(e.x - ux * 2.5, e.z - uz * 2.5, x, z);
}

export interface Posting { at: XZ; meet: XZ }

export function posting(o: Ground, way: Path, e: Eyes, speed: number, pace: number, rnd: () => number, ok: (x: number, z: number) => boolean): Posting | null {
  const fits = (x: number, z: number) => o.inBounds(x, z, 5) && !o.inBuilding(x, z) && o.free(x, z, 0.7) && ok(x, z);
  let tries = 0;
  for (const t of [6, 7.5, 9, 5]) {
    const s = clamp(speed * t, 28, 70);
    if (s > way.len + 1) continue;
    const m = way.at(s), meet: XZ = [m.x, m.z], side = rnd() < 0.5 ? 1 : -1;
    for (const k of [side, -side]) for (const lean of [0, 0.7]) {
      const a = Math.atan2(m.dz, m.dx) + k * (Math.PI / 2 - lean), ux = Math.cos(a), uz = Math.sin(a);
      for (let r = 8; r <= 32; r += 4) {
        const x = m.x + ux * r, z = m.z + uz * r;
        if (dist(x, z, e.x, e.z) < NEAREST || o.inBuilding(x, z) || o.sees(e.x, e.z, x, z) || !fits(x, z) || !hidden(o, e, x, z)) continue;
        if (tries++ >= 4) return null;
        const pts = o.findPath(x, z, m.x, m.z, 0.4, 2, 1200);
        if (pts.length < 2) break;
        const p = new Path(pts);
        if (dist(p.end[0], p.end[1], m.x, m.z) > 3) break;
        let at: XZ = [x, z], from = 0;
        for (let q = 2; q < p.len - 4; q += 2) {
          const c = p.at(q);
          if (dist(c.x, c.z, e.x, e.z) < NEAREST || o.sees(e.x, e.z, c.x, c.z)) break;
          if (fits(c.x, c.z) && hidden(o, e, c.x, c.z)) { at = [c.x, c.z]; from = q; }
        }
        if ((p.len - from) / pace <= s / speed + 0.5) return { at, meet };
        break;
      }
    }
  }
  for (const s of [DISTANT + 8, DISTANT + 16, DISTANT + 26]) {
    if (s > way.len + 1) break;
    const m = way.at(s);
    for (const k of [5, -5, 10, -10]) {
      const x = m.x - m.dz * k, z = m.z + m.dx * k;
      if (dist(x, z, e.x, e.z) > DISTANT && fits(x, z) && o.clear(x, z, m.x, m.z, 0.4)) return { at: [x, z], meet: [m.x, m.z] };
    }
  }
  return null;
}

export function meeting(way: Path, s: number, speed: number, ox: number, oz: number, pace: number, most = 7): XZ | null {
  for (let t = 1; t <= most; t += 0.5) {
    if (s + speed * t > way.len + 4) return null;
    const q = way.at(s + speed * t);
    if (dist(ox, oz, q.x, q.z) <= pace * t) return [q.x, q.z];
  }
  return null;
}
