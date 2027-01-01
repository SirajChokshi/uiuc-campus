import type { Road, XZ } from '../../../../core/data.ts';
import { SpatialHash } from '../../../../core/geo.ts';
import { dist, edgePoint, isStreet, Path, type Edge, type Obstacles, type RoadGraph, type Snap } from '../../nav.ts';

export type Ground = 'road' | 'verge' | 'path' | 'open' | 'gap' | 'stairs';

export const GROUND = {
  kerb: 3, away: 9,
  gap: 7,
  reach: 220, out: 5,
  least: 25,
};

export const isCut = (g: Ground) => g !== 'road' && g !== 'verge';

export interface Way {
  path: Path;
  exit: Snap | null;
}

type Walls = Pick<Obstacles, 'clear' | 'inBounds' | 'free'>;

export class Grounds {
  private roads: RoadGraph;
  private walks: RoadGraph;
  private obs: Walls;
  private steps = new SpatialHash<[XZ, XZ, number]>(32);

  constructor(roads: RoadGraph, walks: RoadGraph, obs: Walls, all: readonly Road[] = []) {
    this.roads = roads; this.walks = walks; this.obs = obs;
    for (const r of all) {
      if (r.kind !== 'steps') continue;
      for (let i = 0; i + 1 < r.points.length; i++) {
        const a = r.points[i], b = r.points[i + 1];
        this.steps.insert([a, b, Math.max(1.5, (r.width || 2) / 2 + 0.5)], { minX: Math.min(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]), maxZ: Math.max(a[1], b[1]) });
      }
    }
  }

  off(x: number, z: number, most = 60) {
    const s = this.roads.snap(x, z, most);
    return s ? s.dist - s.edge.road.width / 2 : most;
  }

  onSteps(x: number, z: number) {
    for (const [a, b, w] of this.steps.query(x, z, 4)) {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l));
      if (dist(x, z, a[0] + dx * t, a[1] + dz * t) < w) return true;
    }
    return false;
  }

  inGap(x: number, z: number, fx: number, fz: number) {
    const side = (k: number, from: number) => {
      for (let r = 1.5; r <= GROUND.gap - from + 0.5; r += 1.5) if (!this.obs.free(x + fz * r * k, z - fx * r * k, 0.8, false)) return r;
      return Infinity;
    };
    const l = side(1, 0);
    return l < Infinity && l + side(-1, l) <= GROUND.gap + 1.5;
  }

  at(x: number, z: number, fx: number, fz: number): Ground {
    const off = this.off(x, z, 30);
    if (off < GROUND.kerb) return 'road';
    if (this.onSteps(x, z)) return 'stairs';
    if (this.inGap(x, z, fx, fz)) return 'gap';
    if (off < GROUND.away) return 'verge';
    return this.walks.snap(x, z, 5) ? 'path' : 'open';
  }

  private outlet(x: number, z: number): Snap | null {
    const main = (e: Edge) => this.roads.comp(e) === this.roads.main && !e.road.tunnel;
    return this.roads.snap(x, z, 16, (e) => main(e) && isStreet(e.road)) ?? this.roads.snap(x, z, 16, main);
  }

  private cut(pts: XZ[]): Way | null {
    if (pts.length < 2) return null;
    const all = new Path(pts);
    for (let s = 6; s <= all.len + 5; s += 6) {
      const q = all.at(s);
      if (this.off(q.x, q.z, 20) > GROUND.out) continue;
      const exit = this.outlet(q.x, q.z);
      if (!exit) continue;
      const end = Math.min(s, all.len);
      if (end < GROUND.least) return null;
      return { path: new Path([...pts.filter((_, i) => all.cum[i] < end - 1), [q.x, q.z] as XZ]), exit };
    }
    return all.len >= GROUND.least ? { path: all, exit: null } : null;
  }

  ways(x: number, z: number, fx: number, fz: number): Way[] {
    const out: Way[] = [];
    let s = this.walks.snap(x, z, 8);
    if (!s || Math.abs(s.dx * fx + s.dz * fz) < 0.5) s = this.walks.snap(x + fx * 10, z + fz * 10, 8) ?? s;
    if (s && Math.abs(s.dx * fx + s.dz * fz) > 0.3) {
      const fwd = s.dx * fx + s.dz * fz > 0;
      const first = this.walk([[x, z]], s.edge, s.s, fwd, fx, fz, 0);
      const w = this.cut(first.pts);
      if (w) out.push(w);
      const b = first.branch;
      if (b && (!w || b.len < w.path.len)) {
        const alt = this.cut(this.walk(b.pts, b.e, b.fwd ? 0 : b.e.len, b.fwd, fx, fz, b.len).pts);
        if (alt && (!w?.exit || !alt.exit || dist(w.exit.x, w.exit.z, alt.exit.x, alt.exit.z) > 40)) out.push(alt);
      }
      if (out.length) return out;
    }
    const pts: XZ[] = [[x, z]];
    for (let d = 8; d <= 120; d += 8) {
      const px = x + fx * d, pz = z + fz * d, [ax, az] = pts[pts.length - 1];
      if (!this.obs.inBounds(px, pz, 10) || !this.obs.clear(ax, az, px, pz, 0.5)) break;
      pts.push([px, pz]);
      if (d > 24 && this.off(px, pz, 20) <= GROUND.out) break;
    }
    const w = this.cut(pts);
    return w ? [w] : [];
  }

  flank(way: Way): Snap | null {
    const [x, z] = way.path.end, [ax, az] = way.path.pts[0];
    const s = this.roads.snap(x, z, 70, (e) => this.roads.comp(e) === this.roads.main && !e.road.tunnel);
    return s && dist(s.x, s.z, ax, az) > 40 ? s : null;
  }

  private walk(start: XZ[], e: Edge, s: number, fwd: boolean, fx: number, fz: number, len: number) {
    const pts = start.slice();
    let branch: { pts: XZ[]; e: Edge; fwd: boolean; len: number } | null = null;
    const used = new Set<Edge>();
    const q0 = edgePoint(e, s);
    pts.push([q0.x, q0.z]);
    for (let i = 0; i < 60 && len < GROUND.reach; i++) {
      used.add(e);
      const n = e.pts.length;
      for (let j = 0; j < n; j++) {
        const k = fwd ? j : n - 1 - j;
        if (fwd ? e.cum[k] > s : e.cum[k] < s) pts.push(e.pts[k]);
      }
      len += fwd ? e.len - s : s;
      const node = fwd ? e.b : e.a, end = edgePoint(e, fwd ? e.len : 0), m = fwd ? 1 : -1;
      if (len > 20 && this.off(end.x, end.z, 20) <= GROUND.out) break;
      let best: Edge | null = null, bs = -0.2, next: Edge | null = null, ns = 0.1;
      for (const o of this.walks.nodes[node].edges) {
        if (used.has(o)) continue;
        const f = o.a === node, q = edgePoint(o, f ? Math.min(8, o.len) : Math.max(0, o.len - 8));
        const l = dist(end.x, end.z, q.x, q.z) || 1, dx = (q.x - end.x) / l, dz = (q.z - end.z) / l;
        const sc = (dx * end.dx + dz * end.dz) * m * 0.6 + (dx * fx + dz * fz) * 0.6;
        if (sc > bs) { if (best) { next = best; ns = bs; } best = o; bs = sc; }
        else if (sc > ns) { next = o; ns = sc; }
      }
      if (!best) break;
      if (next && !branch && len > 10) branch = { pts: pts.slice(), e: next, fwd: next.a === node, len };
      e = best; fwd = e.a === node; s = fwd ? 0 : e.len;
    }
    return { pts, branch };
  }
}
