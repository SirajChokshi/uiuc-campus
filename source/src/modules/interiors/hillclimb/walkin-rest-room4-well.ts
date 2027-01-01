
import type { XZ } from '../../../core/data.ts';
import { clearWells, cutOf, hangs } from '../climb/sidegrade-fit.ts';
import { keepWells, wellsOf, type Rim, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { itemRect, type Item } from '../furnish.ts';
import { inRect, inset, overlaps, rCenter, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import type { Exit, Plan, Wall } from '../plan.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const EPS = 1e-3;

const vec = (d: number): XZ => [DX[d], DZ[d]];
export const dirOf = (n: XZ) => (Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] > 0 ? 0 : 2) : n[1] > 0 ? 1 : 3);
export const rect = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) });
export const risers = (h: number, most = 0.18) => Math.max(1, Math.ceil(Math.abs(h) / most - 1e-6));

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => (ax ? rect(c0, a0, c1, a1) : rect(a0, c0, a1, c1));
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const point = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);

export interface Climb { d: number; at: number; c0: number; c1: number }

export interface Shape {
  pads: Rect[];
  climb: Climb;
  n: number;
  tread: number;
  stand?: XZ; face?: XZ;
  reach?: number; half?: number;
  straight?: boolean;
  beside?: Rect[];
  leg?: { from: XZ; to: XZ };
  slanted?: boolean;
}

export interface Entry { reach: number; half: number; through: boolean; leg?: Shape['leg'] }
const entries = new WeakMap<Well, Entry>();
export const entryOf = (w: Well) => entries.get(w);

function walled(walls: Wall[], p: XZ, q: XZ) {
  const m: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  for (const w of walls) {
    if (Math.abs(w.dx * (q[0] - p[0]) + w.dz * (q[1] - p[1])) > 0.1) continue;
    const s = segDist(m[0], m[1], w.a, w.b);
    if (s.d > 0.25) continue;
    const t = (m[0] - w.a[0]) * w.dx + (m[1] - w.a[1]) * w.dz;
    if (t < -0.05 || t > w.len + 0.05) continue;
    if (!w.cuts.some((c) => c.y0 < 0.1 && t > c.t0 && t < c.t1)) return true;
  }
  return false;
}

function minus(open: [number, number][], a: number, b: number): [number, number][] {
  return open.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : ([[p, Math.min(q, a)], [Math.max(p, b), q]] as [number, number][]).filter(([m, n]) => n - m > EPS)));
}

function rimsOf(plan: Plan, exit: Exit, treads: Tread[], head: { d: number; at: number }, beside: Rect[], door: boolean): Rim[] {
  const out: Rim[] = [], D = exit.door, dd = dirOf(D.n), square = Math.max(Math.abs(D.n[0]), Math.abs(D.n[1])) > 0.99;
  const box = inset(rectOf(treads.flatMap((t): XZ[] => [[t.r.x0, t.r.z0], [t.r.x1, t.r.z1]])), -1);
  const walls = plan.walls.filter((w) => overlaps(box, inset(rectOf([w.a, w.b]), -0.1)));
  treads.forEach((t, of) => {
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, cx = 1 - ax, at = front(t.r, s);
      let open: [number, number][] = [[lo(t.r, cx), hi(t.r, cx)]];
      for (const o of [...treads.map((q) => q.r), ...beside]) if (o !== t.r && Math.abs(front(o, (s + 2) & 3) - at) < EPS) open = minus(open, lo(o, cx), hi(o, cx));
      const isDoor = door && square && s === ((dd + 2) & 3) && Math.abs(at - D.at[ax]) < 0.03;
      for (const [p, q] of open) {
        const cuts = [p, q], mark = (c: number) => { if (c > p + 0.01 && c < q - 0.01) cuts.push(c); };
        for (const w of walls) {
          if (Math.abs((ax ? w.dz : w.dx)) > 0.05 || Math.abs(w.a[ax] - at) > 0.2) continue;
          mark(w.a[cx]); mark(w.b[cx]);
          for (const c of w.cuts) if (c.y0 < 0.1) for (const k of [c.t0, c.t1]) mark(w.a[cx] + (ax ? w.dx : w.dz) * k);
        }
        cuts.sort((m, n) => m - n);
        for (let i = 0; i + 1 < cuts.length; i++) {
          if (cuts[i + 1] - cuts[i] < 0.01) continue;
          const m = (cuts[i] + cuts[i + 1]) / 2, P = (c: number, o = 0) => point(ax, at + sgn(s) * o, c);
          const [a, b] = s === 0 || s === 3 ? [P(cuts[i]), P(cuts[i + 1])] : [P(cuts[i + 1]), P(cuts[i])];
          const outside = plan.roomAt(...P(m, 0.1)) < 0;
          out.push({ a, b, out: vec(s), y: t.y, of, walled: outside || walled(walls, P(m, -0.1), P(m, 0.1)),
            head: of === treads.length - 1 && s === head.d && Math.abs(at - head.at) < EPS, door: isDoor && Math.abs(m - D.at[cx]) < D.w / 2 });
        }
      }
    }
  });
  return out;
}

export function build(plan: Plan, exit: Exit, drop: number, S: Shape, part = false): Well | null {
  const cut = cutOf(exit), D = exit.door, room = plan.rooms[D.a];
  if (!cut || !room || !S.pads.length) return null;
  const { d, at, c0, c1 } = S.climb, ax = d & 1, by = drop / S.n, h = Math.abs(drop);
  const treads: Tread[] = S.pads.map((r) => ({ r, y: -drop, up: vec(d), flat: true }));
  for (let i = 0; i < S.n - 1; i++) treads.push({ r: mk(ax, at + sgn(d) * i * S.tread, at + sgn(d) * (i + 1) * S.tread, c0, c1), y: -drop + (i + 1) * by, up: vec(d), flat: false });
  const len = (S.n - 1) * S.tread, end = at + sgn(d) * len, mid = (c0 + c1) / 2;
  const top = point(ax, end + sgn(d) * 0.7, mid);
  const legs = len > 0 ? [...S.pads, mk(ax, at, end, c0, c1)] : [...S.pads];
  const head = drop < 0 ? Math.min(cut.y1 - drop, room.h - 0.06, Math.max(room.h - 0.44, h + 2.05)) : cut.y1 - drop;
  const stand = S.stand ?? top, dd = dirOf(D.n);
  const run = S.straight && d === dd ? (end - D.at[ax]) * sgn(d) : 0;
  const w: Well = {
    exit, cut, room: D.a, drop, rise: h / S.n, n: S.n, tread: S.tread, width: c1 - c0, head, run, lands: !!S.stand,
    treads, legs, rims: rimsOf(plan, exit, treads, { d, at: end }, S.beside ?? [], !part),
    box: rectOf(legs.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]])), stand, face: S.face ?? vec(d), top,
    path: [stand, point(ax, at, mid), top],
  };
  entries.set(w, { through: run > 0, reach: S.reach ?? 1.2, half: Math.max(0.05, S.half ?? 0.2), leg: S.leg });
  return w;
}

export function ahead(exit: Exit, drop: number, land = 0.8, tread = 0.3): Shape {
  const D = exit.door, d = dirOf(D.n), ax = d & 1, half = Math.max(0.9, D.w) / 2 + 0.1, c0 = D.at[1 - ax] - half, c1 = D.at[1 - ax] + half;
  const at = D.at[ax] + sgn(d) * land;
  return { pads: [mk(ax, D.at[ax], at, c0, c1)], climb: { d, at, c0, c1 }, n: risers(drop), tread, straight: true, ...(land >= 1.15 && { stand: point(ax, D.at[ax] + sgn(d) * Math.min(land - 0.5, 1.2), D.at[1 - ax]) }) };
}

export function corner(exit: Exit, drop: number, d: number, deep = 0.5, tread = 0.3): Shape | null {
  const D = exit.door, w = D.wall, ax = d & 1, cx = 1 - ax, s = sgn(d);
  const [A, B] = (w.a[ax] - w.b[ax]) * s < 0 ? [w.a, w.b] : [w.b, w.a];
  const across = (a: number) => A[cx] + ((B[cx] - A[cx]) * (a - A[ax])) / (B[ax] - A[ax]);
  const inner = D.at[ax] + (Math.abs(ax ? w.dz : w.dx) * D.w) / 2, edge = A[cx], out = Math.sign(B[cx] - A[cx]);
  const at = (B[ax] - inner) * s < deep + 1.2 ? inner + s * Math.max(deep, (B[ax] - inner) * s) : inner + s * deep;
  const far = across(s * (at - B[ax]) > 0 ? B[ax] : at), back = (inner - A[ax]) * s > 0.3 ? inner : A[ax] + s * 0.3;
  const pads: Rect[] = [mk(ax, back, at, edge, across(back))];
  const strips = (from: number, to: number, c: number) => {
    const span = (to - from) * s, k = Math.ceil(span / 0.1 - 1e-6);
    for (let i = 0; i < k; i++) { const a0 = from + (s * span * i) / k, a1 = from + (s * span * (i + 1)) / k; pads.push(mk(ax, a0, a1, c, across(a1))); }
  };
  strips(A[ax] + s * 0.02, back, edge);
  const stop = s * (at - B[ax]) > 0 ? B[ax] : at;
  strips(back, stop, across(back));
  if (stop !== at) pads.push(mk(ax, stop, at, across(back), far));
  const c0 = Math.min(edge, far), c1 = Math.max(edge, far);
  const stand: XZ = [D.at[0] + D.n[0] * 1.1, D.at[1] + D.n[1] * 1.1];
  return { pads, climb: { d, at, c0, c1 }, n: risers(drop), tread, stand, face: vec(d), reach: 1.0, half: 0.3, slanted: true };
}

export function lining(w: Well): Well {
  const D = w.exit.door, wall = D.wall, near = (r: Rim) => r.out[0] * D.n[0] + r.out[1] * D.n[1] < 0 && Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1]) < 0.3 && segDist((r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, wall.a, wall.b).d < 0.2 && !r.head;
  const edge = w.rims.filter(near), low = 0.13;
  w.rims = w.rims.filter((r) => !near(r));
  const treads: Tread[] = [], rims: Rim[] = [];
  for (const r of edge) {
    const m: XZ = [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2], t = (m[0] - wall.a[0]) * wall.dx + (m[1] - wall.a[1]) * wall.dz;
    if (t > w.cut.t0 + 0.05 && t < w.cut.t1 - 0.05) continue;
    const k = 0.12, ax = r.out[0] ? 1 : 0, grow = (p: XZ): XZ => { const q: XZ = [p[0], p[1]]; q[ax] += Math.sign(p[ax] - m[ax]) * k; return q; };
    const q = w.treads[r.of].r, c = rCenter(q);
    treads.push({ r: rect(c[0] - 0.01, c[1] - 0.01, c[0] + 0.01, c[1] + 0.01), y: -w.drop - low, up: [1, 0], flat: true });
    rims.push({ ...r, a: grow(r.a), b: grow(r.b), y: -w.drop - low, of: treads.length - 1, walled: true, door: false });
  }
  const exit: Exit = { ...w.exit, door: { ...D, at: [D.at[0] + 1e3, D.at[1]] } };
  return { ...w, exit, cut: { ...w.cut }, lands: false, run: 0, treads, legs: [], rims, stand: w.top };
}

export function onFloor(plan: Plan, w: Well) {
  return w.legs.every((r) => { const q = inset(r, Math.min(0.15, rw(r) / 3, rd(r) / 3)); return [[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1], rCenter(q)].every(([x, z]) => plan.roomAt(x, z) >= 0); });
}

export function clearAcross(plan: Plan, wells: Well[]) {
  const had = [...wellsOf(plan)], more: Well[] = [];
  for (const w of wells) {
    const rooms = new Set<number>();
    for (const r of [...w.legs, { x0: w.top[0] - 0.8, z0: w.top[1] - 0.8, x1: w.top[0] + 0.8, z1: w.top[1] + 0.8 }]) plan.grid.forRect(inset(r, -0.3), (k) => { if (plan.cellRoom[k] >= 0 && plan.cellRoom[k] !== w.room) rooms.add(plan.cellRoom[k]); });
    for (const room of rooms) {
      const legs = w.legs.filter((r) => { let hit = false; plan.grid.forRect(inset(r, 0.1), (k) => { if (plan.cellRoom[k] === room && inRect(r, plan.grid.cx(k), plan.grid.cz(k))) hit = true; }); return hit; });
      const here = plan.roomAt(...w.top) === room;
      if (legs.length || here) more.push({ ...w, room, legs, top: here ? w.top : [1e6, 1e6] });
    }
    if (w.drop < 0) {
      const gone = (it: Item) => it.room === w.room && !hangs(it) && it.y > 0.5 && it.y < -w.drop + 1.0 && w.legs.some((l) => overlaps(l, inset(itemRect(it), -0.15)));
      if (plan.items.some(gone)) plan.items = plan.items.filter((it) => !gone(it));
    }
  }
  if (!more.length) return;
  keepWells(plan, more);
  clearWells(plan);
  keepWells(plan, had);
}
