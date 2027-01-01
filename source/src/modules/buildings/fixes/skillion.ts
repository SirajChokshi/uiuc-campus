import type { Polygon, XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { outside, union } from '../carve.ts';
import type { MeshBuf, P3 } from '../mesh.ts';
import type { Detail, Mass, Model } from '../model.ts';
import { edgesOf, isConvex, triangulate, type Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';

type Span = [number, number];
type Eave = RoofPlan['eaves'][number];
type Height = (x: number, z: number) => number;
type Box = [number, number, number, number];

interface Band { i0: number; i1: number; o0: number; o1: number }
interface Strip { q: XZ[]; box: Box }

const EPS = 1e-4;
const boxOf = (q: XZ[]): Box => [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))];
const strip = (q: XZ[]): Strip => ({ q, box: boxOf(q) });
const meetBox = (a: Box, b: Box) => a[0] < b[2] - EPS && a[2] > b[0] + EPS && a[1] < b[3] - EPS && a[3] > b[1] + EPS;

function bandOf(p: XZ[], a: number, b: number): Band {
  const k = (b - a) * 1e-6;
  const span = (s: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.length; i++) {
      const u = p[i], v = p[(i + 1) % p.length], w = v[0] - u[0];
      if (Math.abs(w) < 1e-12 || (u[0] - s) * (v[0] - s) > 0) continue;
      const o = u[1] + ((v[1] - u[1]) * (s - u[0])) / w;
      lo = Math.min(lo, o); hi = Math.max(hi, o);
    }
    return [lo, hi];
  };
  const l = span(a + k), r = span(b - k);
  const fix = (u: number, v: number): [number, number] => { const g = ((v - u) * k) / (b - a - 2 * k); return [u - g, v + g]; };
  const [i0, i1] = fix(l[0], r[0]), [o0, o1] = fix(l[1], r[1]);
  return { i0, i1, o0, o1 };
}

function remains(room: XZ[], taken: Strip[]): [number, number, Band][] {
  const [x0, , x1] = boxOf(room), polys = [room, ...taken.map((t) => t.q)], cuts = [x0, x1];
  for (const p of polys) for (const [s] of p) if (s > x0 && s < x1) cuts.push(s);
  const segs = polys.flatMap((p, k) => p.map((a, i) => [a, p[(i + 1) % p.length], k] as const));
  segs.forEach(([a, b, k], i) => {
    for (let j = i + 1; j < segs.length; j++) {
      const [c, e, l] = segs[j];
      if (k === l) continue;
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = e[0] - c[0], vy = e[1] - c[1], den = ux * vy - uy * vx;
      if (Math.abs(den) < 1e-12) continue;
      const wx = c[0] - a[0], wy = c[1] - a[1], t = (wx * vy - wy * vx) / den, w = (wx * uy - wy * ux) / den, s = a[0] + ux * t;
      if (t > 0 && t < 1 && w > 0 && w < 1 && s > x0 && s < x1) cuts.push(s);
    }
  });
  cuts.sort((a, b) => a - b);
  const out: [number, number, Band][] = [];
  let a = x0;
  for (const b of cuts.slice(1)) {
    if (b - a < EPS) continue;
    let free = [bandOf(room, a, b)];
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    for (const t of taken) if (t.box[0] <= a + EPS && t.box[2] >= b - EPS) {
      const c = bandOf(t.q, a, b);
      free = free.flatMap((f) => {
        const left: Band[] = [];
        if (c.i0 + c.i1 - f.i0 - f.i1 > 2 * EPS) left.push({ ...f, o0: clamp(c.i0, f.i0, f.o0), o1: clamp(c.i1, f.i1, f.o1) });
        if (f.o0 + f.o1 - c.o0 - c.o1 > 2 * EPS) left.push({ ...f, i0: clamp(c.o0, f.i0, f.o0), i1: clamp(c.o1, f.i1, f.o1) });
        return left;
      });
    }
    for (const f of free) {
      const runs = (u0: number, u1: number, len: number, v0: number, v1: number) => Math.abs(u1 - v0) < 1e-3 && Math.abs((u1 - u0) / len - (v1 - v0) / (b - a)) < 2e-3;
      const prev = out.find(([s, e, g]) => e === a && runs(g.i0, g.i1, e - s, f.i0, f.i1) && runs(g.o0, g.o1, e - s, f.o0, f.o1));
      if (prev) { prev[1] = b; prev[2] = { ...prev[2], i1: f.i1, o1: f.o1 }; } else out.push([a, b, f]);
    }
    a = b;
  }
  return out.filter(([s, e, f]) => (e - s) * (f.o0 - f.i0 + f.o1 - f.i1) > 4 * EPS);
}

export function monoEaves(poly: Polygon, depth: number, down: XZ, at: Height, free?: (ring: number, i: number, e: Edge) => Span[]): Eave[] {
  const out: Eave[] = [], d = depth;
  if (!(d > 0.01)) return out;
  const P = ([x, z]: XZ): P3 => [x, at(x, z), z];
  let body: Strip[] | undefined;
  const laid: Strip[] = [];
  poly.forEach((r, ri) => {
    const es = edgesOf(r), n = es.length, concave = es.some((e, i) => !isConvex(e, es[(i + 1) % n]) && Math.abs(e.tx * es[(i + 1) % n].tz - e.tz * es[(i + 1) % n].tx) > 1e-6);
    const spans = es.map((e, i) => (free ? free(ri, i, e) : ([[0, e.len]] as Span[])));
    const joined = (i: number) => spans[i][spans[i].length - 1]?.[1] === es[i].len && spans[(i + 1) % n][0]?.[0] === 0;
    const mitre = (i: number) => {
      const a = es[i], b = es[(i + 1) % n], c = Math.min(3, Math.abs(a.tx * b.tz - a.tz * b.tx) / Math.max(1e-6, 1 + a.nx * b.nx + a.nz * b.nz));
      return (isConvex(a, b) ? 1 : -1) * c * d;
    };
    const fits = (a: number, b: number) => {
      const k = -mitre(a), u = spans[a][spans[a].length - 1], v = spans[b][0];
      return k < (u[1] - u[0]) * 0.45 && k < (v[1] - v[0]) * 0.45;
    };
    es.forEach((e, i) => {
      const prev = (i + n - 1) % n, rake = e.nx * down[0] + e.nz * down[1] < 0.8;
      const W = ([s, o]: XZ): XZ => [e.a[0] + e.tx * s + e.nx * o, e.a[1] + e.tz * s + e.nz * o];
      const L = (p: XZ): XZ => { const x = p[0] - e.a[0], z = p[1] - e.a[1]; return [x * e.tx + z * e.tz, x * e.nx + z * e.nz]; };
      for (const [s0, s1] of spans[i]) {
        let m0 = s0 === 0 && joined(prev) ? mitre(prev) : 0, m1 = s1 === e.len && joined(i) ? mitre(i) : 0;
        if (m0 < 0 && !fits(prev, i)) m0 = 0;
        if (m1 < 0 && !fits(i, (i + 1) % n)) m1 = 0;
        const room: XZ[] = [[s0, 0], [s1, 0], [s1 + m1, d], [s0 - m0, d]], whole = strip(room.map(W)), near = boxOf(room);
        const others = concave || poly.length > 1 ? [...(body ??= triangulate(poly).map(strip)), ...laid] : [];
        const taken = others.filter((t) => meetBox(t.box, whole.box)).map((t) => strip(t.q.map(L))).filter((t) => meetBox(t.box, near));
        const parts = taken.length ? remains(room, taken) : [];
        if (!taken.length || Math.abs(parts.reduce((t, [a, b, f]) => t + ((b - a) * (f.o0 - f.i0 + f.o1 - f.i1)) / 2, 0) - (s1 - s0 + (m0 + m1) / 2) * d) < 1e-3) {
          laid.push(whole); out.push({ q: whole.q.map(P), rake });
          continue;
        }
        for (const [a, b, f] of parts) {
          const q = [W([a, f.i0]), W([b, f.i1]), W([b, f.o1]), W([a, f.o0])];
          laid.push(strip(q));
          out.push(f.o0 > d - EPS && f.o1 > d - EPS ? { q: q.map(P), rake } : { q: q.map(P), rake, inner: true });
        }
      }
    });
  });
  return out;
}

export interface Beside { poly: Polygon; box: { minX: number; maxX: number; minZ: number; maxZ: number }; foot: number; at: Height }

const inside = (b: Beside, x: number, z: number) => x > b.box.minX && x < b.box.maxX && z > b.box.minZ && z < b.box.maxZ && inPolygon(b.poly, x, z);
const ROOM = 0.4;

function besideOthers(depth: number, at: Height, others: Beside[], cut: (ring: number, i: number) => Span[]) {
  return (ring: number, i: number, e: Edge): Span[] => {
    const X = (s: number, o: number) => e.a[0] + e.tx * s + e.nx * o, Z = (s: number, o: number) => e.a[1] + e.tz * s + e.nz * o;
    const x0 = Math.min(e.a[0], e.b[0]) - depth - 0.5, x1 = Math.max(e.a[0], e.b[0]) + depth + 0.5, z0 = Math.min(e.a[1], e.b[1]) - depth - 0.5, z1 = Math.max(e.a[1], e.b[1]) + depth + 0.5;
    const near = others.filter((b) => b.box.maxX > x0 && b.box.minX < x1 && b.box.maxZ > z0 && b.box.minZ < z1);
    const cuts = cut(ring, i);
    if (!near.length && !cuts.length) return [[0, e.len]];
    const reach = [Math.min(0.4, depth * 0.5), depth * 0.7, Math.max(0.4, depth)];
    const steps = Math.max(3, Math.ceil(e.len / 0.5)), w = e.len / steps, S = (k: number) => (k + 0.5) * w;
    let bare = cuts;
    for (const b of near) {
      const over = (s: number) => reach.find((o) => inside(b, X(s, o), Z(s, o)));
      const hits = (s: number) => reach.some((o) => {
        const x = X(s, o), z = Z(s, o), y = Math.min(at(X(s, 0), Z(s, 0)), at(x, z));
        return b.foot < y + ROOM && inside(b, x, z) && b.at(x, z) > y - ROOM;
      });
      const state = Array.from({ length: steps }, (_, k) => (hits(S(k)) ? 2 : over(S(k)) !== undefined ? 1 : 0));
      for (let k = 0; k < steps; k++) {
        if (!state[k]) continue;
        let l = k, n = 0;
        while (l < steps && state[l]) if (state[l++] === 2) n++;
        if (n > (l - k) * 0.4) {
          const into = over(S(k))!, out = over(S(l - 1))!;
          bare = [...bare, [k ? meet(S(k), S(k - 1), (s) => inside(b, X(s, into), Z(s, into))) : 0, l < steps ? meet(S(l - 1), S(l), (s) => inside(b, X(s, out), Z(s, out))) : e.len]];
        }
        k = l;
      }
    }
    return outside(0, e.len, union(bare, 1)).map(([a, b]): Span => [a < 0.5 ? 0 : a, b > e.len - 0.5 ? e.len : b]).filter(([a, b]) => b - a > 0.6 || (a === 0 && b === e.len));
  };
}

function meet(a: number, b: number, yes: (s: number) => boolean) {
  for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (yes(m)) a = m; else b = m; }
  return (a + b) / 2;
}

export function planeOf(faces: P3[][]): { at: Height; down: XZ } | undefined {
  let best = 0, got: { at: Height; down: XZ } | undefined;
  for (const [a, b, c] of faces) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], k = ux * vz - uz * vx;
    if (Math.abs(k) <= best) continue;
    best = Math.abs(k);
    const gx = (uy * vz - uz * vy) / k, gz = (ux * vy - uy * vx) / k, g = Math.hypot(gx, gz) || 1;
    got = { at: (x, z) => a[1] + gx * (x - a[0]) + gz * (z - a[2]), down: [-gx / g, -gz / g] };
  }
  return got;
}

export function fitMonoEaves(m: Model, detail: Detail[], others: Model[], plan: (q: Mass) => RoofPlan) {
  m.masses.forEach((q, qi) => {
    const { roof: R, style, walls } = detail[qi], depth = style.overhang;
    if (R.shape !== 'skillion' || !R.eaves.length) return;
    const plane = planeOf(R.faces);
    if (!plane) return;
    const close = (o: Mass) => o.box.maxX > q.box.minX - depth - 1 && o.box.minX < q.box.maxX + depth + 1 && o.box.maxZ > q.box.minZ - depth - 1 && o.box.minZ < q.box.maxZ + depth + 1;
    const beside: Beside[] = [];
    const add = (o: Mass, roof: () => RoofPlan, rise: number) => beside.push({ poly: o.poly, box: o.box, foot: o.y0, at: (x, z) => Math.max(o.y1 + rise, roof().heightAt(x, z)) });
    m.masses.forEach((o, j) => { if (j !== qi && close(o)) add(o, () => detail[j].roof, detail[j].roof.shape === 'flat' ? detail[j].style.parapet : 0); });
    for (const n of others) for (const o of n.masses) if (close(o)) {
      let r: RoofPlan | undefined;
      add(o, () => (r ??= plan(o)), 0);
    }
    const cut = (ri: number, i: number): Span[] => {
      const f = walls.find((w) => w.ring === ri && w.i === i)?.fit;
      return f ? [...f.crossings, ...f.crests.filter((g) => g.back > 0).map((g): Span => [g.s0, g.s1]), ...f.dormers.filter((g) => g.kind === 'wall').map((g): Span => [g.s0, g.s1])] : [];
    };
    R.eaves = monoEaves(q.poly, depth, plane.down, plane.at, besideOthers(depth, plane.at, beside, cut));
  });
}

export function rimEnds(eaves: Eave[]) {
  const key = (p: P3) => `${Math.round(p[0] * 20)},${Math.round(p[2] * 20)}`, seen = new Map<string, number>();
  for (const { q } of eaves) for (const p of [q[2], q[3]]) seen.set(key(p), (seen.get(key(p)) ?? 0) + 1);
  const covered = (x: number, z: number) => eaves.some(({ q }) => {
    let pos = false, neg = false;
    for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]); if (c > 1e-6) pos = true; else if (c < -1e-6) neg = true; }
    return !(pos && neg);
  });
  return (I: P3, O: P3, F: P3) => {
    if (seen.get(key(O)) !== 1) return false;
    const dx = O[0] - I[0], dz = O[2] - I[2], l = Math.hypot(dx, dz) || 1, g = ((I[0] - F[0]) * -dz + (I[2] - F[2]) * dx < 0 ? -0.03 : 0.03) / l;
    return !covered((I[0] + O[0]) / 2 - dz * g, (I[2] + O[2]) / 2 + dx * g);
  };
}

export function eaveEnds(m: MeshBuf, eaves: Eave[], th: number) {
  const open = rimEnds(eaves);
  for (const { q: [A, B, C, D] } of eaves) for (const [I, O, F] of [[A, D, B], [B, C, A]]) if (open(I, O, F)) {
    m.faceTo([I, O, [O[0], O[1] - th, O[2]], [I[0], I[1] - th, I[2]]], I[0] - F[0], 0, I[2] - F[2]);
  }
}
