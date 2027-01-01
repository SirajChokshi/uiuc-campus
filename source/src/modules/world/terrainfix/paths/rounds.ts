
import type { XZ } from '../../../../core/data.ts';
import { other, type Edge, type GNode } from '../../graph.ts';
import { PATH_Y, type Layout, type Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import { L, SLAB, type Surf } from '../../surfaces.ts';
import { area, clamp, clipHalf } from '../../util.ts';

export interface Round {
  x: number; z: number;
  r: number; hw: number;
  s: Surf;
  host: Street;
  arms: Arm[];
}
interface Arm { st: Street; k: 0 | 1; cut: number; straight: boolean }
interface Rounds { host: Map<Street, Round>; ring: Set<Street>; cut: Map<Street, [number, number]>; done: Uint8Array }

const LONGEST = 40, B_PATH = 3;
const PAVED = new Set<number>([L.sidewalk, L.concrete, L.asphalt, L.pavers, L.pavers_grey]);
const cache = new WeakMap<Layout, Rounds>();

const whole = (st: Street) => !st.prof && !st.e.hidden && st.e.cls === 'walk' && st.e.kind !== 'steps' && st.vis?.length === 1 && st.vis[0][0] < 0.01 && st.vis[0][1] > st.e.line.len - 0.01;
const liftOf = (hw: number, layer: number) => PATH_Y + (hw > 1.5 ? 0.004 : 0) + (layer === L.pavers ? 0.003 : 0);

function fit(p: XZ[]) {
  const q: XZ[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let k = 0; k < n; k++) q.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  const x = q.reduce((s, v) => s + v[0], 0) / q.length, z = q.reduce((s, v) => s + v[1], 0) / q.length;
  const d = q.map((v) => Math.hypot(v[0] - x, v[1] - z)), r = d.reduce((s, v) => s + v, 0) / d.length;
  return { x, z, r, off: Math.max(...d.map((v) => Math.abs(v - r))) };
}

const ok = (lay: Layout, e: Edge) => e.cls === 'walk' && e.line.len < LONGEST * 0.8 && e.a.edges.length > 1 && e.b.edges.length > 1 && PAVED.has(lay.streets[e.i].s.layer) && whole(lay.streets[e.i]);
const leave = (e: Edge, n: GNode) => { const p = e.line.p[e.a === n ? 1 : e.line.p.length - 2]; return Math.atan2(p[1] - n.z, p[0] - n.x); };
const half = (e: Edge, n: GNode) => e.i * 2 + (e.a === n ? 0 : 1);

function next(lay: Layout, e: Edge, n: GNode) {
  const a0 = leave(e, n);
  let best: Edge | undefined, turn = Infinity;
  for (const q of n.edges) {
    if (q === e || !ok(lay, q)) continue;
    const d = (a0 - leave(q, n) + Math.PI * 4) % (Math.PI * 2);
    if (d < turn) { turn = d; best = q; }
  }
  return best;
}

function trace(lay: Layout, out: Rounds, e0: Edge, n0: GNode) {
  if (out.done[half(e0, n0)]) return;
  let e: Edge | undefined = e0, n = n0, len = 0;
  const edges: Edge[] = [], nodes: GNode[] = [];
  do {
    out.done[half(e, n)] = 1;
    edges.push(e); nodes.push(n); len += e.line.len;
    n = other(e, n); e = next(lay, e, n);
    if (!e || len > LONGEST) return;
  } while (e !== e0 || n !== n0);
  if (new Set(nodes).size < nodes.length) return;
  const pts = edges.flatMap((q, i) => (q.a === nodes[i] ? q.line.p : [...q.line.p].reverse()).slice(0, -1));
  const A = area(pts);
  if (pts.length < 6 || A <= 0 || (4 * Math.PI * A) / (len * len) < 0.85) return;
  const sts = edges.map((q) => lay.streets[q.i]).sort((p, q) => p.e.i - q.e.i), s = sts[0].s, hw = sts[0].e.hw;
  if (sts.some((q) => q.s.layer !== s.layer || Math.abs(q.e.hw - hw) > 0.3 || out.ring.has(q))) return;
  const c = fit(pts);
  if (c.r < 1.5 || c.off > c.r * 0.15) return;
  const zn = lay.zones.at(c.x, c.z);
  if (zn && (zn.hard || zn.water || zn.front)) return;
  if (nodes.some((q) => lay.zones.at(q.x, q.z)?.hard)) return;
  const R: Round = { x: c.x, z: c.z, r: c.r, hw: Math.max(...edges.map((q) => q.hw)), s, host: sts[0], arms: [] };
  for (const m of nodes) for (const q of m.edges) {
    const st = lay.streets[q.i];
    if (sts.includes(st) || q.cls !== 'walk' || q.hidden) continue;
    const k = q.a === m ? 0 : 1, L0 = q.line.len;
    if (!st.vis?.some(([a, b]) => (k ? b > L0 - 0.1 : a < 0.1))) continue;
    const arm = st.prof || q.kind === 'steps' ? null : cutOf(R, st, k);
    if (!arm) return;
    const span = st.vis.find(([a, b]) => (k ? b > L0 - 0.1 : a < 0.1))!, room = span[1] - span[0];
    if (arm.cut > room - 0.3) {
      arm.cut = Math.max(0.1, room - 0.3); arm.straight = false;
      const [x, z] = q.line.at(k ? L0 - arm.cut : arm.cut);
      if (Math.hypot(x - R.x, z - R.z) < R.r + R.hw) return;
    }
    R.arms.push(arm);
  }
  const outer = R.r + R.hw;
  for (const h of lay.g.near(R.x, R.z, outer + 3, (q) => q.cls === 'walk' && !q.hidden)) {
    const st = lay.streets[h.e.i];
    if (sts.includes(st) || h.d > outer + h.e.hw || !st.vis?.some(([a, b]) => h.s > a - 1 && h.s < b + 1)) continue;
    if (!R.arms.some((a) => a.st === st)) return;
  }
  for (const q of sts) out.ring.add(q);
  out.host.set(R.host, R);
  for (const { st, k, cut } of R.arms) { const cuts = out.cut.get(st) ?? [0, 0]; cuts[k] = cut; out.cut.set(st, cuts); }
}

function cutOf(R: Round, st: Street, k: 0 | 1): Arm | null {
  const q = st.e, len = q.line.len, at = (d: number) => q.line.at(k ? len - d : d), outer = R.r + R.hw, sg = k ? 1 : -1;
  let clear = 0;
  for (let d = 0.1; d < Math.min(len - 0.5, outer + 3); d += 0.1) {
    const [x, z, dx, dz] = at(d), ox = x - R.x, oz = z - R.z, far = Math.hypot(ox, oz);
    const side = (o: number) => Math.hypot(ox - dz * o, oz + dx * o);
    if (!clear && Math.min(side(-q.hw), side(q.hw)) > outer + 0.05) clear = d;
    if (!clear || far < outer + 1) continue;
    const fx = dx * sg, fz = dz * sg;
    let straight = -(fx * ox + fz * oz) / far > 0.8;
    for (const o of [-q.hw, q.hw]) {
      const ex = ox - dz * o, ez = oz + dx * o, b = ex * fx + ez * fz, c = ex * ex + ez * ez - outer * outer;
      if (b * b - c < 0 || -b - Math.sqrt(b * b - c) > 4) straight = false;
    }
    for (let t = 0; t < d && straight; t += 0.25) { const [px, pz] = at(t); if (Math.abs((px - x) * dz - (pz - z) * dx) > 0.15) straight = false; }
    return straight ? { st, k, cut: d, straight } : { st, k, cut: clear, straight };
  }
  return clear ? { st, k, cut: clear, straight: false } : null;
}

const roundsOf = (lay: Layout) => {
  let r = cache.get(lay);
  if (!r) cache.set(lay, (r = { host: new Map(), ring: new Set(), cut: new Map(), done: new Uint8Array(lay.g.edges.length * 2) }));
  return r;
};
function look(lay: Layout, R: Rounds, n: GNode) { for (const q of n.edges) if (ok(lay, q)) trace(lay, R, q, n); }
export function listRounds(lay: Layout) {
  const R = roundsOf(lay);
  for (const n of lay.g.nodes) look(lay, R, n);
  return [...R.host.values()];
}

export function outsideRounds(g: Mesh, lay: Layout, st: Street, s0: number, s1: number, lod: number): [number, number] {
  if (lod > 1) return [s0, s1];
  const R = roundsOf(lay);
  look(lay, R, st.e.a); look(lay, R, st.e.b);
  if (R.ring.has(st)) {
    const r = R.host.get(st);
    if (r && s0 < 0.01) draw(g, r, lod);
    return [s0, s0];
  }
  const c = R.cut.get(st);
  return c ? [Math.max(s0, c[0]), Math.min(s1, st.e.line.len - c[1])] : [s0, s1];
}

function lay(g: Mesh, poly: number[][]) {
  const t = g.t, S = t.cell;
  if (t.flat) return g.drape(poly);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const i0 = Math.floor((x0 - t.x0) / S), i1 = Math.floor((x1 - t.x0) / S), j0 = Math.floor((z0 - t.z0) / S), j1 = Math.floor((z1 - t.z0) / S);
  const cell = (p: number[]) => (p[0] - t.x0 + p[1] - t.z0) / S;
  if (i0 === i1 && j0 === j1 && poly.every((p) => Math.floor(cell(p)) === Math.floor(cell(poly[0])))) return g.drape(poly);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const cx = t.x0 + i * S, cz = t.z0 + j * S, d = cx + cz + S;
    const q = clipHalf(clipHalf(clipHalf(clipHalf(poly, 1, 0, cx), -1, 0, -(cx + S)), 0, 1, cz), 0, -1, -(cz + S));
    for (const h of [clipHalf(q, -1, -1, -d), clipHalf(q, 1, 1, d)]) {
      if (h.length < 3) continue;
      const v = g.n;
      for (const p of h) g.gv(p[0], t.at(p[0], p[1]) + p[4], p[1], p[2], p[3]);
      for (let k = 1; k < h.length - 1; k++) g.up(v, v + k, v + k + 1);
    }
  }
}

function draw(g: Mesh, R: Round, lod: number) {
  const lift = liftOf(R.hw, R.s.layer), outer = R.r + R.hw;
  const inner = R.r - R.hw < 0.6 ? 0 : R.r - R.hw;
  const slabs = R.s.layer === L.sidewalk;
  const across = Math.max(1, Math.round((outer - inner) / SLAB)) * SLAB;
  const around = Math.max(6, Math.round((2 * Math.PI * R.r) / SLAB / 2) * 2), n = around * (lod ? 2 : 3);
  const P = (a: number, r: number): XZ => [R.x + Math.cos(a) * r, R.z + Math.sin(a) * r];
  const V = (i: number, r: number, h = lift) => {
    const [x, z] = P((i / n) * Math.PI * 2, r);
    return slabs ? [x, z, ((r - inner) / (outer - inner)) * across, (i / n) * around * SLAB, h] : [x, z, x, z, h];
  };
  g.use(R.s.layer, R.s.tint, 1, B_PATH);
  const mid = (inner + outer) / 2;
  for (let i = 0; i < n; i++) {
    if (inner) lay(g, [V(i, inner), V(i, mid), V(i + 1, mid), V(i + 1, inner)]);
    else lay(g, [[R.x, R.z, slabs ? 0 : R.x, slabs ? ((i + 0.5) / n) * around * SLAB : R.z, lift], V(i, mid), V(i + 1, mid)]);
    lay(g, [V(i, mid), V(i, outer), V(i + 1, outer), V(i + 1, mid)]);
  }
  if (inner && !lod) {
    g.use(L.cast, 0xffffff, 1, B_PATH);
    const E = (i: number, r: number) => { const [x, z] = P((i / n) * Math.PI * 2, r); return [x, z, x, z, lift + 0.004]; };
    for (let i = 0; i < n; i++) lay(g, [E(i, inner), E(i, inner + 0.2), E(i + 1, inner + 0.2), E(i + 1, inner)]);
  }
  for (const a of R.arms) mouth(g, R, a, outer, lod);
}

function mouth(g: Mesh, R: Round, { st, k, cut, straight }: Arm, outer: number, lod: number) {
  const e = st.e, len = e.line.len, at = k ? len - cut : cut, [x, z, dx, dz] = e.line.at(at), sg = k ? 1 : -1;
  const fx = dx * sg, fz = dz * sg, rx = -dz, rz = dx, hw = e.hw, lift = liftOf(hw, st.s.layer);
  const slabs = st.s.layer === L.sidewalk && hw * 2 > SLAB * 0.5, span = Math.max(1, Math.round((hw * 2) / SLAB)) * SLAB;
  const grow = slabs ? Math.sqrt(clamp(span / (hw * 2), 0.7, 1.4)) : 1;
  const W = (f: number, o: number) => {
    const px = x + fx * f + rx * o, pz = z + fz * f + rz * o;
    return [px, pz, slabs ? (o / hw / 2 + 0.5) * span : o, (at + f * sg) * grow, lift];
  };
  const reach = (o: number) => {
    const ox = x + rx * o - R.x, oz = z + rz * o - R.z, b = ox * fx + oz * fz, c = ox * ox + oz * oz - outer * outer, d = b * b - c;
    return d < 0 ? 0 : Math.max(0, -b - Math.sqrt(d));
  };
  g.use(st.s.layer, st.s.tint, 1, B_PATH);
  const N = 6;
  if (!straight) {
    const near = (o: number) => {
      const p = W(0, o), f = outer / Math.hypot(p[0] - R.x, p[1] - R.z) - 1, mx = (p[0] - R.x) * f, mz = (p[1] - R.z) * f;
      return W(mx * fx + mz * fz, o + mx * rx + mz * rz);
    };
    for (let i = 0; i < N; i++) { const a = -hw + (2 * hw * i) / N, b = -hw + (2 * hw * (i + 1)) / N; lay(g, [W(0, a), W(0, b), near(b), near(a)]); }
    return;
  }
  for (let i = 0; i < N; i++) {
    const a = -hw + (2 * hw * i) / N, b = -hw + (2 * hw * (i + 1)) / N;
    lay(g, [W(0, a), W(0, b), W(reach(b), b), W(reach(a), a)]);
  }
  if (lod || st.s.layer !== R.s.layer) return;
  g.use(st.s.layer === L.sidewalk ? L.concrete : st.s.layer, st.s.tint, 1, B_PATH);
  const F = clamp(hw * 0.9, 0.6, 1.6);
  for (const d of [-1, 1]) {
    const f0 = reach(d * hw), c = W(f0, d * hw), a0 = Math.atan2(c[1] - R.z, c[0] - R.x);
    const probe = W(f0, d * (hw + 0.5)), side = Math.sign((c[0] - R.x) * (probe[1] - c[1]) - (c[1] - R.z) * (probe[0] - c[0])) || 1;
    const arc = (t: number): XZ => [R.x + Math.cos(a0 + (side * t) / outer) * outer, R.z + Math.sin(a0 + (side * t) / outer) * outer];
    const end = arc(F);
    if (R.arms.some((o) => o.st !== st && o.st.e.line.project(end[0], end[1])[1] < o.st.e.hw + F)) continue;
    const start = W(Math.max(0, f0 - F), d * hw);
    const Q = (p: number[]) => [p[0], p[1], p[0], p[1], lift];
    const curve = (u: number): XZ => { const w0 = (1 - u) ** 2, w1 = 2 * u * (1 - u), w2 = u * u; return [w0 * start[0] + w1 * c[0] + w2 * end[0], w0 * start[1] + w1 * c[1] + w2 * end[1]]; };
    for (let i = 0; i < 4; i++) {
      const u0 = i / 4, u1 = (i + 1) / 4;
      lay(g, [Q(curve(u0)), Q(curve(u1)), Q(arc(F * u1)), Q(arc(F * u0))]);
    }
  }
}
