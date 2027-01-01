
import type { XZ } from '../../../core/data.ts';
import { dist, Path, type Obstacles } from '../nav.ts';

type Map2 = Pick<Obstacles, 'sees' | 'free' | 'inBounds' | 'findPath' | 'inBuilding'>;
export interface Eyes { x: number; z: number; cx: number; cz: number }

export const FAR = 65;

export function unseen(map: Map2, e: Eyes, x: number, z: number) {
  const d = dist(e.x, e.z, x, z);
  if (d > FAR) return true;
  if (d < 12) return false;
  const ux = -(z - e.z) / d, uz = (x - e.x) / d;
  for (const k of [0, 1.5, -1.5]) {
    if (map.sees(e.x, e.z, x + ux * k, z + uz * k) || map.sees(e.cx, e.cz, x + ux * k, z + uz * k)) return false;
  }
  return !map.sees(e.x + ux * 2.5, e.z + uz * 2.5, x, z) && !map.sees(e.x - ux * 2.5, e.z - uz * 2.5, x, z);
}

export function hideaways(map: Map2, e: Eyes, x: number, z: number, r0: number, r1: number, head: number, spread: number, rnd: () => number, most = 8, ok: (x: number, z: number) => boolean = () => true): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < 40 && out.length < most; i++) {
    const a = head + (rnd() - 0.5) * (i < 24 ? spread : Math.PI * 2), ux = Math.cos(a), uz = Math.sin(a);
    for (let r = r0 + rnd() * 4; r <= r1; r += 4) {
      const px = x + ux * r, pz = z + uz * r;
      if (map.inBuilding(px, pz) || !map.inBounds(px, pz, 5) || map.sees(e.x, e.z, px, pz)) continue;
      if (!map.free(px, pz, 0.7) || !ok(px, pz) || !unseen(map, e, px, pz)) continue;
      if (!out.some((q) => dist(q[0], q[1], px, pz) < 8)) out.push([px, pz]);
      break;
    }
  }
  return out;
}

export function threshold(map: Map2, e: Eyes, way: Path, least: number, ok: (x: number, z: number) => boolean = () => true): XZ | null {
  let best: XZ | null = null;
  for (let s = 0; s < way.len; s += 2) {
    const q = way.at(s);
    if (dist(q.x, q.z, e.x, e.z) < least) break;
    if (map.sees(e.x, e.z, q.x, q.z)) break;
    if (map.free(q.x, q.z, 0.6) && ok(q.x, q.z) && unseen(map, e, q.x, q.z)) best = [q.x, q.z];
  }
  return best;
}

export function arrival(map: Map2, e: Eyes, spots: XZ[], x: number, z: number, least: number, most: number, ok?: (x: number, z: number) => boolean): XZ | null {
  for (const s of spots.slice(0, 4)) {
    const pts = map.findPath(s[0], s[1], x, z, 0.4, 2, 1500);
    if (pts.length < 2) continue;
    const way = new Path(pts);
    if (dist(way.end[0], way.end[1], x, z) > 5) continue;
    const at = threshold(map, e, way, least, ok);
    if (at && way.len - way.project(at[0], at[1], 0, way.len).s <= most) return at;
  }
  return null;
}

interface Hand { position: { x: number; z: number }; state: string; car?: unknown; path: unknown; repath: number; age: number; stuck: number; sees: boolean }
interface Post { obs: Obstacles; indoors: boolean; inView(x: number, z: number): boolean; dropCop(c: never): void }

export class Cover {
  private h: Post;
  private cam: { position: { x: number; z: number } };
  private me: () => { x: number; z: number };
  private ok: (x: number, z: number) => boolean;
  private rnd: () => number;
  constructor(h: Post, cam: { position: { x: number; z: number } }, me: () => { x: number; z: number }, ok: (x: number, z: number) => boolean, rnd: () => number) {
    this.h = h; this.cam = cam; this.me = me; this.ok = ok; this.rnd = rnd;
  }
  private eyes(): Eyes { const p = this.me(), c = this.cam.position; return { x: p.x, z: p.z, cx: c.x, cz: c.z }; }

  hides(x: number, z: number) {
    if (this.h.inView(x, z)) return false;
    return this.h.indoors || unseen(this.h.obs, this.eyes(), x, z);
  }
  shows(c: { position: { x: number; z: number } }) { return !this.hides(c.position.x, c.position.z); }

  dismiss(c: Hand) {
    if (!this.shows(c)) { this.h.dropCop(c as never); return; }
    c.state = c.car ? 'return' : 'leave'; c.path = null; c.repath = 0; c.age = 0; c.stuck = 0; c.sees = false;
  }

  spots(x: number, z: number, r0: number, r1: number, head: number, spread: number, most = 8) {
    return hideaways(this.h.obs, this.eyes(), x, z, r0, r1, head, spread, this.rnd, most, this.ok);
  }
  edge(way: Path, least: number) {
    const at = threshold(this.h.obs, this.eyes(), way, least, this.ok);
    return at && !this.h.inView(at[0], at[1]) ? at : null;
  }
  distant(x: number, z: number, head: number, spread: number, most = 4): XZ[] {
    const e = this.eyes(), out: XZ[] = [], obs = this.h.obs;
    for (let i = 0; i < 24 && out.length < most; i++) {
      const a = head + (this.rnd() - 0.5) * (i < 14 ? spread : Math.PI * 2), r = FAR + 3 + this.rnd() * 10, px = e.x + Math.cos(a) * r, pz = e.z + Math.sin(a) * r;
      if (dist(px, pz, x, z) < 90 && obs.inBounds(px, pz, 5) && obs.free(px, pz, 0.7) && !this.h.inView(px, pz) && this.ok(px, pz)) out.push([px, pz]);
    }
    return out;
  }
  arrive(x: number, z: number, r0: number, r1: number, most: number) {
    const e = this.eyes();
    const at = arrival(this.h.obs, e, this.spots(x, z, r0, r1, 0, Math.PI * 2, 6), x, z, r0, most, (a, b) => this.ok(a, b) && !this.h.inView(a, b));
    return at ?? this.distant(x, z, 0, Math.PI * 2, 6).find((s) => this.h.obs.clear(s[0], s[1], x, z)) ?? null;
  }
}
