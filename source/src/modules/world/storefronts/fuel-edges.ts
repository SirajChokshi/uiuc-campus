
import type { Bounds, XZ } from '../../../core/data.ts';
import { triangulate, type Zone } from '../areas.ts';
import { APRON_LIFT, apronsOf, isApron } from '../fuel/ground.ts';
import type { Station } from '../fuel/plan.ts';
import { other, outDir, type Edge, type GNode, type Graph } from '../graph.ts';
import type { Patch } from '../grounds.ts';
import { hwAt, sideW, type Junction, type Layout, type Side as Verge, type Street } from '../layout.ts';
import type { GroundHit, Model } from '../model.ts';
import { at as openingAt, type CurbPlan } from '../realism/curbs-plan.ts';
import { L } from '../surfaces.ts';
import { Line, PolyIndex, area, bbox, cellKey, clamp, cleanRing, dist, edgeDist, inPoly, inRing, lerp, segDist, segX } from '../util.ts';

export const OPEN_FRONTS: Record<string, [XZ, XZ][]> = {
  'circle-k-4': [[[1140, -988], [1212, -989]]],
};

const MOUTH = 14;
const SLIVER = 1.4;
const FRONT = 9;
const BACK = 12;
const TUCK = 0.04;
const behind = (q: Verge) => (q.walk || q.verge ? sideW(q) : TUCK);

const isPublic = (e: Edge) => e.cls === 'drive' && e.rank > 1;
const isDrive = (e: Edge) => e.kind === 'service' && !e.hidden && !e.bridge && e.layer === 0;
const near = (a: Bounds, b: Bounds, pad: number) => a.minX <= b.maxX + pad && a.maxX >= b.minX - pad && a.minZ <= b.maxZ + pad && a.maxZ >= b.minZ - pad;

function edgesNear(g: Graph, b: Bounds, pad: number, f: (e: Edge) => boolean): Edge[] {
  const out = new Set<Edge>();
  for (const { e } of g.segs.box(b.minX - pad, b.minZ - pad, b.maxX + pad, b.maxZ + pad)) if (f(e)) out.add(e);
  return [...out].sort((p, q) => p.i - q.i);
}

function entry(e: Edge, n: GNode, ring: XZ[], most: number) {
  const len = e.line.len, at = (d: number) => inRing(ring, ...e.line.pt(e.a === n ? d : len - d));
  for (let d = 0; d < Math.min(len, most); d += 0.5) if (at(d)) return d;
  return len <= most && at(len) ? len : -1;
}

function share(e: Edge, ring: XZ[]) {
  const n = Math.max(2, Math.ceil(e.line.len / 2));
  let on = 0;
  for (let i = 0; i < n; i++) if (inRing(ring, ...e.line.pt(((i + 0.5) / n) * e.line.len))) on++;
  return on / n;
}

interface Mouth { n: GNode; chain: Edge[]; reach: number }

function mouthsOf(g: Graph, ring: XZ[]): Mouth[] {
  const out: Mouth[] = [];
  for (const e of edgesNear(g, bbox(ring), MOUTH + 20, isDrive)) for (const n of [e.a, e.b]) {
    const hw = Math.max(0, ...n.edges.filter(isPublic).map((q) => q.hw));
    if (!hw || e.a === e.b) continue;
    let best: Mouth | undefined;
    const walk = (from: GNode, q: Edge, chain: Edge[], gone: number) => {
      const room = MOUTH + hw - gone;
      if (room < 0 || chain.length > 5 || chain.includes(q) || !isDrive(q)) return;
      const d = entry(q, from, ring, room), next = [...chain, q];
      if (d >= 0) { if (!best || gone + d < best.reach) best = { n, chain: next, reach: gone + d }; return; }
      const to = other(q, from);
      if (q.line.len < room && !to.edges.some(isPublic)) for (const r of to.edges) if (r !== q) walk(to, r, next, gone + q.line.len);
    };
    walk(n, e, [], 0);
    if (best && !best.chain.some((q) => q.tags.service === 'alley' && share(q, ring) <= 0.5)) out.push(best);
  }
  return out;
}

const owned = new WeakMap<Graph, Map<string, Set<Edge>>>();

export function openDrives(g: Graph, list: Station[]) {
  const all = new Map<string, Set<Edge>>();
  owned.set(g, all);
  for (const s of list) {
    const ring = cleanRing(s.apron);
    if (ring.length < 3) continue;
    const take = new Set<Edge>();
    for (const e of edgesNear(g, bbox(ring), 0, isDrive)) if (share(e, ring) > 0.5) take.add(e);
    for (const m of mouthsOf(g, ring)) for (const e of m.chain) if (e.line.len - m.reach < 30) take.add(e);
    for (const e of take) {
      e.tags = { ...e.tags, service: 'parking_aisle' };
      e.road = { ...e.road, surface: s.surface, tags: e.tags };
    }
    all.set(s.id, take);
  }
}


interface Guide { a: XZ; b: XZ; dx: number; dz: number; l: number; r: number; street: boolean; box: Bounds }

function guidesOf(lay: Layout, b: Bounds): Guide[] {
  const out: Guide[] = [];
  const add = (a: XZ, dx: number, dz: number, x0: number, x1: number, l: number, r: number, street: boolean) => {
    const p: XZ = [a[0] + dx * (x0 - 0.5), a[1] + dz * (x0 - 0.5)], q: XZ = [a[0] + dx * (x1 + 0.5), a[1] + dz * (x1 + 0.5)];
    out.push({ a: p, b: q, dx, dz, l, r, street, box: bbox([p, q]) });
  };
  for (const e of edgesNear(lay.g, b, 32, (q) => !q.hidden && !q.bridge && q.cls !== 'rail')) {
    const st = lay.streets[e.i], street = isPublic(e);
    if (st.prof || (!street && (e.cls !== 'walk' || e.kind === 'steps' || st.s.layer === L.dirt || !st.vis?.length))) continue;
    const { p, s } = e.line;
    for (let k = 0; k < p.length - 1; k++) {
      const len = s[k + 1] - s[k];
      if (len < 0.05 || !near(bbox([p[k], p[k + 1]]), b, 32)) continue;
      const dx = (p[k + 1][0] - p[k][0]) / len, dz = (p[k + 1][1] - p[k][1]) / len;
      if (!street) { add(p[k], dx, dz, 0, len, e.hw, e.hw, false); continue; }
      const n = Math.abs(hwAt(st, s[k]) - hwAt(st, s[k + 1])) > 0.05 ? Math.ceil(len / 4) : 1;
      for (let i = 0; i < n; i++) {
        const w = hwAt(st, s[k] + (len * (i + 0.5)) / n);
        add(p[k], dx, dz, (len * i) / n, (len * (i + 1)) / n, w + behind(st.side[0]), w + behind(st.side[1]), true);
      }
    }
  }
  return out;
}

interface Met { near: number; mid: number; far: number; street: boolean }

function cast(guides: Guide[], p: XZ, nx: number, nz: number, lo: number, hi: number): Met[] {
  const A: XZ = [p[0] + nx * lo, p[1] + nz * lo], B: XZ = [p[0] + nx * hi, p[1] + nz * hi], box = bbox([A, B]), out: Met[] = [];
  for (const g of guides) {
    const c = nz * g.dx - nx * g.dz;
    if (Math.abs(c) < 0.85 || !near(g.box, box, 0)) continue;
    const h = segX(A, B, g.a, g.b);
    if (!h) continue;
    const mid = lerp(lo, hi, h[0]), k = 1 / Math.abs(c);
    out.push({ near: mid - (c > 0 ? g.l : g.r) * k, mid, far: mid + (c > 0 ? g.r : g.l) * k, street: g.street });
  }
  return out.sort((u, v) => u.near - v.near);
}

function thin(p: XZ[], tol = 0.08): XZ[] {
  let k = 0, worst = tol;
  for (let i = 1; i < p.length - 1; i++) { const d = segDist(...p[i], p[0], p[p.length - 1]); if (d > worst) { worst = d; k = i; } }
  return k ? [...thin(p.slice(0, k + 1), tol).slice(0, -1), ...thin(p.slice(k), tol)] : [p[0], p[p.length - 1]];
}

function meet(a: XZ, b: XZ, c: XZ, d: XZ): XZ | undefined {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
  if (Math.abs(den) < 0.3 * Math.hypot(rx, rz) * Math.hypot(sx, sz)) return undefined;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  return [a[0] + rx * t, a[1] + rz * t];
}

function simple(r: XZ[]) {
  const n = r.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const h = segX(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n]);
    if (h && h[0] > 1e-6 && h[0] < 1 - 1e-6) return false;
  }
  return true;
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

function sidesOf(ring: XZ[]): XZ[][] {
  const n = ring.length, dir = (i: number): XZ => { const a = ring[i % n], b = ring[(i + 1) % n], l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const dot = (i: number, j: number) => { const a = dir(i), b = dir(j); return a[0] * b[0] + a[1] * b[1]; };
  let start = 0;
  for (let i = 1; i < n; i++) if (dot(i + n - 1, i) < dot(start + n - 1, start)) start = i;
  const out: XZ[][] = [];
  let first = start;
  for (let i = start; i < start + n; i++) {
    if (i === start || dot(first, i) < 0.97) { out.push([ring[i % n]]); first = i; }
    out[out.length - 1].push(ring[(i + 1) % n]);
  }
  return out;
}

interface Side { pts: XZ[]; moved: boolean }

function fitRing(ring: XZ[], guides: Guide[], s: Station, built: (x: number, z: number) => boolean): XZ[] {
  const fronts = OPEN_FRONTS[s.id] ?? [];
  const keep: XZ[] = [...s.roof, ...s.stalls.flatMap((r) => [r.from, r.to])].filter((q) => inRing(ring, ...q));
  const sides = sidesOf(ring).map((pts): Side => {
    const a = pts[0], b = pts[pts.length - 1], len = dist(a, b), stay = { pts: [...pts], moved: false };
    if (len < 3) return stay;
    const line = new Line(pts), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len, nx = tz, nz = -tx;
    const m = Math.max(2, Math.ceil(len / 2));
    const ts = Array.from({ length: m + 1 }, (_, k) => clamp((line.len * k) / m, 0.4, line.len - 0.4));
    const base = ts.map((t) => line.pt(t)), P = (k: number, o: number): XZ => [base[k][0] + nx * o, base[k][1] + nz * o];
    const rows = base.map((p) => {
      const met = cast(guides, p, nx, nz, -BACK, FRONT + 22);
      const street = met.find((q) => q.street && q.far > 0);
      const curb = street ? street.near + TUCK : NaN;
      const walk = met.find((q) => !q.street && q.far > -SLIVER && q.near < 4 && !(q.mid > curb));
      return { curb, walk };
    });
    const most = (f: (r: (typeof rows)[0]) => boolean) => rows.filter(f).length >= rows.length * 0.6;
    const curbs = rows.map((r) => r.curb).filter((c) => !Number.isNaN(c)), walks = rows.flatMap((r) => (r.walk ? [r.walk] : []));
    const hasCurb = most((r) => !Number.isNaN(r.curb)), hasWalk = most((r) => !!r.walk);
    const front = hasCurb && median(curbs) < FRONT && fronts.some(([u, v]) => {
      const l = dist(u, v) || 1, k = m >> 1;
      return Math.abs(((v[0] - u[0]) * tx + (v[1] - u[1]) * tz) / l) > 0.85 && [0, k, m].filter((i) => segDist(...P(i, rows[i].curb || median(curbs)), u, v) < 4).length >= 2;
    });
    let offs: number[] | undefined, soft = false;
    if (front) offs = rows.map((r) => r.curb);
    else if (hasWalk) {
      const gap = median(walks.map((w) => w.near)), far = median(walks.map((w) => w.far));
      if (far < 0.3 && hasCurb && median(curbs) - far < SLIVER) offs = rows.map((r) => r.curb);
      else if (gap < SLIVER && far > 0 && gap > -BACK + 1) { offs = rows.map((r) => (r.walk ? r.walk.near + TUCK : NaN)); soft = true; }
    } else if (hasCurb && median(curbs) < SLIVER) offs = rows.map((r) => r.curb);
    if (!offs) {
      if (!rows.some((r) => r.curb < 0)) return stay;
      offs = rows.map((r) => (r.curb < 0 ? r.curb : 0));
    }
    const o = offs.map((v, k) => {
      if (!Number.isNaN(v)) return v;
      for (let d = 1; d <= m; d++) for (const j of [k - d, k + d]) if (j >= 0 && j <= m && !Number.isNaN(offs![j])) return offs![j];
      return 0;
    });
    for (let k = 0; k <= m; k++) {
      if (o[k] > 0.3 && built(...P(k, o[k] / 2))) return stay;
      if (soft && o[k] < 0) {
        if (!inRing(ring, ...P(k, o[k] - 0.5))) return stay;
        const [x, z] = base[k];
        if (keep.some((q) => Math.abs((q[0] - x) * tx + (q[1] - z) * tz) < len / m && (q[0] - x) * nx + (q[1] - z) * nz > o[k])) return stay;
      }
    }
    if (len < 6 && median(o) > -0.3) return stay;
    const moved = o.map((v, k) => P(k, v));
    moved[0] = [a[0] + nx * o[0], a[1] + nz * o[0]]; moved[m] = [b[0] + nx * o[m], b[1] + nz * o[m]];
    return { pts: thin(moved), moved: true };
  });
  if (!sides.some((q) => q.moved)) return ring;
  sides.forEach((A, i) => {
    const B = sides[(i + 1) % sides.length];
    if (!A.moved && !B.moved) return;
    const a0 = A.pts[A.pts.length - 2], a1 = A.pts[A.pts.length - 1], b0 = B.pts[0], b1 = B.pts[1], x = meet(a0, a1, b0, b1);
    if (!x || dist(x, a1) > BACK || dist(x, b0) > BACK) return;
    const ahead = (p: XZ, q: XZ, u: XZ, v: XZ) => (q[0] - p[0]) * (v[0] - u[0]) + (q[1] - p[1]) * (v[1] - u[1]) > 0;
    if (!ahead(a0, x, a0, a1) || !ahead(x, b1, b0, b1)) return;
    A.pts[A.pts.length - 1] = x; B.pts[0] = x;
  });
  const out = cleanRing(sides.flatMap((q) => q.pts));
  return out.length >= 3 && area(out) > area(ring) * 0.6 && simple(out) ? out : ring;
}

function offStreets(lay: Layout, ring: XZ[]): XZ[] {
  let changed = false;
  const out = ring.map((p): XZ => {
    for (const h of lay.g.near(p[0], p[1], 24, (e) => isPublic(e) && !e.hidden && !e.bridge)) {
      const st = lay.streets[h.e.i], si = h.off > 0 ? 1 : 0, room = hwAt(st, h.s) + behind(st.side[si]) - TUCK;
      if (st.prof || h.d >= room - 0.05 || Math.abs(h.d - Math.abs(h.off)) > 0.05) continue;
      changed = true;
      return h.e.line.pt(h.s, (si ? 1 : -1) * room);
    }
    return p;
  });
  const r = cleanRing(out);
  return changed && r.length >= 3 && simple(r) ? r : ring;
}

function union(ring: XZ[], add: XZ[]): XZ[] | undefined {
  const hits: { a: number; b: number; p: XZ }[] = [], next = (r: XZ[], i: number) => r[(i + 1) % r.length];
  ring.forEach((u, i) => add.forEach((v, j) => {
    const w = next(ring, i), x = segX(u, w, v, next(add, j));
    if (!x) return;
    const p: XZ = [lerp(u[0], w[0], x[0]), lerp(u[1], w[1], x[0])];
    if (!hits.some((h) => dist(h.p, p) < 1e-4)) hits.push({ a: i + x[0], b: j + x[1], p });
  }));
  if (hits.length !== 2) return undefined;
  const walk = (r: XZ[], from: number, to: number, p: XZ, q: XZ) => {
    const out = [p], end = to < from ? to + r.length : to;
    for (let k = Math.floor(from) + 1; k <= end; k++) out.push(r[k % r.length]);
    out.push(q);
    return out;
  };
  const mid = (s: XZ[]): XZ => { let k = 0; for (let i = 1; i < s.length - 1; i++) if (dist(s[i], s[i + 1]) > dist(s[k], s[k + 1])) k = i; return [(s[k][0] + s[k + 1][0]) / 2, (s[k][1] + s[k + 1][1]) / 2]; };
  let [h0, h1] = hits;
  let kept = walk(ring, h0.a, h1.a, h0.p, h1.p);
  if (inRing(add, ...mid(kept))) { [h0, h1] = [h1, h0]; kept = walk(ring, h0.a, h1.a, h0.p, h1.p); }
  let bulge = walk(add, h1.b, h0.b, h1.p, h0.p);
  if (inRing(ring, ...mid(bulge))) bulge = walk(add, h0.b, h1.b, h0.p, h1.p).reverse();
  const out = cleanRing([...kept, ...bulge.slice(1, -1)]);
  return out.length >= 3 && area(out) > area(ring) && simple(out) ? out : undefined;
}

function mouthRing(lay: Layout, m: Mouth, ring: XZ[]): { whole?: XZ[]; add?: XZ[][] } | undefined {
  const e = m.chain[0], st = lay.streets[e.i];
  if (!st.end[e.a === m.n ? 0 : 1].spur) return undefined;
  const [ox, oz] = outDir(e, m.n, 8), along = (q: Edge) => { const [a, b] = outDir(q, m.n, 8); return a * ox + b * oz; };
  const hosts = m.n.edges.filter(isPublic);
  const he = hosts.reduce((p, q) => (along(q) > along(p) ? q : p)), host = lay.streets[he.i];
  const hs = he.a === m.n ? 0 : he.line.len, [, , tx, tz] = he.line.at(hs), d = oz * tx - ox * tz > 0 ? 1 : -1;
  const nx = -tz * d, nz = tx * d, hw = Math.max(...hosts.map((q) => hwAt(lay.streets[q.i], q.a === m.n ? 0 : q.line.len))), vn = Math.max(0.5, ox * nx + oz * nz), skew = clamp((ox * tx + oz * tz) / vn, -1.2, 1.2);
  const cx = m.n.x + nx * hw + tx * skew * hw, cz = m.n.z + nz * hw + tz * skew * hw;
  const at = (u: number, v: number): XZ => [cx + tx * (u + skew * v) + nx * v, cz + tz * (u + skew * v) + nz * v];
  const on = (u: number, v: number) => inRing(ring, ...at(u, v));
  const gap = (u: number) => { for (let v = 0; v <= MOUTH + 4; v += 0.2) if (on(u, v)) return v; return Infinity; };
  const g = gap(0);
  if (!(g < MOUTH)) return undefined;
  const half = Math.min(7, e.hw / vn + 0.02);
  const neck = (sg: number) => {
    if (g > 7 || Math.abs(gap(sg * (half - 0.5)) - g) > 0.5) return sg * half;
    for (let u = half; u < half + 4; u += 0.2) {
      const v = gap(sg * u);
      if (Math.abs(v - g) <= 0.5) continue;
      if (u > half && gap(sg * (u + 2.5)) > g + 1.5) return sg * (u - 0.3);
      break;
    }
    return sg * half;
  };
  const pts: XZ[] = [[m.n.x, m.n.z]];
  let node = m.n;
  for (const q of m.chain) { pts.push(...(q.a === node ? q.line.p : [...q.line.p].reverse()).slice(1)); node = other(q, node); }
  const line = new Line(pts), joint = line.pt(Math.min(line.len, m.reach + 1)), jv = Math.min(g + 8, (joint[0] - cx) * nx + (joint[1] - cz) * nz);
  const u0 = neck(-1), u1 = neck(1), side = (u: number) => { const v = gap(u); return v <= g + 4 ? v : Math.max(g, jv); };
  const gl = side(u0 + 0.2), gr = side(u1 - 0.2);
  if (Math.max(g, gl, gr) < 0.5) return undefined;
  const corner = (u: number, v: number): XZ | undefined => {
    if (Math.abs(u) <= half) return undefined;
    const p = at(u, v), q = ring.reduce((c, d) => (dist(d, p) < dist(c, p) ? d : c));
    return dist(q, p) < 1.2 ? q : undefined;
  };
  const c0 = corner(u0, gl), c1 = corner(u1, gr);
  const foot = (c: XZ | undefined, u: number) => (c ? at((c[0] - cx) * tx + (c[1] - cz) * tz - skew * ((c[0] - cx) * nx + (c[1] - cz) * nz), -0.1) : at(u, -0.1));
  if (c0 && c1) {
    const i = ring.indexOf(c0), j = ring.indexOf(c1), n = ring.length;
    const run = (from: number, to: number) => Array.from({ length: ((to - from + n) % n) + 1 }, (_, k) => ring[(from + k) % n]);
    const [fwd, rev] = [run(i, j), run(j, i)], len = (q: XZ[]) => q.reduce((t, c, k) => (k ? t + dist(q[k - 1], c) : 0), 0);
    const [A, B] = [foot(c0, u0), foot(c1, u1)];
    const out = cleanRing(len(fwd) < len(rev) ? [...rev, A, B] : [...fwd, B, A]);
    if (Math.min(len(fwd), len(rev)) < (u1 - u0) * 1.5 && area(out) > area(ring) && simple(out)) return { whole: out };
  }
  const shape = (a: number, b: number, d: number) => [at(a, -0.1), at(a, gl + d), at(0, Math.max(g, Math.min(gl, gr)) + d + 0.5), at(b, gr + d), at(b, -0.1)];
  return { add: [shape(u0, u1, 1), shape(u0 + 0.6, u1 - 0.6, 1.5), shape(-half, half, 1)] };
}


interface Cover { b: Bounds; ring: XZ[]; index: PolyIndex }
const covered = (list: Cover[], [x, z]: XZ) => list.some(({ b, index }) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && index.has(x, z));

function stretches(a: number, b: number, step: number, f: (s: number) => boolean) {
  const out: { s0: number; s1: number; on: boolean }[] = [], n = Math.max(1, Math.ceil((b - a) / step));
  let from = a, prev = a, on = f(a);
  for (let i = 1; i <= n; i++) {
    const s = lerp(a, b, i / n), here = f(s);
    if (here !== on) {
      let lo = prev, hi = s;
      for (let j = 0; j < 6; j++) { const q = (lo + hi) / 2; if (f(q) === on) lo = q; else hi = q; }
      const cut = (lo + hi) / 2;
      out.push({ s0: from, s1: cut, on }); from = cut; on = here;
    }
    prev = s;
  }
  out.push({ s0: from, s1: b, on });
  return out;
}

function hideWalks(lay: Layout, covers: Cover[]) {
  const done = new Set<Edge>();
  for (const { b } of covers) for (const e of edgesNear(lay.g, b, 2, (q) => q.cls === 'walk')) {
    const st = lay.streets[e.i];
    if (done.has(e) || !st.vis?.length || st.prof || e.kind === 'steps' || e.bridge) continue;
    done.add(e);
    const k = e.hw * 0.7, under = (s: number) => covered(covers, e.line.pt(s)) && covered(covers, e.line.pt(s, -k)) && covered(covers, e.line.pt(s, k));
    st.vis = st.vis.flatMap(([a, c]) => stretches(a, c, 0.75, under).filter((q) => !q.on && (q.s1 - q.s0 > 0.8 || (q.s0 === a && q.s1 === c)))
      .map((q): [number, number] => [Math.max(a, q.s0 - 0.15), Math.min(c, q.s1 + 0.15)]));
    const reachOn = (s: number, d: number, lim: number) => {
      for (let w = 0; w <= 4 && (lim - s) * d >= w; w += 0.2) if (under(s + d * w)) return s + d * Math.min(w + 0.15, (lim - s) * d);
      return s;
    };
    st.vis.forEach((v, i, all) => {
      v[0] = reachOn(v[0], -1, i ? all[i - 1][1] : 0);
      v[1] = reachOn(v[1], 1, i + 1 < all.length ? all[i + 1][0] : e.line.len);
    });
  }
}

const drawn = new WeakMap<Street, [number, number][]>();
const sunk = new WeakSet<Junction>(), replaced = new WeakSet<Street>();

export const driveSpans = (st: Street): [number, number][] => drawn.get(st) ?? [[st.end[0].trim, st.e.line.len - st.end[1].trim]];
export const sunkJunction = (j: Junction) => sunk.has(j);

function hideDrives(lay: Layout, mine: Set<Edge>, covers: Cover[]) {
  const off = (p: XZ) => Math.min(...covers.map((c) => edgeDist([c.ring], ...p)));
  const leads = new Set<GNode>();
  for (const e of mine) {
    const st = lay.streets[e.i], a = st.end[0].trim, b = e.line.len - st.end[1].trim, keep: [number, number][] = [];
    drawn.set(st, keep); replaced.add(st);
    if (b - a < 0.2) continue;
    for (const q of stretches(a, b, 1, (s) => covered(covers, e.line.pt(s)))) {
      if (q.on) continue;
      let far = 0;
      for (let s = q.s0; s <= q.s1; s += 1) far = Math.max(far, off(e.line.pt(s)));
      const ends = [q.s0 === a ? 0 : -1, q.s1 === b ? 1 : -1].filter((k) => k >= 0);
      const onward = ends.some((k) => { const n = k ? e.b : e.a; return n.edges.some((o) => o !== e && o.cls === 'drive' && !mine.has(o)); });
      if (far < e.hw + 1 && !(onward && q.s1 - q.s0 > 3)) continue;
      keep.push([q.s0 === a ? a : Math.max(a, q.s0 - e.hw), q.s1 === b ? b : Math.min(b, q.s1 + e.hw)]);
      for (const k of ends) leads.add(k ? e.b : e.a);
    }
  }
  for (const e of mine) for (const end of lay.streets[e.i].end) {
    const j = end.junction;
    if (!j || j.y !== undefined || leads.has(j.n) || sunk.has(j)) continue;
    const rest = j.arms.filter((q) => !mine.has(q.st.e));
    if (rest.length > 1 || (rest.length && (rest[0].st.side[0].curb || rest[0].st.side[1].curb))) {
      for (const { st, end: k } of j.arms) if (mine.has(st.e)) {
        const a = st.end[0].trim, b = st.e.line.len - st.end[1].trim, w = st.e.hw * 2;
        drawn.get(st)!.push(k ? [Math.max(a, b - w), b] : [a, Math.min(b, a + w)]);
      }
      leads.add(j.n);
      continue;
    }
    sunk.add(j);
    for (const { st, end: k } of rest) {
      const len = st.e.line.len, t = st.end[k].trim, [span] = (drawn.get(st) ?? [[st.end[0].trim, len - st.end[1].trim]]);
      const from = k ? len - t : t, inward = (d: number) => covered(covers, st.e.line.pt(k ? from + d : from - d));
      let d = 0;
      while (d < t && !inward(d)) d += 0.5;
      d = Math.min(t, d + st.e.hw);
      drawn.set(st, [k ? [span[0], from + d] : [from - d, span[1]]]);
    }
  }
}

export function unspill(M: Model, hit: GroundHit, x: number, z: number, g: number) {
  const st = hit.st;
  if (!st || !replaced.has(st)) return;
  const spans = drawn.get(st)!;
  if (spans.length) { const s = st.e.line.project(x, z)[0]; if (spans.some(([a, b]) => s >= a && s <= b)) return; }
  const zn = M.zones.at(x, z);
  hit.st = undefined; hit.y = g + (zn && !zn.water ? zn.lift : 0); hit.key = zn && !zn.water ? zn.s.key : 'grass';
}

export function stationOf(M: Model, z: Zone) {
  const id = z.patch!.id.slice(5).split('#')[0];
  return M.input.fuel?.find((q) => q.id === id);
}

function reshape(M: Model, z: Zone, ring: XZ[], patch: Patch) {
  const poly = [ring], b = bbox(ring), grid = M.zones.grid;
  Object.assign(z, { a: { ...z.a, id: `patch:${patch.id}`, polygon: poly }, poly, b, size: Math.abs(area(ring)), index: new PolyIndex(poly, b.minZ, b.maxZ), tri: undefined, box: undefined, patch, lift: APRON_LIFT });
  for (let i = Math.floor(b.minX / grid.size); i <= Math.floor(b.maxX / grid.size); i++) for (let j = Math.floor(b.minZ / grid.size); j <= Math.floor(b.maxZ / grid.size); j++) {
    const key = cellKey(i, j), cell = grid.cells.get(key);
    if (!cell) { grid.cells.set(key, [z]); continue; }
    if (cell.includes(z)) continue;
    const k = cell.findIndex((q) => q.pri > z.pri);
    cell.splice(k < 0 ? cell.length : k, 0, z);
  }
}

export function fitAprons(M: Model) {
  const covers: Cover[] = [];
  for (const z of M.zones.list.filter((q) => isApron(q.patch))) {
    const s = stationOf(M, z);
    if (!s) continue;
    const src = area(z.poly[0]) < 0 ? [...z.poly[0]].reverse() : z.poly[0];
    const walls = M.input.buildings.filter((q) => q.polygon?.[0]?.length >= 3 && !/canopy|^roof$/i.test(q.kind ?? '') && near(bbox(q.polygon[0]), z.b, 20));
    let ring = offStreets(M.L, fitRing(src, guidesOf(M.L, z.b), s, (x, y) => walls.some((q) => inPoly(q.polygon, x, y))));
    const mine = owned.get(M.g)?.get(s.id) ?? new Set<Edge>(), loose: XZ[][] = [];
    for (const m of mouthsOf(M.g, ring)) {
      if (!mine.has(m.chain[0])) continue;
      const q = mouthRing(M.L, m, ring);
      if (!q) continue;
      let joined = q.whole;
      const tries = q.add ?? [];
      for (const add of tries) if ((joined = union(ring, add))) break;
      if (joined) ring = joined; else if (tries.length && triangulate([tries[0]]).idx.length) loose.push(tries[0]);
    }
    if (ring !== src) {
      const i = M.patches.indexOf(z.patch!), patch = { ...z.patch!, polygon: [ring] };
      if (i >= 0) M.patches[i] = patch;
      reshape(M, z, ring, patch);
    }
    const here: Cover[] = [{ b: z.b, ring: z.poly[0], index: z.index ?? new PolyIndex(z.poly, z.b.minZ, z.b.maxZ) }];
    loose.forEach((r, i) => {
      const q: Zone = { ...z }, patch: Patch = { ...z.patch!, id: `${z.patch!.id}#${i}`, polygon: [r] };
      reshape(M, q, r, patch);
      M.zones.list.push(q); M.patches.push(patch);
      here.push({ b: q.b, ring: r, index: q.index! });
    });
    hideDrives(M.L, mine, here);
    covers.push(...here);
  }
  hideWalks(M.L, covers);
  M.apron = apronsOf(M.zones);
}

export function openMouths(K: CurbPlan) {
  const mine = owned.get(K.lay.g);
  if (!mine) return;
  const apron = (p: XZ) => isApron(K.lay.zones.at(...p)?.patch);
  for (const set of mine.values()) for (const e of set) for (const k of [0, 1]) {
    const st = K.lay.streets[e.i];
    if (!st.end[k].spur) continue;
    const o = K.near(...e.line.pt(k ? e.line.len - st.end[k].trim : st.end[k].trim), 2).find((q) => q.drive === st);
    if (!o || ![-0.8, 0, 0.8].every((u) => apron(openingAt(o, u * o.back, 0.6)))) continue;
    o.depth = 0; o.forecourt = true;
    const reach = (sg: number) => {
      for (let u = o.back - 0.6; u < o.back + 4.2; u += 0.05) if (!apron(openingAt(o, sg * u, 0.1))) return u;
      return o.back;
    };
    const l = reach(-1), r = reach(1), shift = (r - l) / 2;
    o.x += o.tx * shift; o.z += o.tz * shift;
    o.half = o.back = (l + r) / 2;
    o.flare = 0.8;
  }
}
