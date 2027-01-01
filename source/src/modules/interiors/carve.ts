import { ShapeUtils, Vector2 } from 'three/webgpu';
import type { Polygon, XZ } from '../../core/data.ts';
import { area, overlaps, rectOf, type Rect } from './geom.ts';

export interface Prism { ring: XZ[]; box: Rect; lo: number; hi: number }
export interface Carve { all: Rect; lo: number; hi: number; prisms: Prism[];   zones: { zone: Prism; prisms: Prism[] }[] }

const cross = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const convex = (r: XZ[]) => r.every((b, i) => cross(r[(i + r.length - 1) % r.length], b, r[(i + 1) % r.length]) > -1e-6);

function tidy(r: XZ[]): XZ[] {
  const out = r.filter((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3; });
  for (let i = 0; i < out.length && out.length > 3;) { const n = out.length; if (Math.abs(cross(out[(i + n - 1) % n], out[i], out[(i + 1) % n])) < 1e-4) out.splice(i, 1); else i++; }
  return area(out) < 0 ? out.reverse() : out;
}

export function pieces(p: Polygon): XZ[][] {
  const [outer, ...holes] = (p as XZ[][]).map(tidy).filter((r) => r.length >= 3);
  if (!outer) return [];
  if (!holes.length && convex(outer)) return [outer];
  const V = (r: XZ[]) => r.map(([x, z]) => new Vector2(x, z));
  const O = V(outer), Hs = holes.map(V), tris = ShapeUtils.triangulateShape(O, Hs), pts = [O, ...Hs].flat();
  let parts: number[][] = tris.map((t) => (area(t.map((i) => [pts[i].x, pts[i].y])) < 0 ? [t[0], t[2], t[1]] : t.slice()));
  const P = (i: number): XZ => [pts[i].x, pts[i].y], key = (a: number, b: number) => a * 1e6 + b;
  for (let merged = true, round = 0; merged && round < 6; round++) {
    merged = false;
    const edge = new Map<number, number>();
    parts.forEach((q, n) => q.forEach((a, i) => edge.set(key(a, q[(i + 1) % q.length]), n)));
    const dead = new Set<number>(), busy = new Set<number>();
    parts.forEach((q, n) => {
      if (busy.has(n)) return;
      for (let i = 0; i < q.length; i++) {
        const a = q[i], b = q[(i + 1) % q.length], m = edge.get(key(b, a));
        if (m === undefined || m === n || busy.has(m)) continue;
        const o = parts[m], j = o.indexOf(b);
        if (o[(j + 1) % o.length] !== a || q.length + o.length > 14) continue;
        const u = [...q.slice(i + 1), ...q.slice(0, i + 1), ...o.slice(2, o.length).map((_, k) => o[(j + 2 + k) % o.length])];
        if (!convex(u.map(P))) continue;
        parts[n] = u; dead.add(m); busy.add(n); busy.add(m); merged = true;
        return;
      }
    });
    parts = parts.filter((_, n) => !dead.has(n));
  }
  return parts.map((q) => tidy(q.map(P))).filter((q) => q.length >= 3);
}

function swell(r: XZ[], d: number): XZ[] {
  if (!d) return r;
  const n = r.length, N = r.map((a, i) => { const b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
  return r.map((p, i) => {
    const u = N[(i + n - 1) % n], v = N[i], k = d / Math.max(0.3, 1 + u[0] * v[0] + u[1] * v[1]);
    return [p[0] + (u[0] + v[0]) * k, p[1] + (u[1] + v[1]) * k];
  });
}
export const prisms = (p: Polygon, lo: number, hi: number, grow = 0): Prism[] => pieces(p).map((q) => { const ring = swell(q, grow); return { ring, box: rectOf(ring), lo, hi }; });

export function carving(list: Prism[], zones: Carve['zones'] = []): Carve | null {
  if (!list.length) return null;
  const all = { x0: Math.min(...list.map((q) => q.box.x0)), z0: Math.min(...list.map((q) => q.box.z0)), x1: Math.max(...list.map((q) => q.box.x1)), z1: Math.max(...list.map((q) => q.box.z1)) };
  return { all, lo: Math.min(...list.map((q) => q.lo)), hi: Math.max(...list.map((q) => q.hi)), prisms: list, zones: zones.filter((z) => overlaps(z.zone.box, all)) };
}

export type Corner = [x: number, y: number, z: number, u: number, v: number];
type Frag = Corner[];
const EPS = 1e-4;

function split(F: Frag, f: (c: Corner) => number): [Frag | null, Frag | null] {
  const d = F.map(f);
  if (d.every((v) => v >= -EPS)) return [F, null];
  if (d.every((v) => v <= EPS)) return [null, F];
  const I: Frag = [], O: Frag = [];
  for (let i = 0; i < F.length; i++) {
    const j = (i + 1) % F.length, a = F[i], b = F[j], s = d[i], t = d[j];
    if (s >= 0) I.push(a); if (s <= 0) O.push(a);
    if ((s > 0 && t < 0) || (s < 0 && t > 0)) { const k = s / (s - t), c = a.map((v, n) => v + (b[n] - v) * k) as Corner; I.push(c); O.push(c); }
  }
  return [I.length > 2 ? I : null, O.length > 2 ? O : null];
}
const bounds = (F: Frag) => { const r = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, lo: Infinity, hi: -Infinity }; for (const c of F) { r.x0 = Math.min(r.x0, c[0]); r.x1 = Math.max(r.x1, c[0]); r.z0 = Math.min(r.z0, c[2]); r.z1 = Math.max(r.z1, c[2]); r.lo = Math.min(r.lo, c[1]); r.hi = Math.max(r.hi, c[1]); } return r; };
const size = (F: Frag) => { let s = 0; for (let i = 1; i + 1 < F.length; i++) { const a = F[0], b = F[i], c = F[i + 1]; s += Math.abs((b[3] - a[3]) * (c[4] - a[4]) - (b[4] - a[4]) * (c[3] - a[3])); } return s; };

function cut(F: Frag, q: Prism, out: Frag[]): Frag | null {
  const B = bounds(F);
  if (B.x1 < q.box.x0 || B.x0 > q.box.x1 || B.z1 < q.box.z0 || B.z0 > q.box.z1 || B.hi < q.lo || B.lo > q.hi) { out.push(F); return null; }
  const planes: ((c: Corner) => number)[] = q.ring.map((a, i) => {
    const b = q.ring[(i + 1) % q.ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (a[1] - b[1]) / l, nz = (b[0] - a[0]) / l;
    return (c) => (c[0] - a[0]) * nx + (c[2] - a[1]) * nz;
  });
  if (B.hi > q.hi) planes.push((c) => q.hi - c[1]);
  if (B.lo < q.lo) planes.push((c) => c[1] - q.lo);
  const mark = out.length;
  let rest: Frag | null = F;
  for (const f of planes) {
    let gone: Frag | null;
    [rest, gone] = split(rest!, f);
    if (!rest) { out.length = mark; out.push(F); return null; }
    if (gone) out.push(gone);
  }
  return rest;
}
function less(frags: Frag[], list: Prism[]) {
  for (const q of list) {
    if (!frags.length) break;
    const next: Frag[] = [];
    for (const F of frags) cut(F, q, next);
    frags = next;
  }
  return frags;
}

export function carve(C: Carve, P: ArrayLike<number>, a: number, b: number, c: number): Frag[] | null {
  const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2], B = C.all;
  const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx);
  if (x1 <= B.x0 || x0 >= B.x1) return null;
  const z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
  if (z1 <= B.z0 || z0 >= B.z1) return null;
  const ay = P[a * 3 + 1], by = P[b * 3 + 1], cy = P[c * 3 + 1], lo = Math.min(ay, by, cy), hi = Math.max(ay, by, cy);
  if (hi < C.lo || lo > C.hi) return null;
  const hit = (q: Prism) => q.box.x1 > x0 - EPS && q.box.x0 < x1 + EPS && q.box.z1 > z0 - EPS && q.box.z0 < z1 + EPS;
  const near = C.prisms.filter((q) => q.hi >= lo && q.lo <= hi && hit(q));
  if (!near.length) return null;
  let rest: Frag[] = [[[ax, ay, az, 0, 0], [bx, by, bz, 1, 0], [cx, cy, cz, 0, 1]]];
  const done: Frag[] = [];
  for (const z of C.zones) {
    if (!rest.length || !hit(z.zone)) continue;
    const next: Frag[] = [], within: Frag[] = [];
    for (const F of rest) { const i = cut(F, z.zone, next); if (i) within.push(i); }
    rest = next;
    done.push(...less(within, z.prisms.filter((q) => q.hi >= lo && q.lo <= hi && hit(q))));
  }
  done.push(...less(rest, near));
  if (done.length === 1 && done[0].length === 3 && Math.abs(size(done[0]) - 1) < 1e-9) return null;
  const kept = done.filter((F) => size(F) > 1e-7);
  return kept.reduce((s, F) => s + size(F), 0) > 1 - 1e-6 ? null : kept;
}
