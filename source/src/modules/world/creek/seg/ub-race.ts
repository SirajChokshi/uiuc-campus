import { area, bbox, clamp, dist, hash2, inRing, lerp, noise, rng, smooth, Line, segDist } from '../../util.ts';
import { cellOf, inside, pieces } from '../../cuts/shape.ts';
import { piecesOf } from '../patch.ts';
import { capOf, Kit, type V } from '../../infra/kit.ts';
import type { Sink } from '../../infra/types.ts';
import { Axis, Draft, Frame, UP, DOWN, apply, bake, fin, grid, quadK, rect, ibeam, type Fin } from '../../infra/bridges/geo.ts';
import { L as GROUND, SLAB, type LayerId } from '../../surfaces.ts';
import type { Mesh } from '../../mesh.ts';
import { creekWater } from '../water.ts';
import { materials, plants, type Channel, type Creek, type Segment, type Species, type V3, type XZ } from '../kit/index.ts';

const CREAM = fin('tinted', 0xe2cc9e, 1.05, 0.2);
const CAPSTONE = fin('tinted', 0xe0d4bc, 1.0, 0.15);
const CAST = fin('tinted', 0xd8d4c8, 1.05, 0.3);
const STAINLESS = fin('steel', 0xc4c8cc, 1.25, 0.05);
const BLACK = fin('painted', 0x26282a, 1.1, 0.3);
const ROCK = fin('tinted', 0xa9a294, 0.95, 0.5);

type Fn = (s: number) => number;
type H = (x: number, z: number) => number;
const axisOf = (p: XZ[]) => new Axis(new Line(p));
function even(a: number, b: number, step: number) { const n = Math.max(1, Math.ceil((b - a) / step - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)); }
function along(A: Axis, a: number, b: number, step: number) {
  const P = A.line.p, S = A.line.s;
  if (P.length <= 5) return A.stations(a, b, step);
  const cuts = [a];
  for (let i = 1; i + 1 < P.length; i++) {
    if (S[i] <= a + 0.3 || S[i] >= b - 0.3) continue;
    const u = [P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]], v = [P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]];
    if ((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1) < 0.85) cuts.push(S[i]);
  }
  cuts.push(b);
  const out = [a];
  for (let i = 1; i < cuts.length; i++) out.push(...even(cuts[i - 1], cuts[i], step).slice(1));
  return out;
}
const v3 = (p: V): V3 => [p[0], p[1], p[2]];
const face = (k: Kit, a: V, b: V, c: V, d: V, n: V) => k.faceTo(a, b, c, d, n[0], n[1], n[2]);
const faceFrame = (a: XZ, b: XZ, dir: number) => (dir > 0 ? Frame.between(a, b) : Frame.between(b, a));
const ccw = (r: XZ[]) => (area(r) < 0 ? [...r].reverse() : r);

const sunkAt = (x: number, z: number) => creekWater.level('osm:way/1528926494', x, z) !== undefined;

function curve(p: XZ[], step = 1): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    const n = Math.max(1, Math.round(dist(b, c) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (j: number) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

function table(t: number[][]): Fn {
  return (s) => {
    if (s <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) if (s <= t[i][0]) return lerp(t[i - 1][1], t[i][1], (s - t[i - 1][0]) / (t[i][0] - t[i - 1][0]));
    return t[t.length - 1][1];
  };
}

function lineDist(p: XZ[], x: number, z: number) {
  let d = Infinity;
  for (let i = 1; i < p.length; i++) d = Math.min(d, segDist(x, z, p[i - 1], p[i]));
  return d;
}

function mixHex(a: number, b: number, t: number) {
  const ch = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s;
  return ch(16) | ch(8) | ch(0);
}

interface Cover { g?: LayerId; f?: Fin; tint?: number; k?: number }
const lawnTone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);
function coverOn(o: Sink, c: Cover, x: number, z: number, k = 1): Mesh {
  if (!c.g) return apply(o.flat, c.f!, k * (c.k ?? 1));
  const soft = c.g === 'grass' || c.g === 'dirt' || c.g === 'mulch';
  return o.world.g.use(GROUND[c.g], c.tint ?? 0xffffff, (c.k ?? 1) * k * (c.g === 'grass' ? lawnTone(x, z) : 1), soft ? 1 : 2);
}

interface Soup { pos: number[]; idx: number[] }
function sampleRing(ring: XZ[], h: H, g: number): Soup {
  const pos: number[] = [], idx: number[] = [], seen = new Map<number, number>();
  const vert = (x: number, z: number) => {
    const key = Math.round(x * 400) * 1e6 + Math.round(-z * 400);
    let i = seen.get(key);
    if (i === undefined) { i = pos.length / 3; pos.push(x, h(x, z), z); seen.set(key, i); }
    return i;
  };
  const tri = (a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return;
    const cr = (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) - (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]);
    if (Math.abs(cr) < 1e-6) return;
    if (cr < 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  for (const r of pieces(ring)) {
    if (r.length < 3) continue;
    const c = cellOf(r, 0);
    for (let i = Math.floor(c.b.minX / g); i * g < c.b.maxX; i++) for (let j = Math.floor(c.b.minZ / g); j * g < c.b.maxZ; j++) {
      const x0 = i * g, z0 = j * g, x1 = x0 + g, z1 = z0 + g;
      const whole = c.planes.every(([nx, nz, d]) => Math.min(nx * x0, nx * x1) + Math.min(nz * z0, nz * z1) >= d);
      if (whole) { const a = vert(x0, z0), b = vert(x1, z0), e = vert(x1, z1), f = vert(x0, z1); tri(a, b, e); tri(a, e, f); continue; }
      for (const t of [[[x0, z0], [x1, z0], [x1, z1]], [[x0, z0], [x1, z1], [x0, z1]]]) {
        const v = inside(c.planes, t).map((p) => vert(p[0], p[1]));
        for (let k = 1; k + 1 < v.length; k++) tri(v[0], v[k], v[k + 1]);
      }
    }
  }
  return { pos, idx };
}

function drawSoup(o: Sink, { pos: P, idx: I }: Soup, cover: (x: number, z: number, y: number) => Cover, shade: (x: number, y: number, z: number) => number) {
  const N = new Float64Array(P.length);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) for (let e = 0; e < 3; e++) N[v + e] += n[e];
  }
  const made = new Map<Cover, Map<number, number>>();
  for (let i = 0; i < I.length; i += 3) {
    const t = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], m3 = (e: number) => (P[t[0] + e] + P[t[1] + e] + P[t[2] + e]) / 3;
    const cv = cover(m3(0), m3(2), m3(1));
    let ids = made.get(cv);
    if (!ids) made.set(cv, (ids = new Map()));
    for (const v of t) {
      let id = ids.get(v);
      if (id === undefined) {
        const m = coverOn(o, cv, P[v], P[v + 2], shade(P[v], P[v + 1], P[v + 2])), l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1;
        id = m.v(P[v], P[v + 1], P[v + 2], N[v] / l, N[v + 1] / l, N[v + 2] / l, P[v], P[v + 2]);
        ids.set(v, id);
      }
      (cv.g ? o.world.g : o.flat).idx.push(id);
    }
  }
}

function land(c: Creek, ring: XZ[], h: H, cover: (x: number, z: number, y: number) => Cover, o: { cell?: number; shade?: (x: number, y: number, z: number) => number; cut?: boolean; key?: string; trees?: boolean; holes?: XZ[][] } = {}) {
  const cell = o.cell ?? 3, near = o.holes ? tin(ring, o.holes, h, cell) : sampleRing(ring, h, cell);
  const at = c.reshape({ ring, ...near, ...(o.holes ? { y: h, fill: null } : {}), finish: null, edge: null, cutPaths: o.cut ?? true, key: o.key ?? 'grass', trees: o.trees ?? true });
  const b = bbox(ring);
  let far: Soup | undefined;
  c.draw((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, (s) => drawSoup(s, s.lod ? (far ??= sampleRing(ring, h, 30)) : near, cover, o.shade ?? (() => 1)));
  return (x: number, z: number) => { const y = at(x, z); return Number.isNaN(y) ? h(x, z) : y; };
}

function walk(o: Sink, A: Axis, s0: number, s1: number, hw: number, y: Fn, layer: LayerId = 'sidewalk', lift = 0.03, tint = 0xffffff) {
  const g = o.world.g.use(GROUND[layer], tint, 1.05, 3), ss = along(A, s0, s1, o.lod ? 14 : 3);
  const w = layer === 'sidewalk' ? Math.max(1, Math.round((2 * hw) / SLAB)) * SLAB : 2 * hw;
  let prev = -1;
  for (const s of ss) {
    const a = A.xz(s, -hw), b = A.xz(s, hw), h = y(s) + lift, sl = (y(s + 0.5) - y(s - 0.5)), d = A.at(s), l = Math.hypot(sl, 1);
    const id = g.v(a[0], h, a[1], (-d[2] * sl) / l, 1 / l, (-d[3] * sl) / l, 0, s);
    g.v(b[0], h, b[1], (-d[2] * sl) / l, 1 / l, (-d[3] * sl) / l, w, s);
    if (prev >= 0) { g.up(prev, prev + 1, id + 1); g.up(prev, id + 1, id); }
    prev = id;
  }
}

function pave(o: Sink, ring: XZ[], y: number | H, layer: LayerId = 'sidewalk', tint = 0xffffff, k = 1.05, bias = 3) {
  const Y = typeof y === 'number' ? () => y : y, g = o.world.g.use(GROUND[layer], tint, k, bias);
  const ids = ring.map(([x, z]) => g.v(x, Y(x, z), z, 0, 1, 0, x, z));
  for (const [a, b, c] of capOf(ring)) g.up(ids[a], ids[b], ids[c]);
}

class Solid {
  pos: number[] = []; idx: number[] = [];
  quad(a: V, b: V, c: V, d: V) { const i = this.pos.length / 3; this.pos.push(...a, ...b, ...c, ...d); this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  floor(a: V, b: V, c: V, d: V) {
    const ny = (c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2]);
    if (ny >= 0) this.quad(a, b, c, d); else this.quad(a, d, c, b);
  }
  sheet(A: Axis, off: number, y0: Fn, y1: Fn, step = 2, s0 = 0, s1 = A.len) {
    const ss = along(A, s0, s1, step);
    for (let i = 0; i + 1 < ss.length; i++) { const a = ss[i], b = ss[i + 1]; this.quad(A.P(a, off, y0(a)), A.P(b, off, y0(b)), A.P(b, off, y1(b)), A.P(a, off, y1(a))); }
  }
  strip(A: Axis, o0: number, o1: number, y: Fn, step = 2, s0 = 0, s1 = A.len) {
    const ss = along(A, s0, s1, step);
    for (let i = 0; i + 1 < ss.length; i++) { const a = ss[i], b = ss[i + 1]; this.floor(A.P(a, o0, y(a)), A.P(b, o0, y(b)), A.P(b, o1, y(b)), A.P(a, o1, y(a))); }
  }
  done(c: Creek, walkable = true) { c.mesh(this.pos, this.idx, walkable); }
}

function guardLine(c: Creek, A: Axis, off: number, y: Fn, h = 1.1, thick = 0.12, s0 = 0, s1 = A.len) {
  c.wall(along(A, s0, s1, 2.5).map((s) => v3(A.P(s, off, y(s)))), h, thick, 'railing');
}

function stone(k: Kit, f: Frame, u0: number, u1: number, y0: number, y1: number, w: number, look: Fin, seed: number, dim = 1) {
  const h = hash2(seed, 7, 3), warm = hash2(seed, 9, 3), tint = look.tint ?? 0xffffff;
  k.paint(look.id, warm < 0.3 ? mixHex(tint, 0xb8a888, 0.35) : warm > 0.8 ? mixHex(tint, 0xc8c8c4, 0.4) : tint, (look.k ?? 1) * (0.86 + 0.24 * h) * dim, look.wear ?? 0.3);
  k.u0 = h * 7; k.v0 = warm * 5;
  const e = Math.min(0.03, (y1 - y0) * 0.25), N = f.dir(1);
  quadK(k, [f.P(u0, y0, w), f.P(u1, y0, w), f.P(u1, y1 - e, w), f.P(u0, y1 - e, w)], N, [0.8, 0.8, 1.05, 1.05]);
  quadK(k, [f.P(u0, y1 - e, w), f.P(u1, y1 - e, w), f.P(u1, y1, w - 0.02), f.P(u0, y1, w - 0.02)], [N[0], 0.8, N[2]], [1.15, 1.15, 1.1, 1.1]);
  k.u0 = 0; k.v0 = 0;
}

function ashlar(k: Kit, f: Frame, u0: number, u1: number, y0: number, y1: number, w: number, look: Fin, seed: number, course = 0.24, water = -1e9) {
  if (y1 - y0 < 0.06) return;
  const R = rng(seed), n = Math.max(1, Math.round((y1 - y0) / course));
  for (let r = 0; r < n; r++) {
    const a = lerp(y0, y1, r / n), b = lerp(y0, y1, (r + 1) / n), dim = lerp(0.6, 1, smooth(0, 0.6, a - water));
    let u = u0, first = true;
    while (u < u1 - 0.02) {
      let l = (first && r % 2 ? 0.3 : 0.45) + R() * 0.6;
      first = false;
      if (u1 - (u + l) < 0.25) l = u1 - u;
      stone(k, f, u + 0.01, u + l - 0.01, a + 0.012, b, w + R() * 0.015, look, seed * 31 + Math.round(u * 50) + r * 977, dim);
      u += l;
    }
  }
}

function wet(k: Mesh, from: number, level: number, reach = 0.6) {
  bake(k, from, (x, y, z) => {
    const t = 1 - smooth(0, reach * (0.7 + 0.6 * noise(x / 1.3, z / 1.3, 11)), y - level);
    return [1 - 0.45 * t, 1 - 0.4 * t, 1 - 0.5 * t];
  });
}

function stoneWall(o: Sink, A: Axis, top: Fn, foot: (s: number, d: number) => number, seed: number, o2: { w?: number; faces?: number[]; water?: number; s0?: number; s1?: number; deep?: number } = {}) {
  const near = o.lod === 0, d = new Draft(A, o.flat), hw = (o2.w ?? 0.5) / 2, cap = 0.1, s0 = o2.s0 ?? 0, s1 = o2.s1 ?? A.len;
  const ss = along(A, s0, s1, near ? 4 : 40), i0 = o.flat.n;
  d.use(o.near ? CREAM : fin('stone', 0xf4e4c4, 1.35, 0.3), o.near ? 0.62 : 1);
  d.loft(ss, (s) => { const y = top(s); return [[hw - 0.03, foot(s, 1) - y - 0.15, 0.7], [hw - 0.03, -cap, 1], [-hw + 0.03, -cap, 1], [-hw + 0.03, foot(s, -1) - y - 0.15, 0.7]]; }, top, { open: true });
  if (near) for (const e of [0, 1]) { const s = e ? s1 : s0, y = top(s), [, , dx, dz] = A.at(s), g = e ? 1 : -1; face(o.flat, A.P(s, -hw, foot(s, -1) - 0.15), A.P(s, hw, foot(s, 1) - 0.15), A.P(s, hw, y - cap), A.P(s, -hw, y - cap), [dx * g, 0, dz * g]); }
  if (o2.water !== undefined) wet(o.flat, i0, o2.water);
  d.use(CAPSTONE);
  if (near || s1 - s0 > 8) d.loft(ss, () => (near ? [[hw + 0.03, -cap, 0.8], [hw + 0.03, 0, 1.05], [-hw - 0.03, 0, 1.05], [-hw - 0.03, -cap, 0.8]] : [[hw, 0, 1.05], [-hw, 0, 1.05]]), top, { open: true });
  if (near) for (const e of [0, 1]) { const s = e ? s1 : s0, y = top(s); face(o.flat, A.P(s, -hw - 0.03, y - cap), A.P(s, hw + 0.03, y - cap), A.P(s, hw + 0.03, y), A.P(s, -hw - 0.03, y), d.fwd(s, e ? 1 : -1)); }
  if (!o.near) return;
  const cs = along(A, s0, s1, 2);
  for (let i = 0; i + 1 < cs.length; i++) {
    const a = A.xz(cs[i]), b = A.xz(cs[i + 1]), L = dist(a, b), k = o.fine(a[0], a[1]), m = (cs[i] + cs[i + 1]) / 2, y = Math.max(top(cs[i]), top(cs[i + 1]));
    for (const dir of o2.faces ?? [-1, 1]) {
      const lo = Math.max(foot(m, dir), y - (o2.deep ?? 1.6), (o2.water ?? -1e9) - 0.1);
      const ta = top(cs[i]) - cap, tb = top(cs[i + 1]) - cap;
      if (Math.abs(ta - tb) > 0.06 && o2.water === undefined) { slopedAshlar(k, faceFrame(a, b, dir), L, lo - 0.05, dir > 0 ? ta : tb, dir > 0 ? tb : ta, seed + i * 13 + dir, hw - 0.035); continue; }
      ashlar(k, faceFrame(a, b, dir), -0.01, L + 0.01, lo - 0.05, y - cap, hw - 0.005, CREAM, seed + i * 13 + dir, 0.22, o2.water);
    }
    if (i % 2 === 1) {
      k.paint('tinted', 0xa89e8c, 0.9, 0.2);
      const s = cs[i], t = top(s) + 0.004;
      face(k, A.P(s - 0.005, -hw, t), A.P(s + 0.005, -hw, t), A.P(s + 0.005, hw, t), A.P(s - 0.005, hw, t), UP);
    }
  }
}

function pipeRail(o: Sink, A: Axis, off: number, base: Fn, h = 0.9, o2: { look?: Fin; every?: number; mid?: boolean; s0?: number; s1?: number } = {}) {
  const near = o.lod === 0, k = o.mid, r = 0.024, look = o2.look ?? STAINLESS, s0 = o2.s0 ?? 0, s1 = o2.s1 ?? A.len;
  apply(k, look);
  const ss = along(A, s0, s1, near ? 5 : 40);
  if (!near) { if (o2.look && s1 - s0 > 12) for (let i = 0; i + 1 < ss.length; i++) { const a = ss[i], b = ss[i + 1]; wire(k, A, off, a, b, base(a) + h - 0.06, base(a) + h + 0.04, base(b) + h - 0.06, base(b) + h + 0.04); } return; }
  k.pipe(ss.map((s) => A.P(s, off, base(s) + h)), r * 1.2, 3);
  if (o2.mid) for (let i = 0; i + 1 < ss.length; i++) { const a = ss[i], b = ss[i + 1]; wire(k, A, off, a, b, base(a) + h * 0.5 - 0.02, base(a) + h * 0.5 + 0.02, base(b) + h * 0.5 - 0.02, base(b) + h * 0.5 + 0.02); }
  const n = Math.max(1, Math.round((s1 - s0) / (o2.every ?? 3.5)));
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n), y = base(s), p = A.P(s, off, y);
    k.tube([p[0], y - 0.05, p[2]], [p[0], y + h, p[2]], 0.03, 3);
    if (o.near) {
      const f = apply(o.fine(p[0], p[2]), look, 0.9);
      f.tube([p[0], y - 0.01, p[2]], [p[0], y + 0.03, p[2]], 0.07, 6, 0.03);
    }
  }
}

function wire(k: Kit, A: Axis, off: number, s0: number, s1: number, a0: number, a1: number, b0: number, b1: number) {
  const q = [A.P(s0, off, a0), A.P(s1, off, b0), A.P(s1, off, b1), A.P(s0, off, a1)], m = A.side(s0);
  k.faceTo(q[0], q[1], q[2], q[3], m[0], 0, m[1]);
  k.faceTo(q[0], q[1], q[2], q[3], -m[0], 0, -m[1]);
}

function guard(o: Sink, A: Axis, off: number, y: Fn, h = 1.1, o2: { s0?: number; s1?: number; look?: Fin } = {}) {
  const near = o.lod === 0, look = o2.look ?? BLACK, s0 = o2.s0 ?? 0, s1 = o2.s1 ?? A.len, k = apply(o.mid, look);
  const ss = along(A, s0, s1, near ? 8 : 40);
  if (near) k.pipe(ss.map((s) => A.P(s, off, y(s) + h)), 0.035, 3);
  for (let i = 0; i + 1 < ss.length; i++) {
    const a = ss[i], b = ss[i + 1], ya = y(a), yb = y(b);
    if (!near) { wire(k, A, off, a, b, ya + h - 0.1, ya + h, yb + h - 0.1, yb + h); continue; }
    apply(o.flat, look, 1.3);
    wire(o.flat, A, off, a, b, ya + 0.1, ya + 0.14, yb + 0.1, yb + 0.14);
  }
  if (!near) return;
  const n = Math.max(1, Math.round((s1 - s0) / 3.5));
  for (let i = 0; i <= n; i++) { const s = lerp(s0, s1, i / n); k.tube(A.P(s, off, y(s) - 0.05), A.P(s, off, y(s) + h), 0.04, 3); }
  if (!o.near) return;
  for (let i = 0; i < n; i++) {
    const a = lerp(s0, s1, i / n), b = lerp(s0, s1, (i + 1) / n), ya = y(a), yb = y(b), p = A.xz(a), f = apply(o.fine(p[0], p[1]), look, 1.3);
    for (let t = 0.35; t < h - 0.1; t += 0.25) wire(f, A, off, a, b, ya + t, ya + t + 0.014, yb + t, yb + t + 0.014);
    for (let s = a + 0.3; s < b - 0.1; s += 0.3) { const t = lerp(ya, yb, (s - a) / (b - a)); wire(f, A, off, s, s + 0.012, t + 0.12, t + h, t + 0.12, t + h); }
  }
}

const COOL = fin('tinted', 0xa9b0bc, 1.05, 0.3);

function castWall(o: Sink, A: Axis, dir: number, ground: Fn, top: Fn, seed: number, o2: { band?: number; look?: Fin; plain?: boolean; s0?: number; s1?: number; thick?: number; deep?: number } = {}) {
  const near = o.lod === 0, k = o.flat, band = o2.plain ? 0.12 : o2.band ?? 1.25, look = o2.look ?? (o2.plain ? CAST : COOL), s0 = o2.s0 ?? 0, s1 = o2.s1 ?? A.len, th = o2.thick ?? 0.45;
  const ss = along(A, s0, s1, near ? (o2.deep ? 2.5 : 5) : 40);
  const tone = (s: number, y: number): V => {
    const g = ground(s), t = top(s), p = A.xz(s);
    let v = 0.92 + 0.14 * noise(p[0] / 3 + p[1] / 3, y / 2.2, seed);
    const damp = 1 - smooth(0, 0.5 + 0.6 * noise(s / 2.5, 1, seed), y - g);
    const streak = Math.max(0, noise(s * 1.3, 5, seed) - 0.6) * 1.4 * smooth(t - 3, t - band, y);
    v *= (1 - 0.32 * damp) * (1 - 0.25 * streak);
    return [v * (1 - 0.04 * damp), v, v * (1 - 0.12 * damp)];
  };
  apply(k, look);
  const rows = near ? 2 : 1, c = k.c.slice(), i0 = k.n;
  for (const s of ss) {
    const g = ground(s) - (o2.deep ?? 0.4), t = Math.max(g + 0.05, top(s) - band + 0.02), m = A.side(s), ml = Math.hypot(m[0], m[1]) || 1, p = A.xz(s);
    for (let j = 0; j <= rows; j++) {
      const y = lerp(g, t, j / rows), q = tone(s, y), id = k.v(p[0], y, p[1], (m[0] / ml) * dir, 0, (m[1] / ml) * dir, s, y) * 4;
      for (let e = 0; e < 3; e++) k.col[id + e] = Math.min(255, c[e] * q[e]);
    }
  }
  for (let i = 0; i + 1 < ss.length; i++) for (let j = 0; j < rows; j++) {
    const a = i0 + i * (rows + 1) + j, b = a + rows + 1;
    if (dir > 0) k.idx.push(a, b, b + 1, a, b + 1, a + 1); else k.idx.push(a, b + 1, b, a, a + 1, b + 1);
  }
  const d = new Draft(A, o.flat), bs = along(A, s0, s1, near ? 6 : 40);
  const sweep = (q: number[][]) => { const r = q.map(([f, h, v]) => [dir * f, h, v]); if (dir < 0) r.reverse(); d.loft(bs, () => r, top, { open: true }); };
  if (!o2.plain) {
    d.use(fin('tinted', 0xd4d0cc, 1.08, 0.2));
    sweep(near ? [[0, -band, 0.55], [0.16, -band, 0.85], [0.16, -band + 0.42, 1.05], [0.01, -band + 0.42, 0.95], [0.01, -0.12, 1]] : [[0.03, -band, 0.9], [0.03, -0.12, 1]]);
  }
  d.use(fin('tinted', 0xd8d4cc, 1.1, 0.2));
  sweep(near ? [[0.09, -0.12, 0.85], [0.09, 0.06, 1.05], [-th - 0.05, 0.06, 1.05], [-th - 0.05, -(o2.deep ?? 0.8), 0.8]] : [[0.05, -0.12, 0.9], [0.05, 0.06, 1.05], [-th - 0.05, 0.06, 1.05]]);
  if (!near || o2.plain) return;
  const n = Math.max(1, Math.round((s1 - s0) / 2.4)), pw = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * pw, b = a + pw, pa = A.xz(a), pb = A.xz(b), f = faceFrame(pa, pb, dir), L = dist(pa, pb), N = f.dir(1);
    const curved = !A.straight && A.line.p.length > 5;
    const onWall = (u: number, y: number, w: number) => (curved ? A.P(dir > 0 ? a + (u / L) * pw : b - (u / L) * pw, dir * (w + 0.03), y) : f.P(u, y, w));
    const t = Math.min(top(a), top(b)) - band, g = Math.max(ground(a), ground(b));
    const m = A.side(a);
    if (i && t > g && o.near) face(apply(o.fine(pa[0], pa[1]), look, 0.62), A.P(a - 0.015, dir * 0.01, g), A.P(a + 0.015, dir * 0.01, g), A.P(a + 0.015, dir * 0.01, top(a) - band), A.P(a - 0.015, dir * 0.01, top(a) - band), [m[0] * dir, 0, m[1] * dir]);
    if (!o.near) continue;
    const fk = o.fine(pa[0], pa[1]);
    const relief = (y0: number, y1: number, w: number, lk: Fin, v: number) => {
      const rowsN = Math.floor((y1 - y0 + 0.08) / 0.4), rh = (y1 - y0) / Math.max(1, rowsN), cols = Math.max(1, Math.round(L / 0.48)), cw = L / cols;
      apply(fk, lk, v);
      const R0 = Math.min(cw, rh) * 0.52;
      for (let r = 0; r < rowsN; r++) for (let q = 0; q < cols; q++) {
        const u = (q + 0.5) * cw + (r % 2 ? 0.05 : -0.05), y = y1 - (r + 0.5) * rh, m = (q + r) % 2 ? 1 : -1;
        const at = (t: number, e: number) => { const an = -0.4 + t * 4.8, rad = R0 * (lerp(0.95, 0.35, t) + e * lerp(0.3, 0.15, t)); return onWall(u + m * Math.cos(an) * rad, y + Math.sin(an) * rad, w + (e > 0 ? 0.004 : 0.03)); };
        for (let t = 0; t < 4; t++) {
          const a0 = t / 4, a1 = (t + 1) / 4, s0 = 0.85 + 0.3 * Math.sin(-0.4 + a0 * 4.8), s1 = 0.85 + 0.3 * Math.sin(-0.4 + a1 * 4.8);
          quadK(fk, [at(a0, 1), at(a1, 1), at(a1, -1), at(a0, -1)], N, [s0, s1, 1.12, 1.12]);
        }
      }
    };
    relief(Math.max(top(a), top(b)) - band + 0.42, Math.min(top(a), top(b)) - 0.12, 0.012, fin('tinted', 0xd4d0cc, 1.08, 0.2), 1);
    const lo = Math.max(g + 0.6, t - 1.6);
    relief(lo, t, 0.004, look, tone(a + pw / 2, (t + lo) / 2)[1]);
    if (t - 1.22 > g && !curved) { apply(fk, look, 0.6); face(fk, f.P(0, t - 1.22, 0.01), f.P(L, t - 1.22, 0.01), f.P(L, t - 1.19, 0.01), f.P(0, t - 1.19, 0.01), N); }
  }
}

function rockShape(k: Kit, seed: number, look: Fin, NU = 7, NV = 3, flat = 0.75) {
  const R = rng(seed);
  apply(k, look);
  const cuts = Array.from({ length: 11 }, (_, i) => {
    const a = i * 2.4 + R(), y = -0.3 + (i / 10) * 1.25 + (R() - 0.5) * 0.2, r = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y)));
    return { n: [Math.cos(a) * r, Math.min(1, y), Math.sin(a) * r], d: 0.5 + R() * 0.35 };
  });
  const P: V[][] = [];
  for (let j = 0; j <= NV; j++) {
    P.push([]);
    for (let i = 0; i < NU; i++) {
      if (j === NV && i) { P[j].push(P[j][0]); continue; }
      const el = lerp(-0.5, 1.1, j / (NV - 1)), az = (i / NU) * Math.PI * 2 + j * 0.37, c = j === NV ? 0 : Math.cos(el);
      const d = [Math.cos(az) * c, j === NV ? 1 : Math.sin(el), Math.sin(az) * c];
      let t = 1.3;
      for (const q of cuts) { const s = d[0] * q.n[0] + d[1] * q.n[1] + d[2] * q.n[2]; if (s > 0.1) t = Math.min(t, q.d / s); }
      P[j].push([d[0] * t * 1.2, d[1] * t * flat + 0.15, d[2] * t]);
    }
  }
  const i0 = k.n;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = P[j][i], b = P[j][(i + 1) % NU], c = P[j + 1][(i + 1) % NU], d = P[j + 1][i];
    const out = (p: V, q: V, r: V) => [(p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3 + 0.1, (p[2] + q[2] + r[2]) / 3];
    k.tri(a, b, c, out(a, b, c));
    if (j < NV - 1) k.tri(a, c, d, out(a, c, d));
  }
  bake(k, i0, (_x, y, _z, _nx, ny) => { const v = lerp(0.55, 1.08, smooth(-0.3, 0.6, y)) * (0.92 + 0.1 * ny); return [v, v, v]; });
}

interface Rock { x: number; y: number; z: number; r: number; yaw: number; i: number; k: number; big?: boolean }
function drawRocks(c: Creek, rocks: Rock[], level: H, look: Fin = ROCK) {
  if (!rocks.length) return;
  const shapes = [0, 1, 2, 3].map((i) => { const k = new Kit(c.M.t); rockShape(k, 40 + i * 7, look, 7, 3); return k; });
  const small = [0, 1, 2].map((i) => { const k = new Kit(c.M.t); rockShape(k, 90 + i * 5, look, 5, 2, 0.65); return k; });
  const groups = new Map<string, Rock[]>();
  for (const r of rocks) { const key = `${Math.floor(r.x / 256)},${Math.floor(r.z / 256)}`; (groups.get(key) ?? groups.set(key, []).get(key)!).push(r); }
  for (const list of groups.values()) c.draw(list[0].x, list[0].z, (o) => {
    if (o.lod) return;
    for (const r of list) {
      if (!r.big && !o.near) continue;
      const k = r.big ? o.flat : o.fine(r.x, r.z), i0 = k.n;
      k.stamp(r.big || r.r > 0.45 ? shapes[r.i % 4] : small[r.i % 3], r.x, r.y, r.z, r.yaw, r.r, r.k);
      wet(k, i0, level(r.x, r.z), 0.35);
    }
  });
}

function headwall(o: Sink, f: Frame, a: number, b: number, u0: number, u1: number, level: number, crown: number, top: number, deep = 2, look: Fin = CAST, ch = 0.35, buried = false) {
  const k = o.big, near = o.lod === 0, N = f.dir(1), lo = level - 0.6, back = -deep, P = (u: number, y: number, w = 0) => f.P(u, y, w), i0 = k.n;
  apply(k, look);
  f.prism(k, [[a, lo], [u0, lo], [u0, crown - ch], [u0 + ch, crown], [u1 - ch, crown], [u1, crown - ch], [u1, lo], [b, lo], [b, top], [a, top]], -0.5, 0, false);
  if (buried) face(k, P(a, lo, -0.5), P(b, lo, -0.5), P(b, top, -0.5), P(a, top, -0.5), f.dir(-1));
  else face(k, P(u0 - 0.3, top - 0.02, -0.5), P(u1 + 0.3, top - 0.02, -0.5), P(u1 + 0.3, top - 0.02, back - 0.2), P(u0 - 0.3, top - 0.02, back - 0.2), UP);
  wet(k, i0, level, 0.7);
  const ring = [[u0, lo], [u0, crown - ch], [u0 + ch, crown], [u1 - ch, crown], [u1, crown - ch], [u1, lo]];
  const cu = (u0 + u1) / 2, cy = (lo + crown) / 2, n = near ? 3 : 1;
  apply(k, look, 0.9);
  for (let i = 0; i + 1 < ring.length; i++) for (let j = 0; j < n; j++) {
    const p = ring[i], q = ring[i + 1], w0 = (back * j) / n, w1 = (back * (j + 1)) / n, mu = cu - (p[0] + q[0]) / 2, my = cy - (p[1] + q[1]) / 2;
    const q0 = lerp(0.7, 0.12, j / n), q1 = lerp(0.7, 0.12, (j + 1) / n);
    quadK(k, [P(p[0], p[1], w0), P(q[0], q[1], w0), P(q[0], q[1], w1), P(p[0], p[1], w1)], [f.ax * mu, my, f.az * mu], [q0, q0, q1, q1]);
  }
  k.paint('matte', 0x0c0c0b, 0.6, 0);
  face(k, P(u0, lo, back), P(u1, lo, back), P(u1, crown, back), P(u0, crown, back), N);
  apply(k, fin('tinted', 0xd6d1c7, 1.08, 0.2));
  f.box(k, a - 0.05, b + 0.05, top - 0.12, top + 0.06, -0.56, 0.09, near ? 0.025 : 0);
  if (near) {
    apply(o.mid, look, 1.08);
    const c = 0.2;
    f.prism(o.mid, [[u0 - c, lo], [u0, lo], [u0, crown - ch], [u0 + ch, crown], [u1 - ch, crown], [u1, crown - ch], [u1, lo], [u1 + c, lo], [u1 + c, crown - ch + c * 0.4], [u1 - ch + c * 0.4, crown + c], [u0 + ch - c * 0.4, crown + c], [u0 - c, crown - ch + c * 0.4]], 0, 0.06, false);
  }
}

function steps(o: Sink, f: Frame, u0: number, u1: number, y0: number, n: number, rise: number, run: number, look: Fin = CAST) {
  const k = o.flat, N = f.dir(1);
  apply(k, look);
  if (o.lod) { face(k, f.P(u0, y0, 0), f.P(u1, y0, 0), f.P(u1, y0 + n * rise, -n * run), f.P(u0, y0 + n * rise, -n * run), UP); return; }
  for (let i = 0; i < n; i++) {
    const w = -i * run, y = y0 + (i + 1) * rise, lo = y - rise - (i ? 0 : 0.3);
    quadK(k, [f.P(u0, lo, w), f.P(u1, lo, w), f.P(u1, y, w), f.P(u0, y, w)], N, [0.6, 0.6, 0.95, 0.95]);
    quadK(k, [f.P(u0, y, w), f.P(u1, y, w), f.P(u1, y, w - run), f.P(u0, y, w - run)], UP, [1.08, 1.08, 0.85, 0.85]);
  }
}

function lampPost(c: Creek, x: number, z: number, y = c.ground(x, z)) {
  c.post(x, y, z, 0.1, 4, 'lamp');
  c.light({ x, y: y + 3.9, z, color: 0xffd9a8, power: 1.5, range: 15 });
  c.draw(x, z, (o) => {
    const k = apply(o.mid, BLACK), seg = o.lod ? 3 : 5;
    k.tube([x, y - 0.2, z], [x, y + 3.9, z], 0.055, seg, 0.045);
    if (o.lod) return;
    k.paint('lamp', 0xffe2b8, 1, 0);
    k.tube([x, y + 3.9, z], [x, y + 4.15, z], 0.1, seg, 0.14);
    apply(k, BLACK);
    k.lathe(x, y + 4.15, z, [[0, 0], [0.32, 0.02], [0.05, 0.1]], 6);
  });
}

function sweep(d: Draft, ss: number[], dir: number, sec: number[][] | ((s: number) => number[][]), y: Fn) {
  const turn = (q: number[][]) => { const r = q.map(([f, h, v]) => [dir * f, h, v ?? 1]); return dir > 0 ? r : r.reverse(); };
  d.loft(ss, (s) => turn(typeof sec === 'function' ? sec(s) : sec), y, { open: true });
}

const panel = (k: Kit, f: Frame, u0: number, u1: number, y0: number, y1: number, w = 0, lo = 0.8, hi = 1) => quadK(k, [f.P(u0, y0, w), f.P(u1, y0, w), f.P(u1, y1, w), f.P(u0, y1, w)], f.dir(1), [lo, lo, hi, hi]);

function stoneFace(o: Sink, a: XZ, b: XZ, y0: number, y1: number, seed: number, y2 = y1) {
  const f = Frame.between(a, b), L = dist(a, b);
  apply(o.flat, o.near ? CREAM : fin('stone', 0xf4e4c4, 1.35, 0.3), o.near ? 0.62 : 1);
  quadK(o.flat, [f.P(0, y0), f.P(L, y0), f.P(L, y2), f.P(0, y1)], f.dir(1), [0.7, 0.7, 1, 1]);
  if (o.lod) return;
  apply(o.mid, CAPSTONE);
  o.mid.strut(f.P(0, y1 - 0.06, -0.15), f.P(L, y2 - 0.06, -0.15), 0.4, 0.14);
  if (!o.near) return;
  if (Math.abs(y2 - y1) > 0.05) { slopedAshlar(o.fine(...f.xz(L / 2)), f, L, Math.max(y0, Math.min(y1, y2) - 4.2), y1 - 0.12, y2 - 0.12, seed); return; }
  const n = Math.ceil(L / 4);
  for (let i = 0; i < n; i++) {
    const u0 = (L * i) / n, u1 = (L * (i + 1)) / n;
    ashlar(o.fine(...f.xz(u0)), f, u0, u1, Math.max(y0, Math.min(y1, y2) - 4.2), Math.min(lerp(y1, y2, i / n), lerp(y1, y2, (i + 1) / n)) - 0.12, 0.03, CREAM, seed + i * 17, 0.3);
  }
}

function slopedAshlar(k: Kit, f: Frame, L: number, y0: number, ya: number, yb: number, seed: number, w0 = 0) {
  const R = rng(seed), N = f.dir(1), top = (u: number) => lerp(ya, yb, u / L), hi = Math.max(ya, yb);
  for (let y = y0, r = 0; y < hi - 0.05; y += 0.3, r++) {
    for (let u = r % 2 ? -0.4 : 0; u < L - 0.02;) {
      const l = 0.6 + R() * 0.7, a = Math.max(0, u) + 0.012, b = Math.min(L, u + l) - 0.012, h = R(), warm = R();
      u += l;
      const ta = Math.min(y + 0.3, top(a)), tb = Math.min(y + 0.3, top(b));
      if (Math.max(ta, tb) < y + 0.04) continue;
      k.paint('tinted', warm < 0.3 ? mixHex(0xe2cc9e, 0xb8a888, 0.35) : warm > 0.8 ? mixHex(0xe2cc9e, 0xc8c8c4, 0.4) : 0xe2cc9e, 1.05 * (0.86 + 0.24 * h), 0.2);
      k.u0 = h * 7; k.v0 = warm * 5;
      const w = w0 + 0.03 + h * 0.015;
      quadK(k, [f.P(a, y + 0.012, w), f.P(b, y + 0.012, w), f.P(b, Math.max(y + 0.02, tb), w), f.P(a, Math.max(y + 0.02, ta), w)], N, [0.8, 0.8, 1.1, 1.1]);
    }
  }
  k.u0 = 0; k.v0 = 0;
}

function mat(name: materials.CreekMatRef, k = 1): Fin { const m = materials.creekMat(name); return fin(m.layer, m.tint, m.k * k, m.wear); }

const CULV = { seam: -828.8, south: -824.8, north: -833.2, w0: 1575.4, w1: 1579.8, p0: 1580.5, p1: 1585.0, floor: -7.15, crown: -4.15, top: -2.2, level: -7.715, bed: -8.0 };

const DIGITS: Record<string, string> = { 1: 'bc', 9: 'abcfg', 6: 'acdefg' };
function digits(k: Kit, f: Frame, text: string, u: number, y: number, h: number) {
  const w = h * 0.55, t = h * 0.16, gap = h * 0.8;
  [...text].forEach((ch, i) => {
    const x = u + (i - text.length / 2) * gap + gap * 0.15, m = y + h / 2;
    const seg: Record<string, number[]> = { a: [0, h - t, w, h], b: [w - t, m - y, w, h], c: [w - t, 0, w, m - y], d: [0, 0, w, t], e: [0, 0, t, m - y], f: [0, m - y, t, h], g: [0, m - y - t / 2, w, m - y + t / 2] };
    for (const s of DIGITS[ch]) { const q = seg[s]; panel(k, f, x + q[0], x + q[2], y + q[1], y + q[3], 0.012, 1, 1); }
  });
}

function culvert(c: Creek, solid: Solid, south: boolean, alone: boolean, floor: Fn) {
  const { w0, w1, p0, p1, top, level, bed, seam } = CULV, crown = Math.max(CULV.crown, Math.max(floor(CULV.seam), floor(south ? CULV.south : CULV.north)) + 2.2);
  const z0 = south ? CULV.south : CULV.north, za = Math.min(z0, seam), zb = Math.max(z0, seam), g = south ? -1 : 1;
  const pc = crown, mid = (w1 + p0) / 2;
  const G0 = new Ground();
  G0.flat(w0, za, w1, zb, bed);
  G0.q([w1, floor(za), za], [p1, floor(za), za], [p1, floor(zb), zb], [w1, floor(zb), zb]);
  G0.lay(c, boxR(w0, za, p1, zb));
  const T = Math.max(top, pc + 0.8);
  c.platform(boxR(w0 - 0.4, za, p1 + 0.4, zb), T);
  const over = axisOf([[w0 - 0.2, z0 + g * 0.3], [p1 + 0.2, z0 + g * 0.3]]);
  guardLine(c, over, 0, () => T, 1.15, 0.15);
  const flanks = [w0 - 0.2, p1 + 0.2].filter((x) => T - c.grade(x + Math.sign(x - 1580) * 1.5, (za + zb) / 2) > 0.8).map((x) => axisOf([[x, z0 + g * 0.3], [x, seam]]));
  for (const A of flanks) guardLine(c, A, 0, () => T, 1.15, 0.15);
  const wallAt = (x: number, lo: number, hi: number) => solid.quad([x, lo, za], [x, lo, zb], [x, hi, zb], [x, hi, za]);
  wallAt(w0, bed - 0.2, T); wallAt(w1, bed - 0.2, pc); wallAt(p0, floor(z0) - 0.2, pc); wallAt(p1, floor(z0) - 0.2, T);
  solid.quad([w1, bed - 0.2, z0], [p0, bed - 0.2, z0], [p0, pc, z0], [w1, pc, z0]);
  if (alone) solid.quad([w0, bed - 0.2, seam], [w1, bed - 0.2, seam], [w1, crown, seam], [w0, crown, seam]);
  c.light({ x: (p0 + p1) / 2, y: pc - 0.2, z: (za + zb) / 2, color: 0xffe0b0, power: 1.0, range: 8 });

  c.draw(1580, (za + zb) / 2, (o) => {
    const f = new Frame(0, z0, south ? 1 : -1, 0), U = (x: number) => (south ? x : -x);
    const look = south ? fin('tinted', 0xc4c2ba, 1.05, 0.35) : fin('tinted', 0xa8a69e, 0.95, 0.6);
    const k = o.big, ch = 0.55, lo = bed - 0.5, i0 = k.n;
    for (const A of o.lod ? [over] : [over, ...flanks]) pipeRail(o, A, 0, () => T + 0.06, 1.05, { mid: true, look: fin('painted', 0x6e3a2c, 1.05, 0.7) });
    apply(o.flat, fin('ballast', 0xffffff, 0.8));
    face(o.flat, [w0 - 0.4, T, za], [p1 + 0.4, T, za], [p1 + 0.4, T, zb], [w0 - 0.4, T, zb], UP);
    apply(o.mid, look, 0.9);
    for (const [x, e] of [[w0 - 0.4, -1], [p1 + 0.4, 1]]) face(o.mid, [x, c.grade(x, za) - 1, za], [x, c.grade(x, zb) - 1, zb], [x, T, zb], [x, T, za], [e, 0, 0]);
    const cells = [[w0, w1, crown], [p0, p1, pc]].map(([a, b, h]) => [Math.min(U(a), U(b)), Math.max(U(a), U(b)), h]).sort((a, b) => a[0] - b[0]);
    const A = cells[0][0] - 1.3, B = cells[1][1] + 1.3, el: number[][] = [[A, lo]];
    for (const [a, b, h] of cells) el.push([a, lo], [a, h - ch], [a + ch, h], [b - ch, h], [b, h - ch], [b, lo]);
    el.push([B, lo], [B, T], [A, T]);
    apply(k, look);
    f.prism(k, el, -0.7, 0, false);
    wet(k, i0, level, 0.8);
    apply(o.mid, look, 0.95);
    f.box(o.mid, A - 0.05, B + 0.05, T - 0.45, T + 0.08, -0.75, 0.12, 0, true);
    if (south && !o.lod) {
      const m = U(mid), y = Math.min(crown + 0.3, T - 1.0);
      apply(o.flat, look, 1.15); panel(o.flat, f, m - 0.7, m + 0.7, y, y + 0.52, 0.006, 1, 1);
      apply(o.flat, look, 0.4); digits(o.flat, f, '1916', m, y + 0.08, 0.36);
    }
    const n = o.lod ? 1 : 2;
    apply(o.flat, fin('tinted', 0xb8b6ae, 1, 0.4));
    for (const [a, b, l, h] of [[w0, w1, bed - 0.3, crown], [p0, p1, floor(z0) - 0.1, pc]]) {
      const ring = [[a, l], [a, h - ch], [a + ch, h], [b - ch, h], [b, h - ch], [b, l]], cx = (a + b) / 2, cy = (l + h) / 2;
      const sh = (t: number) => lerp(0.85, alone && a === w0 ? 0.15 : 0.55, t);
      for (let i = 0; i + 1 < ring.length; i++) for (let j = 0; j < n; j++) {
        const p = ring[i], q = ring[i + 1], t0 = j / n, t1 = (j + 1) / n, P = lerp(z0, seam, t0), Q = lerp(z0, seam, t1);
        quadK(o.flat, [[p[0], p[1], P], [q[0], q[1], P], [q[0], q[1], Q], [p[0], p[1], Q]], [cx - (p[0] + q[0]) / 2, cy - (p[1] + q[1]) / 2, 0], [sh(t0), sh(t0), sh(t1), sh(t1)]);
      }
    }
    slab(o, boxR(p0, za, p1, zb), (_x, z) => floor(z) + 0.01, 0.9);
    apply(o.flat, fin('ballast', 0xffffff, 0.55));
    face(o.flat, [w0, bed, za], [w1, bed, za], [w1, bed, zb], [w0, bed, zb], UP);
    if (alone) { o.flat.paint('matte', 0x0c0c0b, 0.6, 0); face(o.flat, [w0, bed - 0.3, seam], [w1, bed - 0.3, seam], [w1, crown, seam], [w0, crown, seam], [0, 0, -g]); }
    if (!o.lod) { o.mid.paint('lamp', 0xffe2b8, 1, 0); o.mid.block([(p0 + p1) / 2, pc - 0.04, (za + zb) / 2], [1, 0, 0], UP, [0, 0, 1], 0.12, 0.04, 0.5); }
  });
  return T;
}

class Ground {
  s = new Solid();
  q(a: V, b: V, c: V, d: V) { this.s.floor(a, b, c, d); }
  flat(x0: number, z0: number, x1: number, z1: number, y: number) { this.q([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]); }
  band(A: Axis, o0: number, o1: number, y0: Fn, y1: Fn, ss: number[]) {
    for (let i = 0; i + 1 < ss.length; i++) { const a = ss[i], b = ss[i + 1]; this.q(A.P(a, o0, y0(a)), A.P(b, o0, y0(b)), A.P(b, o1, y1(b)), A.P(a, o1, y1(a))); }
  }
  lay(c: Creek, ring: XZ[], key = 'concrete') { return c.reshape({ ring, pos: this.s.pos, idx: this.s.idx, finish: null, edge: null, cutPaths: true, trees: false, key }); }
}
const boxR = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const ringOfAxis = (A: Axis, o0: number, o1: number, ss: number[]): XZ[] => [...ss.map((s) => A.xz(s, o0)), ...ss.map((s) => A.xz(s, o1)).reverse()];

function tin(ring: XZ[], holes: XZ[][], h: H, g: number, edge = 2.5): Soup {
  const B = bbox(ring), ox = B.minX, oz = B.minZ, span = Math.max(B.maxX - ox, B.maxZ - oz) + 1;
  const X: number[] = [-span * 4, span * 5, span / 2], Z: number[] = [-span * 2, -span * 2, span * 6];
  const T: number[] = [0, 1, 2], N: number[] = [-1, -1, -1];
  const seen = new Map<number, number>();
  const orient = (a: number, b: number, x: number, z: number) => (X[b] - X[a]) * (z - Z[a]) - (Z[b] - Z[a]) * (x - X[a]);
  const inCircle = (t: number, x: number, z: number) => {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2];
    const ax = X[a] - x, az = Z[a] - z, bx = X[b] - x, bz = Z[b] - z, cx = X[c] - x, cz = Z[c] - z;
    return (ax * ax + az * az) * (bx * cz - cx * bz) - (bx * bx + bz * bz) * (ax * cz - cx * az) + (cx * cx + cz * cz) * (ax * bz - bx * az) > 1e-12;
  };
  let last = 0;
  const locate = (x: number, z: number) => {
    let t = last;
    for (let guardN = 0; guardN < 100000; guardN++) {
      let moved = false;
      for (let k = 0; k < 3; k++) {
        const e = (k + guardN) % 3;
        if (orient(T[t * 3 + ((e + 1) % 3)], T[t * 3 + ((e + 2) % 3)], x, z) < 0) { t = N[t * 3 + e]; moved = true; break; }
      }
      if (!moved) return (last = t);
    }
    return t;
  };
  const insert = (wx: number, wz: number) => {
    const key = Math.round(wx * 100) * 1e6 + Math.round(-wz * 100), had = seen.get(key);
    if (had !== undefined) return had;
    const x = wx - ox, z = wz - oz, t0 = locate(x, z), p = X.length;
    X.push(x); Z.push(z); seen.set(key, p);
    const cav = new Set([t0]), stack = [t0], rim: number[][] = [];
    while (stack.length) {
      const t = stack.pop()!;
      for (let e = 0; e < 3; e++) {
        const n = N[t * 3 + e];
        if (n >= 0 && cav.has(n)) continue;
        if (n >= 0 && inCircle(n, x, z)) { cav.add(n); stack.push(n); } else rim.push([T[t * 3 + ((e + 1) % 3)], T[t * 3 + ((e + 2) % 3)], n]);
      }
    }
    const free = [...cav], byStart = new Map<number, number>(), byEnd = new Map<number, number>(), made: number[] = [];
    for (const [a, b, n] of rim) {
      const t = free.length ? free.pop()! : T.length / 3;
      T[t * 3] = p; T[t * 3 + 1] = a; T[t * 3 + 2] = b; N[t * 3] = n;
      if (n >= 0) for (let e = 0; e < 3; e++) if (T[n * 3 + ((e + 1) % 3)] === b && T[n * 3 + ((e + 2) % 3)] === a) N[n * 3 + e] = t;
      byStart.set(a, t); byEnd.set(b, t); made.push(t);
    }
    for (const t of made) { N[t * 3 + 1] = byStart.get(T[t * 3 + 2])!; N[t * 3 + 2] = byEnd.get(T[t * 3 + 1])!; }
    last = made[0];
    return p;
  };
  const segs: number[][] = [], loops = [ring, ...holes];
  const boxes = holes.map((r) => bbox(r));
  const inHole = (x: number, z: number) => holes.some((r, i) => x >= boxes[i].minX && x <= boxes[i].maxX && z >= boxes[i].minZ && z <= boxes[i].maxZ && inRing(r, x, z));
  const open = (x: number, z: number) => inRing(ring, x, z) && !inHole(x, z);
  const all: [XZ, XZ, number][] = [];
  loops.forEach((r, l) => r.forEach((a, i) => { const b = r[(i + 1) % r.length]; if (dist(a, b) > 0.02) all.push([a, b, l - 1]); }));
  for (const [a, b, l] of all) {
    const L = dist(a, b), ts = even(0, 1, edge / L), dx = b[0] - a[0], dz = b[1] - a[1];
    for (const [c, d, m] of all) {
      if (m === l) continue;
      const ex = d[0] - c[0], ez = d[1] - c[1], den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((c[0] - a[0]) * ez - (c[1] - a[1]) * ex) / den, u = ((c[0] - a[0]) * dz - (c[1] - a[1]) * dx) / den;
      if (t > 0 && t < 1 && u > -1e-6 && u < 1 + 1e-6) ts.push(t);
    }
    ts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < ts.length; i++) {
      if ((ts[i + 1] - ts[i]) * L < 0.03) continue;
      const tm = (ts[i] + ts[i + 1]) / 2, mx = a[0] + dx * tm, mz = a[1] + dz * tm, nx = (-dz / L) * 0.05, nz = (dx / L) * 0.05;
      if (open(mx + nx, mz + nz) === open(mx - nx, mz - nz)) continue;
      segs.push([insert(a[0] + dx * ts[i], a[1] + dz * ts[i]), insert(a[0] + dx * ts[i + 1], a[1] + dz * ts[i + 1])]);
    }
  }
  for (let i = Math.ceil(B.minX / g); i * g < B.maxX; i++) for (let j = Math.ceil(B.minZ / g); j * g < B.maxZ; j++) {
    const x = i * g, z = j * g;
    if (!open(x, z)) continue;
    let ok = true;
    for (const [a, b] of segs) if (segDist(x - ox, z - oz, [X[a], Z[a]], [X[b], Z[b]]) < g * 0.45) { ok = false; break; }
    if (ok) insert(x, z);
  }
  for (let pass = 0; pass < 4; pass++) {
    const have = new Set<number>(), M = 1e6;
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + ((e + 1) % 3)]; have.add(Math.min(a, b) * M + Math.max(a, b)); }
    const next: number[][] = [];
    let missed = 0;
    for (const [a, b] of segs) {
      if (a === b || have.has(Math.min(a, b) * M + Math.max(a, b)) || Math.hypot(X[a] - X[b], Z[a] - Z[b]) < 0.1) { next.push([a, b]); continue; }
      const m = insert((X[a] + X[b]) / 2 + ox, (Z[a] + Z[b]) / 2 + oz); missed++;
      next.push([a, m], [m, b]);
    }
    segs.length = 0; segs.push(...next);
    if (!missed) break;
  }
  const pos: number[] = [], idx: number[] = [], map = new Map<number, number>();
  const vert = (i: number) => { let v = map.get(i); if (v === undefined) { v = pos.length / 3; pos.push(X[i] + ox, h(X[i] + ox, Z[i] + oz), Z[i] + oz); map.set(i, v); } return v; };
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2];
    if (a < 3 || b < 3 || c < 3) continue;
    if (!open((X[a] + X[b] + X[c]) / 3 + ox, (Z[a] + Z[b] + Z[c]) / 3 + oz)) continue;
    idx.push(vert(a), vert(c), vert(b));
  }
  return { pos, idx };
}

const ringDist = (r: XZ[], x: number, z: number) => (inRing(r, x, z) ? 0 : lineDist([...r, r[0]], x, z));

function slabbed(ring: XZ[], breaks: number[], h: H): Soup {
  const pos: number[] = [], idx: number[] = [], zs = [-1e5, ...breaks, 1e5];
  for (const r of piecesOf(ring)) for (let i = 0; i + 1 < zs.length; i++) {
    const q = inside([[0, 1, zs[i]], [0, -1, -zs[i + 1]]], r);
    if (q.length < 3) continue;
    const i0 = pos.length / 3;
    for (const [x, z] of q) pos.push(x, h(x, z), z);
    for (let k = 1; k + 1 < q.length; k++) idx.push(i0, i0 + k + 1, i0 + k);
  }
  return { pos, idx };
}

function slabWalk(o: Sink, A: Axis, ss: number[], hw: number, y: Fn, lift = 0.01, k = 1.12) {
  const g = o.world.g.use(GROUND.sidewalk, 0xfff8ec, k, 3), st = o.lod ? ss.filter((_, i) => i % 4 === 0 || i === ss.length - 1) : ss;
  let prev = -1;
  for (const s of st) {
    const a = A.xz(s, -hw), b = A.xz(s, hw), h = y(s) + lift, sl = y(s + 0.5) - y(s - 0.5), d = A.at(s), l = Math.hypot(sl, 1), v = s * 0.42;
    const id = g.v(a[0], h, a[1], (-d[2] * sl) / l, 1 / l, (-d[3] * sl) / l, 0, v);
    g.v(b[0], h, b[1], (-d[2] * sl) / l, 1 / l, (-d[3] * sl) / l, SLAB, v);
    if (prev >= 0) { g.up(prev, prev + 1, id + 1); g.up(prev, id + 1, id); }
    prev = id;
  }
}

function slab(o: Sink, ring: XZ[], y: number | H, k = 1.12, bias = 3) {
  const Y = typeof y === 'number' ? () => y : y, g = o.world.g.use(GROUND.sidewalk, 0xfff8ec, k, bias);
  const ids = ring.map(([x, z]) => g.v(x, Y(x, z), z, 0, 1, 0, x * 0.5, z * 0.5));
  for (const [a, b, c] of capOf(ring)) g.up(ids[a], ids[b], ids[c]);
}


const LV0 = -7.6, LV1 = CULV.level, SEAM_Z = CULV.seam;
const XW = 1542.4, XE = 1556.2;
const ZN = -800.4, ZC = -792.6, ZS = -788.2;
const LOW = -7.15;
const INLET = -778.2;

const leftW = curve([[1492.6, INLET], [1493.3, -786], [1494.2, -791.5], [1496.6, -796.4], [1500.6, -801.2], [1505.6, -804.8], [1511, -806.5], [1516.5, -806.4], [1521.5, -804.9], [1526.5, -802.6], [1532, -801], [1537, -800.45], [XW, ZN]], 2.5);
const rightW = curve([[1498.4, INLET], [1499.0, -786], [1500.2, -791], [1502.6, -795.4], [1506, -799.2], [1510.5, -801.5], [1515.5, -801.9], [1520, -800.7], [1524, -798.2], [1528, -795.2], [1532, -793.3], [1536, ZC - 0.05], [XW, ZC]], 2.5);
const leftE: XZ[] = [...curve([[XE, ZN], [1559.6, -801.3], [1562, -803.8], [1563.2, -807.5], [1564.4, -811.8], [1566.8, -815.8], [1570.6, -819], [1573.8, -821.4], [CULV.w0, -823.6]], 2.5), [CULV.w0, SEAM_Z]];
const rightE: XZ[] = [...curve([[XE, ZC], [1560, -793.6], [1563.6, -796.2], [1566, -800.4], [1567.1, -805], [1567.9, -809.6], [1570.2, -813.6], [1574, -816.8], [1577.8, -819.8], [CULV.w1, -823]], 2.5), [CULV.w1, SEAM_Z]];

const LEFT: XZ[] = [...leftW, ...leftE], RIGHT: XZ[] = [...rightW, ...rightE];
const WATER = ccw([...RIGHT, [CULV.w1, SEAM_Z - 0.5], [CULV.w0, SEAM_Z - 0.5], ...[...LEFT].reverse()]);
const COURSE = new Line(curve([[1495.5, INLET], [1496.2, -786], [1498.5, -793.5], [1504, -800.5], [1511, -804], [1517, -804.1], [1523, -801.5], [1530, -797.6], [1537, -796.5], [1549, -796.5], [1558, -797.3], [1563, -801.3], [1565.2, -806.5], [1566.6, -811.8], [1570.5, -816.5], [1575.6, -820.4], [1577.6, -824], [1577.6, SEAM_Z]], 6));
const level: H = (x, z) => lerp(LV0, LV1, COURSE.project(x, z)[0] / COURSE.len);
const shoreDist = (x: number, z: number) => Math.min(lineDist(LEFT, x, z), lineDist(RIGHT, x, z));
const inWater = (x: number, z: number) => z >= SEAM_Z && inRing(WATER, x, z);

const BOULDERS: [number, number, number][] = [[1503.2, -803.2, 0.7], [1509.5, -806.3, 0.55], [1519.5, -805.8, 0.8], [1528.8, -802.2, 0.6], [1507.5, -799.9, 0.5], [1522.3, -799.1, 0.6], [1561.4, -802.8, 0.7], [1565.2, -813.6, 0.65], [1568.6, -817.6, 0.8]];

function channel(_d: Channel, i: number): Partial<Channel> | null {
  if (i > 0) return null;
  return {
    kind: 'creek', edge: 'natural', extend: 0.25, outline: [WATER],
    replaces: [[1490, -775], [1490, -815], [1550, -815], [1550, -826], [1566, -826], [1566, SEAM_Z], [1582, SEAM_Z], [1582, -775]],
    course: COURSE.p.map((at, k) => ({ at, level: +lerp(LV0, LV1, COURSE.s[k] / COURSE.len).toFixed(3), depth: 0.35, speed: 0.3, rough: 0.2 })),
    edges: [
      { edge: 'concrete', line: [[1492.6, INLET], [1493.3, -786], [1494.2, -791.5]] },
      { edge: 'concrete', line: [[XW, ZN], [XE, ZN]] },
      { edge: 'stone', line: rightW.filter((p) => p[0] > 1527) },
      { edge: 'concrete', line: [[XW, ZC], [XE, ZC]] },
      { edge: 'concrete', line: rightE.filter((p) => p[1] < -807) },
      { edge: 'concrete', line: [[CULV.w0, -823.6], [CULV.w0, SEAM_Z]] },
    ],
    rocks: BOULDERS.map(([x, z, r]) => ({ at: [x, z] as XZ, r, top: level(x, z) + r * 0.6 })),
    covers: [
      { outline: boxR(XW, ZN, XE, ZS), under: -4.6, top: -3.6 },
      { outline: [[1554.7, -806.5], [1579.2, -805.4], [1579.2, -802.8], [1554.7, -803.9]], under: -4.6, top: -3.2 },
      { outline: boxR(CULV.w0, SEAM_Z, CULV.p1, CULV.south), under: CULV.crown, top: CULV.top },
    ],
    steps: [],
  };
}

const LAWN: Cover = { g: 'grass' }, BED: Cover = { f: fin('earth', 0xffffff, 0.75, 0) };
const PALE = fin('tinted', 0xe0ded0, 1.08, 0.2);
const BLOCK = fin('tinted', 0xe4d6bc, 1.15, 0.2);
const TIMBER = fin('timber', 0x8a8078, 0.62, 0.6);
const WING = fin('tinted', 0xc6c9c7, 1.05, 0.25);
const RUSTPIPE = fin('painted', 0x6e3a2c, 1.05, 0.7);

const WALL_W: XZ[] = [[1492.5, INLET], [1495.1, -807.6], [1501.0, -809.8], [1502.3, -812.0], [XW, -809.2], [XW, ZN]];
const WALL_E: XZ[] = [[1572.5, -822.4], [XE, -822.4], [XE, ZN]];
const SILL_Z = -805.13, SILL_W = 1.35, SILL_X = XE - 0.5;
const sillY: Fn = (g) => g + 0.05;
const WING_W: XZ[] = [[CULV.w0, CULV.south], [CULV.w0, -823.8], [1572.5, -822.4]];

const EDGE_W = rightW.filter((p) => p[0] > 1527.5), STEPS_W = EDGE_W.slice(EDGE_W.findIndex((p) => p[0] > 1531.5) - 1);
const WALK_PTS: XZ[] = [[1524, -774.3], [1515.1, -774.6], [1510.3, -775.1], [1507.9, -776], [1505.8, -778.2], [1504.2, -780.6], [1503.6, -783.9], [1503.4, -786.8], [1504.9, -792.3], [1506.8, -795.5], [1508.6, -797.1], [1511.7, -798.3], [1515.7, -798.4], [1518.6, -797.4], [1522.2, -794.5], [1527.5, -789.8], [1532, -788.6], [1538, -789.6], [XW, -790.4], [XE, -790.4], [1561, -791.0], [1566.5, -793.8], [1570.8, -798.4], [1572.4, -804.5], [1573.6, -810.5], [1577.5, -815.5], [1581.6, -819.5], [1582.75, -823], [1582.75, CULV.south]];
const WALK = axisOf(curve(WALK_PTS, 1.5));
const LOOP: XZ[] = [...WALK.line.p.filter((_, i) => WALK.line.s[i] < 80), [1540, -790], [1540, -770], [1524, -770]];
const HW = 1.5;
const sOf = (x: number, z: number) => WALK.line.project(x, z)[0];

const AX1 = 1540.2, AZ = -785.8, TIERS = 6, TREAD = 1.4, ST0 = 1537.6, BACK = -777.4, PX0 = 1524, PX1 = 1543.3, PZ1 = -772.0;
const AX0 = [1528.5, 1527.5, 1526.5, 1526.5, 1525.5, 1525.5];
const POPS: XZ = [1515.5, -787.5];

const RAMP = axisOf(curve([[1571.6, -800.5], [1573.4, -795.5], [1575.2, -790.6], [1578.4, -787.2], [1583, -786.3], [1588.5, -786.8], [1593.2, -787.9], [1596.6, -790.4], [1598.6, -793.6], [1599.2, -797]], 1.5));
const SX0 = 1577.5, SX1 = 1593, SZ0 = -814.8, SZ1 = -811.4, UPPER = -2.86;
const ABUT = 1577.6;
const AB_N = -805.9, AB_S = -802.5;
const PZ_NORTH: XZ[] = [[ABUT, AB_N], [1591.5, AB_N], [SX1, AB_N - 1.5], [SX1, SZ1]];
const PZ_SOUTH: XZ[] = [[ABUT, AB_S], [1594.5, AB_S], [1597.9, -800.5], RAMP.xz(RAMP.len, -HW)];

interface Paving { A: Axis; ss: number[]; hw: number; y: Fn }
function paving(c: Creek, A: Axis, s0: number, s1: number, hw: number, y: Fn): Paving {
  const ss = even(s0, s1, 2.5), g = new Ground();
  g.band(A, -hw, hw, y, y, ss);
  g.lay(c, ringOfAxis(A, -hw, hw, ss));
  return { A, ss, hw, y };
}
function margin(o: Sink, A: Axis, ss: number[], o0: number, o1: number, y: Fn) {
  if (o.lod) return;
  const g = o.world.g.use(GROUND.concrete, 0xfff8ec, 1.1, 3);
  for (let i = 0; i + 1 < ss.length; i++) {
    const id = [[ss[i], o0], [ss[i + 1], o0], [ss[i + 1], o1], [ss[i], o1]].map(([s, f]) => { const [x, z] = A.xz(s, f); return g.v(x, y(s) + 0.02, z, 0, 1, 0, x, z); });
    g.up(id[0], id[1], id[2]); g.up(id[0], id[2], id[3]);
  }
}
const holesFor = (p: Paving) => ringOfAxis(p.A, -p.hw, p.hw, p.ss);

function build(c: Creek) {
  for (const r of c.runs) for (const e of [0, 1] as const) r.ownEnd(e, { collide: false });
  const G: H = (x, z) => c.grade(x, z);
  const sE = sOf(XE, -790.4), sEnd = WALK.len;
  const y0 = G(...WALK.xz(0));
  const wy = table([[0, y0], [40, -6.8], [sOf(1526, -791), LOW], [sEnd, LOW]]);
  const alone = !sunkAt(1580.4, -836.7), meet = G(1582.75, SEAM_Z);
  const CLIMB = -815.5;
  const pz: Fn = (z) => (alone ? lerp(LOW, meet, clamp((CLIMB - z) / (CLIMB - SEAM_Z), 0, 1)) : LOW);
  const solid = new Solid();

  const outer = even(0, sOf(1505.8, -778.2), 3).map((s) => WALK.xz(s, -HW - 0.15));
  const topT = Math.max(y0, LOW + 2.7), rise = (topT - LOW) / TIERS;
  const westRing: XZ[] = [...WALL_W, [XW, AZ], [AX1, AZ], [AX1, BACK], [PX0, BACK], ...outer, [1501.2, INLET]];
  const sP = sOf(1526.5, -790.6), plazaW: XZ[] = [...rightW.filter((p) => p[0] > 1527.5), [XW, ZS], [AX1, ZS], [AX1, AZ], [AX0[0] - 1, AZ], WALK.xz(sP, HW), WALK.xz(sP, -HW - 0.5)];
  const tierRing: XZ[] = [[AX1, AZ]];
  for (let i = 0; i < TIERS; i++) tierRing.push([AX0[i], AZ + i * TREAD], [AX0[i], i === TIERS - 1 ? BACK : AZ + (i + 1) * TREAD]);
  tierRing.push([AX1, BACK]);
  const tierY: H = (_x, z) => LOW + (clamp(Math.floor((z - AZ) / TREAD), 0, TIERS - 1) + 1) * rise;

  const rimPts: number[][] = even(0, 74, 3).map((s) => [...WALK.xz(s), wy(s)]);
  for (let i = 0; i < TIERS; i++) for (let j = 0; j < 3; j++) rimPts.push([AX0[i], AZ + (i + 0.5) * TREAD, LOW + (i + 0.6) * rise]);
  const westRaw: H = (x, z) => {
    const L = level(x, z), [s, d] = WALK.line.project(x, z), p = wy(s);
    const mouth = x < 1500 ? smooth(INLET - 9, INLET - 3, z) : 0;
    if (mouth > 0 && x < 1498.8 && (z > INLET - 0.05 || inWater(x, z) || lineDist(leftW, x, z) < 0.3)) return L - Math.max(0.3 * mouth, 0.3 * smooth(0, 1.2, shoreDist(x, z))) - 0.02;
    if (inWater(x, z)) return L - 0.3 * smooth(0, 1.2, shoreDist(x, z)) - 0.02;
    if (d < HW + 0.2) return p;
    const dp = ringDist(plazaW, x, z);
    if (dp < 0.05) return LOW;
    const dw = shoreDist(x, z);
    if (!inRing(LOOP, x, z) && COURSE.project(x, z)[2] > 0) {
      const t = dw / (dw + Math.max(0, d - HW - 0.2));
      return lerp(L, p, smooth(0, 1, t) * 0.6 + t * 0.4);
    }
    if (inRing(LOOP, x, z) || x > 1520) {
      let sum = 0, wt = 0;
      for (const [u, v, h] of rimPts) { const w = 1 / ((u - x) ** 2 + (v - z) ** 2 + 1); sum += h * w; wt += w; }
      let y = lerp(p, sum / wt, smooth(HW + 0.2, HW + 5, d));
      y += 0.9 * Math.exp(-(((x - 1515) / 7) ** 2 + ((z + 786) / 7) ** 2)) * smooth(HW, 6, d);
      y = lerp(LOW, y, smooth(0, 3, dp));
      const dt = ringDist(tierRing, x, z);
      return lerp(Math.max(y, tierY(x, z) - 0.1), y, smooth(0, 2.5, dt));
    }
    const wl = lineDist(WALL_W, x, z), t = dw / (dw + wl + 1e-3);
    const foot = Math.min(G(x, z) - 1.8, lerp(L + 0.2, -6.2, smooth(1494, 1512, x)));
    return lerp(L, Math.max(L + 0.1, foot), t * 0.85 + 0.15 * smooth(0, 1, t)) + 0.12 * (noise(x / 4, z / 4, 3) - 0.5) * smooth(0, 2, dw);
  };
  const padY = westRaw(...POPS);
  const westH: H = (x, z) => (x > 1529 && lineDist(STEPS_W, x, z) < 3 ? level(x, z) - 0.28 : lerp(padY, westRaw(x, z), smooth(1.6, 4.5, Math.hypot(x - POPS[0], z - POPS[1]))));
  const cover = (x: number, z: number, y: number): Cover => (y < level(x, z) - 0.12 ? BED : LAWN);
  const shade = (x: number, y: number, z: number) => lerp(0.62, 1, smooth(-0.05, 0.7, y - level(x, z))) * lerp(0.8, 1, smooth(0, 2.5, Math.min(lineDist(WALL_W, x, z), lineDist(WALL_E, x, z))));
  const walkW = { A: WALK, ss: even(0, sP, 2.5), hw: HW, y: wy };
  const west = land(c, westRing, westH, cover, { shade, cell: 3, holes: [holesFor(walkW), plazaW, tierRing] });
  paving(c, WALK, 0, sP, HW, wy);
  c.reshape({ ring: plazaW, y: LOW, finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });

  const span = boxR(XW, ZN, XE, ZS), under = new Ground();
  under.flat(XW, ZN, XE, ZC, -7.97); under.flat(XW, ZC, XE, ZS, LOW);
  under.lay(c, span);
  c.bridge('osm:way/617339816')?.claim();
  c.platform(boxR(XW, ZN - 0.3, XE, ZS + 0.3), (x, z) => G(x, z) - 0.01);

  const rEnd = UPPER;
  const ry = table([[0, LOW], [3, LOW], [RAMP.len - 0.5, rEnd], [RAMP.len, rEnd]]);
  const rS0 = RAMP.line.project(1581, -786.5)[0];
  const rampOut = even(rS0, RAMP.len, 2.5).map((s) => RAMP.xz(s, HW + 0.3));
  const southWall: XZ[] = [...[...rampOut].reverse(), [XE, -784.0], [XE, ZS]];
  const stairY: Fn = (x) => lerp(LOW, UPPER, clamp((x - SX0) / (SX1 - SX0), 0, 1));
  const northEdge: XZ[] = [[CULV.p1, -821.5], [SX1, -821.5]];
  const eastRing: XZ[] = [[XE, -784.0], [XE, -822.4], [1572.5, -822.4], [CULV.w0, -823.8], [CULV.w0, CULV.south], [CULV.p1, CULV.south], ...northEdge, [SX1, SZ1], ...[...PZ_NORTH].reverse(), ...PZ_SOUTH, ...[...rampOut].reverse()];
  const plazaEdge: XZ[] = [[CULV.p1, CULV.south], [CULV.p1, -820], [1581, -816.5], [1581, SZ0], [SX0, SZ0], [SX0, SZ1], [ABUT, AB_N]];
  const plazaShore = rightE.filter((p) => p[1] < -806.5 && p[1] > CULV.south);
  const sJ = sOf(1572.6, -806);
  const plazaE: XZ[] = [...plazaShore, [CULV.w1, CULV.south], ...plazaEdge, WALK.xz(sJ, HW), WALK.xz(sJ, -HW)];

  const stepsE = plazaShore.slice(0, plazaShore.findIndex((p) => p[1] < (alone ? CLIMB + 0.5 : -819.5)) + 1);
  const eastH: H = (x, z) => {
    const L = level(x, z);
    if (z < -807.5 && x < 1580 && lineDist(stepsE, x, z) < 3 && (inWater(x, z) || ringDist(plazaE, x, z) < 0.05)) return L - 0.28;
    if (inWater(x, z)) return L - 0.3 * smooth(0, 1.2, shoreDist(x, z)) - 0.02;
    const [, d, off] = WALK.line.project(x, z), dw = shoreDist(x, z);
    const [b, db, ob] = RAMP.line.project(x, z);
    if (d < HW + 0.2 || ringDist(plazaE, x, z) < 0.05) return pz(z);
    if (db < HW + 0.2) return ry(b);
    if (ob > 0 && b > rS0 - 2) return ry(b);
    if (COURSE.project(x, z)[2] < 0) {
      const wl = Math.min(lineDist(WALL_E, x, z), lineDist(WING_W, x, z)), t = dw / (dw + wl + 1e-3);
      return lerp(L, -6.3, t) + 0.12 * (noise(x / 4, z / 4, 4) - 0.5) * smooth(0, 2, dw);
    }
    if (off < 0 && z > -808) { const t = dw / (dw + Math.max(0, d - HW - 0.2)); return lerp(L, LOW, smooth(0, 1, t) * 0.6 + t * 0.4); }
    if (x > SX0 - 0.5 && z < AB_N) return Math.min(pz(z), stairY(x)) - 0.5;
    const de = lineDist(PZ_SOUTH, x, z), g = lerp(LOW + 0.3, UPPER - 0.15, smooth(ABUT + 3, 1593, x));
    let sum = 0, wt = 0;
    for (const [h, e0] of [[LOW, d - HW - 0.2], [ry(b), db - HW - 0.2]]) {
      const e = Math.max(0, e0), w = 1 / (e + 0.3) ** 3;
      sum += w * lerp(h, g, smooth(0, 1, e / (e + de + 1e-3))); wt += w;
    }
    return sum / wt;
  };
  const walkE = { A: WALK, ss: even(sE, sJ, 2.5), hw: HW, y: wy }, ramp = { A: RAMP, ss: even(0, RAMP.len, 2.5), hw: HW, y: ry };
  const built: XZ[] = [[ABUT, AB_N], ...PZ_NORTH.slice(1), [SX1, SZ1], [SX1, -821.5], [CULV.p1, -821.5], [CULV.p1, -820], [1581, -816.5], [1581, SZ0], [SX0, SZ0]];
  const east = land(c, eastRing, eastH, cover, { shade, cell: 3.5, holes: [holesFor(walkE), holesFor(ramp), plazaE, built] });
  paving(c, WALK, sE, sJ, HW, wy);
  paving(c, RAMP, 0, RAMP.len, HW, ry);
  const plazaFloor = alone ? slabbed(plazaE, [CLIMB], (_x, z) => pz(z)) : undefined;
  if (plazaFloor) c.reshape({ ring: plazaE, ...plazaFloor, y: (_x, z) => pz(z), finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });
  else c.reshape({ ring: plazaE, y: LOW, finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });

  const rim = (A: Axis, dir: number, up = 0.25): Fn => {
    const n = Math.max(1, Math.ceil(A.len / 4)), t: number[][] = [];
    for (let i = 0; i <= n; i++) { const s = (A.len * i) / n; t.push([s, Math.max(G(...A.xz(s, -dir * 0.6)), G(...A.xz(s, -dir * 1.5)), G(...A.xz(s, -dir * 3)) - 0.3) + up]); }
    return table(t);
  };
  const enclose = (pts: XZ[], dir: number, h: H, seed: number, o: { plain?: boolean; top?: Fn; rails?: boolean; look?: Fin; s0?: number; rail?: Fin; thick?: number } = {}) => {
    const A = axisOf(pts), top = o.top ?? rim(A, dir), foot: Fn = (s) => h(...A.xz(clamp(s, 0.3, A.len - 0.3), dir * 0.4));
    const runs = o.rails === false ? [] : [[o.s0 ?? 0, A.len]];
    c.draw(...A.xz(A.len / 2), (k) => {
      castWall(k, A, dir, foot, top, seed, { plain: o.plain, look: o.look, thick: o.thick });
      for (const [s0, s1] of runs) if (o.rail) pipeRail(k, A, -dir * 0.2, (s) => top(s) + 0.06, 1.05, { s0, s1, mid: true, look: o.rail }); else guard(k, A, -dir * 0.2, (s) => top(s) + 0.06, 1.1, { s0, s1 });
    });
    solid.sheet(A, 0, (s) => foot(s) - 1.5, top, 3);
    solid.strip(A, -dir * ((o.thick ?? 0.45) + 0.05), 0, (s) => top(s) + 0.06, 4);
    for (const [s0, s1] of runs) guardLine(c, A, -dir * 0.2, top, 1.15, 0.15, s0, s1);
    return { A, top, foot };
  };
  const corner = dist(WALL_W[0], WALL_W[1]);
  const westWall = enclose(WALL_W.slice(0, 2), 1, west, 3, { plain: true, look: fin('tinted', 0xc8c8c4, 1.05, 0.25) });
  enclose(WALL_W.slice(1), 1, west, 4);
  mosaic(c, westWall.A, corner, westWall.foot, westWall.top);
  const topW = westWall.top;
  const wallN: XZ[] = [WALL_E[0], WALL_E[1], [XE, SILL_Z - SILL_W - 0.2]], wallS: XZ[] = [[XE, SILL_Z + SILL_W + 0.2], WALL_E[2]];
  const eastWall = enclose(wallN, -1, east, 5);
  const wallSTop = enclose(wallS, -1, east, 6, { thick: 0.75 }).top(0);

  {
    const f = Frame.between([1501.2, INLET], [1492.5, INLET]), L = 8.7, top = Math.max(topW(0), LV0 + 2.0), deep = 2.2;
    c.reshape({ ring: [f.xz(2.9, 0), f.xz(8.5, 0), f.xz(8.5, -deep - 0.2), f.xz(2.9, -deep - 0.2)], y: LV0 - 0.3, finish: null, edge: null, cutPaths: true, trees: false });
    c.clearGrass([f.xz(1.0, 0), f.xz(9.4, 0), f.xz(9.4, -4.4), f.xz(1.0, -4.4)]);
    const over = [f.xz(2.9, -0.3), f.xz(8.5, -0.3), f.xz(8.5, -deep - 0.2), f.xz(2.9, -deep - 0.2)];
    c.platform(over, G);
    const turf = sampleRing([f.xz(2.8, -0.45), f.xz(8.6, -0.45), f.xz(8.6, -deep - 0.3), f.xz(2.8, -deep - 0.3)], (x, z) => G(x, z) + 0.01, 1.5);
    solid.quad(f.P(0, LV0 - 1, 0), f.P(L, LV0 - 1, 0), f.P(L, top, 0), f.P(0, top, 0));
    const A = axisOf([f.xz(0), f.xz(L)]);
    guardLine(c, A, -0.2, () => top, 1.15, 0.15);
    c.draw(1496, INLET, (o) => { headwall(o, f, 0, L, 3.6, 8.3, LV0, LV0 + 1.45, top, deep, CAST, 0.35, true); drawSoup(o, turf, () => LAWN, () => 1); guard(o, A, -0.2, () => top + 0.06); });
  }

  {
    const A = axisOf(outer.concat([[1501.2, INLET]]));
    const foot: Fn = (s) => Math.min(wy(sOf(...A.xz(s, 0.5))), west(...A.xz(s, 0.5)), west(...A.xz(s, 1.5)), c.ground(...A.xz(s, 0.3))), top: Fn = (s) => Math.max(wy(sOf(...A.xz(s, 0.5))) + 0.05 * smooth(0, 2, s), G(...A.xz(s, -0.6)) + 0.15 * smooth(0, 2, s), lerp(-9, Math.max(topW(0), LV0 + 2.0), smooth(A.len - 2.5, A.len - 0.5, s)));
    c.draw(...A.xz(20), (o) => {
      castWall(o, A, 1, foot, top, 7, { plain: true, thick: 0.35, deep: 1.5 });
      apply(o.mid, CAST);
      const [ex, ez] = A.xz(A.len), [sx, sz] = A.xz(0, -0.15);
      o.mid.block([ex, (LV0 - 1 + top(A.len) + 0.06) / 2, ez + 0.2], [1, 0, 0], UP, [0, 0, 1], 0.35, (top(A.len) + 0.06 - LV0 + 1) / 2, 0.35, 0, false);
      o.mid.block([sx, top(0) - 0.3, sz], [1, 0, 0], UP, [0, 0, 1], 0.2, 0.37, 0.25, 0, false);
      pipeRail(o, A, -0.15, (s) => top(s) + 0.06, 0.95, { mid: true, s0: 3 });
    });
    solid.sheet(A, 0, (s) => foot(s) - 1.5, top, 3);
    guardLine(c, A, -0.15, top, 1.0, 0.12, 3);
  }
  {
    const r = rim(axisOf(southWall), 1);
    enclose(southWall, 1, east, 11, { top: (s) => lerp(rEnd + 0.05, r(s), smooth(0, 6, s)), s0: 3 });
  }

  raceBridge(c, G, solid);

  c.draw(1520, -790, (o) => {
    slabWalk(o, WALK, walkW.ss, HW, wy);
    margin(o, WALK, walkW.ss.filter((s) => s < sOf(1505.8, -778.2) + 1), -HW, -HW - 0.3, wy);
    slab(o, plazaW, LOW + 0.01);
  });
  c.draw(1566, -800, (o) => {
    slabWalk(o, WALK, walkE.ss, HW, wy);
    slabWalk(o, RAMP, ramp.ss, HW, ry, 0.018);
    margin(o, RAMP, ramp.ss.filter((s) => s > rS0 - 3), HW, HW + 0.45, ry);
    if (plazaFloor) {
      const g = o.world.g.use(GROUND.sidewalk, 0xfff8ec, 1.12, 3), P = plazaFloor.pos, i0 = g.n;
      for (let i = 0; i < P.length; i += 3) g.v(P[i], P[i + 1] + 0.01, P[i + 2], 0, 1, 0, P[i] * 0.5, P[i + 2] * 0.5);
      for (const i of plazaFloor.idx) g.idx.push(i0 + i);
    } else slab(o, plazaE, LOW + 0.01);
  });

  const seat = (s0: number, s1: number, seed: number, h = 0.4) => {
    const A = axisOf(even(s0, s1, 2.5).map((s) => WALK.xz(s, -HW - 0.25))), base: Fn = (s) => wy(s0 + (s / A.len) * (s1 - s0));
    c.draw(...A.xz(A.len / 2), (o) => {
      stoneWall(o, A, (s) => base(s) + h, (s, d) => (d > 0 ? base(s) : Math.min(base(s), c.ground(...A.xz(s, -0.6)))), seed, { deep: 0.8 });
      pipeRail(o, A, 0, (s) => base(s) + h, 0.95 - h);
    });
    c.wall(even(0, A.len, 2.5).map((s) => v3(A.P(s, 0, base(s)))), h, 0.5);
    guardLine(c, A, 0, (s) => base(s) + h, 0.95 - h, 0.08);
  };
  seat(sOf(1504.2, -780.6), sP, 21);
  seat(sE + 3, sOf(1571.6, -801.5), 22, 0.3);

  {
    const A = axisOf(EDGE_W.slice(0, EDGE_W.length - STEPS_W.length + 1).map(([x, z]) => [x, z + 0.25] as XZ));
    c.draw(1530, -794, (o) => stoneWall(o, A, () => LOW + 0.1, (_s, d) => (d > 0 ? LOW : LV0 - 0.5), 23, { faces: [-1], water: -7.65 }));
    solid.sheet(A, -0.25, () => -8.1, () => LOW + 0.05, 2);
    waterSteps(c, axisOf(STEPS_W), -7.65, true);
  }
  {
    const cut = plazaShore.findIndex((p) => p[1] < (alone ? CLIMB + 0.5 : -819.5));
    waterSteps(c, axisOf(plazaShore.slice(0, cut + 1)), -7.7, false);
    const K = axisOf([...plazaShore.slice(cut), [CULV.w1, CULV.south]]);
    const ky: Fn = (s) => pz(K.xz(s)[1]);
    solid.sheet(K, 0, () => -8.2, ky);
    guardLine(c, K, 0.2, ky, 1.0, 0.1);
    c.draw(1579, -822, (o) => {
      const d = new Draft(K, o.mid), i0 = o.mid.n;
      d.use(CAST); sweep(d, even(0, K.len, 2.5), -1, (s) => [[0, -8.3 - ky(s), 0.6], [0, 0.1, 1], [-0.4, 0.1, 1.05], [-0.4, 0, 0.8]], ky);
      wet(o.mid, i0, LV1);
      pipeRail(o, K, 0.2, (s) => ky(s) + 0.1, 0.9, { mid: true });
    });
  }

  terraces(c, rise, topT, G);
  upperPlaza(c, topT, y0, G);
  eastStair(c, stairY, solid, G, northEdge, pz);

  const crownT = culvert(c, solid, true, alone, pz);
  {
    const A = axisOf(WING_W), top: Fn = (s) => lerp(crownT + 0.05, eastWall.top(0), smooth(1, A.len, s));
    enclose(WING_W, -1, (x, z) => (inWater(x, z) ? LV1 : east(x, z)), 13, { plain: true, top, look: WING, rail: RUSTPIPE });
    const B = axisOf([[CULV.p1, CULV.south], [CULV.p1, -821.5]]), tb: Fn = (s) => lerp(crownT + 0.05, Math.max(G(1586, -821.5) + 0.25, pz(-821.5) + 1.2), s / B.len);
    enclose([[CULV.p1, CULV.south], [CULV.p1, -821.5]], 1, (_x, z) => pz(z), 14, { plain: true, top: tb, look: WING, rail: RUSTPIPE });
  }

  land(c, [[1567, -822.4], [1572.5, -822.4], [CULV.w0, -823.8], [CULV.w0, -826.5], [1567, -826.5]], G, () => LAWN, { cell: 2.5 });

  trestle(c, (x, z) => c.ground(x, z), Math.max(eastWall.top(eastWall.A.len), wallSTop));
  icePops(c, POPS[0], POPS[1], padY);
  solid.done(c);

  for (const [x, z] of [[1521.5, -792.5], [1506.2, -789.5], [1535.2, -786.6], [1575.2, -799.0], [1563.5, -790.0], [1576.6, -810.4], [1579.6, -816.4], [1586, -789.0], [1595.5, -801.3]] as XZ[]) lampPost(c, x, z);
  c.remove(...c.invented('lamp', 1546.2, -791.75), ...c.invented('bench', 1577.94, -824.53));
  streetLamp(c, 1545.9, -802.6);

  plantings(c, (x, z) => c.ground(x, z), westRing, eastRing, [plazaW, plazaE], southWall);
}

function waterSteps(c: Creek, A: Axis, L: number, stoneEdge: boolean) {
  const n = 4, run = 0.4, lo = L - 0.26, r = (LOW - lo) / n, W = n * run, ss = A.stations(0, A.len, 6), top = LOW + 0.04;
  const g = new Ground();
  g.band(A, -W - 0.1, 0.05, () => lo + 0.08, () => LOW, ss);
  g.lay(c, ringOfAxis(A, -W - 0.1, 0.05, ss));
  const sec: number[][] = [[W, lo - 0.5, 0.6]];
  for (let i = 0; i < n; i++) { const f = W - i * run, y = lo + (i + 1) * r + 0.04; sec.push([f, y, 0.95], [f - run, y, i === n - 1 ? 1.05 : 0.8]); }
  sec.push([-0.6, top, 1.05], [-0.6, LOW - 0.1, 0.8]);
  c.draw(...A.xz(A.len / 2), (o) => {
    const d = new Draft(A, o.flat), i0 = o.flat.n, look = stoneEdge ? CAPSTONE : CAST;
    d.use(look);
    sweep(d, o.lod ? even(0, A.len, 12) : ss, -1, o.lod ? [[W, lo, 0.7], [0, top, 1], [-0.6, top + 0.01, 1]] : sec, () => 0);
    wet(o.flat, i0, L, 0.4);
    if (o.lod) return;
    const f = Frame.between(A.xz(0, -W - 0.05), A.xz(0, 0.5)), L2 = W + 0.55, hi = LOW + (stoneEdge ? 0.09 : 0.06), i1 = o.flat.n;
    apply(o.flat, look, 0.95);
    f.prism(o.flat, [[0, lo - 0.5], [L2, lo - 0.5], [L2, hi], [0.5, hi], [0, lo + r + 0.1]], -0.25, 0.1);
    wet(o.flat, i1, L, 0.4);
    apply(o.flat, look, 0.85);
    face(o.flat, A.P(A.len, -W, lo - 0.4), A.P(A.len, 0.6, lo - 0.4), A.P(A.len, 0.6, top), A.P(A.len, -W, lo + r), d.fwd(A.len, 1));
  });
}

function raceBridge(c: Creek, deckY: H, solid: Solid) {
  const soffit: H = (x, z) => Math.min(deckY(x, z), -3.6) - 0.5;
  const z0 = ZN - 0.6, z1 = ZS + 0.6;
  solid.quad([XW, -8.3, ZN], [XE, -8.3, ZN], [XE, -4.8, ZN], [XW, -4.8, ZN]);
  solid.quad([XW, -7.5, ZS], [XE, -7.5, ZS], [XE, -4.8, ZS], [XW, -4.8, ZS]);
  solid.quad([XW, -8.3, ZC], [XE, -8.3, ZC], [XE, LOW, ZC], [XW, LOW, ZC]);
  solid.floor([XW, -7.95, ZC - 1.2], [XW + 3, -7.95, ZC - 1.2], [XW + 3, LOW, ZC], [XW, LOW, ZC]);
  const rail = axisOf([[XW + 3, ZC + 0.15], [XE, ZC + 0.15]]);
  guardLine(c, rail, 0, () => LOW, 1.0, 0.1);
  for (const x of [XW - 0.05, XE + 0.05]) guardLine(c, axisOf([[x, z0], [x, z1]]), 0, (s) => deckY(x, z0 + s), 1.1, 0.3);
  for (const x of [1546, 1553]) c.light({ x, y: -4.9, z: -790.4, color: 0xffe0b0, power: 1.2, range: 10 });

  c.draw(1549, -795, (o) => {
    const near = o.lod === 0, k = o.big, xs = near ? [XW, 1546, 1549.3, 1553, XE] : [XW, XE], zs = near ? [ZN - 0.2, -797.5, ZC, ZS + 0.2] : [ZN - 0.2, ZS + 0.2];
    apply(k, CAST, 0.8);
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
      const a = xs[i], b = xs[i + 1], p = zs[j], q = zs[j + 1], m = (x: number) => lerp(0.95, 0.6, 1 - Math.abs((x - 1549.3) / 7));
      quadK(k, [[a, soffit(a, p), p], [b, soffit(b, p), p], [b, soffit(b, q), q], [a, soffit(a, q), q]], DOWN, [m(a), m(b), m(b), m(a)]);
    }
    if (near) for (let x = XW + 2.2; x < XE - 1; x += 3.1) {
      const d = new Draft(axisOf([[x, ZN], [x, ZS]]), o.mid).use(CAST, 0.7);
      sweep(d, [0, ZC - ZN, ZS - ZN], 1, [[-0.35, 0.1, 0.8], [-0.35, -0.25, 0.9], [0.35, -0.25, 0.9], [0.35, 0.1, 0.8]], (s) => soffit(x, ZN + s));
    }
    for (const [a, b] of [[XW, 1547.1], [1554.0, XE]]) {
      const g = o.world.g.use(GROUND.sidewalk, 0xffffff, 1, 2), n = near ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const p = lerp(z0, z1, i / n), q = lerp(z0, z1, (i + 1) / n), id = [[a, p], [b, p], [b, q], [a, q]].map(([x, z]) => g.v(x, deckY(x, z) - 0.005, z, 0, 1, 0, x, z));
        g.up(id[0], id[1], id[2]); g.up(id[0], id[2], id[3]);
      }
    }
    if (near) for (let i = 0; i < 3; i++) {
      const p = lerp(z0, z1, i / 3), q = lerp(z0, z1, (i + 1) / 3);
      pave(o, boxR(1545.6, p, 1546.4, q), (x, z) => deckY(x, z) + 0.005, 'pavers', 0xffffff, 1, 4);
    }
    const nA = axisOf([[XW, ZN], [XE, ZN]]), sA = axisOf([[XW, ZS], [XE, ZS]]);
    castWall(o, nA, 1, () => -7.7, (s) => soffit(XW + s, ZN) + 0.3, 31, { plain: true });
    castWall(o, sA, -1, () => LOW, (s) => soffit(XW + s, ZS) + 0.3, 32, { plain: true });
    slab(o, boxR(XW, ZC, XE, ZS), LOW + 0.01, 0.95);
    apply(o.flat, fin('ballast', 0xffffff, 0.6));
    face(o.flat, [XW, -7.97, ZN], [XE, -7.97, ZN], [XE, -7.97, ZC], [XW, -7.97, ZC], UP);
    const i0 = o.mid.n;
    apply(o.mid, CAST);
    face(o.mid, [XW + 3, -8.2, ZC], [XE, -8.2, ZC], [XE, LOW + 0.01, ZC], [XW + 3, LOW + 0.01, ZC], [0, 0, -1]);
    wet(o.mid, i0, -7.67);
    steps(o, Frame.between([XW + 3, ZC - 1.2], [XW, ZC - 1.2]), 0, 3, -7.95, 4, 0.2, 0.3);
    pipeRail(o, rail, 0, () => LOW, 1.0, { mid: true });
    if (near) {
      mural(o, Frame.between([XE, ZS], [XW, ZS]), XE - XW, LOW + 1.15, (u) => Math.min(LOW + 2.6, soffit(XE - u, ZS) - 0.35));
      apply(o.mid, fin('painted', 0x3a3c3e, 1.1));
      o.mid.tube([XW + 0.3, LOW + 0.9, ZS - 0.1], [XE - 0.3, LOW + 0.9, ZS - 0.1], 0.026, 4);
      if (o.near) { const q = apply(o.fine(1549, ZS), fin('painted', 0x3a3c3e, 1.1)); for (let x = XW + 1; x < XE; x += 2.4) q.strut([x, LOW + 0.88, ZS], [x, LOW + 0.88, ZS - 0.1], 0.03, 0.03); }
      for (const x of [1546, 1553]) { o.mid.paint('lamp', 0xffe2b8, 1, 0); o.mid.block([x, soffit(x, -790.4) - 0.05, -790.4], [1, 0, 0], UP, [0, 0, 1], 0.5, 0.05, 0.12); }
    }
    for (const [x, dir] of [[XW, -1], [XE, 1]] as [number, number][]) {
      const A = axisOf([[x, z0], [x, z1]]), y: Fn = (s) => deckY(x, z0 + s), d = new Draft(A, k), ss = A.stations(0, A.len, near ? 4.5 : 14);
      d.use(PALE);
      d.run(ss, rect(-dir * 0.5, dir * 0.15, -0.85, 0.45, 0, 0.85, 1.05), y);
      if (near) {
        const q = o.near ? apply(o.fine(x, -794), PALE, 0.6) : null;
        if (q) for (let s = 1.7; s < A.len - 1; s += 1.7) face(q, A.P(s, dir * 0.156, y(s) - 0.85), A.P(s + 0.02, dir * 0.156, y(s) - 0.85), A.P(s + 0.02, dir * 0.156, y(s) + 0.45), A.P(s, dir * 0.156, y(s) + 0.45), d.out(s, dir));
      }
      pipeRail(o, A, -dir * 0.15, (s) => y(s) + 0.45, 0.6, { mid: true, look: fin('painted', 0x55585a, 1.1, 0.3) });
      d.on(k, PALE);
      d.box(0.3, -dir * 0.17, -8.2, y(0.3) - 0.8, 0.6, 0.64, 0, false);
      d.box(A.len - 0.3, -dir * 0.17, LOW - 0.3, y(A.len - 0.3) - 0.8, 0.6, 0.64, 0, false);
    }
  });
}

function bowl(c: Creek, x: number, y: number, z: number) {
  c.post(x, y, z, 0.6, 0.5);
  c.copies([{ kind: 'fountain', x, z, y: y + 0.36, scale: 0.8 }]);
  c.draw(x, z, (o) => {
    if (o.lod) return;
    apply(o.mid, fin('tinted', 0xb8a48c, 1.1, 0.2));
    o.mid.lathe(x, y, z, [[0.3, 0], [0.62, 0.2], [0.78, 0.42]], 8);
    o.flat.paint('earth', 0xffffff, 0.8); o.flat.lathe(x, y, z, [[0.77, 0.41], [0, 0.38]], 8);
  });
}

const BRICK: Cover = { g: 'pavers', tint: 0xd8c0e0, k: 0.9 };

function terraces(c: Creek, rise: number, topT: number, G: H) {
  const front = (i: number) => AZ + i * TREAD, back = (i: number) => (i === TIERS - 1 ? BACK : front(i + 1)), ty = (i: number) => LOW + (i + 1) * rise;
  for (let i = 0; i < TIERS; i++) c.reshape({ ring: boxR(AX0[i], front(i), ST0, back(i)), y: ty(i), finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });
  const g = new Ground();
  for (let i = 0; i < TIERS; i++) {
    const a = front(i), y = ty(i);
    g.q([ST0, y - rise, a], [AX1, y - rise, a], [AX1, y, a + 1.0], [ST0, y, a + 1.0]);
    g.flat(ST0, a + 1.0, AX1, back(i), y);
  }
  g.lay(c, boxR(ST0, AZ, AX1, BACK));
  const up = G(XW, ZS) + 0.45, knee = AZ + 1, endT = topT + 0.45;
  const top: Fn = (z) => lerp(up, endT, clamp((z - knee) / (BACK - knee), 0, 1));
  const zs = [ZS, knee, BACK];
  const fillY: H = (x, z) => Math.min(G(x, z), top(z) - 0.3);
  c.reshape({ ring: boxR(AX1, ZS, XW, BACK), y: fillY, cell: 3, finish: null, edge: null, cutPaths: true, trees: false, key: 'mulch' });
  const railA = axisOf([[AX1 + 0.2, ZS + 0.2], [AX1 + 0.2, knee], [AX1 + 0.2, BACK - 1.5]]);
  const railY: Fn = (s) => top(railA.xz(s)[1]);
  guardLine(c, railA, 0, (s) => railY(s) - 1, 2, 0.4);
  const turnA = axisOf([[AX1 + 0.2, ZS + 0.2], [XW + 0.1, ZS + 0.2]]), turnY = up;
  c.wall([[AX1, LOW - 0.3, ZS + 0.2], [XW, LOW - 0.3, ZS + 0.2]], up - LOW + 0.3, 0.4);
  guardLine(c, turnA, 0, () => turnY - 0.5, 1.7, 0.3);
  for (const [x, i] of [[1536.2, 0], [1533.6, 1], [1535.4, 3], [1532, 4]]) bowl(c, x, ty(i), front(i) + 0.7);
  for (let z = ZS + 1.6; z < BACK - 1; z += 1.8) c.copies([{ kind: 'fountain', x: (AX1 + XW) / 2 + 0.2, z, y: fillY((AX1 + XW) / 2 + 0.2, z) - 0.05, scale: 0.7 }]);
  c.tree(1529.5, front(2) + 0.95, { species: 'redbud', height: 6.5, y: ty(2) });

  c.draw(1532, -781, (o) => {
    const near = o.lod === 0;
    for (let i = 0; i < TIERS; i++) {
      const z = front(i), y = ty(i), a = AX0[i], f = new Frame(ST0, z, -1, 0), L = ST0 - a, D = 0.65;
      apply(o.flat, BLOCK, o.near ? 0.6 : 1);
      panel(o.flat, f, 0, L, y - rise - 0.1, y + 0.02, 0, 0.75, 1.05);
      apply(o.flat, BLOCK);
      quadK(o.flat, [[a, y - 1.2, z], [a, y - 1.2, back(i)], [a, y + 0.02, back(i)], [a, y + 0.02, z]], [-1, 0, 0], [0.75, 0.75, 1, 1]);
      if (near) quadK(o.flat, [[ST0, y - rise, z], [ST0, y - rise, z + 0.9], [ST0, y + 0.02, z + 0.9], [ST0, y + 0.02, z]], [1, 0, 0], [0.75, 0.75, 1, 1]);
      apply(o.flat, BLOCK, 1.08);
      face(o.flat, [a, y + 0.02, z], [ST0, y + 0.02, z], [ST0, y + 0.02, z + D], [a, y + 0.02, z + D], UP);
      if (i === TIERS - 1) slab(o, boxR(a, z + D, ST0, back(i)), y + 0.01);
      else if (i % 3) pave(o, boxR(a, z + D, ST0, back(i)), y + 0.01, 'grass', 0xffffff, 1.05); else slab(o, boxR(a, z + D, ST0, back(i)), y + 0.01);
      if (o.near) {
        const k = o.fine(a + 5, z), R = rng(700 + i), N = f.dir(1);
        for (let u = 0; u < L - 0.05;) {
          let l = 1.1 + R() * 0.7;
          if (L - u - l < 0.6) l = L - u;
          const v = 0.92 + R() * 0.16, w = 0.03 + R() * 0.015, p = u + 0.012, q = u + l - 0.012, lo = y - rise - 0.05;
          apply(k, BLOCK, v);
          quadK(k, [f.P(p, lo, w), f.P(q, lo, w), f.P(q, y - 0.03, w), f.P(p, y - 0.03, w)], N, [0.78, 0.78, 1.05, 1.05]);
          quadK(k, [f.P(p, y - 0.03, w), f.P(q, y - 0.03, w), f.P(q, y + 0.03, w - 0.05), f.P(p, y + 0.03, w - 0.05)], [N[0], 1, N[2]], [1.15, 1.15, 1.15, 1.15]);
          quadK(k, [f.P(p, y + 0.03, w - 0.05), f.P(q, y + 0.03, w - 0.05), f.P(q, y + 0.03, -D), f.P(p, y + 0.03, -D)], UP, [1.08, 1.08, 1.02, 1.02]);
          u += l;
        }
      }
      steps(o, f, ST0 - AX1, 0, y - rise, 3, rise / 3, 0.3, BLOCK);
      slab(o, boxR(ST0, z + 0.9, AX1, back(i)), y);
    }
    if (near) {
      const path: V[] = [[AX1 - 0.1, LOW + 0.9, front(0) - 0.4]];
      for (let i = 0; i < TIERS; i++) path.push([AX1 - 0.1, ty(i) - rise + 0.9, front(i)], [AX1 - 0.1, ty(i) + 0.9, front(i) + 0.9]);
      path.push([AX1 - 0.1, topT + 0.9, front(TIERS - 1) + 1.3]);
      apply(o.mid, STAINLESS); o.mid.pipe(path, 0.028, 3);
      if (o.near) { const q = apply(o.fine(AX1, -781), STAINLESS); for (const p of path.filter((_, i) => i % 2 === 0)) q.strut(p, [AX1, p[1] - 0.06, p[2]], 0.03, 0.03); }
    }
    pipeRail(o, turnA, 0, () => turnY, 1.05, { mid: true, look: BLACK });
    stoneFace(o, [XW + 0.2, ZS], [AX1, ZS], LOW - 0.2, up, 303);
    stoneFace(o, [AX1, ZS], [AX1, knee], LOW - 0.2, up, 300);
    stoneFace(o, [AX1, knee], [AX1, BACK], LOW - 0.2, up, 301, endT);
    apply(o.mid, CREAM, 0.9);
    face(o.mid, [AX1, fillY(AX1, ZS) - 0.3, ZS + 0.35], [XW, fillY(XW, ZS) - 0.3, ZS + 0.35], [XW, up, ZS + 0.35], [AX1, up, ZS + 0.35], [0, 0, 1]);
    for (let i = 0; i < 2; i++) {
      const a = zs[i], b = zs[i + 1], x = AX1 + 0.35;
      face(o.mid, [x, fillY(x, a) - 0.3, a], [x, fillY(x, b) - 0.3, b], [x, top(b), b], [x, top(a), a], [1, 0, 0]);
      pave(o, boxR(AX1, a, XW, b), fillY, 'mulch', 0xffffff, 1);
      face(o.mid, [XW, Math.min(G(XW, a), fillY(XW, a)) - 0.2, a], [XW, Math.min(G(XW, b), fillY(XW, b)) - 0.2, b], [XW, Math.max(G(XW, b), fillY(XW, b)) + 0.1, b], [XW, Math.max(G(XW, a), fillY(XW, a)) + 0.1, a], [1, 0, 0]);
      face(o.mid, [XW, fillY(XW, a) - 0.2, a], [XW, fillY(XW, b) - 0.2, b], [XW, Math.max(G(XW, b), fillY(XW, b)) + 0.1, b], [XW, Math.max(G(XW, a), fillY(XW, a)) + 0.1, a], [-1, 0, 0]);
    }
    face(o.mid, [AX1, topT - 0.3, BACK], [AX1 + 0.35, topT - 0.3, BACK], [AX1 + 0.35, endT, BACK], [AX1, endT, BACK], [0, 0, 1]);
    face(o.mid, [AX1, Math.min(topT, fillY(AX1, BACK)) - 0.3, BACK], [XW, Math.min(topT, fillY(XW, BACK)) - 0.3, BACK], [XW, Math.max(topT, fillY(XW, BACK)), BACK], [AX1, Math.max(topT, fillY(AX1, BACK)), BACK], [0, 0, 1]);
    pipeRail(o, railA, 0, railY, 1.0, { mid: true, look: BLACK });
  });
}

function upperPlaza(c: Creek, topT: number, y0: number, G: H) {
  const xs = [PX0, PX0 + 0.8, 1530, 1538, PX1 - 0.8, PX1], zs = [BACK, BACK + 0.7, -774.7, PZ1 - 0.7, PZ1];
  const H0: H = (x, z) => {
    const t = (z - BACK) / (PZ1 - BACK), inner = lerp(y0, topT, smooth(PX0, 1530, x));
    const level0 = lerp(inner, G(PX1, z), smooth(AX1 - 2.2, PX1, x));
    return lerp(level0, G(x, z), smooth(0.4, 1, t));
  };
  const g = new Ground(), rimS = new Ground(), field = new Ground();
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
    const P = (a: number, b: number): V => [xs[a], H0(xs[a], zs[b]), zs[b]], q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
    g.q(q[0], q[1], q[2], q[3]);
    (i && j && i < xs.length - 2 && j < zs.length - 2 ? field : rimS).q(q[0], q[1], q[2], q[3]);
  }
  const ring = boxR(PX0, BACK, PX1, PZ1), at = g.lay(c, ring), Y: H = (x, z) => { const y = at(clamp(x, PX0 + 0.01, PX1 - 0.01), clamp(z, BACK + 0.01, PZ1 - 0.01)); return Number.isNaN(y) ? H0(x, z) : y; };
  c.clearCurbs(ring);
  c.clearGrass(boxR(PX0, PZ1 - 0.2, PX1, PZ1 + 0.4));
  bowl(c, 1530, Y(1530, -776.4), -776.4);
  c.draw(1533, -774, (o) => {
    if (o.lod) { pave(o, ring, (x, z) => Y(x, z) + 0.05, 'pavers', BRICK.tint, BRICK.k); return; }
    drawSoup(o, rimS.s, () => WALKTOP, () => 1);
    drawSoup(o, field.s, () => BRICK, () => 1);
    apply(o.flat, CAST, 0.85);
    face(o.flat, [PX0, Y(PX0, BACK) - 1, BACK], [PX0, Y(PX0, PZ1) - 1, PZ1], [PX0, Y(PX0, PZ1), PZ1], [PX0, Y(PX0, BACK), BACK], [-1, 0, 0]);
    for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i], b = xs[i + 1]; face(o.flat, [a, H0(a, PZ1) - 0.6, PZ1], [b, H0(b, PZ1) - 0.6, PZ1], [b, H0(b, PZ1), PZ1], [a, H0(a, PZ1), PZ1], [0, 0, 1]); }
    face(o.flat, [PX1, H0(PX1, BACK) - 0.6, BACK], [PX1, H0(PX1, PZ1) - 0.6, PZ1], [PX1, H0(PX1, PZ1), PZ1], [PX1, H0(PX1, BACK), BACK], [1, 0, 0]);
  });
}
const WALKTOP: Cover = { g: 'sidewalk', tint: 0xfff8ec, k: 1.12 }, MULCH: Cover = { g: 'mulch', k: 0.9 };

function eastStair(c: Creek, stairY: Fn, solid: Solid, G: H, northEdge: XZ[], pz: Fn) {
  const run = SX1 - SX0, ZB = -821.5, F = 4, per = 5, r = (UPPER - LOW) / (F * per), t = 0.42, fl = run / F;
  const g = new Ground();
  for (let i = 0; i < F; i++) {
    const a = SX0 + i * fl, y = LOW + i * per * r;
    g.q([a, y, SZ0], [a, y, SZ1], [a + per * t, y + per * r, SZ1], [a + per * t, y + per * r, SZ0]);
    g.flat(a + per * t, SZ0, i === F - 1 ? SX1 : a + fl, SZ1, y + per * r);
  }
  g.lay(c, boxR(SX0, SZ0, SX1, SZ1));
  const flat = (ring: XZ[], y: number, key: string) => c.reshape({ ring, y, finish: null, edge: null, cutPaths: true, trees: false, key });
  const N = 6, x0 = 1581, w = (SX1 - x0) / N, beds: { ring: XZ[]; edge: XZ[]; y: number }[] = [];
  const edgeZ = (x: number) => (x >= CULV.p1 ? ZB : lerp(-816.5, -820, (x - 1581) / 4));
  for (let i = 0; i < N; i++) {
    const a = x0 + i * w, b = a + w, za = edgeZ(a), zb = edgeZ(b);
    const back: XZ[] = a < CULV.p1 && b > CULV.p1 ? [[b, ZB], [CULV.p1, ZB], [CULV.p1, -820], [a, za]] : [[b, zb], [a, za]];
    const y = Math.max(LOW + 0.6 + i * ((UPPER - 0.2 - LOW - 0.6) / (N - 1)), pz(za) + 0.3, i ? beds[i - 1].y + 0.4 : -99);
    beds.push({ ring: [[a, SZ0], [b, SZ0], ...back], edge: [[a, za], [a, SZ0 - 0.2]], y });
  }
  beds[0].edge = [[x0 + w, edgeZ(x0 + w) + 0.2], [x0 + 0.2, -816.5], [x0 + 0.2, SZ0 - 0.2]];
  for (let i = 1; i < N; i++) if (x0 + i * w < CULV.p1 - 0.1) beds[i].edge = [[Math.min(CULV.p1, x0 + (i + 1) * w), edgeZ(Math.min(CULV.p1, x0 + (i + 1) * w)) + 0.2], [x0 + i * w + 0.2, edgeZ(x0 + i * w) + 0.2], [x0 + i * w + 0.2, SZ0 - 0.2]];
  const nose: Fn = (x) => { const i = clamp(Math.floor((x - SX0) / fl), 0, F - 1); return LOW + (i * per + Math.min(per, 1 + (x - SX0 - i * fl) / t)) * r; };
  beds.forEach((b, i) => {
    flat(b.ring, b.y, 'grass');
    const a = x0 + i * w + w / 2 + 0.1, seat = { y: b.y, anywhere: true, ledge: true };
    for (let z = SZ0 - 1.1, k = 0; z > edgeZ(a - 0.8) + 0.8; z += -1.15, k++) {
      const kind = (['grass', 'coneflower', 'grass', 'privet', 'grass', 'susan'] as const)[(k + i * 2) % 6];
      plants.one(c, kind, a + (k % 2 ? 0.2 : -0.2), z, kind === 'privet' ? 0.8 : 1.35, seat);
    }
  });
  const cuts = [SX0, SX1];
  for (let i = 0; i < F; i++) cuts.push(SX0 + i * fl, SX0 + i * fl + (per - 1) * t);
  for (let i = 0; i < N; i++) cuts.push(x0 + i * w);
  cuts.sort((p, q) => p - q);
  const cheeks: [number, number, number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    if (b - a < 0.05) continue;
    const m = Math.floor(((a + b) / 2 - x0) / w), lo = m < 0 ? -99 : beds[Math.min(N - 1, m)].y + 0.12;
    const ya = Math.max(lo, nose(a + 1e-4) + 0.12), yb = Math.max(lo, nose(b - 1e-4) + 0.12), last = cheeks[cheeks.length - 1];
    if (last && Math.abs(last[3] - ya) < 0.01 && Math.abs((last[3] - last[2]) / (last[1] - last[0]) - (yb - ya) / (b - a)) < 0.01) { last[1] = b; last[3] = yb; } else cheeks.push([a, b, ya, yb]);
  }
  const sy = (x: number) => Math.min(UPPER - 0.1, stairY(x) + 0.5);
  const slope: XZ[] = [[ABUT, SZ1], ...[...PZ_NORTH].reverse()];
  const lawn = tin(slope, [], (x) => sy(x), 4, 3);
  c.reshape({ ring: slope, ...lawn, finish: null, edge: null, cutPaths: true, trees: false, key: 'grass' });
  plants.area(c, [[1580, -810.6], [1592, -810.6], [1592, -806.8], [1580, -806.8]], { y: (x) => sy(x) - 0.05, anywhere: true, scheme: 'terrace', mix: [['grass', 2], ['coneflower', 2], ['privet', 1]], max: 10, maxHeight: 1.4, spread: 'masses', seed: 61 });

  const edgeN = axisOf(northEdge), topN: Fn = (s) => Math.max(G(...edgeN.xz(s, -0.8)), G(...edgeN.xz(s, -2.5)), c.ground(...edgeN.xz(clamp(s, 0.3, edgeN.len - 0.3), 0.5))) + 0.25;
  const cheek = axisOf([[ABUT, SZ1 + 0.2], [SX1, SZ1 + 0.2]]);
  const cTop: Fn = (s) => Math.max(sy(ABUT + s) + 0.1, Math.min(UPPER, stairY(ABUT + s + 1.8)) + 0.3);
  const west = axisOf([[ABUT + 0.2, AB_N], [ABUT + 0.2, SZ1]]);
  solid.sheet(cheek, 0, () => LOW - 0.3, cTop, 6);
  for (const [a, b, ya, yb] of cheeks) solid.quad([a, LOW - 0.3, SZ0 - 0.2], [b, LOW - 0.3, SZ0 - 0.2], [b, yb, SZ0 - 0.2], [a, ya, SZ0 - 0.2]);
  solid.sheet(west, 0, () => LOW - 0.3, () => sy(ABUT) + 0.1);
  solid.sheet(edgeN, 0, () => LOW - 0.3, topN, 3.5);
  guardLine(c, edgeN, -0.2, topN, 1.1, 0.15);

  c.draw(1586, -814, (o) => {
    for (let i = 0; i < F; i++) {
      const a = SX0 + i * fl, y = LOW + i * per * r;
      steps(o, new Frame(a, SZ0, 0, 1), 0, SZ1 - SZ0, y, per, r, t, CAST);
      slab(o, boxR(a + per * t, SZ0, i === F - 1 ? SX1 : a + fl, SZ1), y + per * r);
    }
    const zm = (SZ0 + SZ1) / 2;
    if (!o.lod) {
      const path: V[] = [];
      apply(o.mid, STAINLESS);
      for (let i = 0; i < F; i++) {
        const a = SX0 + i * fl, y = LOW + i * per * r + 0.9;
        path.push([a, y, zm], [a + per * t, y + per * r, zm]);
        for (const [x, h] of [[a + 0.1, y], [a + per * t, y + per * r]]) o.mid.tube([x, h - 1.1, zm], [x, h, zm], 0.03, 3);
      }
      o.mid.pipe(path, 0.028, 3);
    }
    stoneWall(o, cheek, cTop, (s, d) => (d > 0 ? sy(ABUT + s) : stairY(ABUT + s) - 0.5), 401, { w: 0.4, faces: [-1] });
    stoneWall(o, west, () => sy(ABUT) + 0.1, (_s, d) => (d < 0 ? LOW - 0.3 : sy(ABUT)), 402, { w: 0.4, faces: [-1] });
    if (o.lod) pave(o, slope, (x) => sy(x), 'grass', 0xffffff, 1); else drawSoup(o, lawn, () => LAWN, () => 1);
    rakedWall(o, cheeks, SZ0 - 0.2, 0.2, 430);
    beds.forEach((b, i) => {
      const W = axisOf(b.edge);
      stoneWall(o, W, () => b.y + 0.1, (s, d) => (d > 0 ? Math.min(b.y, c.ground(...W.xz(s, 0.6)), c.ground(...W.xz(s, 1.2))) - 0.4 : b.y), 410 + i, { w: 0.4, faces: [1], deep: 1.6 });
      pave(o, b.ring, b.y, 'grass', 0xffffff, 0.95);
    });
    const footN: Fn = (s) => c.ground(...edgeN.xz(clamp(s, 0.3, edgeN.len - 0.3), 0.5));
    castWall(o, edgeN, 1, footN, topN, 420, { plain: true });
    guard(o, edgeN, -0.2, (s) => topN(s) + 0.06);
    const last = beds[N - 1].y;
    castWall(o, axisOf([[SX1, ZB], [SX1, SZ0]]), 1, () => Math.min(G(SX1 + 0.5, -818), last), () => Math.max(last, G(SX1 + 0.5, -818)) + 0.2, 421, { plain: true });
    apply(o.flat, CAST, 0.85);
    face(o.flat, [SX1, last - 0.5, ZB], [SX1, last - 0.5, SZ0], [SX1, Math.max(last, G(SX1 + 0.5, -818)) + 0.2, SZ0], [SX1, Math.max(last, G(SX1 + 0.5, -818)) + 0.2, ZB], [1, 0, 0]);
  });
}

function rakedWall(o: Sink, runs: [number, number, number, number][], z: number, hw: number, seed: number) {
  const near = o.lod === 0, k = o.flat, cap = 0.1, z0 = z - hw, z1 = z + hw;
  runs.forEach(([a, b, ya, yb], i) => {
    const lo = Math.min(ya, yb) - 1.8, prev = i ? runs[i - 1][3] : lo, next = i + 1 < runs.length ? runs[i + 1][2] : lo;
    apply(k, o.near ? CREAM : fin('stone', 0xf4e4c4, 1.35, 0.3), o.near ? 0.62 : 1);
    for (const [q, d] of [[z1 - 0.02, 1], [z0 + 0.02, -1]]) quadK(k, [[a, lo, q], [b, lo, q], [b, yb - cap, q], [a, ya - cap, q]], [0, 0, d], [0.7, 0.7, 1, 1]);
    if (ya > prev + 0.02) face(k, [a, prev - 0.1, z0], [a, prev - 0.1, z1], [a, ya, z1], [a, ya, z0], [-1, 0, 0]);
    if (yb > next + 0.02) face(k, [b, next - 0.1, z0], [b, next - 0.1, z1], [b, yb, z1], [b, yb, z0], [1, 0, 0]);
    apply(k, CAPSTONE);
    face(k, [a, ya, z0 - 0.03], [b, yb, z0 - 0.03], [b, yb, z1 + 0.03], [a, ya, z1 + 0.03], UP);
    if (!near) return;
    apply(k, CAPSTONE, 0.9);
    for (const [q, d] of [[z1 + 0.03, 1], [z0 - 0.03, -1]]) face(k, [a, ya - cap, q], [b, yb - cap, q], [b, yb, q], [a, ya, q], [0, 0, d]);
    if (!o.near) return;
    const f = o.fine(a, z), base = Math.min(ya, yb) - 1.5;
    slopedAshlar(f, new Frame(a, z1 - 0.03, 1, 0), b - a, base, ya - cap, yb - cap, seed + i * 7);
    slopedAshlar(f, new Frame(b, z0 + 0.03, -1, 0), b - a, base, yb - cap, ya - cap, seed + i * 7 + 3);
  });
}

function trestle(c: Creek, ground: H, wallTop: number) {
  c.bridge('osm:way/615995641#3')?.remove();
  eastPlaza(c);
  const b = c.bridge('osm:way/617339815');
  if (!b) return;
  b.remove();
  const p0 = b.at(0), p1 = b.at(b.len), A = axisOf([[p0[0], p0[2]], [p1[0], p1[2]]]), hw = b.half[1];
  const sill = sillY(c.grade(SILL_X, SILL_Z)), s0 = A.so(XE + 0.15, SILL_Z)[0], join = 8;
  const yaw = Math.atan2(p1[0] - p0[0], p1[2] - p0[2]);
  const g0 = 2.3, pier = 14.2, g1 = 14.0, bent = 20.2, end = A.so(ABUT, -804.2)[0];
  const y: Fn = (s) => (s < join ? lerp(sill, b.deck(join), clamp((s - s0) / (join - s0), 0, 1)) : lerp(b.deck(join), UPPER, clamp((s - join) / (end - join), 0, 1)));
  const tie = -0.12, gTop = -0.34, gBot = -1.55, pierTop = LOW + 1.3;
  const [px, pz] = A.xz(pier), [bx, bz] = A.xz(bent);
  c.box(px, LOW - 1, pz, 3.6, pierTop - LOW + 1, 1.7, yaw, 'bridge');
  c.box(px, pierTop, pz, 2.8, y(pier) - pierTop - 0.3, 1.0, yaw, 'bridge');
  c.box(bx, ground(bx, bz) - 0.5, bz, 3.0, y(bent) - ground(bx, bz), 0.45, yaw, 'bridge');
  const r0 = s0 - 0.35;
  for (const sd of [-1, 1]) guardLine(c, A, sd * (hw + 0.08), (s) => y(s) - 0.3, 1.5, 0.15, r0, end + 0.2);
  const deck = new Ground(), zA = SILL_Z - SILL_W, zB = SILL_Z + SILL_W, lip = XE + 0.3;
  deck.band(A, -hw - 0.15, hw + 0.15, y, y, [s0 - 0.3, join, end + 0.3]);
  deck.flat(SILL_X - 0.3, zA, lip, zB, sill - 0.005);
  c.mesh(deck.s.pos, deck.s.idx, true);
  const pierH = Math.max(wallTop, sill + 0.3) + 0.12, piers = [zA - 0.3, zB + 0.3];
  for (const z of piers) c.box(XE - 0.15, sill - 0.5, z, 0.7, pierH - sill + 0.5, 0.6, 0, 'bridge');

  const RUST = fin('rust', 0xd8c8c4, 0.72, 0.8), WOOD = mat('timberGrey', 1.1), DECK = fin('timber', 0xb8b4b0, 1.25, 0.5);
  c.draw(...A.xz(12), (o) => {
    const near = o.lod === 0, d = new Draft(A, o.big), ss = near ? [s0, join, end + 0.1] : [s0, end + 0.1], out = hw + 0.35;
    d.use(DECK, o.near ? 0.45 : 1); d.run(ss, rect(-hw - 0.15, hw + 0.15, -tie, o.near ? -0.02 : 0, 0, 0.8, 1), y, false);
    if (o.near) {
      const n = 12, w = hw + 0.15, pw = (2 * w) / n;
      for (let i = 0; i < n; i++) {
        const p = -w + i * pw + 0.007, q = p + pw - 0.014;
        for (let a = s0, j = 0; a < end - 0.01; j++) {
          const h = hash2(i, j, 21);
          let e = Math.min(end, a + (j ? 3 + h * 1.5 : 1 + h * 3));
          if (a < join - 0.05) e = Math.min(e, join);
          const k = apply(o.fine(...A.xz(a)), DECK, 0.85 + 0.3 * h);
          k.u0 = h * 7;
          quadK(k, [A.P(a + 0.006, p, y(a)), A.P(e - 0.006, p, y(e)), A.P(e - 0.006, q, y(e)), A.P(a + 0.006, q, y(a))], UP, [1, 1, 1, 1]);
          k.u0 = 0;
          a = e;
        }
      }
    }
    d.use(RUST);
    for (const s of [-0.85, 0.85]) d.run(near ? [g0, join, g1] : [g0, g1], ibeam(s, 0.36, gBot, gTop, 0.05, 0.04, !near), y, near);
    if (near) for (const sd of [-1, 1]) {
      const k = apply(o.near ? o.fine(...A.xz(8)) : o.flat, fin('rust', 0xffffff, 1.0, 0.7)), cols = o.near ? 28 : 10, rows = o.near ? 4 : 2;
      grid(k, cols, rows, d.out(8, sd), (i, j) => {
        const s = lerp(g0, g1, i / cols), h = lerp(gBot + 0.05, gTop - 0.05, j / rows);
        const m = 0.6 * noise(s / 1.7, h / 0.9, 8 + sd) + 0.4 * noise(s / 0.7, h / 0.5, 12 + sd);
        const streak = noise(s / 0.5, 3, 30 + sd), v = (0.5 + 0.5 * m) * (j === rows ? 0.7 + 0.2 * streak : 1);
        const paint = smooth(0.55, 0.75, noise(s / 2.6, h / 1.4, 50 + sd));
        return [A.P(s, sd * 0.878, y(s) + h), [lerp(v * 0.95, 1.3, paint), lerp(v, 1.0, paint), lerp(v * 1.08, 1.2, paint)]];
      });
    }
    d.use(TIMBER);
    for (const s of near ? [-0.8, 0.8] : [0]) d.run([g1, end], rect(s - (near ? 0.15 : 1.1), s + (near ? 0.15 : 1.1), -0.72, -tie - 0.2), y, false);
    if (!near) d.run(ss, rect(-out, out, -tie - 0.2, -tie), y, false);
    else {
      d.on(o.mid, TIMBER, 0.6); d.run(ss, rect(-hw, hw, -tie - 0.2, -tie), y, false);
      for (let i = 0, s = s0 + 0.4; s < end; s += 0.42, i++) {
        if (!o.near) break;
        d.on(o.fine(...A.xz(s)), TIMBER, 0.85 + 0.3 * hash2(i, 3, 1));
        d.box(s, 0, y(s) - tie - 0.22, y(s) - tie, 0.22, 2 * out + 0.2, 0, false);
      }
      d.on(o.mid, WOOD, 0.9);
      for (const s of [-1, 1]) d.run(ss, rect(s * (out - 0.1), s * (out + 0.08), -tie, -tie + 0.14), y, false);
    }
    if (near) for (const sd of [-1, 1]) {
      const web = sd * 0.885;
      for (let s = g0 + 0.3; s < g1 && o.near; s += 2.4) { d.on(o.fine(...A.xz(s)), RUST, 0.9); d.box(s, sd * 0.94, y(s) + gBot + 0.05, y(s) + gTop - 0.05, 0.06, 0.14); }
      if (!o.near) continue;
      for (let s = g0 + 0.2; s < g1 - 0.1; s += 0.4) {
        d.on(o.fine(...A.xz(s)), RUST, 1.2);
        for (const h of [gBot + 0.12, gBot + 0.24, gTop - 0.12]) d.rivet(A.P(s, web, y(s) + h), d.out(s, sd), 0.025);
      }
    }
    for (const sd of [-1, 1]) {
      const off = sd * (hw + 0.08), a = r0, e = end + 0.1, rs = [a, join, e];
      d.on(o.mid, WOOD); d.run(near ? rs : [a, e], rect(off - 0.08, off + 0.08, 1.05, 1.11), y, near);
      if (!near) continue;
      d.use(fin('painted', 0x4c5054, 1.1, 0.3));
      for (const s of even(a, e, 2.4)) d.k.tube(A.P(s, off, y(s) - 0.1), A.P(s, off, y(s) + 1.05), 0.04, 3);
      const cable = (k: Kit, h: number, t: number) => { for (let i = 0; i < 2; i++) wire(k, A, off, rs[i], rs[i + 1], y(rs[i]) + h, y(rs[i]) + h + t, y(rs[i + 1]) + h, y(rs[i + 1]) + h + t); };
      cable(apply(o.flat, STAINLESS, 0.9), 0.5, 0.03);
      if (o.near) {
        const k = apply(o.fine(...A.xz(12)), STAINLESS, 0.8);
        for (let h = 0.1; h < 1.0; h += 0.1) if (Math.abs(h - 0.5) > 0.01) cable(k, h, 0.012);
      }
    }
    const f = Frame.between(A.xz(pier), A.xz(pier + 1));
    apply(o.big, fin('tinted', 0xc8c6c0, 1.05, 0.4));
    const lo = LOW - 1.2, C4 = (u: number, w: number, h: number) => [f.P(-u, h, -w), f.P(u, h, -w), f.P(u, h, w), f.P(-u, h, w)];
    const B0 = C4(1.0, 2.0, lo), B1 = C4(0.75, 1.7, pierTop);
    for (let i = 0; i < 4; i++) { const p = B0[i], q = B0[(i + 1) % 4]; quadK(o.big, [p, q, B1[(i + 1) % 4], B1[i]], [(p[0] + q[0]) / 2 - px, 0, (p[2] + q[2]) / 2 - pz], [0.7, 0.7, 1.05, 1.05]); }
    face(o.big, B1[0], B1[1], B1[2], B1[3], UP);
    apply(o.big, TIMBER);
    const frame = (F: Frame, base: number, cap: number, rows: number[]) => {
      const deep = rows.length > 1 ? 0.65 : 0.3;
      F.box(o.big, -deep, deep, cap - 0.4, cap, -1.7, 1.7);
      if (rows.length > 1) F.box(o.big, -0.65, 0.65, base, base + 0.3, -1.6, 1.6, 0, false);
      for (const u of rows) for (const w of near ? [-1.2, 0, 1.2] : [-1, 1]) o.big.strut(F.P(u, base, w * 1.1), F.P(u, cap - 0.4, w), 0.42, 0.42);
    };
    frame(f, pierTop, y(pier) + gBot + 0.02, near ? [-0.35, 0.35] : [0]);
    f.box(o.big, 0.1, 0.6, y(pier) + gBot, y(pier) - 0.72, -1.4, 1.4, 0, false);
    const fb = Frame.between(A.xz(bent), A.xz(bent + 1)), gb = ground(bx, bz) - 0.4;
    frame(fb, gb, y(bent) - 0.72, [0]);
    if (near) for (const s of [-1, 1]) o.mid.paint('timber', 0x8a8078, 0.6, 0.6).strut(fb.P(0.2 * s, gb + 0.6, -1.3 * s), fb.P(0.2 * s, y(bent) - 1.2, 1.3 * s), 0.1, 0.25);
    const CAP = fin('tinted', 0xd8d4cc, 1.1, 0.2), seat = new Frame(0, SILL_Z, 1, 0);
    apply(o.big, CAST);
    seat.box(o.big, XE - 0.1, XE + 1.5, -8.2, y(2) + gBot, -1.5, 1.5, 0, false);
    seat.box(o.big, XE - 0.1, XE + 0.8, y(2) + gBot, sill - 0.2, -1.5, 1.5, 0, false);
    apply(o.flat, CAP);
    seat.box(o.flat, SILL_X - 0.3, lip, sill - 0.6, sill, -SILL_W, SILL_W, 0, false);
    for (const z of piers) {
      apply(o.mid, CAST);
      seat.box(o.mid, XE - 0.5, XE + 0.2, -8.2, pierH - 0.12, z - SILL_Z - 0.3, z - SILL_Z + 0.3, 0, false);
      if (near) { apply(o.mid, CAP); seat.box(o.mid, XE - 0.54, XE + 0.24, pierH - 0.12, pierH, z - SILL_Z - 0.34, z - SILL_Z + 0.34, 0, false); }
    }
  });
}

function eastPlaza(c: Creek) {
  const G: H = (x, z) => c.grade(x, z);
  const mouth = RAMP.xz(RAMP.len, HW + 0.3);
  const outer: XZ[] = curve([[SX1, SZ0], [1598.5, SZ0 + 0.2], [1601.0, -814.2], [1601.6, -812.2], [1601.2, -808], [1600.9, -803.5], mouth], 2.5);
  const ring: XZ[] = [...PZ_NORTH, ...outer, ...[...PZ_SOUTH].reverse()];
  const Y: H = (x, z) => {
    const held = Math.min(lineDist([[SX1, SZ0], [SX1, SZ1]], x, z), lineDist([PZ_SOUTH[3], mouth], x, z));
    return lerp(G(x, z) + 0.02, UPPER, Math.max(smooth(0, 4, lineDist(outer, x, z)), 1 - smooth(0, 4, held)));
  };
  const floor = tin(ring, [], Y, 5, 5);
  c.reshape({ ring, ...floor, y: Y, finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });
  c.clearCurbs(ring);
  const qx = ABUT + 0.9, qz = AB_S + 0.8, ph = UPPER + 0.35, plinth = boxR(ABUT, AB_S, ABUT + 1.8, AB_S + 1.6);
  c.reshape({ ring: plinth, y: ph, finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });
  c.post(qx, ph, qz, 0.5, 2);
  c.wall([[ABUT + 1.8, UPPER - 0.3, AB_S + 0.1], [ABUT + 0.1, UPPER - 0.3, AB_S + 0.1]], 1.5, 0.2, 'railing');
  const returns = [axisOf([[ABUT + 0.15, AB_N + 0.15], [ABUT + 0.15, -805.35]]), axisOf([[ABUT + 0.15, AB_S], [ABUT + 0.15, -803.0]])];
  for (const A of returns) guardLine(c, A, 0, () => UPPER - 0.3, 1.4, 0.15);

  const edges: { pts: XZ[]; dir: number; rail: [number, number] | null }[] = [];
  for (const [pts, dir] of [[PZ_NORTH, -1], [PZ_SOUTH, 1]] as [XZ[], number][]) {
    const A = axisOf(pts), drop = (s: number) => UPPER - c.ground(...A.xz(clamp(s, 0.2, A.len - 0.2), dir * 0.8));
    let end = 0;
    for (let s = 0; s <= A.len; s += 0.5) if (drop(s) > 0.7) end = s;
    const s0 = dir > 0 ? 1.8 : 0;
    if (end > s0 + 1) guardLine(c, A, -dir * 0.15, () => UPPER - 0.3, 1.4, 0.15, s0, Math.min(A.len, end + 0.5));
    edges.push({ pts, dir, rail: end > s0 + 1 ? [s0, Math.min(A.len, end + 0.5)] : null });
  }

  const O = axisOf(outer), sCut = O.so(1601, -803.2)[0], bs = even(0.6, sCut, 2.2);
  const depth: Fn = (s) => 0.3 + (1.9 + 0.3 * Math.sin(s * 0.7)) * smooth(0.6, 4, s) * smooth(sCut, sCut - 3.5, s);
  const bed = new Ground(), bedY: H = (x, z) => Math.max(G(x, z), Y(x, z)) + 0.04;
  for (let i = 0; i + 1 < bs.length; i++) {
    const P = (s: number, f: number): V => { const [x, z] = O.xz(s, -f); return [x, f ? G(x, z) + 0.04 : bedY(x, z), z]; };
    bed.q(P(bs[i], 0), P(bs[i + 1], 0), P(bs[i + 1], depth(bs[i + 1])), P(bs[i], depth(bs[i])));
  }
  c.clearGrass([...bs.map((s) => O.xz(s, 0)), ...bs.map((s) => O.xz(s, -depth(s))).reverse()]);
  const mix = ['coneflower', 'grass', 'susan', 'privet', 'salvia', 'grass', 'coneflower', 'susan', 'privet', 'grass'] as const;
  mix.forEach((kind, i) => {
    const s = lerp(2.4, sCut - 2, i / (mix.length - 1)), [x, z] = O.xz(s, -depth(s) * (i % 2 ? 0.4 : 0.6));
    plants.one(c, kind, x, z, kind === 'privet' ? 0.8 : 1.3, { y: G(x, z), anywhere: true });
  });
  const spur: XZ[] = [O.xz(sCut, 0.1), [1603.2, -800.2], [1600.8, -800.2]];
  c.clearGrass(spur);

  c.draw(1590, -805, (o) => {
    if (o.lod) slab(o, [...PZ_NORTH, ...outer.filter((_, i) => i % 3 === 0 || i === outer.length - 1), ...[...PZ_SOUTH].reverse()], (x, z) => Y(x, z) + 0.05); else {
      drawSoup(o, floor, () => WALKTOP, () => 1);
      drawSoup(o, bed.s, () => MULCH, () => 1);
      slab(o, spur, (x, z) => G(x, z) + 0.05);
    }
    stoneFace(o, [ABUT, AB_N], [ABUT, AB_S], LOW - 0.3, UPPER, 501);
    edges.forEach(({ pts, dir, rail }, n) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], f = faceFrame(a, b, dir), L = dist(a, b), m = o.lod ? 1 : Math.ceil(L / 5);
        for (let k = 0; k < m; k++) {
          const u0 = (L * k) / m, u1 = (L * (k + 1)) / m, lo = Math.min(...[0.1, 0.5, 0.9].map((t) => c.ground(...f.xz(lerp(u0, u1, t), 0.4)))) - 0.4;
          if (lo < UPPER - 0.6) stoneFace(o, f.xz(u0), f.xz(u1), lo, UPPER, 520 + n * 60 + i * 11 + k * 3);
          else if (!o.lod) { apply(o.flat, CAST, 0.85); panel(o.flat, f, u0, u1, UPPER - 0.6, UPPER, 0); }
        }
      }
      if (rail) guard(o, axisOf(pts), -dir * 0.15, () => UPPER, 1.1, { s0: rail[0], s1: rail[1] });
    });
    stoneFace(o, plinth[0], plinth[3], LOW - 0.3, ph, 505);
    stoneFace(o, plinth[3], plinth[2], LOW - 0.3, ph, 506);
    stoneFace(o, plinth[2], plinth[1], LOW - 0.3, ph, 507);
    apply(o.mid, CREAM, 0.9);
    face(o.mid, [ABUT, UPPER - 0.1, AB_S], [ABUT + 1.8, UPPER - 0.1, AB_S], [ABUT + 1.8, ph, AB_S], [ABUT, ph, AB_S], [0, 0, -1]);
    slab(o, plinth, ph);
    if (!o.lod) for (const A of returns) guard(o, A, 0, () => UPPER, 1.1);
    const k = o.big, x = qx, z = qz, h = ph;
    k.paint('matte', 0xc81e24, 1, 0.1);
    k.strut([x, h, z], [x + 0.05, h + 1.3, z], 0.16, 0.3);
    if (!o.lod) k.strut([x - 0.25, h, z + 0.1], [x, h + 0.6, z], 0.12, 0.3);
    k.strut([x - 0.55, h + 1.25, z + 0.25], [x + 0.35, h + 2.0, z - 0.15], 0.12, 0.6);
    k.strut([x + 0.3, h + 2.05, z - 0.15], [x + 0.75, h + 1.45, z + 0.2], 0.12, 0.55);
    k.strut([x - 0.2, h + 1.6, z - 0.5], [x + 0.1, h + 2.15, z + 0.35], 0.12, 0.5);
    if (!o.lod) k.strut([x - 0.5, h + 1.3, z + 0.2], [x - 0.3, h + 0.95, z + 0.5], 0.1, 0.4);
  });
}

function pop(k: Kit, a: V, b: V, side: V, w: number, t: number, col: number, near: boolean, round = 0.3) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Y = [0, 1, 2].map((i) => (b[i] - a[i]) / L);
  let X = side; const dt = X[0] * Y[0] + X[1] * Y[1] + X[2] * Y[2]; X = X.map((v, i) => v - dt * Y[i]); const xl = Math.hypot(...X); X = X.map((v) => v / xl);
  const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
  const P = (u: number, v: number, q: number): V => [0, 1, 2].map((i) => a[i] + X[i] * u + Y[i] * v + Z[i] * q);
  if (!near) {
    k.paint('matte', col, 1, 0.15); k.block(P(0, L / 2, 0), X, Y, Z, w / 2, L / 2, t / 2);
    return (len: number, wd = 0.3) => { k.paint('matte', 0xead9a0, 1.05, 0.1); k.block(P(0, -len / 2 + 0.1, 0), X, Y, Z, wd / 2, len / 2 + 0.1, 0.05); };
  }
  const r = Math.min(w / 2, round), el: number[][] = [[-w / 2, 0], [w / 2, 0]], n = 2;
  for (let i = 0; i <= n; i++) { const an = (i / n) * Math.PI / 2; el.push([w / 2 - r + Math.cos(an) * r, L - r + Math.sin(an) * r]); }
  for (let i = 0; i <= n; i++) { const an = Math.PI / 2 + (i / n) * Math.PI / 2; el.push([-w / 2 + r + Math.cos(an) * r, L - r + Math.sin(an) * r]); }
  k.paint('matte', col, 1, 0.15);
  const bev = near ? 0.05 : 0;
  for (const s of [-1, 1]) {
    const N = Z.map((v) => v * s), inner = el.map(([u, v]) => P(u * (1 - (2 * bev) / w), lerp(v, L / 2, bev / (L / 2)), (s * t) / 2));
    const outer = el.map(([u, v]) => P(u, v, s * (t / 2 - bev)));
    k.poly(s > 0 ? inner : [...inner].reverse(), N);
    if (near) for (let i = 0; i < el.length; i++) { const j = (i + 1) % el.length; face(k, outer[i], outer[j], inner[j], inner[i], N); }
  }
  k.paint('matte', col, 0.92, 0.15);
  for (let i = 0; i < el.length; i++) {
    const j = (i + 1) % el.length, [u0, v0] = el[i], [u1, v1] = el[j], q = t / 2 - bev;
    face(k, P(u0, v0, -q), P(u1, v1, -q), P(u1, v1, q), P(u0, v0, q), [0, 1, 2].map((e) => X[e] * (v1 - v0) - Y[e] * (u1 - u0)));
  }
  return (len: number, wd = 0.3) => { k.paint('matte', 0xead9a0, 1.05, 0.1); k.block(P(0, -len / 2 + 0.1, 0), X, Y, Z, wd / 2, len / 2 + 0.1, 0.05); };
}

function icePops(c: Creek, x: number, z: number, y: number) {
  c.post(x, y - 0.3, z, 0.75, 4, 'infra');
  c.clearTrees(boxR(x - 3.5, z - 3.5, x + 3.5, z + 3.5));
  c.draw(x, z, (o) => {
    const near = o.lod === 0, k = o.big, b = y + 0.06, ORANGE = 0xf5822e;
    apply(k, CAST);
    k.lathe(x, b, z, [[1.3, -0.8], [1.3, 0], [0, 0]], near ? 16 : 6);
    const P = (u: number, h: number, v = 0): V => [x + u * 0.94 - v * 0.34, b + h, z + u * 0.34 + v * 0.94], S: V = [0.94, 0, 0.34];
    pop(k, P(-0.05, 1.15), P(-0.05, -0.05), S, 1.0, 0.72, ORANGE, near, 0.12);
    if (near) {
      k.paint('matte', ORANGE, 0.95, 0.1);
      const n = 12, ring = Array.from({ length: n }, (_, i) => { const an = (i / n) * Math.PI * 2, r = 0.75 + 0.3 * hash2(i, 2, 8); return [Math.cos(an), Math.sin(an), r]; });
      for (let i = 0; i < n; i++) {
        const [c0, s0, r0] = ring[i], [c1, s1, r1] = ring[(i + 1) % n];
        face(k, [x + c0 * r0, b + 0.01, z + s0 * r0], [x + c1 * r1, b + 0.01, z + s1 * r1], [x + c1 * 0.45, b + 0.22, z + s1 * 0.35], [x + c0 * 0.45, b + 0.22, z + s0 * 0.35], [c0, 1, s0]);
      }
    }
    k.paint('matte', 0xead9a0, 1.05, 0.1);
    k.strut(P(-0.2, 0.55, 0.2), P(-0.85, 0.42, 1.15), 0.1, 0.3);
    pop(k, P(-0.55, 2.35), P(0.6, 1.05), S, 1.15, 0.62, 0x643958, near, 0.45)(1.15);
    pop(k, P(0.12, 3.75, 0.05), P(0.2, 2.05, 0.05), [0.6, 0, 0.8], 1.05, 0.6, 0xe23a36, near, 0.25)(0.5, 0.24);
  });
}

function mosaic(c: Creek, A: Axis, len: number, foot: Fn, top: Fn) {
  const f = Frame.between(A.xz(3), A.xz(len - 3)), L = len - 6, N = f.dir(1);
  c.draw(...A.xz(len / 2), (o) => {
    if (o.lod) return;
    const R = rng(1916), heads = [0xc8402a, 0xe07a28, 0xe8b830];
    for (let u = 0.4; u < L; u += 0.3 + R() * 0.45) {
      const s = 3 + u, lo = foot(s) - 0.1, room = top(s) - 0.7 - lo, bloom = R() < 0.35, h = Math.min(room, bloom ? 1.5 + R() * 1.4 : 0.8 + R() * 1.4);
      if (h < 0.6) continue;
      const lean = (R() - 0.5) * 0.7, w = 0.012 + R() * 0.004, fk = o.near ? o.fine(...f.xz(u)) : null, k = bloom ? o.flat : fk;
      const green = [0x3f6e34, 0x5a8440, 0x7a9a50][Math.floor(R() * 3)], col = heads[Math.floor(R() * 3)], seed = R();
      if (!k) continue;
      k.paint('matte', green, 1, 0.1);
      const at = (t: number) => u + lean * t * t, segs = bloom ? 2 : 3;
      for (let q = 0; q < segs; q++) {
        const a = q / segs, b = (q + 1) / segs, wa = 0.045 * (1 - a * 0.6), wb = bloom || q < segs - 1 ? 0.045 * (1 - b * 0.6) : 0.005;
        face(k, f.P(at(a) - wa, lo + h * a, w), f.P(at(a) + wa, lo + h * a, w), f.P(at(b) + wb, lo + h * b, w), f.P(at(b) - wb, lo + h * b, w), N);
      }
      if (!bloom) continue;
      const cu = at(1), cy = lo + h;
      k.paint('matte', col, 1, 0.1);
      face(k, f.P(cu, cy - 0.35, 0.02), f.P(cu + 0.14, cy - 0.08, 0.02), f.P(cu, cy + 0.35, 0.02), f.P(cu - 0.14, cy - 0.08, 0.02), N);
      if (!fk) continue;
      for (let q = 0; q < 9; q++) {
        const t = q / 8, spread = 0.17 * Math.sin(Math.PI * (0.15 + t * 0.8)), du = (hash2(q, Math.round(seed * 999), 1) - 0.5) * 2 * spread, yy = cy - 0.32 + t * 0.66, r = 0.07;
        fk.paint('matte', q % 3 === 0 ? mixHex(col, 0xf0c040, 0.5) : q % 3 === 1 ? col : mixHex(col, 0x8a2a20, 0.35), 1, 0.1);
        face(fk, f.P(cu + du, yy - r, 0.026), f.P(cu + du + r, yy, 0.026), f.P(cu + du, yy + r * 1.2, 0.026), f.P(cu + du - r, yy, 0.026), N);
      }
    }
  });
}

function mural(o: Sink, f: Frame, len: number, y0: number, top: Fn) {
  const N = f.dir(1), a = 0.8, b = len - 0.8, n = 10, y1 = Math.min(top(a), top(b), top(len / 2)), H0 = y1 - y0;
  if (H0 < 0.6) return;
  const band = (col: number, w: number, lo: Fn, hi: Fn) => {
    o.flat.paint('matte', col, 0.9, 0.25);
    for (let i = 0; i < n; i++) {
      const p = lerp(a, b, i / n), q = lerp(a, b, (i + 1) / n), Y = (t: number) => y0 + clamp(t, 0, 1) * H0;
      face(o.flat, f.P(p, Y(lo(p)), w), f.P(q, Y(lo(q)), w), f.P(q, Y(hi(q)), w), f.P(p, Y(hi(p)), w), N);
    }
  };
  const far = (u: number) => 0.62 + 0.14 * Math.sin(u * 0.7), mid = (u: number) => 0.42 + 0.12 * Math.sin(u * 1.1 + 2), riv = (u: number) => 0.2 + 0.08 * Math.sin(u * 0.9 + 1);
  band(0x7fb2c8, 0.01, far, () => 1);
  band(0x6f9a6a, 0.01, mid, far);
  band(0x4f7f4a, 0.01, (u) => riv(u) + 0.14, mid);
  band(0x2f6f9a, 0.01, riv, (u) => riv(u) + 0.14);
  band(0xc99a48, 0.01, () => 0, riv);
  o.flat.paint('matte', 0xe8b040, 0.95, 0.2);
  const r = H0 * 0.13;
  o.flat.poly(Array.from({ length: 10 }, (_, q) => f.P(len * 0.62 + Math.cos(q * 0.628) * r, y0 + H0 * 0.84 + Math.sin(q * 0.628) * r, 0.016)), N);
  if (!o.near) return;
  const k = o.fine(...f.xz(len / 2));
  for (let i = 0; i < 26; i++) {
    const u = lerp(a + 0.2, b - 0.2, hash2(i, 1, 77)), yy = y0 + riv(u) * 0.7 * H0 * (0.3 + hash2(i, 2, 77)), e = 0.06;
    k.paint('matte', [0xc8503c, 0xe8d8b0, 0x9a5a9a][i % 3], 0.95, 0.2);
    face(k, f.P(u, yy - e, 0.016), f.P(u + e, yy, 0.016), f.P(u, yy + e, 0.016), f.P(u - e, yy, 0.016), N);
  }
}

function streetLamp(c: Creek, x: number, z: number) {
  const y = c.grade(x, z);
  c.post(x, y, z, 0.15, 7, 'lamp');
  c.light({ x: x + 1.6, y: y + 7, z, color: 0xffd9a8, power: 2, range: 22 });
  c.draw(x, z, (o) => {
    const k = apply(o.mid, BLACK), seg = o.lod ? 3 : 6;
    k.tube([x, y - 0.2, z], [x, y + 7.2, z], 0.11, seg, 0.07);
    k.strut([x, y + 7.1, z], [x + 1.6, y + 7.3, z], 0.08, 0.08);
    k.block([x + 1.8, y + 7.3, z], [1, 0, 0], UP, [0, 0, 1], 0.4, 0.07, 0.18);
    k.paint('lamp', 0xffe2b8, 1, 0);
    k.block([x + 1.8, y + 7.22, z], [1, 0, 0], UP, [0, 0, 1], 0.3, 0.02, 0.12);
  });
}

function plantings(c: Creek, h: H, westRing: XZ[], eastRing: XZ[], plazas: XZ[][], southWall: XZ[]) {
  const R = c.rng('green');
  const inside2 = (x: number, z: number) => inRing(x < 1549 ? westRing : eastRing, x, z);
  const built = (x: number, z: number) => (x > 1524.5 && x < XW + 0.5 && z > AZ - 1) || (x > ABUT - 0.5 && z < AB_S + 0.6 && z > -822) || (x > XE && x < ABUT + 1 && Math.abs(z + 804.7) < 2.5) || (x > 1573 && z < -822.5);
  const clear = (x: number, z: number, m: number) => inside2(x, z) && !inWater(x, z) && WALK.line.project(x, z)[1] > HW + m && RAMP.line.project(x, z)[1] > HW + m
    && !plazas.some((p) => inRing(p, x, z)) && !built(x, z) && Math.min(lineDist(WALL_W, x, z), lineDist(WALL_E, x, z), lineDist(southWall, x, z)) > m && Math.hypot(x - POPS[0], z - POPS[1]) > 3;
  c.trees((t) => { if (t.x < 1530 && inRing(LOOP, t.x, t.z) && t.x > 1505 && t.z < -777) { t.remove(); return; } if ((inside2(t.x, t.z) || (t.x > ABUT - 1 && t.x < 1598 && t.z > -812 && t.z < -800)) && (!clear(t.x, t.z, 1.2) || shoreDist(t.x, t.z) < 1.5)) t.remove(); }, 40);
  c.clearTrees([[ABUT - 1, -822], [1603, -822], [1603, -795], [1586, -795], [ABUT - 1, -800]]);

  const rocks: Rock[] = BOULDERS.map(([x, z, r], i) => ({ x, y: level(x, z) - 0.1, z, r, yaw: i * 2.1, i, k: 0.9 + 0.1 * (i % 3), big: i % 2 === 0 }));
  for (const [x, z, r] of BOULDERS) c.post(x, level(x, z) - 0.5, z, r * 0.7, 0.5 + r * 0.5);
  const dens = clamp(c.scale, 0.5, 1.2);
  for (const [shore, dir] of [[leftW, -1], [rightW, 1], [leftE, -1], [rightE, 1]] as [XZ[], number][]) {
    const A = axisOf(shore);
    for (let s = 0.5; s < A.len - 0.5; s += 0.9 / dens) {
      const stony = dir > 0 || noise(s / 6, dir, 17) > 0.5;
      const [x, z] = A.xz(s, dir * (R() * (dir > 0 ? 0.5 : 1.3) - 0.2));
      if (inside2(x, z) && !(x > 1524 && x < XW && dir > 0) && !plazas.some((p) => inRing(p, x + dir * 2, z)) && !plazas.some((p) => inRing(p, x, z + 2.2)) && z > -821.5 && (stony || R() < 0.25)) rocks.push({ x, y: h(x, z) - 0.03, z, r: 0.18 + R() * 0.25, yaw: R() * 6.3, i: Math.floor(R() * 3), k: 0.8 + R() * 0.3 });
    }
  }
  drawRocks(c, rocks, level);

  const trees: [number, number, Species][] = [[1506, -808.6, 'redbud'], [1515, -809.2, 'ginkgo'], [1524, -807.5, 'locust'], [1535, -805.5, 'locust'], [1559.5, -812, 'redbud'], [1562, -819.5, 'locust'], [1583, -792.5, 'redbud'], [1521, -780.5, 'redbud']];
  plants.keepClear(c, (x, z, r) => !clear(x, z, clamp(r, 0.5, 0.7)));
  for (const [x, z, sp] of trees) { c.tree(x, z, { species: sp, height: sp === 'redbud' ? 7.5 : 10, y: h(x, z) - 0.1 }); plants.keepClear(c, [x, z, 1.1]); }
  const seat = { y: (x: number, z: number) => h(x, z) - 0.03, anywhere: true, undergrowth: 1.6, shrubs: 0.2 };
  const mix: plants.Weighted[] = [['coneflower', 3], ['grass', 3], ['susan', 1.5], ['daisy', 1], ['reed', 1]];
  const shrubs: XZ[] = [[1498.5, -805.5], [1501.5, -807.5], [1509.5, -809.8], [1512, -809.6], [1519.5, -809], [1521.5, -808.6], [1528.5, -808.4], [1531, -808], [1539, -807.6], [1540.5, -804.5], [1558, -809.5], [1558, -815.5], [1558.2, -819.8], [1566, -820.6], [1568.5, -820.8], [1559, -786], [1566.5, -787]];
  shrubs.forEach(([x, z], i) => plants.one(c, i % 3 ? 'viburnum' : 'privet', x, z, 1.15 + 0.3 * hash2(i, 1, 5), seat));
  for (const [shore, max] of [[rightW.filter((p) => p[0] < 1525), 40], [rightE.filter((p) => p[1] > -803), 14]] as [XZ[], number][])
    plants.beside(c, shore, 2.2, { ...seat, shrubs: 0, side: 1, from: 0.4, scheme: 'grasses', mix: [['sedge', 3], ['grass', 1]], max, maxHeight: 0.9, spread: 'spread' });
  plants.strip(c, plants.between(leftW.filter((p) => p[1] < -792), [[1493.9, -794], ...WALL_W.slice(1, 5)] as XZ[]), { ...seat, scheme: 'terrace', mix, edge: ['sedge'], max: 160, size: 1.25, maxHeight: 1.6, spread: 'spread', coping: 0.4 });
  plants.strip(c, plants.between(leftE.slice(0, -1), [...WALL_E].reverse()), { ...seat, scheme: 'terrace', mix, edge: ['sedge'], max: 100, size: 1.25, maxHeight: 1.6, spread: 'spread', coping: 0.4 });
  plants.area(c, [[1557.5, -785], [1557.5, -787.5], [1562, -788.5], [1567, -790.5], [1570, -790], [1571, -785.5]], { ...seat, scheme: 'terrace', mix, edge: ['sedge'], max: 45, size: 1.2, maxHeight: 1.4, spread: 'spread' });

  c.draw(1540, -795, (o) => {
    if (!o.near) return;
    for (const [x, z] of trees) {
      const k = o.fine(x, z).paint('earth', 0xc8a080, 0.8, 0), n = 10, ring = (i: number): V => { const u = x + Math.cos(i * 0.628) * 0.9, v = z + Math.sin(i * 0.628) * 0.9; return [u, h(u, v) + 0.06, v]; };
      for (let i = 0; i < n; i++) k.tri([x, h(x, z) + 0.08, z], ring(i), ring(i + 1), UP);
    }
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  free: [0, 1],
  lining: false,
  banks: [{ mode: 'lowered', profile: { edge: 'concrete', shift: -1, run: 0.2, bare: true } }],
  water: { depth: 0.35, speed: 0.3, channel },
  build(c) { if (c.mode === 'lowered') build(c); },
};
