import type { XZ } from '../../../../core/data.ts';
import type { Model } from '../../model.ts';
import type { Barrier } from '../../props.ts';
import { Grid, Line, dist } from '../../util.ts';
import type { Front } from './approaches.ts';

export interface Yard { f: Front; u0: number; u1: number; o1: number }

const SIDE = 0.4, PAST = 1.5, AT_GRADE = 1.8;
const EASE = 0.5;
const SHIFT = 7;
const DETOUR = 14;

const toWorld = (f: Front, u: number, o: number): XZ => [f.x - f.nz * u + f.nx * o, f.z + f.nx * u + f.nz * o];
const toLocal = (f: Front, p: XZ): [number, number] => { const x = p[0] - f.x, z = p[1] - f.z; return [-x * f.nz + z * f.nx, x * f.nx + z * f.nz]; };

export const isFence = (b: Barrier) => !b.off && (b.kind === 'fence' || b.kind === 'chain' || b.kind === 'wood') && !b.id.startsWith('trails:') && !b.asset
  && !/chain|rail/.test(b.tags?.barrier ?? '') && !/rail/.test(b.tags?.fence_type ?? '') && b.pts.length > 1;

export class Yards {
  readonly list: Yard[] = [];
  private grid = new Grid<Yard>(16);
  add(f: Front) {
    const hw = Math.max(f.steps?.half ?? 0, f.half + 0.2);
    let u0 = -hw - SIDE, u1 = hw + SIDE, o1 = f.steps ? f.steps.foot + PAST : AT_GRADE;
    for (const [a, b, d] of f.built) { u0 = Math.min(u0, a - SIDE); u1 = Math.max(u1, b + SIDE); o1 = Math.max(o1, d + SIDE); }
    const y = { f, u0, u1, o1 }, c = [toWorld(f, u0, 0), toWorld(f, u1, 0), toWorld(f, u0, o1), toWorld(f, u1, o1)];
    this.list.push(y);
    this.grid.add(y, Math.min(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1])));
  }
  hit(p: XZ, pad = 0): Yard | undefined {
    for (const y of this.grid.near(p[0], p[1], pad + 1)) {
      const [u, o] = toLocal(y.f, p);
      if (u > y.u0 - pad && u < y.u1 + pad && o > -0.5 && o < y.o1 + pad) return y;
    }
    return undefined;
  }
  near(x: number, z: number, r: number) { return this.grid.near(x, z, r); }
}

function inside(Y: Yards, L: Line): { a: number; b: number; y: Yard } | null {
  const n = Math.max(1, Math.ceil(L.len / 0.2)), at = (i: number) => (L.len * i) / n;
  for (let i = 0; i <= n; i++) {
    const y = Y.hit(L.pt(at(i)));
    if (!y) continue;
    let j = i;
    while (j < n && Y.hit(L.pt(at(j + 1)), 0.3)) j++;
    return { a: at(i), b: at(j), y };
  }
  return null;
}
export const crosses = (Y: Yards, pts: XZ[]) => !!inside(Y, new Line(pts));

const samples = (pts: XZ[], f: (p: XZ, q: XZ) => boolean) => {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(dist(a, b) / 0.25));
    for (let k = 0; k <= n; k++) if (!f([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], [b[0] - a[0], b[1] - a[1]])) return false;
  }
  return true;
};

function open(M: Model, Y: Yards, pts: XZ[], free: (x: number, z: number) => boolean, end?: XZ) {
  return samples(pts, ([x, z], [dx, dz]) => {
    if (Y.hit([x, z], 0.2)) return false;
    const last = end && Math.hypot(x - end[0], z - end[1]) < 0.8;
    if (!last && M.F.inBuilding(x, z, 0.2)) return false;
    if (M.L.onRoad(x, z, 0.3) || M.ground(x, z, -1e9).key === 'water' || !free(x, z)) return false;
    const l = Math.hypot(dx, dz) || 1;
    return !M.g.near(x, z, 5, (e) => e.cls !== 'drive' && !e.hidden && !e.bridge).some((h) => h.d < h.e.hw && Math.abs((h.dx * dx + h.dz * dz) / l) < 0.9);
  });
}

const join = (...parts: XZ[][]) => {
  const out: XZ[] = [];
  for (const p of parts.flat()) if (!out.length || dist(out[out.length - 1], p) > 0.1) out.push(p);
  return out;
};
const cut = (L: Line, a: number, b: number): XZ[] => (b - a < 0.05 ? [] : L.slice(a, b));

function retie(M: Model, Y: Yards, L: Line, a: number, y: Yard, free: (x: number, z: number) => boolean): XZ[] | null {
  const f = y.f, end = L.pt(L.len), [eu, eo] = toLocal(f, end);
  const [, , dx, dz] = L.at(Math.max(0, L.len - 0.5));
  if (eo > 1.5 || Math.abs(dx * f.nx + dz * f.nz) < 0.7) return null;
  const row = Y.near(f.x, f.z, 20).filter((q) => q.f.nx * f.nx + q.f.nz * f.nz > 0.95 && Math.abs(toLocal(f, [q.f.x, q.f.z])[1]) < 0.6)
    .map((q) => { const [c, o] = toLocal(f, [q.f.x, q.f.z]); return { u0: c + q.u0, u1: c + q.u1, o1: o + q.o1 }; });
  let best: XZ[] | null = null, low = Infinity;
  const wall = (u: number, o: number) => { const [x, z] = toWorld(f, u, o); return M.F.inBuilding(x, z); };
  for (const sg of [1, -1]) {
    let u = sg > 0 ? y.u1 + EASE : y.u0 - EASE, depth = y.o1;
    for (let k = 0; k < row.length; k++) for (const q of row) if (u > q.u0 - EASE + 0.01 && u < q.u1 + EASE - 0.01) { u = sg > 0 ? q.u1 + EASE : q.u0 - EASE; depth = Math.max(depth, q.o1); }
    if (Math.abs(u - eu) > SHIFT) continue;
    let tail: XZ[][];
    if (wall(u, -0.6)) tail = [[toWorld(f, u, depth + EASE), toWorld(f, u, 0)], [toWorld(f, u, 0)]];
    else {
      let c = u;
      while (Math.abs(c) > 0.2 && !wall(c, -0.6)) c -= sg * 0.1;
      if (!wall(c, -2.5) || wall(c + sg * 1.5, -2.5)) continue;
      u = c + sg * 1.2;
      const knee = toWorld(f, u, -2), foot = toWorld(f, c - sg * 0.05, -2);
      tail = [[toWorld(f, u, depth + EASE), knee, foot], [knee, foot]];
    }
    const foot = tail[0][tail[0].length - 1];
    const starts = [...L.s].filter((v) => v < a - 0.5 && v > a - 14).map((v) => [v, 0]);
    for (const lead of [2, 4, 7, 10]) starts.push([Math.max(0, a - lead), 1]);
    for (const [s, kink] of starts) {
      const lead = a - s, from = L.pt(s), [fu, fo] = toLocal(f, from);
      if (fo < depth + EASE) continue;
      const across = fu * sg < 0 ? 6 : 0;
      for (const t of tail) {
        const way = [from, ...t], len = t.reduce((sum, p, i) => sum + dist(way[i], p), 0);
        const cost = across + kink + Math.abs(u - eu) * 0.5 + lead * 0.15 + len * 0.2 + t.length * 0.5;
        if (cost < low && open(M, Y, way, free, foot)) { low = cost; best = join(cut(L, 0, s), way); }
      }
    }
  }
  return best;
}

function around(M: Model, Y: Yards, L: Line, a: number, b: number, y: Yard, free: (x: number, z: number) => boolean): XZ[] | null {
  const s0 = Math.max(0, a - 1), s1 = Math.min(L.len, b + 1), p = L.pt(s0), q = L.pt(s1), f = y.f;
  const [pu, po] = toLocal(f, p), [qu, qo] = toLocal(f, q);
  if (Math.abs(qu - pu) < Math.abs(qo - po) || s0 <= 0 || s1 >= L.len) return null;
  const o = y.o1 + EASE, way = [p, toWorld(f, pu, Math.max(o, po)), toWorld(f, qu, Math.max(o, qo)), q];
  const extra = dist(way[0], way[1]) + dist(way[1], way[2]) + dist(way[2], way[3]) - (s1 - s0);
  return extra <= DETOUR && open(M, Y, way, free) ? join(cut(L, 0, s0), way, cut(L, s1, L.len)) : null;
}

export function refence(M: Model, Y: Yards, pts: XZ[], free: (x: number, z: number) => boolean = () => true): XZ[][] | null {
  if (!crosses(Y, pts)) return null;
  const out: XZ[][] = [], todo = [pts];
  for (let guard = 0; todo.length && guard < 12; guard++) {
    const run = todo.pop()!, L = new Line(run), h = inside(Y, L);
    if (!h) { if (L.len >= 1) out.push(run); continue; }
    const { a, b, y } = h;
    let next: XZ[] | null = null;
    if (L.len - b < 3) next = retie(M, Y, L, a, y, free);
    else if (a < 3) { const R = new Line([...run].reverse()), k = inside(Y, R); if (k) next = retie(M, Y, R, k.a, k.y, free)?.reverse() ?? null; }
    else next = around(M, Y, L, a, b, y, free);
    if (next && next.length > 1 && !crosses(Y, next)) { out.push(next); continue; }
    for (const part of [cut(L, 0, a - 0.3), cut(L, b + 0.3, L.len)]) if (part.length > 1) todo.push(part);
  }
  return out;
}
