
import { gridAlong } from '../../hillclimb/mem-wsub.ts';
import type { XZ } from '../../../../core/data.ts';
import { triangulate } from '../../areas.ts';
import { outDir, type Edge, type GNode } from '../../graph.ts';
import { PATH_Y, type Layout, type Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import { L, SLAB, type Surf } from '../../surfaces.ts';
import { Line, area, clamp, clipHalf, dist, inRing, lerp, miters } from '../../util.ts';
import { apart, unionOf } from './union.ts';

const B_PATH = 3;
const PAVED = new Set<number>([L.sidewalk, L.concrete, L.asphalt, L.pavers, L.pavers_grey]);
const REACH = 11, STUB = 1.6;
const SLIVER = 1.0;
const MOST = 8;

const liftOf = (st: Street) => PATH_Y + (st.e.hw > 1.5 ? 0.004 : 0) + (st.s.layer === L.pavers ? 0.003 : 0);
const same = (a: Street, b: Street) => a.s.layer === b.s.layer && a.s.tint === b.s.tint;
const fits = (st: Street) => {
  const e = st.e;
  return e.cls === 'walk' && !e.hidden && !e.bridge && !st.prof && e.kind !== 'steps' && e.a !== e.b && PAVED.has(st.s.layer) && !!st.vis?.length && e.hw > 0.3;
};
function gridOf(st: Street) {
  const w = 2 * st.e.hw, span = st.s.layer === L.sidewalk && w > SLAB * 0.5 ? Math.max(1, Math.round(w / SLAB)) * SLAB : 0;
  return { span, grow: span ? Math.sqrt(clamp(span / w, 0.7, 1.4)) : 1 };
}

interface Leg {
  st: Street; k: 0 | 1; hw: number;
    room: number;
    whole: boolean;
    ends: boolean;
    c: Line;
    over: { st: Street; k: 0 | 1; at: number }[];
  dx: number; dz: number; ang: number;
  need: number;
    trim: [number, number, number, number][];
}
interface Fill { a: Leg; b: Leg; ta: number; tb: number; ring: XZ[]; soft: boolean }
interface Knot { n: GNode; nodes: GNode[]; links: Street[]; s: Surf; legs: Leg[]; fills: Fill[]; key: number;   bare?: boolean }

export interface Pad {
  x: number; z: number; s: Surf; lift: number;
  knots: number;
    parts: XZ[][];
  uv: (x: number, z: number) => [number, number];
  host: Street; end: 0 | 1; at: number;
  traced: boolean;
}
interface Pads { knots: Map<number, Knot | null>; of: Map<number, Pad | null>; cuts: Map<Street, [number, number]>; by: Map<Street, (Pad | undefined)[]>; hosts: Map<Street, Pad[]> }
const cache = new WeakMap<Layout, Pads>();

const keyOf = (n: GNode, st: Street) => n.i * 64 + st.s.layer;

function roomOf(lay: Layout, st: Street, k: 0 | 1): [number, boolean] {
  const len = st.e.line.len, v = st.vis!;
  if (!v?.length) return [0, false];
  const sp = k ? v[v.length - 1] : v[0];
  if (k ? sp[1] < len - 0.3 : sp[0] > 0.3) return [0, false];
  const room = k ? len - sp[0] : sp[1];
  return [room, v.length === 1 && room > len - 0.02];
}
const usable = (lay: Layout, st: Street, k: 0 | 1) => fits(st) && roomOf(lay, st, k)[0] > 0.2;
const endAt = (e: Edge, n: GNode): 0 | 1 => (e.a === n ? 0 : 1);
const along = (st: Street, k: 0 | 1, t: number) => (k ? st.e.line.len - t : t);

function course(lay: Layout, st: Street, k: 0 | 1, room: number, whole: boolean) {
  const pts: XZ[] = [], over: Leg['over'] = [];
  let at = 0, cur = st, ck = k, r = room, w = whole;
  for (let hop = 0; hop < 4; hop++) {
    over.push({ st: cur, k: ck, at });
    const len = cur.e.line.len, take = Math.min(r, REACH + 6 - at);
    const seg = ck ? cur.e.line.slice(len - take, len).reverse() : cur.e.line.slice(0, take);
    pts.push(...(pts.length ? seg.slice(1) : seg));
    at += take;
    if (!w || at > REACH) break;
    const m = ck ? cur.e.a : cur.e.b, [ux, uz] = outDir(cur.e, m, 3);
    let next: Street | undefined, bd = -0.8;
    for (const q of m.edges) {
      const o = lay.streets[q.i];
      if (o === cur || !fits(o) || !same(o, st) || (Math.abs(q.hw - st.e.hw) > 0.3 && !(m.edges.length === 2 && at < 6)) || over.some((v) => v.st === o)) continue;
      const [vx, vz] = outDir(q, m, 3), d = ux * vx + uz * vz;
      if (d < bd && usable(lay, o, endAt(q, m))) { bd = d; next = o; }
    }
    if (!next) break;
    cur = next; ck = endAt(cur.e, m); [r, w] = roomOf(lay, cur, ck);
  }
  const m = ck ? cur.e.a : cur.e.b;
  const ends = !w || (at <= REACH && m.edges.some((q) => q !== cur.e && q.cls === 'walk' && !q.hidden && roomOf(lay, lay.streets[q.i], endAt(q, m))[0] === 0));
  return { c: new Line(pts), over, ends };
}

function open(lay: Layout, x: number, z: number) {
  const q = lay.zones.at(x, z);
  if (q && (q.water || q.hard || q.front || q.sport || (q.s.layer !== L.grass && q.s.layer !== L.dirt) || q.a.kind === 'garden')) return false;
  return !lay.onRoad(x, z, 0.4) && !lay.band(x, z);
}

function brief(lay: Layout, st: Street) {
  const e = st.e;
  if (e.line.len > Math.min(2.2, e.hw * 1.5) || e.a.edges.length < 3 || e.b.edges.length < 3 || !usable(lay, st, 0) || !roomOf(lay, st, 0)[1]) return false;
  return [e.a, e.b].every((n) => n.edges.some((q) => q !== e && same(lay.streets[q.i], st) && usable(lay, lay.streets[q.i], endAt(q, n))));
}

function knotAt(lay: Layout, P: Pads, n: GNode, st: Street): Knot | null {
  if (n.edges.length < 2) return null;
  const key = keyOf(n, st);
  let K = P.knots.get(key);
  if (K === undefined) {
    const nodes = [n], links: Street[] = [];
    for (let i = 0; i < nodes.length && nodes.length <= 4; i++) for (const e of nodes[i].edges) {
      const o = lay.streets[e.i];
      if (links.includes(o) || !fits(o) || !same(o, st) || !brief(lay, o)) continue;
      links.push(o);
      const m = e.a === nodes[i] ? e.b : e.a;
      if (!nodes.includes(m)) nodes.push(m);
    }
    if (nodes.length > 4) { nodes.length = 0; nodes.push(n); links.length = 0; }
    nodes.sort((p, q) => p.i - q.i);
    K = plan(lay, nodes, links, st);
    for (const m of nodes) P.knots.set(keyOf(m, st), K);
  }
  return K && (K.links.includes(st) || K.legs.some((l) => l.st === st)) ? K : null;
}

function plan(lay: Layout, nodes: GNode[], links: Street[], st: Street): Knot | null {
  const legs: Leg[] = [], key = keyOf(nodes[0], st);
  const n: GNode = nodes.length === 1 ? nodes[0] : { ...nodes[0], x: nodes.reduce((m, q) => m + q.x, 0) / nodes.length, z: nodes.reduce((m, q) => m + q.z, 0) / nodes.length };
  let foreign = 0, mixed = false;
  for (const m of nodes) for (const e of m.edges) {
    const o = lay.streets[e.i], k = endAt(e, m);
    if (e.hidden || links.includes(o)) continue;
    if (!fits(o) || !same(o, st)) {
      if (o.vis?.some(([a, b]) => (k ? b > e.line.len - 0.5 : a < 0.5)) || e.cls === 'drive') { foreign++; if (PAVED.has(o.s.layer)) mixed = true; }
      continue;
    }
    if (!usable(lay, o, k)) continue;
    const [room, whole] = roomOf(lay, o, k), { c, over, ends } = course(lay, o, k, room, whole);
    const far = c.pt(Math.min(c.len, 4)), l = Math.hypot(far[0] - m.x, far[1] - m.z) || 1, dx = (far[0] - m.x) / l, dz = (far[1] - m.z) / l;
    const out = nodes.length > 1 ? c.pt(Math.min(c.len, 6)) : far;
    legs.push({ st: o, k, hw: e.hw, room, whole, ends, c, over, dx, dz, ang: Math.atan2(out[1] - n.z, out[0] - n.x), need: 0, trim: [] });
  }
  if (legs.length < 2) return null;
  if (mixed) return null;
  legs.sort((a, b) => a.ang - b.ang || a.st.e.i - b.st.e.i);
  if (legs.length === 2 && !links.length) {
    const [a, b] = legs, d = a.dx * b.dx + a.dz * b.dz, dh = Math.abs(a.hw - b.hw);
    if (dh < 0.15 && d < (foreign ? -0.5 : -0.8)) return null;
  }
  if (nodes.some((m) => onLoop(lay, m))) return null;
  const K: Knot = { n, nodes, links, s: st.s, legs, fills: [], key };
  for (let i = 0; i < legs.length; i++) corner(lay, K, legs[i], legs[(i + 1) % legs.length]);
  for (const f of K.fills) { f.a.need = Math.max(f.a.need, f.ta); f.b.need = Math.max(f.b.need, f.tb); }
  for (const a of legs) {
    for (const b of legs) if (a !== b) a.need = Math.max(a.need, clearOf(a, b));
    a.need = Math.min(a.need, REACH);
  }
  return K;
}

const loops = new WeakMap<GNode, boolean>();
function onLoop(lay: Layout, n0: GNode) {
  let r = loops.get(n0);
  if (r !== undefined) return r;
  r = false;
  const short = (e: Edge) => e.line.len < 32 && e.a.edges.length > 1 && e.b.edges.length > 1 && fits(lay.streets[e.i]);
  const leave = (e: Edge, n: GNode) => { const p = e.line.p[e.a === n ? 1 : e.line.p.length - 2]; return Math.atan2(p[1] - n.z, p[0] - n.x); };
  for (const e0 of n0.edges) {
    if (r || !short(e0)) continue;
    let e: Edge | undefined = e0, n = n0, len = 0;
    const pts: XZ[] = [];
    while (e && len <= 40) {
      pts.push(...(e.a === n ? e.line.p : [...e.line.p].reverse()).slice(0, -1));
      len += e.line.len;
      n = e.a === n ? e.b : e.a;
      const a0 = leave(e, n);
      let next: Edge | undefined, least = Infinity;
      for (const q of n.edges) if (q !== e && short(q)) { const d = (a0 - leave(q, n) + Math.PI * 4) % (Math.PI * 2); if (d < least) { least = d; next = q; } }
      e = next;
      if (e === e0 && n === n0) { const A = area(pts); r = pts.length >= 6 && A > 0 && (4 * Math.PI * A) / (len * len) >= 0.85; break; }
    }
  }
  loops.set(n0, r);
  return r;
}

function clearOf(a: Leg, b: Leg) {
  const lim = Math.min(a.c.len, REACH);
  let t = 0;
  for (; t < lim; t += 0.25) {
    const [x, z, dx, dz] = a.c.at(t);
    let hit = false;
    for (const o of [-1, 0, 1]) {
      const px = x - dz * o * a.hw, pz = z + dx * o * a.hw, [s, d] = b.c.project(px, pz);
      if (d < b.hw - 0.02 && s < b.c.len - 0.01 && (s > 0.01 || d < 0.05)) { hit = true; break; }
    }
    if (!hit) break;
  }
  return t;
}

const edge = (l: Leg, t: number, side: number): XZ => l.c.pt(clamp(t, 0, l.c.len), side * l.hw);
const gap = (a: Leg, t: number, side: number, b: Leg) => { const p = edge(a, t, side); return b.c.project(p[0], p[1])[1] - b.hw; };
function until(a: Leg, side: number, b: Leg, g: number, from: number, lim: number) {
  let t = from;
  if (gap(a, t, side, b) > g) return t;
  while (t < lim) {
    const u = Math.min(lim, t + 0.4);
    if (gap(a, u, side, b) > g) {
      let lo = t, hi = u;
      for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (gap(a, m, side, b) > g) hi = m; else lo = m; }
      return hi;
    }
    t = u;
  }
  return lim;
}
function run(l: Leg, t0: number, t1: number, off: number): XZ[] {
  const c = l.c, out: XZ[] = [c.pt(t0, off)];
  for (let i = c.seg(t0) + 1; i < c.p.length - 1 && c.s[i] < t1 - 0.05; i++) if (c.s[i] > t0 + 0.05) out.push(c.pt(c.s[i], off));
  out.push(c.pt(t1, off));
  return out;
}
function cross(p: XZ, u: XZ, q: XZ, v: XZ): [number, number] | null {
  const den = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(den) < 1e-3) return null;
  const wx = q[0] - p[0], wz = q[1] - p[1];
  return [(wx * v[1] - wz * v[0]) / den, (wx * u[1] - wz * u[0]) / den];
}
const bez = (a: XZ, c: XZ, b: XZ, n: number): XZ[] => {
  const out: XZ[] = [];
  for (let i = 1; i < n; i++) { const u = i / n, w0 = (1 - u) ** 2, w1 = 2 * u * (1 - u), w2 = u * u; out.push([w0 * a[0] + w1 * c[0] + w2 * b[0], w0 * a[1] + w1 * c[1] + w2 * b[1]]); }
  return out;
};
const dirAt = (l: Leg, t: number): XZ => { const q = l.c.at(clamp(t, 0, l.c.len - 1e-3)); return [q[2], q[3]]; };

function bendAt(c: Line, i: number) {
  const a = c.p[i - 1], b = c.p[i], d = c.p[i + 1], u = c.s[i] - c.s[i - 1] || 1, v = c.s[i + 1] - c.s[i] || 1;
  return Math.acos(clamp(((b[0] - a[0]) * (d[0] - b[0]) + (b[1] - a[1]) * (d[1] - b[1])) / (u * v), -1, 1));
}
function straightTo(l: Leg, t: number, lim: number) {
  for (let i = l.c.seg(t) + 1; i < l.c.p.length - 1 && l.c.s[i] < lim; i++) if (bendAt(l.c, i) > 0.35) return Math.max(t, l.c.s[i] - l.hw * Math.tan(Math.min(bendAt(l.c, i), 2.4) / 2) - 0.4);
  return lim;
}

function corner(lay: Layout, K: Knot, a: Leg, b: Leg) {
  let th = b.ang - a.ang;
  if (th <= 0) th += Math.PI * 2;
  const N = a.c.p[0], M0 = b.c.p[0], split = dist(N, M0) > 0.01;
  if (split) { th = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); if (th <= 0) th += Math.PI * 2; }
  const la = Math.min(a.c.len, REACH), lb = Math.min(b.c.len, REACH);
  const add = (ta: number, tb: number, curve: XZ[], soft: boolean) => {
    const ring = [N, ...(ta > 0.05 ? run(a, 0, ta, 0).slice(1) : []), ...curve, ...(tb > 0.05 ? run(b, 0, tb, 0).slice(1).reverse() : []), ...(split ? [M0] : [])];
    K.fills.push({ a, b, ta, tb, ring, soft });
  };
  const dh = Math.abs(a.hw - b.hw), taper = dh > 0.1 && K.legs.length === 2 ? clamp(1.2 + dh * 4, 1.5, 5) : 0;

  if (th > 2.6) {
    if (split) {
      const A = edge(a, 0, 1), B = edge(b, 0, -1), ua = dirAt(a, 0), ub = dirAt(b, 0);
      const x = cross(A, ua, B, ub);
      if (x && Math.abs(x[0]) < 6 && Math.abs(x[1]) < 6) {
        const M: XZ = [A[0] + ua[0] * x[0], A[1] + ua[1] * x[1]];
        if (x[0] <= 0 && x[1] <= 0 && dist(M, N) < 3 * Math.max(a.hw, b.hw) + 2) { add(0, 0, [A, M, B], false); return; }
        if (x[0] > 0 || x[1] > 0) { const ta = Math.max(0, x[0]), tb = Math.max(0, x[1]); add(ta, tb, [edge(a, ta, 1), edge(b, tb, -1)], false); return; }
      }
      add(0, 0, [A, B], false);
      return;
    }
    const ta = taper && a.hw < b.hw ? Math.min(taper, la) : 0, tb = taper && b.hw < a.hw ? Math.min(taper, lb) : 0;
    const A = edge(a, ta, 1), B = edge(b, tb, -1);
    if (dist(A, B) < 0.03) return;
    const ua = dirAt(a, ta), ub = dirAt(b, tb);
    let mid: XZ[] = [];
    if (th > Math.PI + 0.05) {
      const x = cross(A, [-ua[0], -ua[1]], B, [-ub[0], -ub[1]]);
      if (x && x[0] > 0 && x[1] > 0) {
        let M: XZ = [A[0] - ua[0] * x[0], A[1] - ua[1] * x[1]];
        const far = dist(M, N), most = Math.max(a.hw, b.hw) * 1.25;
        if (far > most) M = [N[0] + ((M[0] - N[0]) * most) / far, N[1] + ((M[1] - N[1]) * most) / far];
        mid = th > Math.PI + 0.5 ? bez(A, M, B, 5) : [M];
      } else if (th > Math.PI + 1.5) {
        const a0 = Math.atan2(A[1] - N[1], A[0] - N[0]);
        let sw = Math.atan2(B[1] - N[1], B[0] - N[0]) - a0;
        if (sw <= 0) sw += Math.PI * 2;
        const ra = dist(A, N), rb = dist(B, N);
        for (let i = 1; i < 8; i++) { const f = i / 8, r = lerp(ra, rb, f); mid.push([N[0] + Math.cos(a0 + sw * f) * r, N[1] + Math.sin(a0 + sw * f) * r]); }
      }
    } else if (!taper) return;
    add(ta, tb, [A, ...mid, B], false);
    return;
  }

  trimPair(K, a, b);
  if (split) {
    const A = edge(a, 0, 1), B = edge(b, 0, -1), ua = dirAt(a, 0), ub = dirAt(b, 0), x = cross(A, ua, B, ub);
    if (x && (x[0] < 0 || x[1] < 0) && x[0] > -4 && x[1] > -4) {
      const ta = Math.max(0, x[0]), tb = Math.max(0, x[1]);
      add(ta, tb, [edge(a, ta, 1), [A[0] + ua[0] * x[0], A[1] + ua[1] * x[1]], edge(b, tb, -1)], false);
      return;
    }
  }
  const a0 = until(a, 1, b, 0, 0, la), b0 = until(b, -1, a, 0, 0, lb);
  if (a0 >= la - 0.01 || b0 >= lb - 0.01) return;
  const ua = dirAt(a, a0 + 0.3), ub = dirAt(b, b0 + 0.3), ang = Math.acos(clamp(ua[0] * ub[0] + ua[1] * ub[1], -1, 1));
  if (ang > 2.7 || ang < 0.05) return;
  const hm = Math.min(a.hw, b.hw);
  const r = lerp(SLIVER * 0.55, clamp(hm * 0.9, 0.6, 1.8), clamp((ang - 0.6) / 0.9, 0, 1));
  const T = Math.min(r / Math.tan(ang / 2), 6), ma = straightTo(a, a0, la), mb = straightTo(b, b0, lb);
  let ta = Math.min(ma, a0 + T), tb = Math.min(mb, b0 + T), curved = false;
  if (ang < 1.2) {
    const more = Math.min(7, Math.max(T, (SLIVER * 0.8) / Math.sin(ang / 2)));
    ta = Math.min(ma, a0 + more); tb = Math.min(mb, b0 + more);
    const wa = dirAt(a, ta), wb = dirAt(b, tb);
    if (wa[0] * ua[0] + wa[1] * ua[1] < 0.97 || wb[0] * ub[0] + wb[1] * ub[1] < 0.97) {
      curved = true;
      const ga = until(a, 1, b, SLIVER, a0, Math.min(ma, a0 + 7)), P = edge(a, ga, 1);
      ta = Math.min(ma, ga + 0.8);
      tb = clamp(b.c.project(P[0], P[1])[0] + 0.8, Math.min(mb, b0 + 0.8), mb);
    }
  }
  const k = Math.min((ta - a0) / T, (tb - b0) / T, 1);
  if (k < 1 && !curved) { ta = Math.min(ta, a0 + Math.max(T * k, 0.5)); tb = Math.min(tb, b0 + Math.max(T * k, 0.5)); }
  if (ta - a0 < 0.2 || tb - b0 < 0.2) return;
  const X = edge(a, a0, 1);
  for (let tries = 0; tries < 3; tries++) {
    const A = edge(a, ta, 1), B = edge(b, tb, -1), va = dirAt(a, ta), vb = dirAt(b, tb);
    const x = cross(A, [-va[0], -va[1]], B, [-vb[0], -vb[1]]);
    const ch = dist(A, B), n = clamp(Math.ceil(ch / 0.5), 3, 8);
    let mid: XZ[];
    if (x && x[0] > 0 && x[1] > 0 && Math.max(x[0], x[1]) < ch * 2.5 && !curved) mid = bez(A, [A[0] - va[0] * x[0], A[1] - va[1] * x[1]], B, n);
    else {
      const h = Math.min(ch * 0.8, ta - a0, tb - b0), P: XZ = [A[0] - va[0] * h, A[1] - va[1] * h], Q: XZ = [B[0] - vb[0] * h, B[1] - vb[1] * h];
      mid = [];
      for (let i = 1; i < n; i++) {
        const u = i / n, w = [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3];
        mid.push([0, 1].map((c) => w[0] * A[c] + w[1] * P[c] + w[2] * Q[c] + w[3] * B[c]) as XZ);
      }
    }
    const M = mid[mid.length >> 1], probe: XZ = [lerp(X[0], M[0], 0.6), lerp(X[1], M[1], 0.6)];
    if (open(lay, probe[0], probe[1]) && open(lay, M[0], M[1])) { add(ta, tb, [A, ...mid, B], true); return; }
    ta = lerp(a0, ta, 0.5); tb = lerp(b0, tb, 0.5);
    if (ta - a0 < 0.3) return;
  }
}

function trimPair(K: Knot, a: Leg, b: Leg) {
  const ua = dirAt(a, 0), ub = dirAt(b, 0);
  const off = (l: Leg, u: XZ, o: number): XZ => [l.c.p[0][0] - u[1] * o, l.c.p[0][1] + u[0] * o];
  const pa = off(a, ua, a.hw), pb = off(b, ub, -b.hw), qa = off(a, ua, -a.hw), qb = off(b, ub, b.hw);
  const i = cross(pa, ua, pb, ub), o = cross(qa, ua, qb, ub);
  if (!i || !o || ua[0] * ub[1] - ua[1] * ub[0] < 0.3) return;
  const X: XZ = [pa[0] + ua[0] * i[0], pa[1] + ua[1] * i[0]], O: XZ = [qa[0] + ua[0] * o[0], qa[1] + ua[1] * o[1]], l = dist(X, O);
  if (l < 0.1) return;
  let nx = -(X[1] - O[1]) / l, nz = (X[0] - O[0]) / l;
  const far = off(a, ua, -a.hw), fx = far[0] + ua[0] * (Math.max(i[0], 0) + 1) - X[0], fz = far[1] + ua[1] * (Math.max(i[0], 0) + 1) - X[1];
  if (nx * fx + nz * fz < 0) { nx = -nx; nz = -nz; }
  const c = nx * X[0] + nz * X[1];
  if (i[0] > a.c.s[1] || i[1] > b.c.s[1]) return;
  const through = (l: Leg) => K.legs.some((o) => o !== l && l.dx * o.dx + l.dz * o.dz < -0.9);
  if (i[0] > 0.01 && !through(a)) a.trim.push([nx, nz, c, i[0]]);
  if (i[1] > 0.01 && !through(b)) b.trim.push([-nx, -nz, -c, i[1]]);
}

function onJoint(st: Street, k: 0 | 1, t: number) {
  const { span, grow } = gridOf(st);
  if (!span) return t;
  const cell = SLAB / grow, s = along(st, k, t);
  const j = k ? Math.floor(s / cell + 1e-6) * cell : Math.ceil(s / cell - 1e-6) * cell;
  return k ? st.e.line.len - j : j;
}

function clearBend(st: Street, k: 0 | 1, least: number) {
  const c = st.e.line, n = c.p.length;
  let t = onJoint(st, k, least);
  for (let j = 1; j < n - 1; j++) {
    const i = k ? n - 1 - j : j, v = k ? c.len - c.s[i] : c.s[i];
    if (v > t + 4) break;
    const bend = bendAt(c, i), m = st.e.hw * Math.tan(Math.min(bend, 2.4) / 2) + 0.2;
    if (bend > 0.3 && bend < 1.2 && v > t - m && v - t < 3 && v < 8) t = onJoint(st, k, v + m + 0.3);
    else if (m > 0.25 && Math.abs(t - v) < m) t = v - m >= least - 0.6 && v - m > 0.3 ? v - m : onJoint(st, k, v + m);
  }
  return t;
}

function bentStub(l: Leg, least: number) {
  const c = l.c;
  for (let i = 1; i < c.p.length - 1 && c.s[i] < l.room; i++) {
    const b = bendAt(c, i), t = c.s[i] - l.hw * Math.tan(Math.min(b, 2.4) / 2) - 0.2;
    if (b > 0.6) return t > Math.min(least, l.hw) && t > 0.3 ? t : 0;
  }
  return 0;
}

function slanted(lay: Layout, l: Leg) {
  const c = l.st.e.line, d = l.k ? -1 : 1, s = along(l.st, l.k, l.room);
  if (s < 0.05 || s > c.len - 0.05 || !lay.onRoad(...c.pt(s + d * 0.15), -0.1)) return false;
  return [-1, 1].some((o) => {
    const [x, z] = c.pt(clamp(s + d * 0.3, 0, c.len), o * l.hw);
    return !lay.onRoad(x, z, -0.1) && ![[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => lay.band(x + a, z + b));
  });
}

function wants(K: Knot) {
  const out: { st: Street; k: 0 | 1; t: number }[] = [];
  for (const l of K.legs) {
    const t = l.need + 0.15;
    for (const o of l.over) if (o.at <= t) out.push({ st: o.st, k: o.k, t: t - o.at });
  }
  return out;
}

function linked(lay: Layout, P: Pads, K: Knot, l: Leg, lim: number): Knot | null {
  if (!l.whole || l.room > lim) return null;
  const O = knotAt(lay, P, l.k ? l.st.e.a : l.st.e.b, l.st);
  if (!O) return null;
  const m = O.legs.find((q) => q.st === l.st)!;
  return l.need + m.need + 0.3 + 2 * SLAB + STUB > l.room || l.need + 0.15 > l.room || m.need + 0.15 > l.room ? O : null;
}

function group(lay: Layout, P: Pads, K: Knot, lim: number, most: number) {
  const seen = new Set([K]), list = [K];
  for (let i = 0; i < list.length; i++) for (const l of list[i].legs) {
    const O = linked(lay, P, list[i], l, lim);
    if (O && !seen.has(O)) { seen.add(O); list.push(O); if (list.length > most) return null; }
  }
  return list;
}

function padOf(lay: Layout, P: Pads, K: Knot): Pad | null {
  const had = P.of.get(K.key);
  if (had !== undefined) return had;
  let list: Knot[] | null = null, lim = 40;
  for (lim of [40, 14, 9, 6, 3.5]) if ((list = group(lay, P, K, lim, MOST))) break;
  if (!list) { list = [K]; lim = 0; }
  list.sort((a, b) => a.key - b.key);
  for (const q of list) if (q.bare) Object.assign(q, plan(lay, q.nodes, q.links, q.legs[0].st), { s: q.s, bare: false });
  const pad = build(lay, P, list, lim);
  for (const q of list) { P.of.set(q.key, pad); pare(q); }
  return pad;
}

function pare(K: Knot) {
  K.legs = K.legs.map(({ st, k, room, whole, need }) => ({ st, k, room, whole, need }) as Leg);
  K.fills = []; K.bare = true;
}

function pieces(ring: XZ[], holes: XZ[][] = []): XZ[][] {
  const r = ring.filter((p, i) => dist(p, ring[(i + ring.length - 1) % ring.length]) > 1e-3);
  if (r.length < 3 || Math.abs(area(r)) < 1e-4) return [];
  if (!holes.length && convex(r)) return [r];
  const { pts, idx } = triangulate([r, ...holes]);
  return merge(pts, idx);
}
const turn = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
function convex(r: XZ[]) {
  const s = Math.sign(area(r));
  for (let i = 0; i < r.length; i++) if (turn(r[i], r[(i + 1) % r.length], r[(i + 2) % r.length]) * s < -1e-7) return false;
  return true;
}
function merge(pts: XZ[], idx: number[]): XZ[][] {
  const n = pts.length, parts: (number[] | null)[] = [], own = new Map<number, number>();
  const claim = (k: number) => { const p = parts[k]!; p.forEach((a, i) => own.set(a * n + p[(i + 1) % p.length], k)); };
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]], s = turn(pts[t[0]], pts[t[1]], pts[t[2]]);
    if (Math.abs(s) < 1e-9) continue;
    parts.push(s < 0 ? t.reverse() : t); claim(parts.length - 1);
  }
  for (let k = 0; k < parts.length; k++) for (let i = 0; parts[k] && i < parts[k]!.length;) {
    const A = parts[k]!, u = A[i], v = A[(i + 1) % A.length], o = own.get(v * n + u), B = o === undefined || o === k ? null : parts[o];
    if (!B || A.length + B.length > 16) { i++; continue; }
    const j = B.indexOf(v), M: number[] = [];
    for (let m = 1; m <= A.length; m++) M.push(A[(i + m) % A.length]);
    for (let m = 2; m < B.length; m++) M.push(B[(j + m) % B.length]);
    const e = A.length - 1, c = M.length;
    if (turn(pts[M[c - 1]], pts[M[0]], pts[M[1]]) < -1e-8 || turn(pts[M[e - 1]], pts[M[e]], pts[M[e + 1]]) < -1e-8) { i++; continue; }
    own.delete(u * n + v); own.delete(v * n + u);
    parts[k] = M; parts[o!] = null; claim(k); i = 0;
  }
  return parts.filter((p): p is number[] => !!p).map((p) => p.map((i) => pts[i]));
}

function strips(st: Street, s0: number, s1: number, out: XZ[][], A?: Leg, B?: Leg) {
  if (s1 - s0 < 0.02) return;
  const p = st.e.line.slice(s0, s1), m = miters(p), hw = st.e.hw, n = p.length - 1;
  const at = (i: number, o: number): XZ => [p[i][0] + m[i][0] * o, p[i][1] + m[i][1] * o];
  const put = (q: XZ[], i: number) => {
    let parts: number[][][] = [q];
    for (const [l, on] of [[A, i === 0], [B, i === n - 1]] as [Leg | undefined, boolean][]) {
      if (!l || !on) continue;
      const [ux, uz] = dirAt(l, 0), N = l.c.p[0];
      for (const [nx, nz, c, t] of l.trim) {
        const d = ux * N[0] + uz * N[1] + t;
        parts = parts.flatMap((r) => [clipHalf(r, ux, uz, d), clipHalf(clipHalf(r, -ux, -uz, -d), nx, nz, c)]).filter((r) => r.length > 2);
      }
    }
    for (const r of parts) out.push(r as XZ[]);
  };
  for (let i = 0; i < n; i++) {
    const q = [at(i, -hw), at(i, hw), at(i + 1, hw), at(i + 1, -hw)];
    if (convex(q) && !folded(p, m, i, hw)) put(q, i);
    else {
      const l = dist(p[i], p[i + 1]) || 1, nx = (-(p[i + 1][1] - p[i][1]) / l) * hw, nz = ((p[i + 1][0] - p[i][0]) / l) * hw;
      put([[p[i][0] - nx, p[i][1] - nz], [p[i][0] + nx, p[i][1] + nz], [p[i + 1][0] + nx, p[i + 1][1] + nz], [p[i + 1][0] - nx, p[i + 1][1] - nz]], i);
      if (i < n - 1) out.push(disc(p[i + 1], hw));
    }
  }
}
const disc = (c: XZ, r: number) => Array.from({ length: 10 }, (_, j): XZ => [c[0] + Math.cos(j * 0.6283) * r, c[1] + Math.sin(j * 0.6283) * r]);
function hull(pts: XZ[]): XZ[] {
  const q = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), lo: XZ[] = [], hi: XZ[] = [];
  for (const v of q) { while (lo.length > 1 && turn(lo[lo.length - 2], lo[lo.length - 1], v) <= 0) lo.pop(); lo.push(v); }
  for (const v of q.reverse()) { while (hi.length > 1 && turn(hi[hi.length - 2], hi[hi.length - 1], v) <= 0) hi.pop(); hi.push(v); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
function folded(p: XZ[], m: XZ[], i: number, hw: number) {
  const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][1] - p[i][1];
  return Math.abs(((m[i + 1][0] - m[i][0]) * dx + (m[i + 1][1] - m[i][1]) * dz) * hw) > dx * dx + dz * dz - 1e-6;
}

const APART: Record<number, number> = { [L.sidewalk]: -0.0015, [L.asphalt]: -0.0035, [L.concrete]: -0.0035, [L.pavers]: -0.0015, [L.pavers_grey]: 0.0015 };
function liftFor(lay: Layout, list: Knot[], all: Leg[]) {
  const base = Math.max(...all.map((l) => liftOf(l.st))), d = APART[list[0].s.layer], busy: number[] = [];
  for (const K of list) for (const z of lay.zones.grid.near(K.n.x, K.n.z, 8)) {
    if (z.water || z.b.maxX < K.n.x - 8 || z.b.minX > K.n.x + 8 || z.b.maxZ < K.n.z - 8 || z.b.minZ > K.n.z + 8) continue;
    if (z.hard) busy.push(z.lift + 0.008, z.lift + 0.01);
    else if (z.a.kind === 'garden') busy.push(z.lift + 0.012);
  }
  return [d, -0.0015, -0.0035, 0.0015, 0.0055].map((v) => base + v).find((h) => busy.every((q) => Math.abs(q - h) > 0.0009)) ?? base + d;
}

function build(lay: Layout, P: Pads, list: Knot[], lim: number): Pad | null {
  const inner = new Set<Street>(), outer: Leg[] = [];
  for (const K of list) for (const l of K.legs) {
    if (list.length > 1 && linked(lay, P, K, l, lim)) inner.add(l.st); else outer.push(l);
  }
  const want = new Map<Leg, number>();
  for (const l of outer) want.set(l, l.need + 0.15);
  for (const K of list) for (const w of wants(K)) {
    const l = outer.find((q) => q.st === w.st && q.k === w.k);
    if (l) want.set(l, Math.max(want.get(l)!, w.t));
  }
  const cut = new Map<Leg, number>(), raw: XZ[][] = [];
  for (const l of outer) {
    const len = l.st.e.line.len;
    let room = l.room;
    if (l.whole) {
      const O = knotAt(lay, P, l.k ? l.st.e.a : l.st.e.b, l.st);
      if (O) {
        const m = O.legs.find((q) => q.st === l.st)!, mine = l.need + 0.15, theirs = m.need + 0.15;
        if (mine + theirs + 2 * SLAB + STUB > len) room = ((len - 0.4) * mine) / (mine + theirs) + STUB;
      }
    }
    let t = clearBend(l.st, l.k, want.get(l)!);
    if (t > room - STUB) {
      if (room < l.room) t = Math.min(want.get(l)!, room - STUB);
      else t = bentStub(l, want.get(l)!) || (slanted(lay, l) ? Math.max(l.room - 0.3, l.room / 2) : l.room);
    }
    cut.set(l, t);
  }
  const legs = list.flatMap((K) => K.legs), legOf = (st: Street, k: 0 | 1) => legs.find((l) => l.st === st && l.k === k)!;
  for (const st of inner) strips(st, 0, st.e.line.len, raw, legOf(st, 0), legOf(st, 1));
  for (const K of list) if (K.nodes.length > 1) {
    const core = K.nodes.flatMap((m) => {
      const w = K.legs.filter((l) => (l.k ? l.st.e.b : l.st.e.a) === m).map((l) => l.hw);
      return disc([m.x, m.z], (w.length ? Math.min(...w) : K.links[0].e.hw) * 0.95);
    });
    raw.push(hull(core));
  }
  for (const l of outer) { const t = cut.get(l)!, len = l.st.e.line.len; if (l.k) strips(l.st, len - t, len, raw, undefined, l); else strips(l.st, 0, t, raw, l); }
  const held = (l: Leg, t: number) => {
    for (let i = l.over.length - 1; i >= 0; i--) {
      const o = l.over[i];
      if (o.at > t + 1e-6) continue;
      if (inner.has(o.st)) return true;
      const q = outer.find((v) => v.st === o.st && v.k === o.k);
      return !!q && t - o.at <= cut.get(q)! + 0.02;
    }
    return false;
  };
  for (const K of list) for (const f of K.fills) {
    if (f.soft && !(held(f.a, f.ta) && held(f.b, f.tb))) continue;
    raw.push(...pieces(f.ring));
  }
  for (const K of list) for (let i = 0; i < K.legs.length; i++) {
    const a = K.legs[i], b = K.legs[(i + 1) % K.legs.length];
    const taken = (l: Leg) => l.ends && l.c.len < 9 && held(l, l.c.len - 0.35);
    if (!taken(a) || !taken(b) || a.dx * b.dx + a.dz * b.dz < 0.2) continue;
    const A = edge(a, a.c.len, 1), B = edge(b, b.c.len, -1), M: XZ = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if (dist(A, B) > 4 || !lay.g.near(M[0], M[1], 14, (e) => e.cls === 'drive' && !e.hidden).some((h) => h.d < h.e.hw + 4)) continue;
    const q = lay.zones.at(M[0], M[1]);
    if (q && (q.water || q.a.kind === 'garden')) continue;
    raw.push(...pieces([a.c.p[0], ...run(a, 0, a.c.len, 0).slice(1), A, B, ...run(b, 0, b.c.len, 0).reverse()]));
  }
  if (!raw.length) return null;

  const all = list.flatMap((K) => K.legs);
  const frame = (l: Leg) => {
    const st = l.st, s = along(st, l.k, Math.min(cut.get(l) ?? 0, st.e.line.len));
    const [x, z, dx, dz] = st.e.line.at(clamp(l.k ? s + 1e-4 : s - 1e-4, 0, st.e.line.len));
    const { span, grow } = gridOf(st), ku = span ? span / (2 * st.e.hw) : 1, u0 = span ? span / 2 : 0;
    return { l, x, z, dx, dz, s, ku, u0, grow, span, u: (px: number, pz: number) => u0 + (-(px - x) * dz + (pz - z) * dx) * ku, v: (px: number, pz: number) => (s + (px - x) * dx + (pz - z) * dz) * grow };
  };
  const runs: { p: XZ; q: XZ; hw: number }[] = [];
  const note = (st: Street, s0: number, s1: number) => { const p = st.e.line.slice(s0, s1); for (let i = 1; i < p.length; i++) runs.push({ p: p[i - 1], q: p[i], hw: st.e.hw }); };
  for (const st of inner) note(st, 0, st.e.line.len);
  for (const l of outer) { const t = cut.get(l)!, len = l.st.e.line.len; note(l.st, l.k ? len - t : 0, l.k ? len : t); }
  const off = (w: number) => { const f = w / SLAB - Math.floor(w / SLAB); return Math.min(f, 1 - f); };
  const waste = (F: ReturnType<typeof frame>, dv: number) => {
    let w = 0;
    for (const { p, q, hw } of runs) {
      const len = dist(p, q);
      if (len < 0.5) continue;
      const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, par = Math.abs(ux * F.dx + uz * F.dz);
      if (par < 0.99 && par > 0.14) { w += len * hw * 1.5; continue; }
      for (const o of [-hw, hw]) {
        const x = (p[0] + q[0]) / 2 - uz * o, z = (p[1] + q[1]) / 2 + ux * o, f = off(par > 0.5 ? F.u(x, z) : F.v(x, z) + dv);
        if (f > 0.04 && f < 0.3) w += Math.min(len, 4) * 0.6;
      }
    }
    return w;
  };
  const score = (l: Leg) => {
    let s = l.hw * 10 + Math.min(l.c.len, 15) * 0.1;
    const K = list.find((q) => q.legs.includes(l))!;
    for (const o of K.legs) if (o !== l && l.dx * o.dx + l.dz * o.dz < -0.95) s += 6 + o.hw * 2;
    if (cut.get(l)! >= l.room - 0.01) s -= 8;
    return s;
  };
  let F = frame(outer[0] ?? all[0]), best = -Infinity;
  for (const l of outer) { const f = frame(l), sc = score(l) - (f.span ? waste(f, 0) : 0); if (sc > best + 1e-9) { best = sc; F = f; } }
  let dv = 0;
  if (F.span) {
    let low = waste(F, 0) - 1;
    for (let i = 1; i < 12; i++) { const d = (i / 12) * SLAB, w = waste(F, d); if (w < low) { low = w; dv = d; } }
  }
  const uv = gridAlong(F.x, F.z, F.dx, F.dz, F.s, F.ku, F.u0, F.grow, dv);

  let parts: XZ[][] = [], traced = false;
  const shapes = unionOf(raw);
  if (shapes?.length) {
    for (const sh of shapes) {
      const holes = sh.holes.filter((h) => {
        let per = 0;
        for (let i = 0; i < h.length; i++) per += dist(h[i], h[(i + 1) % h.length]);
        const A = -area(h);
        if ((2 * A) / per > 1.1) return true;
        const c = h.reduce((m, p) => [m[0] + p[0] / h.length, m[1] + p[1] / h.length] as XZ, [0, 0] as XZ);
        return inRing(h, c[0], c[1]) && !open(lay, c[0], c[1]);
      });
      const got = pieces(sh.outer, holes), want = holes.reduce((m, h) => m + area(h), area(sh.outer));
      if (Math.abs(got.reduce((m, r) => m + Math.abs(area(r)), 0) - want) > 0.02 + want * 0.01) { parts = []; break; }
      parts.push(...got);
    }
    traced = parts.length > 0;
  }
  if (!traced) parts = apart(raw);

  const within = [...inner, ...list.flatMap((K) => K.links)].sort((p, q) => p.e.i - q.e.i);
  const host = within[0] ?? outer[0].st, hk = within.length ? 0 : outer[0].k;
  const pad: Pad = {
    x: list.reduce((m, K) => m + K.n.x, 0) / list.length, z: list.reduce((m, K) => m + K.n.z, 0) / list.length,
    s: list[0].s, lift: liftFor(lay, list, all), knots: list.length, parts, uv, host, end: hk, at: hk ? host.vis![host.vis!.length - 1][1] : host.vis![0][0], traced,
  };
  const set = (q: Street, k: 0 | 1, v: number) => {
    const c = P.cuts.get(q) ?? [0, 0], b = P.by.get(q) ?? [];
    c[k] = Math.max(c[k], v); b[k] = pad; P.cuts.set(q, c); P.by.set(q, b);
  };
  for (const q of [...inner, ...list.flatMap((K) => K.links)]) set(q, 0, q.e.line.len);
  for (const l of outer) set(l.st, l.k, cut.get(l)!);
  const hs = P.hosts.get(host);
  if (hs) hs.push(pad); else P.hosts.set(host, [pad]);
  return pad;
}

function padsOf(lay: Layout) {
  let P = cache.get(lay);
  if (!P) cache.set(lay, (P = { knots: new Map(), of: new Map(), cuts: new Map(), by: new Map(), hosts: new Map() }));
  return P;
}
function settle(lay: Layout, st: Street) {
  const P = padsOf(lay);
  if (fits(st)) for (const n of [st.e.a, st.e.b]) { const K = knotAt(lay, P, n, st); if (K) padOf(lay, P, K); }
  return P;
}

export function listPads(lay: Layout) {
  const out = new Set<Pad>();
  for (const st of lay.streets) if (fits(st)) for (const p of settle(lay, st).hosts.get(st) ?? []) out.add(p);
  return [...out];
}

export function padCuts(lay: Layout, st: Street): [number, number] | undefined {
  return fits(st) && (st.e.a.edges.length > 1 || st.e.b.edges.length > 1) ? settle(lay, st).cuts.get(st) : undefined;
}

export function padAt(lay: Layout, st: Street, s: number): Pad | undefined {
  const c = padCuts(lay, st);
  if (!c) return undefined;
  const b = padsOf(lay).by.get(st)!;
  return c[0] && s < c[0] ? b[0] : c[1] && s > st.e.line.len - c[1] ? b[1] : undefined;
}

export function outsidePads(g: Mesh, lay: Layout, st: Street, s0: number, s1: number, lod: number): [number, number] {
  if (lod > 1) return [s0, s1];
  const c = padCuts(lay, st);
  if (!c) return [s0, s1];
  for (const p of padsOf(lay).hosts.get(st) ?? []) if (Math.abs((p.end ? s1 : s0) - p.at) < 0.01) draw(g, p);
  const a = Math.max(s0, c[0]), b = Math.min(s1, st.e.line.len - c[1]);
  return b - a < 0.05 ? [s0, s0] : [a, b];
}

function draw(g: Mesh, p: Pad) {
  g.use(p.s.layer, p.s.tint, 1, B_PATH);
  const t = g.t, S = t.cell;
  for (const r of p.parts) {
    const poly = r.map((q) => { const [u, v] = p.uv(q[0], q[1]); return [q[0], q[1], u, v, p.lift]; });
    if (t.flat) { g.drape(poly); continue; }
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, d0 = Infinity, d1 = -Infinity;
    for (const q of r) {
      const u = (q[0] - t.x0) / S, v = (q[1] - t.z0) / S;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); z0 = Math.min(z0, v); z1 = Math.max(z1, v); d0 = Math.min(d0, u + v); d1 = Math.max(d1, u + v);
    }
    if (Math.floor(x0) === Math.floor(x1) && Math.floor(z0) === Math.floor(z1) && Math.floor(d0) === Math.floor(d1)) { g.drape(poly); continue; }
    for (let i = Math.floor(x0); i <= Math.floor(x1); i++) {
      const cx = t.x0 + i * S, col = clipHalf(clipHalf(poly, 1, 0, cx), -1, 0, -(cx + S));
      if (col.length < 3) continue;
      for (let j = Math.floor(z0); j <= Math.floor(z1); j++) {
        const cz = t.z0 + j * S, d = cx + cz + S, q = clipHalf(clipHalf(col, 0, 1, cz), 0, -1, -(cz + S));
        if (q.length < 3) continue;
        for (const h of [clipHalf(q, -1, -1, -d), clipHalf(q, 1, 1, d)]) if (h.length > 2) g.drape(h);
      }
    }
  }
}
