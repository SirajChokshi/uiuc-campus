import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import { dist, isStreet, Path, type Edge, type Obstacles, type RoadGraph, type Snap } from '../../nav.ts';
import { DROP, RING, ROUND } from './tune.ts';

export type Ground = Pick<Obstacles, 'free' | 'clear' | 'sees' | 'inBounds' | 'inBuilding' | 'findPath' | 'nearestFree'>;

const gap = (a: XZ, b: XZ) => dist(a[0], a[1], b[0], b[1]);

export function walk(o: Ground, ax: number, az: number, bx: number, bz: number, budget = 1500): Path | null {
  const pts = o.findPath(ax, az, bx, bz, 0.4, 2, budget);
  if (pts.length < 2) return null;
  const e = pts[pts.length - 1];
  return dist(e[0], e[1], bx, bz) < 3 ? new Path(pts) : null;
}

export interface Meet {
  at: XZ; s: number;
  route: Path;
}

function roundSomething(o: Ground, way: Path, route: Path, s: number) {
  const [ox, oz] = route.pts[0], [mx, mz] = route.end, [x, z] = way.pts[0];
  if (!o.sees(ox, oz, x, z) || route.len > dist(ox, oz, mx, mz) * 1.08 + 2) return true;
  for (const k of [0.3, 0.5, 0.7]) {
    const a = route.at(route.len * k), b = way.at(s * k);
    if (!o.sees(a.x, a.z, b.x, b.z)) return true;
  }
  return false;
}

function approach(way: Path, route: Path, s: number) {
  const m = way.at(s), a = route.at(Math.max(0, route.len - 10)), l = dist(a.x, a.z, m.x, m.z) || 1;
  return ((m.x - a.x) * m.dx + (m.z - a.z) * m.dz) / l;
}

export function roundBlock(o: Ground, way: Path, speed: number, ox: number, oz: number, pace: number, budget = { n: 2 }): Meet | null {
  const [x, z] = way.pts[0];
  for (const t of ROUND.lead) {
    const s = speed * t;
    if (s > way.len + 1) break;
    const m = way.at(s), d = dist(ox, oz, m.x, m.z);
    if (d < 10 || d / pace > t + ROUND.slack) continue;
    const mid = way.at(s / 2), bent = !o.sees(ox, oz, m.x, m.z);
    if (!bent && o.sees(ox, oz, x, z) && o.sees((ox + m.x) / 2, (oz + m.z) / 2, mid.x, mid.z)) continue;
    if (bent && (d * 1.15) / pace > t + ROUND.slack) continue;
    if (budget.n-- <= 0) return null;
    const route = walk(o, ox, oz, m.x, m.z);
    if (!route || route.len / pace > t + ROUND.slack) continue;
    if (approach(way, route, s) > 0.45 || route.project(x, z, 0, route.len).d < 8 || !roundSomething(o, way, route, s)) continue;
    return { at: [m.x, m.z], s, route };
  }
  return null;
}

export function farSide(o: Ground, way: Path, speed: number, pace: number, first: number, hidden: (x: number, z: number) => boolean, ok: (x: number, z: number) => boolean): (Meet & { from: XZ }) | null {
  let tries = 0;
  for (const t of [7, 8.5, 6]) {
    const s = speed * t;
    if (s > way.len + 1) continue;
    const m = way.at(s);
    for (const k of [first, -first]) for (const back of [14, 6, 22]) {
      const q = way.at(Math.max(8, s - back)), ux = -q.dz * k, uz = q.dx * k;
      let wall = 0;
      for (let r = 4; r <= 60; r += 3) {
        const x = q.x + ux * r, z = q.z + uz * r, inside = o.inBuilding(x, z);
        if (!wall) { if (inside) wall = r; else if (r > 22) break; continue; }
        if (inside || r < wall + 6) continue;
        const fx = x + ux * 3, fz = z + uz * 3;
        if (!o.inBounds(fx, fz, 5) || !o.free(fx, fz, 0.7) || !hidden(fx, fz) || !ok(fx, fz)) break;
        if (dist(fx, fz, m.x, m.z) / pace > t) break;
        if (tries++ >= 3) return null;
        const route = walk(o, fx, fz, m.x, m.z);
        if (!route || route.len / pace > t + ROUND.slack) break;
        const j = route.at(route.len * 0.4);
        if (approach(way, route, s) > 0.45 || way.project(j.x, j.z, 0, s).d < 6) break;
        return { at: [m.x, m.z], s, route, from: [fx, fz] };
      }
    }
  }
  return null;
}

export function wayLeft(o: Ground, x: number, z: number, others: XZ[], add: XZ) {
  const covered = [...others.filter((p) => dist(p[0], p[1], x, z) < 45), add].map((p) => Math.atan2(p[1] - z, p[0] - x));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    if (covered.some((c) => Math.abs(wrapAngle(a - c)) < 0.75)) continue;
    const ux = Math.cos(a), uz = Math.sin(a);
    if (o.free(x + ux * 14, z + uz * 14, 0.5, false) && o.clear(x, z, x + ux * 14, z + uz * 14, 0.4)) return true;
  }
  return false;
}

export interface Kerb { at: XZ; meet: XZ; s: number; snap: Snap; walk: number }

const usable = (g: RoadGraph, e: Edge) => g.comp(e) === g.main && isStreet(e.road) && !e.road.tunnel && !e.road.bridge;

export function kerbs(g: RoadGraph, o: Ground, way: Path, speed: number): Kerb[] {
  const out: Kerb[] = [];
  for (const t of DROP.lead) {
    const s = Math.min(speed * t, way.len);
    if (s < 40 || out.some((k) => Math.abs(k.s - s) < 8)) continue;
    const m = way.at(s), snap = g.snap(m.x, m.z, DROP.kerb, (e) => usable(g, e));
    if (!snap || out.some((k) => dist(k.at[0], k.at[1], snap.x, snap.z) < 10)) continue;
    if (snap.dist > 3 && !o.clear(snap.x, snap.z, m.x, m.z, 0.4)) continue;
    out.push({ at: [snap.x, snap.z], meet: [m.x, m.z], s, snap, walk: snap.dist });
  }
  return out;
}

export const dropEta = (drive: number, k: Kerb, pace: number) => drive / DROP.cruise + DROP.stop + k.walk / pace;

export function inbound(g: RoadGraph, k: Kerb, from: XZ, ok: (x: number, z: number) => boolean): { snap: Snap; dx: number; dz: number; len: number } | null {
  const out = Math.atan2(k.at[1] - from[1], k.at[0] - from[0]);
  let best: { snap: Snap; dx: number; dz: number; len: number } | null = null, tries = 0;
  for (const r of [70, 100]) for (const off of [0, 0.8, -0.8, 1.5, -1.5]) {
    if (tries >= 4) return best;
    const s = g.snap(k.at[0] + Math.cos(out + off) * r, k.at[1] + Math.sin(out + off) * r, 35, (e) => usable(g, e));
    if (!s || dist(s.x, s.z, from[0], from[1]) < 70 || !ok(s.x, s.z)) continue;
    tries++;
    const pts = g.route(s, k.snap, { wrongWay: 3 });
    if (pts.length < 2) continue;
    const w = new Path(pts);
    if (w.len < 30 || w.len > 150 || w.project(from[0], from[1], 0, w.len).d < 35 || (best && w.len > best.len)) continue;
    const q = w.at(2);
    best = { snap: s, dx: q.dx, dz: q.dz, len: w.len };
    if (w.len < 100) return best;
  }
  return best;
}


export interface Exit {
  at: XZ;
  a: number;
  score: number;
  road: XZ | null;
  name?: string;
}

export interface Area {
  at: XZ; r: number;
  dir: XZ;
  leads: { at: XZ; weight: number }[];
  outline?: number[];
}

function edgeOf(A: Area, a: number) {
  const O = A.outline;
  if (!O || O.length < 6) return A.r;
  const ux = Math.cos(a), uz = Math.sin(a), [x, z] = A.at;
  for (let i = 0, n = O.length; i < n; i += 2) {
    const ax = O[i] - x, az = O[i + 1] - z, ex = O[(i + 2) % n] - O[i], ez = O[(i + 3) % n] - O[i + 1];
    const den = ux * ez - uz * ex;
    if (Math.abs(den) < 1e-6) continue;
    const t = (ax * ez - az * ex) / den, u = (ax * uz - az * ux) / den;
    if (t > 0 && u >= 0 && u <= 1) return Math.min(A.r, Math.max(RING.near * 0.75, t));
  }
  return A.r;
}

const RANKED: Record<string, number> = { primary: 1.2, secondary: 1.1, tertiary: 1, residential: 0.8 };

export function exits(o: Ground, roads: RoadGraph, walks: RoadGraph, A: Area, most = 7): Exit[] {
  const [cx, cz] = A.at, cand: Exit[] = [];
  const worth = (x: number, z: number, base: number) => {
    const d = dist(x, z, cx, cz) || 1, ux = (x - cx) / d, uz = (z - cz) / d;
    let s = base + (ux * A.dir[0] + uz * A.dir[1]) * 1.3;
    for (const l of A.leads) {
      const e = dist(l.at[0], l.at[1], cx, cz);
      if (e > 5) s += Math.max(0, ((l.at[0] - cx) * ux + (l.at[1] - cz) * uz) / e) * l.weight * 1.5;
    }
    return s;
  };
  const add = (x: number, z: number, base: number, road: XZ | null, name?: string) => {
    if (!o.inBounds(x, z, 5) || !o.free(x, z, 0.6)) return;
    cand.push({ at: [x, z], a: Math.atan2(z - cz, x - cx), score: worth(x, z, base), road, name });
  };
  const N = 28;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, r = edgeOf(A, a), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const outward = (s: Snap) => Math.abs((s.dx * (s.x - cx) + s.dz * (s.z - cz)) / (dist(s.x, s.z, cx, cz) || 1)) > 0.5;
    const st = roads.snap(x, z, 9, (e) => isStreet(e.road) && !e.road.tunnel);
    if (st && outward(st)) {
      const off = st.edge.road.width / 2 + 1.5, road: XZ = [st.x, st.z], w = RANKED[st.edge.road.kind] ?? 0.8, n = cand.length;
      add(st.x - st.dz * off, st.z + st.dx * off, w, road, st.edge.road.name);
      if (cand.length === n) add(st.x + st.dz * off, st.z - st.dx * off, w, road, st.edge.road.name);
      continue;
    }
    const wk = walks.snap(x, z, 7);
    if (wk && outward(wk)) { add(wk.x, wk.z, 0.6, null); continue; }
    if (o.free(x, z, 1)) {
      const tx = -Math.sin(a) * 8, tz = Math.cos(a) * 8, walls = (o.inBuilding(x + tx, z + tz) ? 1 : 0) + (o.inBuilding(x - tx, z - tz) ? 1 : 0);
      add(x, z, walls * 0.25, null);
    }
  }
  cand.sort((p, q) => q.score - p.score);
  const out: Exit[] = [];
  for (const e of cand) {
    if (out.length >= most) break;
    if (out.some((k) => gap(k.at, e.at) < RING.apart || Math.abs(wrapAngle(k.a - e.a)) < 0.6)) continue;
    out.push(e);
  }
  return out;
}

export function covers(o: Ground, g: Exit, e: Exit) {
  const d = gap(g.at, e.at);
  return g === e || d < RING.watch || Math.abs(wrapAngle(g.a - e.a)) < RING.angle || (d < RING.watch * 1.3 && o.sees(g.at[0], g.at[1], e.at[0], e.at[1]));
}

export function openWay(list: Exit[], A: Area, from: XZ | null, reach: (e: Exit) => boolean): Exit | null {
  if (list.length < 2) return null;
  const head = A.dir[0] || A.dir[1] ? Math.atan2(A.dir[1], A.dir[0]) : list[0].a;
  const back = from && gap(from, A.at) > 6 ? Math.atan2(from[1] - A.at[1], from[0] - A.at[0]) : null;
  const cost = (e: Exit) => Math.abs(Math.abs(wrapAngle(e.a - head)) - 1.7) + (back === null ? 0 : Math.max(0, 1.2 - Math.abs(wrapAngle(e.a - back))) * 2);
  for (const e of list.slice(1).sort((p, q) => cost(p) - cost(q)).slice(0, 3)) if (reach(e)) return e;
  return null;
}

export const holdable = (o: Ground, list: Exit[], open: Exit) => list.filter((e) => !covers(o, e, open));
