import type { XZ } from '../../../core/data.ts';
import { GROUP, RAPIER, groups, refreshQueries, type Physics } from '../../../core/physics.ts';
import { inPoly, segDist } from '../geom.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import { capDoors } from './staircore-cap.ts';
import { aheadOf, beyond, sideOf, type WalkStair } from './walkstair-spec.ts';

export const TRAP = 'trap: the player could not walk back out of this cap door';
const BODY = 0.33, CELL = 0.05;
const AWAY = 3;
const MASK = GROUP.static | GROUP.prop | GROUP.ground | GROUP.resting;
const ID = { x: 0, y: 0, z: 0, w: 1 }, DOWN = { x: 0, y: -1, z: 0 };

type Frame = Pick<WalkStair, 'at' | 'n'>;
interface Ground { floor(x: number, z: number): boolean; free(x: number, z: number, r: number): boolean }
interface Way { ok: boolean; path: XZ[]; far: number }

function search(w: Frame, g: Ground): Way {
  const N = Math.ceil(AWAY / CELL) + 2, W = 2 * N + 1, seen = new Int8Array(W * W), from = new Int32Array(W * W).fill(-1);
  const at = (k: number) => beyond(w, -0.25 - Math.floor(k / W) * CELL, ((k % W) - N) * CELL);
  const ok = (k: number) => {
    if (seen[k]) return seen[k] > 0;
    const [x, z] = at(k), a = Math.floor(k / W) * CELL;
    const good = g.floor(x, z) && g.free(x, z, a < 0.1 ? BODY - 0.07 : BODY);
    seen[k] = good ? 1 : -1;
    return good;
  };
  const todo: number[] = [];
  for (let i = -3; i <= 3; i++) if (ok(N + i)) { todo.push(N + i); from[N + i] = N + i; }
  let far = 0;
  for (let n = 0; n < todo.length; n++) {
    const k = todo[n], i = k % W, j = Math.floor(k / W), d = Math.hypot((i - N) * CELL, j * CELL + 0.25);
    far = Math.max(far, d);
    if (d >= AWAY) {
      const path = [at(k)];
      for (let m = k; from[m] !== m; m = from[m]) path.push(at(from[m]));
      return { ok: true, path: path.reverse(), far };
    }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const u = i + a, v = j + b, m = v * W + u;
      if (u < 0 || u >= W || v < 0 || v >= W || from[m] >= 0 || !ok(m)) continue;
      from[m] = k;
      todo.push(m);
    }
  }
  return { ok: false, path: [], far };
}

export function capWayOut(ph: Physics, w: Frame & { y: number }, skip: ReadonlySet<number>): [number, number, number][] | null {
  refreshQueries(ph);
  const filter = groups(GROUP.all, MASK), flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, keep = (c: RAPIER.Collider) => !skip.has(c.handle);
  const shapes = new Map<number, RAPIER.Cylinder>();
  const shape = (r: number) => { let s = shapes.get(r); if (!s) shapes.set(r, (s = new RAPIER.Cylinder(0.6, r))); return s; };
  const way = search(w, {
    floor: (x, z) => !!ph.world.castRay(new RAPIER.Ray({ x, y: w.y + 0.45, z }, DOWN), 0.9, true, flags, filter, undefined, undefined, keep),
    free: (x, z, r) => !ph.world.intersectionWithShape({ x, y: w.y + 1.05, z }, ID, shape(r), flags, filter, undefined, undefined, keep),
  });
  return way.ok ? way.path.map(([x, z]) => [x, w.y, z]) : null;
}

interface Soup { v: Float32Array; i: Uint32Array }
export interface Fold { a: XZ; u: XZ; len: number; half: number; lo: number; hi: number; to: XZ; c: number; s: number; tris: number[] }

const folds = new WeakMap<HeroHop, Fold[]>();
export const capFolds = (spec: Pick<HeroSpec, 'hops'>) => spec.hops.flatMap((k) => folds.get(k) ?? []);

export const folded = (f: Fold, x: number, z: number): XZ => {
  const dx = x - f.a[0], dz = z - f.a[1];
  return [f.to[0] + dx * f.c - dz * f.s, f.to[1] + dx * f.s + dz * f.c];
};
export const onLeaf = (f: Fold, x: number, y: number, z: number) => {
  if (y < f.lo - 0.02 || y > f.hi + 0.02) return false;
  const dx = x - f.a[0], dz = z - f.a[1], t = dx * f.u[0] + dz * f.u[1];
  return t > -0.03 && t < f.len + 0.03 && Math.abs(dz * f.u[0] - dx * f.u[1]) < f.half + 0.08;
};

interface Near { t: number; p: number[][]; seg: [XZ, XZ] | null; lo: number; hi: number }

function near(m: Soup, w: Frame, y: number): Near[] {
  const out: Near[] = [], { v, i } = m, R = AWAY + 1;
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
    const lo = Math.min(v[a + 1], v[b + 1], v[c + 1]), hi = Math.max(v[a + 1], v[b + 1], v[c + 1]);
    if (hi < y - 0.5 || lo > y + 2.6) continue;
    if (Math.max(v[a], v[b], v[c]) < w.at[0] - R || Math.min(v[a], v[b], v[c]) > w.at[0] + R || Math.max(v[a + 2], v[b + 2], v[c + 2]) < w.at[1] - R || Math.min(v[a + 2], v[b + 2], v[c + 2]) > w.at[1] + R) continue;
    const p = [a, b, c].map((k) => [v[k], v[k + 1], v[k + 2]]);
    out.push({ t, p, lo, hi, seg: null });
  }
  return out;
}

function shapeOf(q: Near, y: number) {
  const [a, b, c] = q.p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
  q.seg = null;
  if (q.hi < y + 0.45 || q.lo > y + 1.65) return false;
  if (Math.abs(ny) / l > 0.6) return false;
  let best = -1;
  for (const [m, n] of [[a, b], [b, c], [c, a]]) {
    const d = Math.hypot(m[0] - n[0], m[2] - n[2]);
    if (d > best) { best = d; q.seg = [[m[0], m[2]], [n[0], n[2]]]; }
  }
  return true;
}

function inTri(p: number[][], x: number, z: number) {
  const [a, b, c] = p, d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(d) < 1e-8) return false;
  const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
  return u >= -0.01 && v >= -0.01 && u + v <= 1.01;
}

function groundOf(list: Near[], y: number): Ground {
  const cells = new Map<number, [XZ, XZ][]>(), floors = list.filter((q) => q.lo > y - 0.5 && q.hi < y + 0.45);
  const key = (i: number, j: number) => (i + 5000) * 10000 + j + 5000;
  for (const q of list) {
    if (!shapeOf(q, y) || !q.seg) continue;
    const [a, b] = q.seg;
    for (let i = Math.floor(Math.min(a[0], b[0]) - BODY); i <= Math.floor(Math.max(a[0], b[0]) + BODY); i++)
      for (let j = Math.floor(Math.min(a[1], b[1]) - BODY); j <= Math.floor(Math.max(a[1], b[1]) + BODY); j++) {
        const k = key(i, j), l = cells.get(k);
        if (l) l.push(q.seg); else cells.set(k, [q.seg]);
      }
  }
  return {
    floor: (x, z) => floors.some((q) => inTri(q.p, x, z)),
    free: (x, z, r) => !(cells.get(key(Math.floor(x), Math.floor(z))) ?? []).some(([a, b]) => segDist(x, z, a, b).d < r),
  };
}

function leaves(list: Near[], y: number): Near[][] {
  const own = list.filter((q) => q.lo > y - 0.02 && q.hi < y + 2.5 && q.hi - q.lo > 1.7), id = own.map((_, k) => k);
  const root = (k: number): number => (id[k] === k ? k : (id[k] = root(id[k])));
  const at = new Map<string, number>();
  own.forEach((q, k) => {
    for (const p of q.p) {
      const s = p.map((c) => Math.round(c * 100)).join(), o = at.get(s);
      if (o === undefined) at.set(s, k); else id[root(k)] = root(o);
    }
  });
  const out = new Map<number, Near[]>();
  own.forEach((q, k) => { const r = root(k), l = out.get(r); if (l) l.push(q); else out.set(r, [q]); });
  return [...out.values()].filter((l) => l.length >= 2 && l.length <= 24);
}

function foldOf(leaf: Near[], w: Frame, inRoom: (x: number, z: number) => boolean): Fold | null {
  const pts = leaf.flatMap((q) => q.p);
  let a = pts[0], b = pts[0], len = 0;
  for (const p of pts) for (const q of pts) { const d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (d > len) { len = d; a = p; b = q; } }
  if (len < 0.6 || len > 1.4) return null;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  const side = sideOf(w, cx, cz) < 0 ? -1 : 1;
  if (Math.abs(sideOf(w, a[0], a[2])) < Math.abs(sideOf(w, b[0], b[2]))) [a, b] = [b, a];
  let u: XZ = [(b[0] - a[0]) / len, (b[2] - a[2]) / len];
  let long = 0;
  for (const q of leaf) for (let k = 0; k < 3; k++) {
    const p = q.p[k], o = q.p[(k + 1) % 3], d = Math.hypot(o[0] - p[0], o[2] - p[2]);
    if (d <= long) continue;
    long = d;
    const s = (o[0] - p[0]) * u[0] + (o[2] - p[2]) * u[1] < 0 ? -1 : 1;
    u = [((o[0] - p[0]) / d) * s, ((o[2] - p[2]) / d) * s];
  }
  const ts = pts.map((p) => (p[0] - cx) * u[0] + (p[2] - cz) * u[1]), ss = pts.map((p) => (p[2] - cz) * u[0] - (p[0] - cx) * u[1]);
  const t0 = Math.min(...ts), t1 = Math.max(...ts), s0 = Math.min(...ss), s1 = Math.max(...ss), half = (s1 - s0) / 2;
  if (half > 0.06) return null;
  const hinge: XZ = [cx + u[0] * t0 - u[1] * (s0 + s1) / 2, cz + u[1] * t0 + u[0] * (s0 + s1) / 2];
  if (Math.abs(u[0] * w.n[0] + u[1] * w.n[1]) < 0.1 && Math.abs(aheadOf(w, ...hinge)) < 0.2) return null;
  const reach = t1 - t0, start = Math.max(Math.abs(sideOf(w, ...hinge)) - 0.05, 0.55 + reach);
  const to = beyond(w, -half - 0.01, side * start), v: XZ = [w.n[1] * side, -w.n[0] * side];
  for (let k = 0; k <= 5; k++) if (!inRoom(to[0] + v[0] * reach * k / 5 - w.n[0] * 0.1, to[1] + v[1] * reach * k / 5 - w.n[1] * 0.1)) return null;
  return { a: hinge, u, len: reach, half, lo: Math.min(...leaf.map((q) => q.lo)), hi: Math.max(...leaf.map((q) => q.hi)), to, c: u[0] * v[0] + u[1] * v[1], s: u[0] * v[1] - u[1] * v[0], tris: leaf.map((q) => q.t) };
}

export function foldCapLeaves(spec: HeroSpec, m: Soup, o: readonly number[] = [0, 0, 0], before: readonly Soup[] = []): Soup {
  const caps = capDoors(spec);
  if (!caps.length || !m.i.length) return m;
  let i: Uint32Array | null = null;
  const more: number[] = [], base = m.v.length / 3;
  for (const d of caps) {
    const y = d.hop.at.y - o[1], w = { at: [d.at[0] - o[0], d.at[1] - o[2]] as XZ, n: d.n }, list = near(m, w, y);
    if (!list.length) continue;
    const had = before.flatMap((b) => near(b, w, y)), done: Fold[] = before.length ? [...(folds.get(d.hop) ?? [])] : [];
    folds.set(d.hop, done);
    const rooms = spec.levels.find((l) => l.level === d.hop.at.level)?.rooms ?? [];
    const inRoom = (x: number, z: number) => rooms.some((r) => r.room.kind !== 'void' && inPoly(r.room.polygon, x + o[0], z + o[2]));
    const clear = (l: Near[]) => search(w, groundOf([...had, ...l], y)).ok;
    if (clear(list)) continue;
    const found = leaves(list, y).map((l) => ({ l, f: foldOf(l, w, inRoom) })).filter((q): q is { l: Near[]; f: Fold } => !!q.f && aheadOf(w, ...q.f.a) < 0.1)
      .sort((p, q) => Math.hypot(p.f.a[0] - w.at[0], p.f.a[1] - w.at[1]) - Math.hypot(q.f.a[0] - w.at[0], q.f.a[1] - w.at[1]));
    for (const q of found) {
      const set = new Set(q.l);
      for (const c of list) if (!set.has(c) && c.hi - c.lo < 0.05 && c.p.every(([x, h, z]) => onLeaf(q.f, x, h, z))) { q.l.push(c); q.f.tris.push(c.t); }
    }
    const now: Fold[] = [];
    let left = list, ok = false;
    for (const { l, f } of found) {
      const set = new Set(l);
      left = left.map((q) => (set.has(q) ? { ...q, p: q.p.map(([x, h, z]) => { const [a, b] = folded(f, x, z); return [a, h, b]; }) } : q));
      now.push(f);
      if ((ok = clear(left))) break;
    }
    if (!ok) continue;
    i ??= m.i.slice();
    for (const f of now) for (const t of f.tris) for (let k = 0; k < 3; k++) {
      const s = m.i[t + k] * 3, [x, z] = folded(f, m.v[s], m.v[s + 2]);
      i[t + k] = base + more.length / 3;
      more.push(x, m.v[s + 1], z);
    }
    done.push(...now.map((f) => ({ ...f, a: [f.a[0] + o[0], f.a[1] + o[2]] as XZ, to: [f.to[0] + o[0], f.to[1] + o[2]] as XZ, lo: f.lo + o[1], hi: f.hi + o[1] })));
  }
  if (!i) return m;
  const v = new Float32Array(m.v.length + more.length);
  v.set(m.v);
  v.set(more, m.v.length);
  return { v, i };
}

const later = new WeakMap<Soup, Soup>();
export function foldLaterLeaves(spec: HeroSpec, m: Soup, before: readonly Soup[]): Soup {
  const had = later.get(m);
  if (had) return had;
  const got = foldCapLeaves(spec, m, [0, 0, 0], before.length ? before : [{ v: new Float32Array(0), i: new Uint32Array(0) }]);
  later.set(m, got);
  later.set(got, got);
  return got;
}
