import type { Kit } from '../../infra/kit.ts';
import type { Mesh } from '../../mesh.ts';
import { area, clamp, hash2, lerp, noise, rng, smooth } from '../../util.ts';
import { stretchesOf } from '../course.ts';
import { footing } from '../seams-creek2.ts';
import { surface, type Bridge, type Channel, type Copy, type Creek, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';


type RGB = number[];
type P3 = number[];
const lin = (v: number) => Math.pow(v / 255, 2.2);
const rgbOf = (h: number): RGB => [lin(h >> 16), lin((h >> 8) & 255), lin(h & 255)];
const sc = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const mx = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
const mid3 = (a: P3, b: P3, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const UP: P3 = [0, 1, 0];

const BASE: Record<string, number> = { concrete: 0xa39e94, tinted: 0xd0d0d0, ballast: 0x707071, earth: 0x6a5a48, turf: 0x576b34, timber: 0x7a624f, steel: 0xe0e0e0, painted: 0xe0e0e0, rust: 0x6a4632, matte: 0xe0e0e0, rockface: 0x8f8a80, constr_lumber: 0xe0e0e0, yards: 0xd0d0d0, polewood: 0x6c5947 };
const FALLBACK: Record<string, string> = { rockface: 'concrete', constr_lumber: 'timber', yards: 'ballast', polewood: 'timber' };
interface Mat { layer: string; col: RGB; wear: number }
const mat = (layer: string, col: number, wear = 0.3): Mat => ({ layer, col: rgbOf(col), wear });

function use(k: Kit, m: Mat): Kit {
  let layer = m.layer;
  k.paint(layer, 0xffffff, 1, m.wear);
  if (k.layer === 2 && layer !== 'tinted') { layer = FALLBACK[layer] ?? 'tinted'; k.paint(layer, 0xffffff, 1, m.wear); }
  const b = rgbOf(BASE[layer] ?? 0xd0d0d0);
  gain = [128 / b[0], 128 / b[1], 128 / b[2]];
  k.c = [Math.min(255, m.col[0] * gain[0]), Math.min(255, m.col[1] * gain[1]), Math.min(255, m.col[2] * gain[2])];
  return k;
}
let gain: RGB = [128, 128, 128];
function soil(o: Sink, ground: string, x: number, z: number): Mesh { gain = [128, 128, 128]; return surface(o, { layer: 'earth', ground }, x, z); }
const tintOf = (m: Mesh, c: RGB) => { m.c = [Math.min(255, c[0] * gain[0]), Math.min(255, c[1] * gain[1]), Math.min(255, c[2] * gain[2])]; };

function vx(m: Mesh, p: P3, n: P3, u: number, v: number, c: RGB) {
  tintOf(m, c);
  return m.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
}

function qd(m: Mesh, p: P3[], to: P3, c: RGB | RGB[], uv?: number[][]) {
  let n = crs(sub(p[2], p[0]), sub(p[3], p[1]));
  const l = Math.hypot(n[0], n[1], n[2]);
  if (l < 1e-8) return;
  n = [n[0] / l, n[1] / l, n[2] / l];
  const flip = dot(n, to) < 0;
  if (flip) n = [-n[0], -n[1], -n[2]];
  const flat = Math.abs(n[1]) > 0.75, t = flat ? [1, 0, 0] : nrm(crs(UP, n)), s = flat ? [0, 0, 1] : crs(n, t);
  const i0 = m.n, per = Array.isArray(c[0]);
  for (let i = 0; i < 4; i++) vx(m, p[i], n, uv ? uv[i][0] : dot(p[i], t), uv ? uv[i][1] : dot(p[i], s), per ? (c as RGB[])[i] : (c as RGB));
  if (flip) m.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2); else m.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}
function grid(m: Mesh, G: P3[][], to: P3, c: (i: number, j: number) => RGB, uv?: (i: number, j: number) => number[]) {
  const ni = G.length, nj = G[0]?.length ?? 0;
  if (ni < 2 || nj < 2) return;
  const i0 = m.n;
  let sgn = 0;
  for (let i = 0; i + 1 < ni; i++) for (let j = 0; j + 1 < nj; j++) sgn += dot(crs(sub(G[i + 1][j], G[i][j]), sub(G[i][j + 1], G[i][j])), to);
  const f = sgn < 0 ? -1 : 1;
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
    const a = sub(G[Math.min(ni - 1, i + 1)][j], G[Math.max(0, i - 1)][j]), b = sub(G[i][Math.min(nj - 1, j + 1)], G[i][Math.max(0, j - 1)]);
    let n = crs(a, b);
    const l = Math.hypot(n[0], n[1], n[2]);
    n = l < 1e-9 ? to : [(n[0] / l) * f, (n[1] / l) * f, (n[2] / l) * f];
    const p = G[i][j], q = uv ? uv(i, j) : [p[0], p[2]];
    vx(m, p, n, q[0], q[1], c(i, j));
  }
  for (let i = 0; i + 1 < ni; i++) for (let j = 0; j + 1 < nj; j++) {
    const A = i0 + i * nj + j, B = A + nj, C = B + 1, D = A + 1;
    if (f < 0) m.idx.push(A, C, B, A, D, C); else m.idx.push(A, B, C, A, C, D);
  }
}

function bar(k: Kit, a: P3, b: P3, w: number, h: number, c: RGB, upv: P3 = UP, ends = false) {
  const D = sub(b, a), l = Math.hypot(D[0], D[1], D[2]);
  if (l < 1e-4) return;
  const Z = [D[0] / l, D[1] / l, D[2] / l];
  let X = crs(upv, Z);
  X = nrm(Math.hypot(X[0], X[1], X[2]) < 1e-3 ? crs([1, 0, 0], Z) : X);
  const Y = crs(Z, X);
  const at = (p: P3, i: number, j: number): P3 => [p[0] + (X[0] * i * w + Y[0] * j * h) / 2, p[1] + (X[1] * i * w + Y[1] * j * h) / 2, p[2] + (X[2] * i * w + Y[2] * j * h) / 2];
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  let v = (a[0] * 0.37 + a[2] * 0.61) % 3;
  for (let e = 0; e < 4; e++) {
    const [i, j] = C[e], [i2, j2] = C[(e + 1) % 4], ext = e % 2 ? h : w;
    const n = [0, 1, 2].map((q) => X[q] * (i + i2) + Y[q] * (j + j2));
    qd(k, [at(a, i, j), at(b, i, j), at(b, i2, j2), at(a, i2, j2)], n, sc(c, n[1] < -1 ? 0.72 : n[1] > 1 ? 1.06 : 0.95), [[0, v], [l, v], [l, v + ext], [0, v + ext]]);
    v += ext;
  }
  if (ends) {
    qd(k, C.map(([i, j]) => at(a, i, j)), [-Z[0], -Z[1], -Z[2]], sc(c, 0.85));
    qd(k, C.map(([i, j]) => at(b, i, j)), Z, sc(c, 0.85));
  }
}
function cube(k: Kit, x: number, y0: number, y1: number, z: number, w: number, d: number, c: RGB, dx = 1, dz = 0, bottom = false) {
  const P = (i: number, j: number, y: number): P3 => [x + (dx * i * w - dz * j * d) / 2, y, z + (dz * i * w + dx * j * d) / 2];
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let e = 0; e < 4; e++) {
    const [i, j] = C[e], [i2, j2] = C[(e + 1) % 4], a = P(i, j, y0), b = P(i2, j2, y0);
    qd(k, [a, b, P(i2, j2, y1), P(i, j, y1)], [(a[0] + b[0]) / 2 - x, 0, (a[2] + b[2]) / 2 - z], [sc(c, 0.86), sc(c, 0.86), c, c]);
  }
  qd(k, C.map(([i, j]) => P(i, j, y1)), UP, sc(c, 1.05));
  if (bottom) qd(k, C.map(([i, j]) => P(i, j, y0)), [0, -1, 0], sc(c, 0.7));
}
function rod(k: Kit, a: P3, b: P3, r: number, c: RGB, seg = 6) { tintOf(k, c); k.tube(a, b, r, seg); }

function tab(T: number[][], x: number) {
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0]));
  return T[T.length - 1][1];
}
function ease(T: number[][], x: number) {
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], smooth(T[i - 1][0], T[i][0], x));
  return T[T.length - 1][1];
}

function stone(k: Kit, x: number, y: number, z: number, r: number, seed: number, c: RGB, n = 5) {
  const a0 = hash2(seed, 1) * 6.28, h = r * (0.4 + hash2(seed, 2) * 0.35), sq = 0.65 + hash2(seed, 3) * 0.35, ca = Math.cos(a0), sa = Math.sin(a0);
  const i0 = k.n;
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 + j * 0.3, rr = r * (j ? 0.72 : 1) * (0.8 + hash2(seed, i, 7) * 0.4);
    const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr * sq, px = lx * ca - lz * sa, pz = lx * sa + lz * ca, py = j ? h * 0.7 : -h * 0.3;
    vx(k, [x + px, y + py, z + pz], nrm([px, j ? r * 0.9 : r * 0.15, pz]), x + px, z + pz + py, sc(c, j ? 1 : 0.55));
  }
  const top = vx(k, [x + (hash2(seed, 4) - 0.5) * r * 0.4, y + h, z], UP, x, z, sc(c, 1.1));
  for (let i = 0; i < n; i++) {
    const A = i0 + i, B = i0 + ((i + 1) % n), C = B + n, D = A + n;
    k.idx.push(A, C, B, A, D, C, top, C, D);
  }
}

function cast(M: Mat, u: number, y: number, h: number): RGB {
  let c = sc(M.col, 0.86 + 0.2 * noise(u / 2.5, y / 1.5, 51));
  c = sc(c, 1 - 0.22 * smooth(0.55, 0.9, noise(u * 1.6, 3, 52)));
  c = mx(c, [c[0] * 0.55, c[1] * 0.55, c[2] * 0.5], 1 - smooth(0.3, 1.3, h));
  return mx(c, [0.04, 0.042, 0.03], (1 - smooth(0, 0.35, h)) * 0.8);
}
function panel(o: Sink, k: Kit, M: Mat, a: number[], b: number[], y0: number, y1: number, L: number, to: P3, shade = 1) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = o.lod ? 1 : Math.max(1, Math.round(len / 1.2));
  const rows = o.lod ? [y0, y1] : [y0, ...[0.05, 0.4, 1.3].map((h) => L + h).filter((y) => y > y0 + 0.05 && y < y1 - 0.05), y1];
  const G = Array.from({ length: n + 1 }, (_, i) => rows.map((y) => [lerp(a[0], b[0], i / n), y, lerp(a[1], b[1], i / n)]));
  grid(k, G, to, (i, j) => sc(cast(M, G[i][j][0] + G[i][j][2], rows[j], rows[j] - L), shade), (i, j) => [(len * i) / n, rows[j]]);
}


const COURSE = 0.2, BLOCK = 0.45, BATTER = 0.08;
const PROUD = 0.035;

interface Bank {
  z: number;
  bench: number;
  low: number | ((drop: number) => number);
  rise: number;
  cap: number;
  lip: number;
}
interface Look { face: Mat; cap: Mat; damp: number; moss: number; seed: number; bench: string }
interface Bar { x0: number; x1: number; side: number; w: number; h: number; off?: number }
interface Mouth {
  x: number; dir: number; deep: number;
  half: number; zc: number;
  spring: number; crown: number;
  parapet: number;
}
interface Stair { side: number; x0: number; x1: number; land: number; w: number; upper?: boolean }

interface Site {
  key: string;
  x0: number; x1: number;
  bank(side: number, x: number): Bank;
  look: Look[];
  bars: Bar[];
  depth(x: number): number;
  flow(x: number): [number, number];
  mouths: Mouth[];
  seam: boolean;
  stairs: Stair[];
  keys: number[];
  returns: number[];
  covers?: Channel['covers'];
  rocks?: { at: XZ; r: number; h: number }[];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const course0 = (key: string) => { const S = stretchesOf(key)[0]; return S.reach.st.slice(S.i0, S.i1 + 1); };

function planOf(S: Site) {
  const st = course0(S.key), lv = st.map((q) => [q.x, q.level]);
  const level = (x: number) => tab(lv, x);
  const s0 = st[0];
  const X = (x: number, z: number) => (S.seam ? x + ((z - s0.z) * s0.nx) / s0.nz * (1 - smooth(S.x0, S.x0 + 8, x)) : x);
  const toe = (side: number, x: number) => S.bank(side, clamp(x, S.x0, S.x1)).z;
  const gravel = (x: number, z: number) => {
    let g = -1;
    const a = toe(0, x), b = toe(1, x);
    for (const B of S.bars) {
      if (x < B.x0 || x > B.x1) continue;
      const t = (x - B.x0) / (B.x1 - B.x0), env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8);
      const d = (B.side ? b - z : z - a) - (B.off ?? 0), w = B.w * env * (0.85 + 0.3 * noise(x / 2.5, z / 2, 11));
      if (w < 0.05) continue;
      const u = B.off ? Math.abs(d - w / 2) / (w / 2) : d / w;
      g = Math.max(g, B.h * Math.min(1, env * 1.6) * (1 - u * u) - 0.12 * smooth(0.8, 1.6, u) + (u > 1 ? -(u - 1) * 0.5 : 0));
    }
    return g;
  };
  const bed = (x: number, z: number) => {
    const L = level(x), a = toe(0, x), b = toe(1, x), e = Math.min(z - a, b - z), D = S.depth(x);
    let y = L - D * (0.7 + 0.3 * smooth(0, 1.8, e)) + 0.03 * (noise(x / 3, z / 2, 5) - 0.5);
    const g = gravel(x, z);
    if (g > -0.9) y = Math.max(y, L + g);
    return y;
  };
  return { st, level, X, toe, gravel, bed };
}
type Plan = ReturnType<typeof planOf>;

function span(S: Site, step: number) {
  const n = Math.ceil((S.x1 - S.x0) / step), xs: number[] = [];
  for (let i = 0; i <= n; i++) xs.push(lerp(S.x0, S.x1, i / n));
  const keys = [...S.keys, ...S.returns.flatMap((r) => [r - 0.01, r + 0.01])].filter((k) => k > S.x0 + 0.2 && k < S.x1 - 0.2);
  return [...xs.filter((x, i) => !i || i === n || keys.every((k) => Math.abs(k - x) > 0.3)), ...keys].sort((a, b) => a - b);
}

function waterOf(S: Site, P: Plan, d: Channel): Partial<Channel> {
  const xs = span({ ...S, returns: [] }, 2), pt = (x: number, z: number): XZ => [r3(P.X(x, z)), r3(z)];
  const west = S.mouths.find((m) => m.dir < 0), east = S.mouths.find((m) => m.dir > 0);
  const edge = (side: number): XZ[] => {
    const g = side ? 1 : -1, out: XZ[] = [];
    if (S.seam) { const q = P.st[0], z = P.toe(side, S.x0); out.push([r3(P.X(S.x0, z) - q.nz * 0.5), r3(z + q.nx * 0.5)]); }
    if (west) out.push([r3(west.x - west.deep), r3(west.zc + g * west.half)], [r3(west.x - 0.05), r3(west.zc + g * west.half)]);
    for (const x of xs) out.push(pt(x, P.toe(side, x)));
    if (east) out.push([r3(east.x + 0.05), r3(east.zc + g * east.half)], [r3(east.x + east.deep), r3(east.zc + g * east.half)]);
    return out;
  };
  let ring = [...edge(1), ...edge(0).reverse()];
  if (area(ring) < 0) ring = ring.reverse();
  const a = west ? west.x - west.deep : S.x0, b = east ? east.x + east.deep : S.x1, n = Math.ceil((b - a) / 6);
  const course: Channel['course'] = [];
  if (S.seam) course.push({ ...d.course[0] });
  for (let i = 0; i <= n; i++) {
    const x = lerp(a, b, i / n), [speed, rough] = S.flow(x), w = S.seam ? smooth(S.x0, S.x0 + 10, x) : 1;
    const c0 = d.course[0];
    course.push({ at: pt(x, (P.toe(0, x) + P.toe(1, x)) / 2), level: r3(P.level(x)), depth: r3(lerp(c0.depth ?? 0.5, S.depth(x), w)), speed: r3(lerp(c0.speed ?? 0.2, speed, w)), rough: r3(lerp(0.2, rough, w)) });
  }
  const covers = [...(S.covers ?? [])];
  for (const m of S.mouths) {
    const L = P.level(m.x), x2 = m.x + m.dir * m.deep;
    covers.push({ outline: [[m.x, m.zc - m.half], [x2, m.zc - m.half], [x2, m.zc + m.half], [m.x, m.zc + m.half]], under: L + m.crown, top: L + m.crown + 0.6 });
  }
  const rocks = (S.rocks ?? []).map((r) => ({ at: r.at, r: r.r, top: r3(P.level(r.at[0]) + r.h) }));
  return { outline: [ring], course, kind: 'creek', edge: 'concrete', edges: [], steps: [], extend: 0.2, covers, rocks };
}

interface Col { x: number; L: number; z0: number; g: number; d: number[]; y: number[]; cap: number; two: boolean; ground: number }

interface Built {
  S: Site; P: Plan; c: Creek; cols: Col[][]; xs: number[];
  col(side: number, x: number): Col;
  at(q: Col, d: number, y: number): P3;
  h(q: Col, d: number): number;
  rim(side: number, x: number): number;
  crest(side: number, x: number, back?: number): P3;
}

function layOut(S: Site, P: Plan, c: Creek): Built {
  const xs = span(S, 1);
  const seamQ = c.run.secs[0];
  const cols: Col[][] = [0, 1].map((side) => xs.map((x) => {
    const B = S.bank(side, x), g = side ? 1 : -1, L = P.level(x);
    const w = S.seam ? smooth(S.x0, S.x0 + 6, x) : 1, bat = BATTER, H = seamQ.halves[side];
    const G = (d: number) => { const z = B.z + g * d; return c.grade(P.X(x, z), z); };
    const two = B.bench > 0.01, cap1 = two ? 0.35 : 0;
    let rimD = 0.5 + B.bench + cap1, top = 0;
    for (let i = 0; i < 2; i++) { top = G(rimD) + B.lip * w; rimD = (top - L) * bat + B.bench + cap1 + 0.12; }
    if (S.seam) top = lerp(seamQ.halves[side].y[8], top, w);
    const lo = two ? Math.min(top, L + (typeof B.low === 'number' ? B.low : B.low(top - L))) : top, rise = two ? Math.min(B.rise, top - lo) : 0;
    const d1 = (lo - L) * bat, d2 = d1 + cap1, d4 = d2 + B.bench, y4 = lo + rise, d5 = d4 + (top - y4) * bat, d6 = d5 + lerp(Math.max(0.12, H.o[8] - H.o[3] + 0.02), 0.12, w);
    const foot = Math.min(P.bed(x, B.z), L - 0.15);
    return { x, L, z0: B.z, g, d: [0, d1, d2, (d2 + d4) / 2, d4, d5, d6], y: [foot, lo, lo, lo + rise * 0.5 - (two ? 0.02 : 0), y4, top, top], cap: lerp(0.4, B.cap, w), two, ground: G(d6) };
  }));
  const col = (side: number, x: number): Col => {
    const C = cols[side];
    let i = 0;
    while (i < C.length - 2 && C[i + 1].x < x) i++;
    const a = C[i], b = C[i + 1], t = clamp((x - a.x) / (b.x - a.x), 0, 1);
    return { x, L: lerp(a.L, b.L, t), z0: lerp(a.z0, b.z0, t), g: a.g, d: a.d.map((v, k) => lerp(v, b.d[k], t)), y: a.y.map((v, k) => lerp(v, b.y[k], t)), cap: lerp(a.cap, b.cap, t), two: a.two || b.two, ground: lerp(a.ground, b.ground, t) };
  };
  const at = (q: Col, d: number, y: number): P3 => { const z = q.z0 + q.g * d; return [P.X(q.x, z), y, z]; };
  const h = (q: Col, d: number) => { for (let k = 1; k < 7; k++) if (d <= q.d[k] && q.d[k] > q.d[k - 1]) return lerp(q.y[k - 1], q.y[k], clamp((d - q.d[k - 1]) / (q.d[k] - q.d[k - 1]), 0, 1)); return q.y[6]; };
  return { S, P, c, cols, xs, col, at, h, rim: (s, x) => { const q = col(s, x); return q.z0 + q.g * q.d[6]; }, crest: (s, x, back = 0) => { const q = col(s, x); return at(q, q.d[5] + back, q.y[5]); } };
}

function thin(C: Col[], i0: number, i1: number, most: number, tol: number) {
  const out = [i0];
  let a = i0;
  while (a < i1) {
    let b = a + 1;
    while (b < i1 && C[b + 1].x - C[a].x <= most) {
      let ok = true;
      for (let i = a + 1; i <= b && ok; i++) {
        const t = (C[i].x - C[a].x) / (C[b + 1].x - C[a].x);
        for (const k of [1, 4, 5]) if (Math.abs(C[i].z0 + C[i].g * C[i].d[k] - lerp(C[a].z0 + C[a].g * C[a].d[k], C[b + 1].z0 + C[b + 1].g * C[b + 1].d[k], t)) > tol || Math.abs(C[i].y[k] - lerp(C[a].y[k], C[b + 1].y[k], t)) > tol) ok = false;
      }
      if (!ok) break;
      b++;
    }
    out.push(b); a = b;
  }
  return out;
}


interface Post { x: number; z: number; y0: number; y1: number; ref: number; lean: number; L: number; s: number; bx: number; bz: number }

function aged(W: Look, s: number, y: number, foot: number, top: number, wet: boolean): RGB {
  const h = y - foot, below = top - y;
  let c = sc(W.face.col, 0.82 + 0.3 * noise(s / 6, y / 1.8, W.seed) + 0.08 * (noise(s / 1.3, y / 0.7, W.seed + 9) - 0.5));
  const streak = smooth(0.55, 0.85, noise(s * 1.1, 1.5, W.seed + 3)) * (1 - smooth(0.2, 0.8 + 1.8 * noise(s * 0.5, 4, W.seed + 4), below));
  c = sc(c, 1 - 0.35 * streak);
  c = sc(c, 0.78 + 0.22 * smooth(0, 0.3, below));
  const mossy: RGB = [c[0] * 0.62, c[1] * 0.72, c[2] * 0.45];
  if (wet) {
    const line = W.damp * (0.7 + 0.6 * noise(s / 4, 7, W.seed + 5));
    c = mx(c, [c[0] * 0.45, c[1] * 0.44, c[2] * 0.38], (1 - smooth(line * 0.3, line + 0.5, h)) * 0.9);
    const m = W.moss * smooth(0.35, 0.7, noise(s / 2.2, y / 1.1, W.seed + 6)) * (1 - smooth(0.4, 2.2, h));
    c = mx(c, sc(mossy, 0.8), m);
    c = mx(c, [0.035, 0.04, 0.022], (1 - smooth(0.05, 0.3 + 0.25 * noise(s * 1.3, 9, W.seed), h)) * 0.85);
  } else {
    c = sc(c, 0.68 + 0.32 * smooth(0, 0.45, h));
    c = mx(c, mossy, W.moss * 0.6 * smooth(0.45, 0.75, noise(s / 2, y, W.seed + 6)));
  }
  return c;
}

const leanAt = (p: Post, y: number) => (p.y1 - p.ref > 0.01 ? (clamp(y, p.ref, p.y1) - p.ref) / (p.y1 - p.ref) * p.lean : 0);
const back = (p: Post, y: number, d: number): P3 => [p.x + p.bx * d, y, p.z + p.bz * d];
const onWall = (p: Post, y: number): P3 => back(p, y, leanAt(p, y));
const mixPost = (a: Post, b: Post, t: number): Post => ({ x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), y0: lerp(a.y0, b.y0, t), y1: lerp(a.y1, b.y1, t), ref: lerp(a.ref, b.ref, t), lean: lerp(a.lean, b.lean, t), L: lerp(a.L, b.L, t), s: lerp(a.s, b.s, t), bx: a.bx, bz: a.bz });

function blockWall(o: Sink, coarse: Post[], fine: Post[], W: Look, wet: boolean, base: number) {
  if (coarse.length < 2) return;
  const to: P3 = [-coarse[0].bx, 0, -coarse[0].bz];
  const k = use(o.mid, W.face);
  const col = (p: Post, y: number) => aged(W, p.s, y, wet ? p.L : p.ref, p.y1, wet);
  for (let i = 0; i + 1 < coarse.length; i++) {
    const a = coarse[i], b = coarse[i + 1];
    if (a.y1 - a.ref < 0.02 && b.y1 - b.ref < 0.02) continue;
    const face = (ya0: number, ya1: number, yb0: number, yb1: number, lo: number, hi: number) => {
      if (ya1 - ya0 < 0.005 && yb1 - yb0 < 0.005) return;
      qd(k, [onWall(a, ya0), onWall(b, yb0), onWall(b, yb1), onWall(a, ya1)], to, [sc(col(a, ya0), lo), sc(col(b, yb0), lo), sc(col(b, yb1), hi), sc(col(a, ya1), hi)], [[a.s, ya0], [b.s, yb0], [b.s, yb1], [a.s, ya1]]);
    };
    face(a.y0, a.ref, b.y0, b.ref, 0.8, 0.8);
    if (o.lod) { face(a.ref, a.y1, b.ref, b.y1, 0.9, 1); continue; }
    const step = COURSE * 2, lo = Math.min(a.ref, b.ref), hi = Math.max(a.y1, b.y1);
    for (let r = Math.floor((lo - base) / step); base + r * step < hi; r++) {
      const y0 = base + r * step, y1 = y0 + step, v = 0.95 + 0.08 * hash2(r, W.seed, 3);
      face(clamp(y0, a.ref, a.y1), clamp(y1, a.ref, a.y1), clamp(y0, b.ref, b.y1), clamp(y1, b.ref, b.y1), 0.84 * v, 1.04 * v);
    }
  }
  if (!o.near || fine.length < 2) return;
  const s0 = fine[0].s, s1 = fine[fine.length - 1].s;
  let lo = Infinity, hi = -Infinity;
  for (const p of fine) { lo = Math.min(lo, p.ref); hi = Math.max(hi, p.y1); }
  const find = (s: number) => { let i = 0; while (i < fine.length - 2 && fine[i + 1].s < s) i++; return mixPost(fine[i], fine[i + 1], clamp((s - fine[i].s) / (fine[i + 1].s - fine[i].s), 0, 1)); };
  const rich = o.quality === 'ultra' || o.quality === 'high';
  const F0 = fine[0], F1 = fine[fine.length - 1];
  const flip = (F1.x - F0.x) * to[2] - (F1.z - F0.z) * to[0] < 0;
  for (let r = Math.floor((lo - base) / COURSE); base + r * COURSE < hi; r++) {
    const y0 = base + r * COURSE, y1 = y0 + COURSE, shift = (r % 2) * BLOCK * 0.5 + (hash2(r, 5, W.seed) - 0.5) * 0.06;
    for (let n = Math.floor((s0 - shift) / BLOCK); n * BLOCK + shift < s1; n++) {
      const u0 = Math.max(s0, n * BLOCK + shift), u1 = Math.min(s1, (n + 1) * BLOCK + shift);
      if (u1 - u0 < 0.04) continue;
      const A = find(u0), B = find(u1), M = mixPost(A, B, 0.5);
      const ya0 = Math.max(y0, A.ref - 0.05), yb0 = Math.max(y0, B.ref - 0.05), ya1 = Math.min(y1, A.y1), yb1 = Math.min(y1, B.y1);
      if (ya1 - ya0 < 0.06 && yb1 - yb0 < 0.06) continue;
      const f = use(o.fine(M.x, M.z), W.face);
      const h1 = hash2(n, r, W.seed), h2 = hash2(n, r, W.seed + 1), h3 = hash2(n, r, W.seed + 2);
      let c = sc(col(M, (y0 + y1) / 2), 0.86 + 0.24 * h1);
      if (h2 > 0.75) c = [c[0] * 1.04, c[1], c[2] * 0.94]; else if (h2 < 0.15) c = [c[0] * 0.95, c[1] * 0.97, c[2]];
      const sa = leanAt(A, Math.min(A.y1, y1)) - PROUD - h3 * 0.008, sb = leanAt(B, Math.min(B.y1, y1)) - PROUD - h3 * 0.008;
      const P = (t: number, y: number, out: number): P3 => back(t === 0 ? A : t === 1 ? B : mixPost(A, B, t), y, lerp(sa, sb, t) - out);
      const tx = B.x - A.x, tz = B.z - A.z, tl = Math.hypot(tx, tz) || 1, T = [tx / tl, 0, tz / tl];
      let N = [-T[2], 0, T[0]];
      if (dot(N, to) < 0) N = [T[2], 0, -T[0]];
      const tilt = (t: number, v: number) => nrm([N[0] + T[0] * t, v, N[2] + T[2] * t]);
      const ta = Math.max(ya1, ya0), tb = Math.max(yb1, yb0);
      const uo = h1 * 7, vo = h2 * 7, len = u1 - u0;
      const quadI = (i: number) => { if (flip) f.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else f.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
      const gap = 0.01, low = sc(c, 0.8), high = sc(c, 1.03), edgeC = sc(c, 0.9);
      if (rich && len > 0.25) {
        const tm = 0.3 + 0.4 * h2, ym0 = lerp(ya0, yb0, tm), ym1 = lerp(ta, tb, tm), bulge = 0.01 + 0.015 * h3, j0 = (h1 - 0.5) * 0.2;
        const i = f.n;
        vx(f, P(0, ya0 + gap, 0), tilt(-0.28, -0.12), uo, vo, sc(low, 0.92));
        vx(f, P(tm, ym0 + gap, bulge), tilt(j0, -0.12), uo + len * tm, vo, low);
        vx(f, P(tm, ym1, bulge * 0.8), tilt(j0, 0.1), uo + len * tm, vo + COURSE, high);
        vx(f, P(0, ta, 0), tilt(-0.28, 0.1), uo, vo + COURSE, edgeC);
        quadI(i);
        const j = f.n;
        vx(f, P(1, yb0 + gap, 0), tilt(0.28, -0.12), uo + len, vo, sc(low, 0.92));
        vx(f, P(1, tb, 0), tilt(0.28, 0.1), uo + len, vo + COURSE, edgeC);
        if (flip) f.idx.push(i + 1, j + 1, j, i + 1, i + 2, j + 1); else f.idx.push(i + 1, j, j + 1, i + 1, j + 1, i + 2);
      } else {
        const i = f.n;
        vx(f, P(0, ya0 + gap, 0.01), tilt(-0.15, -0.15), uo, vo, low);
        vx(f, P(1, yb0 + gap, 0.01), tilt(0.15, -0.15), uo + len, vo, low);
        vx(f, P(1, tb, 0.01), tilt(0.15, 0.12), uo + len, vo + COURSE, high);
        vx(f, P(0, ta, 0.01), tilt(-0.15, 0.12), uo, vo + COURSE, high);
        quadI(i);
      }
      const bk = -(PROUD + COURSE * BATTER + 0.02), lc = sc(c, 1.05), i = f.n;
      vx(f, P(0, ta, 0.006), UP, uo, vo, lc); vx(f, P(1, tb, 0.006), UP, uo + len, vo, lc);
      vx(f, P(1, tb, bk), UP, uo + len, vo + 0.06, sc(c, 0.75)); vx(f, P(0, ta, bk), UP, uo, vo + 0.06, sc(c, 0.75));
      quadI(i);
    }
  }
}


const CONC = mat('tinted', 0xa39d91, 0.35), CONC_OLD = mat('tinted', 0x8a8479, 0.5);
const GRAVEL = mat('yards', 0x675f52, 0), SILT = mat('earth', 0x5e5446, 0), PEBBLE = mat('rockface', 0x77705f, 0.2);
const GREEN = mat('painted', 0x6f8274, 0.2);
const BEDN = 10;

function cutGround(B: Built) {
  const { S, P, c, cols, xs } = B, pos: number[] = [], idx: number[] = [];
  const W = 7 + BEDN - 1 + 7;
  const rows: P3[][] = xs.map((x, i) => {
    const a = cols[0][i], b = cols[1][i], row: P3[] = [];
    for (let k = 6; k >= 0; k--) row.push(B.at(a, a.d[k], Math.max(a.y[k], a.L - 0.3)));
    for (let j = 1; j < BEDN; j++) { const z = lerp(a.z0, b.z0, j / BEDN); row.push([P.X(x, z), Math.max(P.bed(x, z), a.L - 0.3), z]); }
    for (let k = 0; k < 7; k++) row.push(B.at(b, b.d[k], Math.max(b.y[k], b.L - 0.3)));
    return row;
  });
  for (const m of S.mouths) {
    const src = m.dir < 0 ? rows[0] : rows[rows.length - 1], L = P.level(m.x);
    const row = src.map((p, k) => [m.x + m.dir * m.deep, k === 0 || k === W - 1 ? p[1] : L - 0.3, p[2]]);
    if (m.dir < 0) rows.unshift(row); else rows.push(row);
  }
  rows.forEach((row, i) => {
    for (const p of row) pos.push(p[0], p[1], p[2]);
    if (i) for (let j = 0; j + 1 < W; j++) { const a = (i - 1) * W + j, b = a + W; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  });
  const ring: XZ[] = [...rows.map((r) => [r[0][0], r[0][2]] as XZ), ...rows.map((r) => [r[W - 1][0], r[W - 1][2]] as XZ).reverse()];
  c.reshape({ ring, pos, idx, finish: null, edge: null, trees: false, key: 'gravel' });
  c.run.ownEnd(0, { collide: false }); c.run.ownEnd(1, { collide: false });
}

function posts(B: Built, side: number, ids: number[], upper: boolean, under = 0): Post[] {
  return ids.map((i) => {
    const q = B.cols[side][i], k = upper ? 4 : 0, p = B.at(q, q.d[k], 0);
    return { x: p[0], z: p[2], y0: upper ? q.y[4] - 0.08 : q.y[0] - 0.1, ref: upper ? q.y[4] : q.L, y1: q.y[k + 1] - under, lean: (q.d[k + 1] - q.d[k]) * (1 - under / Math.max(0.3, q.y[k + 1] - (upper ? q.y[4] : q.L))), L: q.L, s: q.x, bx: 0, bz: q.g };
  });
}

function coping(B: Built, o: Sink, side: number, ids: number[], k0: number, w: (q: Col) => number, M: Mat) {
  const C = B.cols[side], k = use(o.mid, M), th = 0.1, lipO = 0.06;
  const tone = (q: Col) => sc(M.col, 0.92 + 0.14 * noise(q.x / 3, side * 5 + k0, 21));
  const sec = (q: Col) => {
    const d = q.d[k0], y = q.y[k0], W = w(q), front = B.at(q, d - lipO, y), back = B.at(q, d + W, y);
    const drop = d + W > q.d[6] - 0.05 ? Math.min(y - th, B.c.grade(back[0], back[2]) - 0.12) : y - th - 0.05;
    return [up(front, -th), front, back, [back[0], drop, back[2]]];
  };
  for (let n = 0; n + 1 < ids.length; n++) {
    const a = C[ids[n]], b = C[ids[n + 1]];
    if (w(a) < 0.02 && w(b) < 0.02) continue;
    const A = sec(a), Q = sec(b), ca = tone(a), cb = tone(b), to = [0, 0, -a.g];
    if (!o.lod) qd(k, [A[0], Q[0], Q[1], A[1]], to, [sc(ca, 0.75), sc(cb, 0.75), ca, cb]);
    qd(k, [A[1], Q[1], Q[2], A[2]], UP, [ca, cb, cb, ca]);
    if (!o.lod) qd(k, [A[2], Q[2], Q[3], A[3]], [0, 0, a.g], sc(ca, 0.8));
    if (o.near) qd(use(o.fine(a.x, a.z0), M), [A[0], Q[0], B.at(b, b.d[k0] + 0.02, b.y[k0] - th + 0.005), B.at(a, a.d[k0] + 0.02, a.y[k0] - th + 0.005)], [0, -1, 0], sc(ca, 0.5));
    use(k, M);
  }
  if (!o.lod) for (const [i, d] of [[ids[0], -1], [ids[ids.length - 1], 1]]) {
    const j = i + d;
    if (j >= 0 && j < C.length && C[j].two === C[i].two) continue;
    qd(k, sec(C[i]), [d, 0, 0], sc(M.col, 0.85));
  }
  if (o.near) {
    const x0 = C[ids[0]].x, x1 = C[ids[ids.length - 1]].x, pitch = 0.9;
    for (let x = Math.ceil(x0 / pitch) * pitch; x < x1; x += pitch) {
      const q = B.col(side, x), W = w(q);
      if (W < 0.1) continue;
      const d = q.d[k0] - lipO, y = q.y[k0] + 0.004, e = 0.008, f = use(o.fine(x, q.z0), M), c = sc(M.col, 0.4);
      const p = (dd: number, yy: number, s: number) => { const v = B.at(q, dd, yy); v[0] += s * e; return v; };
      qd(f, [p(d, y, -1), p(d, y, 1), p(q.d[k0] + W, y, 1), p(q.d[k0] + W, y, -1)], UP, c);
      qd(f, [p(d - 0.004, y - th, -1), p(d - 0.004, y - th, 1), p(d - 0.004, y, 1), p(d - 0.004, y, -1)], [0, 0, -q.g], c);
    }
  }
}

function runsIn(C: Col[], i0: number, i1: number) {
  const out: [number, number][] = [];
  let a = i0;
  for (let i = i0; i < i1; i++) if (C[i].two !== C[i + 1].two) { if (i > a) out.push([a, i]); a = i + 1; }
  if (i1 > a) out.push([a, i1]);
  return out;
}

function endReturn(B: Built, o: Sink, side: number, i: number, base: number) {
  const C = B.cols[side], W = B.S.look[side], open = C[i].two ? C[i] : C[i + 1], shut = C[i].two ? C[i + 1] : C[i];
  const dir = C[i].two ? 1 : -1;
  const x = (open.x + shut.x) / 2, top = shut.y[1];
  const z0 = open.z0 + open.g * open.d[1], z1 = open.z0 + open.g * (open.d[5] + 0.02);
  const mk = (z: number, y: number, s: number): Post => ({ x, z, y0: y - 0.1, ref: y, y1: top, lean: 0, L: open.L, s, bx: dir, bz: 0 });
  const len = Math.abs(z1 - z0), P = [mk(z0, open.y[1], 0), mk(z1, Math.min(open.y[4], top), len)];
  const hidden = B.S.stairs.some((t) => t.upper && t.side === side && Math.abs(t.x1 + Math.sign(t.x1 - t.x0) * t.land - x) < 0.2);
  blockWall(o, P, P, W, false, base);
  const k = use(o.mid, W.cap), za = open.z0 + open.g * (open.d[1] - 0.06), zb = open.z0 + open.g * (open.d[5] + open.cap);
  if (!hidden) cube(k, x + dir * (open.cap / 2 - 0.06), top - 0.1, top + 0.005, (za + zb) / 2, open.cap + 0.06, Math.abs(zb - za), W.cap.col, 1, 0, !o.lod);
  const f = use(o.mid, W.face);
  qd(f, [B.at(open, 0, open.y[0] - 0.1), B.at(shut, 0, shut.y[0] - 0.1), B.at(shut, shut.d[1], shut.y[1]), B.at(open, open.d[1], open.y[1])], [0, 0, -open.g], sc(W.face.col, 0.8));
}

function drawBanks(B: Built) {
  const { S, P, c, cols, xs } = B, base = 0;
  const n = xs.length - 1, pieces = Math.max(1, Math.round((S.x1 - S.x0) / 16));
  for (let pc = 0; pc < pieces; pc++) {
    const i0 = Math.round((n * pc) / pieces), i1 = Math.round((n * (pc + 1)) / pieces), xm = (xs[i0] + xs[i1]) / 2;
    if (S.bars.some((b) => b.x1 > xs[i0] && b.x0 < xs[i1])) footing(c, bedRows(P, xs[i0], xs[i1], 1.4, 8));
    c.draw(xm, P.toe(0, xm) + 2, (o) => {
      for (const side of [0, 1]) {
        const C = cols[side], W = S.look[side];
        for (let i = i0; i < i1; i++) if (C[i].two !== C[i + 1].two) endReturn(B, o, side, i, base);
        for (const [r0, r1] of runsIn(C, i0, i1)) {
          const all = Array.from({ length: r1 - r0 + 1 }, (_, i) => r0 + i), ids = o.lod ? thin(C, r0, r1, 12, 0.12) : thin(C, r0, r1, 4, 0.03);
          blockWall(o, posts(B, side, ids, false), posts(B, side, all, false, 0.06), W, true, base);
          if (!C[r0].two) { coping(B, o, side, ids, 1, (q) => q.cap, W.cap); continue; }
          coping(B, o, side, ids, 1, (q) => q.d[2] - q.d[1], W.cap);
          const walled = C[r0].y[5] - C[r0].y[4] > 0.04;
          if (walled) {
            blockWall(o, posts(B, side, ids, true), posts(B, side, all, true, 0.06), W, false, base);
            coping(B, o, side, ids, 5, (q) => q.cap, W.cap);
          }
          const m = soil(o, W.bench, xm, C[r0].z0);
          const lip = (q: Col, d: number, h: number) => { const p = B.at(q, q.d[6] + d, 0); p[1] = c.grade(p[0], p[2]) + h; return p; };
          const G = ids.map((i) => {
            const q = C[i], row = [B.at(q, q.d[2] - 0.02, q.y[2] - 0.03), B.at(q, q.d[3], q.y[3]), B.at(q, q.d[4] + 0.02, q.y[4])];
            if (!walled) row.push(lip(q, 0.4, 0.02), lip(q, 0.7, -0.08));
            return row;
          });
          grid(m, G, UP, (i, j) => { const v = (j === 0 || (walled && j === 2) ? 0.6 : 0.8) * (0.9 + 0.2 * noise(G[i][j][0] / 3, j, 31)); return [v * 0.9, v, v * 0.85]; });
        }
      }
      drawBed(B, o, xs[i0], xs[i1]);
    });
  }
}

function bedRows(P: Plan, x0: number, x1: number, step: number, nz: number): P3[][] {
  const nx = Math.max(1, Math.ceil((x1 - x0) / step)), G: P3[][] = [];
  for (let i = 0; i <= nx; i++) {
    const x = lerp(x0, x1, i / nx), a = P.toe(0, x) - 0.05, b = P.toe(1, x) + 0.05, row: P3[] = [];
    for (let j = 0; j <= nz; j++) { const z = lerp(a, b, j / nz); row.push([P.X(x, z), P.bed(x, clamp(z, a + 0.05, b - 0.05)), z]); }
    G.push(row);
  }
  return G;
}

function drawBed(B: Built, o: Sink, x0: number, x1: number) {
  const { S, P } = B;
  const barred = S.bars.some((b) => b.x1 > x0 && b.x0 < x1);
  const G = bedRows(P, x0, x1, o.lod ? 6 : barred ? 1.4 : 4, o.lod ? 2 : barred ? 8 : 3);
  const k = use(o.flat, GRAVEL);
  grid(k, G, UP, (i, j) => {
    const [x, y, z] = G[i][j], h = y - P.level(x), v = 0.85 + 0.3 * noise(x / 2, z / 2, 41);
    const dry = sc(GRAVEL.col, v), wet = sc(mx(GRAVEL.col, SILT.col, 0.6), 0.55 * v);
    let c = mx(wet, dry, smooth(0.0, 0.14, h));
    const weed = smooth(0.1, 0.2, h) * smooth(0.4, 0.65, noise(x / 3, z / 2, 43));
    c = mx(c, [0.07, 0.1, 0.025], weed * 0.8);
    return c;
  });
  if (!o.near || !barred) return;
  const R = rng(Math.round(x0 * 10)), count = Math.round((x1 - x0) * (o.quality === 'ultra' ? 16 : 9));
  for (let i = 0; i < count; i++) {
    const x = lerp(x0, x1, R()), z = lerp(P.toe(0, x) + 0.1, P.toe(1, x) - 0.1, R()), r = 0.04 + R() ** 3 * 0.13, t = R(), y = P.bed(x, z), h = y - P.level(x);
    if (h < -0.12) continue;
    const f = use(o.fine(x, z), PEBBLE);
    stone(f, x, y, z, r, i + Math.round(x0), sc(PEBBLE.col, (0.7 + 0.5 * t) * (h < 0.03 ? 0.6 : 1)), r > 0.1 ? 6 : 5);
  }
}


function culvert(B: Built, m: Mouth) {
  const { c, P } = B, L = P.level(m.x), dir = m.dir, xb = m.x + dir * m.deep;
  const zn = B.rim(0, m.x), zs = B.rim(1, m.x), za = m.zc - m.half, zb = m.zc + m.half;
  const G = (x: number, z: number) => c.grade(x, z);
  const roof = (x: number, z: number) => G(x, z) + 0.03;
  const top = Math.max(G(m.x, zn), G(m.x, zs), G(m.x, m.zc)) + m.parapet;
  const T = 0.4;
  const soffit = (z: number) => {
    const u = clamp((z - m.zc) / m.half, -1, 1);
    return L + m.spring + (m.crown - m.spring) * Math.sqrt(1 - u * u);
  };
  c.platform([[m.x, zn - 0.05], [xb, zn - 0.05], [xb, zs + 0.05], [m.x, zs + 0.05]], roof);
  const solid = (z0: number, z1: number, y0: number, y1: number) => { if (z1 - z0 > 0.05) c.box(m.x + dir * T / 2, y0, (z0 + z1) / 2, T, y1 - y0, z1 - z0); };
  solid(zn, za, L - 0.4, top); solid(zb, zs, L - 0.4, top);
  solid(za, zb, L + m.crown - 0.1, top);

  c.draw(m.x, m.zc, (o) => {
    const k = use(o.mid, CONC), face: P3 = [-dir, 0, 0];
    const F = (z: number, y: number, back = 0): P3 => [m.x + dir * back, y, z];
    const tone = (z: number, y: number) => cast(CONC, z, y, y - L);
    const lo = L - 0.45, e0 = zn - 0.35, e1 = zs + 0.35;
    panel(o, k, CONC, [m.x, e0], [m.x, za], lo, top, L, face);
    panel(o, k, CONC, [m.x, zb], [m.x, e1], lo, top, L, face);
    const N = o.lod ? 6 : 14, arc = Array.from({ length: N + 1 }, (_, i) => m.zc - m.half * Math.cos((i / N) * Math.PI));
    for (let i = 0; i < N; i++) { const z0 = arc[i], z1 = arc[i + 1], b0 = soffit(z0), b1 = soffit(z1); qd(k, [F(z0, b0), F(z1, b1), F(z1, top), F(z0, top)], face, [tone(z0, b0), tone(z1, b1), tone(z1, top), tone(z0, top)]); }
    qd(k, [F(e0, top), F(e1, top), F(e1, top, T), F(e0, top, T)], UP, sc(CONC.col, 1.08));
    qd(k, [F(e0, top, T), F(e1, top, T), F(e1, G(m.x, e1) - 0.3, T), F(e0, G(m.x, e0) - 0.3, T)], [dir, 0, 0], sc(CONC.col, 0.9));
    for (const [z, s] of [[e0, -1], [e1, 1]]) qd(k, [F(z, G(m.x, z) - 0.4), F(z, G(m.x, z) - 0.4, T), F(z, top, T), F(z, top)], [0, 0, s], sc(CONC.col, 0.9));
    if (!o.lod) {
      cube(k, m.x + dir * (T / 2), top - 0.12, top + 0.06, (e0 + e1) / 2, T + 0.1, e1 - e0 + 0.1, sc(CONC.col, 1.1), 1, 0, true);
      for (let i = 0; i < N; i++) {
        const z0 = arc[i], z1 = arc[i + 1], o0 = m.zc + (z0 - m.zc) * 1.1, o1 = m.zc + (z1 - m.zc) * 1.1, y0 = soffit(z0), y1 = soffit(z1), r = 0.28;
        qd(k, [F(z0, y0, -0.06), F(z1, y1, -0.06), F(o1, y1 + r, -0.06), F(o0, y0 + r, -0.06)], face, sc(CONC.col, 1.12));
        qd(k, [F(o0, y0 + r, -0.06), F(o1, y1 + r, -0.06), F(o1, y1 + r), F(o0, y0 + r)], [0, 1, 0], sc(CONC.col, 1.1));
        qd(k, [F(z0, y0, -0.06), F(z1, y1, -0.06), F(z1, y1), F(z0, y0)], [0, -1, 0], sc(CONC.col, 0.6));
      }
    }
    const R = [m.x + dir * T, xb + dir * 0.15].map((x) => [zn - 0.15, m.zc, zs + 0.15].map((z) => [x, roof(x, z), z]));
    grid(k, R, UP, () => CONC.col);
    for (const [z, s] of [[zn - 0.15, -1], [zs + 0.15, 1]]) qd(k, [[m.x, roof(m.x, z), z], [xb, roof(xb, z), z], [xb, G(xb, z) - 0.3, z], [m.x, G(m.x, z) - 0.3, z]], [0, 0, s], CONC.col);

    const D = o.lod ? [0, m.deep] : [0, m.deep * 0.3, m.deep * 0.65, m.deep], dark = (d: number) => lerp(0.4, 0.0, Math.pow(d / m.deep, 0.45));
    const f = use(o.flat, CONC_OLD);
    grid(f, D.map((d) => arc.map((z) => F(z, soffit(z), d))), [0, -1, 0], (i) => sc(CONC_OLD.col, dark(D[i])), (i, j) => [D[i], arc[j]]);
    for (const [z, s] of [[za, 1], [zb, -1]]) grid(f, D.map((d) => [F(z, lo, d), F(z, soffit(z), d)]), [0, 0, s], (i) => sc(CONC_OLD.col, dark(D[i])), (i, j) => [D[i], j * 2]);
    grid(f, D.map((d) => [F(za, L - 0.3, d), F(zb, L - 0.3, d)]), UP, (i) => sc(CONC_OLD.col, dark(D[i])));
    use(f, mat('tinted', 0x000000, 0));
    const i0 = f.n;
    qd(f, [F(za, lo, m.deep - 0.02), F(zb, lo, m.deep - 0.02), F(zb, L + m.crown + 0.1, m.deep - 0.02), F(za, L + m.crown + 0.1, m.deep - 0.02)], face, [0, 0, 0]);
    for (let i = i0; i < f.n; i++) { f.nor[i * 3] = 0; f.nor[i * 3 + 1] = -127; f.nor[i * 3 + 2] = 0; }
  });
  return { top, T, zn, zs };
}

function endWall(B: Built, x: number, dir: number) {
  const { c, P } = B, L = P.level(x), a = B.col(0, x), b = B.col(1, x);
  const zn = a.z0 - a.d[6] - 0.3, zs = b.z0 + b.d[6] + 0.3, top = Math.max(a.y[6], b.y[6]) + 0.15;
  const F = (z: number, y: number, back = 0): P3 => [P.X(x, z) + dir * back, y, z];
  const p0 = F(zn, L - 0.4, 0.2), p1 = F(zs, L - 0.4, 0.2);
  c.wall([p0 as V3, p1 as V3], top - L + 0.4, 0.4);
  c.draw(x, (zn + zs) / 2, (o) => {
    const k = use(o.mid, CONC_OLD), n = o.lod ? 1 : 6, rows = o.lod ? [L - 0.5, top] : [L - 0.5, L + 0.05, L + 0.4, L + 1.3, top];
    const G = Array.from({ length: n + 1 }, (_, i) => rows.map((y) => F(lerp(zn, zs, i / n), y)));
    grid(k, G, [-dir, 0, 0], (i, j) => cast(CONC_OLD, G[i][j][2], rows[j], rows[j] - L), (i, j) => [G[i][j][2], rows[j]]);
    qd(k, [F(zn, top), F(zs, top), F(zs, top, 0.45), F(zn, top, 0.45)], UP, sc(CONC_OLD.col, 1.1));
    qd(k, [F(zn, top, 0.45), F(zs, top, 0.45), F(zs, top - 0.8, 0.45), F(zn, top - 0.8, 0.45)], [dir, 0, 0], sc(CONC_OLD.col, 0.9));
    for (const [z, s] of [[zn, -1], [zs, 1]]) qd(k, [F(z, top - 0.8), F(z, top - 0.8, 0.45), F(z, top, 0.45), F(z, top)], [0, 0, s], CONC_OLD.col);
  });
  return [[p0[0], top, zn + 0.3], [p1[0], top, zs - 0.3]];
}

function guard(c: Creek, line: P3[], M: Mat = GREEN, h = 1.07, gap = 2.4) {
  if (line.length < 2) return;
  let len = 0;
  const acc = [0];
  for (let i = 1; i < line.length; i++) acc.push((len += Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2])));
  if (len < 0.4) return;
  const at = (s: number) => { let i = 0; while (i < line.length - 2 && acc[i + 1] < s) i++; return mid3(line[i], line[i + 1], clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1), 0, 1)); };
  const n = Math.max(1, Math.round(len / gap)), P = Array.from({ length: n + 1 }, (_, i) => at((len * i) / n));
  const S0 = P.map((_, i) => (len * i) / n);
  for (let i = 1; i < line.length - 1; i++) {
    const a = sub(line[i], line[i - 1]), b = sub(line[i + 1], line[i]);
    if (dot(nrm([a[0], 0, a[2]]), nrm([b[0], 0, b[2]])) < 0.9) {
      let j = 1; while (j < P.length - 1 && S0[j] < acc[i]) j++;
      P.splice(j, 0, line[i]); S0.splice(j, 0, acc[i]);
    }
  }
  for (let i = 0; i < P.length - 1; i += 8) {
    const seg = P.slice(i, Math.min(P.length, i + 9)), last = i + 8 >= P.length - 1;
    c.wall(seg as V3[], h, 0.12, 'railing');
    c.draw(seg[0][0], seg[0][2], (o) => {
      const k = use(o.mid, M);
      if (o.lod) { bar(k, up(seg[0], h), up(seg[seg.length - 1], h), 0.06, 0.06, M.col); for (let j = 0; j < seg.length; j += 2) bar(k, seg[j], up(seg[j], h), 0.06, 0.06, M.col); return; }
      seg.forEach((p, j) => { if (j < seg.length - 1 || last) rod(k, up(p, -0.05), up(p, h), 0.028, M.col, 5); });
      tintOf(k, M.col); k.pipe(seg.map((p) => up(p, h)), 0.03, 5);
      tintOf(k, sc(M.col, 0.95)); k.pipe(seg.map((p) => up(p, h * 0.5)), 0.024, 4);
      if (o.near) for (const p of seg) { const f = use(o.fine(p[0], p[2]), M); cube(f, p[0], p[1] - 0.01, p[1] + 0.015, p[2], 0.14, 0.14, sc(M.col, 0.8)); }
    });
  }
}

function rimGuard(B: Built, side: number, x0: number, x1: number, M: Mat = GREEN, back = 0.18) {
  const n = Math.max(1, Math.ceil((x1 - x0) / 2));
  guard(B.c, Array.from({ length: n + 1 }, (_, i) => B.crest(side, lerp(x0, x1, i / n), back)), M);
}

function stair(B: Built, { side, x0, x1, land, w, upper }: Stair) {
  const { c, P } = B, dir = Math.sign(x1 - x0), x2 = x1 + dir * land, k0 = upper ? 4 : 0, W = B.S.look[side];
  const q0 = B.col(side, x0), q1 = B.col(side, x1), q2 = B.col(side, x2), g = q0.g;
  const face = (x: number) => { const q = B.col(side, x); return q.z0 + g * q.d[k0]; };
  const inner = (x: number) => { if (!upper) return face(x) - g * w; const q = B.col(side, x); return q.z0 + g * (q.d[1] + 0.06); };
  const outer = (x: number) => { const q = B.col(side, x); return q.z0 + g * (q.d[k0 + 1] + 0.03); };
  const y0 = upper ? q0.y[2] : Math.max(q0.L - 0.28, P.bed(x0, inner(x0)) - 0.02), y1 = Math.max(q1.y[k0 + 1], q2.y[k0 + 1]) + 0.01;
  const yAt = (x: number) => lerp(y0, y1, clamp((x - x0) / (x1 - x0), 0, 1));
  const X = [x0, (x0 + x1) / 2, x1, x2], pos: number[] = [], idx: number[] = [];
  X.forEach((x, i) => { pos.push(x, yAt(x), inner(x), x, yAt(x), outer(x)); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); });
  const ring: XZ[] = [...X.map((x) => [x, inner(x)] as XZ), ...X.slice().reverse().map((x) => [x, outer(x)] as XZ)];
  c.reshape({ ring, pos, idx, finish: null, edge: null, trees: false, key: 'concrete' });
  const n = Math.max(2, Math.round((y1 - y0) / 0.18)), foot = upper ? y0 - 0.2 : q0.L - 0.6, ref = upper ? y0 : q0.L, wet = upper ? y0 - 0.9 : q0.L;
  const TREAD = mat('tinted', 0x9c9588, 0.4);
  const post = (x: number, z: number, top: number, s: number, bx: number, bz: number): Post => ({ x, z, y0: foot, ref, y1: Math.max(ref, top), lean: 0, L: q0.L, s, bx, bz });
  c.draw((x0 + x2) / 2, inner(x0), (o) => {
    const m = o.lod ? 1 : n, r = (y1 - y0) / m, side2: Post[] = [];
    const k = use(o.mid, TREAD);
    const col = (y: number, x = x1) => cast(TREAD, x, y, y - wet);
    for (let i = 0; i < m; i++) {
      const a = x0 + ((x1 - x0) * i) / m, b = x0 + ((x1 - x0) * (i + 1)) / m, yb = y0 + r * (i + 0.5), ya = i ? yb - r : foot;
      const ia = inner(a) - g * 0.05, ib = inner(b) - g * 0.05, oa = outer(a), ob = outer(b), t = sc(col(yb, a), 0.94 + 0.1 * hash2(i, 3));
      if (o.lod) { qd(k, [[a, y0, ia], [b, y1, ib], [b, y1, ob], [a, y1, oa]], UP, t); continue; }
      const th = 0.06, na = a - dir * 0.02;
      qd(k, [[na, yb, ia], [b, yb, ib], [b, yb, ob], [na, yb, oa]], UP, t);
      qd(k, [[na, ya, ia], [na, ya, oa], [na, yb, oa], [na, yb, ia]], [-dir, 0, 0], sc(t, 0.7));
      qd(k, [[na, yb - th, ia], [b, yb - th, ib], [b, yb, ib], [na, yb, ia]], [0, 0, -g], sc(t, 0.85));
      if (i === m - 1) qd(k, [[b, yb, ib], [b, yb, ob], [b, y1, ob], [b, y1, ib]], [-dir, 0, 0], sc(t, 0.7));
      const lo = Math.min(a, b), hi = Math.max(a, b), top = yb - th;
      side2.push(post(lo, inner(lo), top, lo, 0, g), post(hi - 0.001, inner(hi), top, hi - 0.001, 0, g));
    }
    const li = (x: number) => inner(x) - g * 0.05;
    const xe = upper ? x2 + dir * 0.3 : x2;
    qd(k, [[x1, y1, li(x1)], [xe, y1, li(x2)], [xe, y1, outer(x2)], [x1, y1, outer(x1)]], UP, col(y1));
    const la = Math.min(x1, x2), lb = Math.max(x1, x2);
    if (o.lod) {
      const f = use(o.mid, W.face), cc = sc(W.face.col, 0.85);
      qd(f, [[x0, foot, inner(x0)], [x1, foot, inner(x1)], [x1, y1, inner(x1)], [x0, y0, inner(x0)]], [0, 0, -g], cc);
      qd(f, [[x1, foot, inner(x1)], [x2, foot, inner(x2)], [x2, y1, inner(x2)], [x1, y1, inner(x1)]], [0, 0, -g], cc);
      qd(f, [[x2, foot, inner(x2)], [x2, foot, outer(x2)], [x2, y1, outer(x2)], [x2, y1, inner(x2)]], [dir, 0, 0], cc);
      return;
    }
    side2.push(post(la, inner(la), y1 - 0.01, la, 0, g), post(lb, inner(lb), y1 - 0.01, lb, 0, g));
    side2.sort((p, q) => p.s - q.s);
    const coarse = [post(Math.min(x0, x2), inner(Math.min(x0, x2)), yAt(Math.min(x0, x2)) - 0.1, Math.min(x0, x2), 0, g), post(x1, inner(x1), y1 - 0.1, x1, 0, g), post(Math.max(x0, x2), inner(Math.max(x0, x2)), yAt(Math.max(x0, x2)) - 0.1, Math.max(x0, x2), 0, g)];
    blockWall(o, coarse, o.near ? side2 : coarse, W, !upper, 0);
    if (upper) return;
    const za = Math.min(inner(x2), outer(x2)), zb = Math.max(inner(x2), outer(x2)), end = [post(x2, za, y1 - 0.01, za, -dir, 0), post(x2, zb, y1 - 0.01, zb, -dir, 0)];
    blockWall(o, end, end, W, true, 0);
  });
  if (!upper) {
    const e = 0.06 * g, xs = x0 + (x1 - x0) * 0.35;
    guard(c, [[xs, yAt(xs), inner(xs) + e], [x1, y1, inner(x1) + e], [x2 - dir * 0.06, y1, inner(x2) + e], [x2 - dir * 0.06, y1, outer(x2) + g * 0.15]], GREEN, 1.0, 1.6);
  }
  return [Math.min(x1, x2), Math.max(x1, x2)];
}
const onStair = (S: Site, x: number, pad = 0.8) => S.stairs.some((t) => { const e = t.x1 + Math.sign(t.x1 - t.x0) * t.land; return x > Math.min(t.x0, e) - pad && x < Math.max(t.x0, e) + pad; });


type Sowing = Parameters<Creek['copies']>[0];
const BLOOM: Partial<Record<Copy['kind'], number[]>> = { drift_cone: [0xc8a434, 0xc2a030, 0xbc84ae], cone: [0xc8a434, 0xbc84ae], drift_shasta: [0xb0aea4], shasta: [0xb0aea4], drift_salvia: [0x6a6290], salvia: [0x6a6290], hydrangea: [0xbcbeae] };
function garden(c: Creek, id: string) {
  const R = c.rng(id), list: Sowing = [], keep = Math.min(1, c.scale);
  const put = (kind: Copy['kind'], p: P3, s = 1, o: Partial<Sowing[number]> = {}) => {
    const pal = BLOOM[kind], pick = R();
    if (keep < 1 && R() > keep && !kind.startsWith('hedge')) return;
    list.push({ kind, x: p[0], y: p[1] - 0.03, z: p[2], scale: s, ...(pal ? { color: pal[Math.floor(pick * pal.length)] } : {}), ...o });
  };
  return { R, put, list, done: () => c.copies(list), pick: <T,>(l: T[]) => l[Math.floor(R() * l.length)] };
}
type Garden = ReturnType<typeof garden>;

function sowBars(B: Built, G: Garden, every = 1.1) {
  const { S, P } = B;
  for (const b of S.bars) for (let x = b.x0 + 0.8; x < b.x1 - 0.8; x += every * (0.6 + G.R() * 0.8)) {
    const d = (b.off ?? 0) + 0.35 + G.R() * b.w * 0.7, z = b.side ? P.toe(1, x) - d : P.toe(0, x) + d, y = P.bed(x, z);
    if (y < P.level(x) + 0.07 || (onStair(S, x) && S.stairs.some((t) => t.side === b.side && !t.upper))) continue;
    const r = G.R(), s = 0.7 + G.R() * 0.4;
    if (r < 0.45) G.put('fountain', [x, y, z], s * 0.9);
    else if (r < 0.75) G.put('reed', [x, y, z], s * 0.75);
    else if (r < 0.9) G.put('fountain', [x, y, z], s * 0.65);
    else G.put(r < 0.96 ? 'cone' : 'shasta', [x, y, z], s);
  }
}

function boulders(B: Built) {
  for (const [i, r] of (B.S.rocks ?? []).entries()) {
    const [x, z] = r.at, L = B.P.level(x);
    B.c.draw(x, z, (o) => { if (o.lod) return; const k = use(o.mid, PEBBLE); stone(k, x, L - 0.12, z, r.r * 1.15, 900 + i, sc(PEBBLE.col, 0.85), 7); });
  }
}


const ST = course0('nc-gregory');
const shoreOf = (side: number) => ST.map((q) => [q.x, q.z + q.nz * q.half[side] * (side ? 1 : -1)]);
const NORTH = shoreOf(0), SOUTH = shoreOf(1);
const END = 553.9;

const benchAt = (x: number) => (x < 494 || x > 551 ? 0 : ease([[494, 1.2], [510, 1.3], [513.6, 0.7], [516.4, 0.7], [521, 1.55], [546, 1.55], [551, 1.2]], x));
const underDeck = (x: number) => Math.abs(x - 515) < 1.08;

const SITE: Site = {
  key: 'nc-gregory', x0: ST[0].x, x1: END, seam: true,
  bank(side, x) {
    const w = smooth(480, 492, x);
    if (side) return { z: tab(SOUTH, x), bench: 0, low: 0, rise: 0, cap: 0.42, lip: underDeck(x) ? -0.12 : 0.08 };
    const near = 1 - smooth(1.5, 5, Math.abs(x - 515));
    return { z: tab(NORTH, x) + 0.1 * w + 0.2 * near, bench: benchAt(x), low: (d) => Math.max(d * 0.6, d - 1.15), rise: 0.06, cap: 0.36, lip: underDeck(x) ? -0.12 : 0.06 };
  },
  look: [
    { face: mat('tinted', 0xa89e8a, 0.45), cap: mat('tinted', 0xaca494, 0.3), damp: 0.9, moss: 0.6, seed: 101, bench: 'mulch' },
    { face: mat('tinted', 0x7e786a, 0.6), cap: mat('tinted', 0x9f988a, 0.35), damp: 1.0, moss: 0.8, seed: 202, bench: 'mulch' },
  ],
  bars: [
    { x0: 493.5, x1: 506, side: 0, w: 2.8, h: 0.22 },
    { x0: 506, x1: 513.5, side: 1, w: 1.7, h: 0.18 },
    { x0: 517.5, x1: 531, side: 1, w: 2.8, h: 0.28 },
    { x0: 529, x1: 541, side: 0, w: 2.6, h: 0.26 },
    { x0: 539, x1: 545, side: 1, w: 1.5, h: 0.16 },
  ],
  depth: () => 0.4,
  flow: (x) => (x < 545 ? [0.35, 0.35] : [0.25, 0.2]),
  mouths: [{ x: END, dir: 1, deep: 2.3, half: 2.45, zc: -425.8, spring: 1.35, crown: 2.35, parapet: 0.45 }],
  stairs: [
    { side: 0, x0: 486.4, x1: 491.4, land: 1.4, w: 1.1 },
    { side: 0, x0: 497.6, x1: 495.2, land: 1.18, w: 1, upper: true },
    { side: 0, x0: 547.2, x1: 549.8, land: 1.18, w: 1, upper: true },
  ],
  keys: [513.9, 513.94, 516.06, 516.1], returns: [494, 551],
  covers: [{ outline: [[514, -428.6], [516, -428.6], [516, -422.6], [514, -422.6]], under: -3.35, top: -3.1 }],
  rocks: [{ at: [503.5, -426.6], r: 0.3, h: 0.06 }, { at: [530.5, -425.2], r: 0.28, h: 0.05 }, { at: [520, -426.8], r: 0.25, h: 0.04 }],
};
const PLAN = planOf(SITE);

const STEEL = mat('painted', 0x627266, 0.15), PLANK = mat('constr_lumber', 0x9a978a, 0.35);

function truss(B: Built, b: Bridge) {
  const { c } = B, len = b.len, H = 1.3, off = b.half[0] + 0.13, N = 6;
  b.claim();
  const mid = b.at(len / 2);
  c.mass([[mid[0] - 1.3, -431], [mid[0] + 1.3, -431], [mid[0] + 1.3, -421.8], [mid[0] - 1.3, -421.8]], -6, 0);
  c.draw(mid[0], mid[2], (o) => {
    const A = (t: number, s: number, h: number) => b.at(t, s, h);
    const k = use(o.big, STEEL), col = STEEL.col;
    for (const s of [-1, 1]) {
      const u = s * off;
      bar(k, A(0, u, H), A(len, u, H), 0.15, 0.12, col, UP, true);
      bar(k, A(0, u, -0.14), A(len, u, -0.14), 0.15, 0.2, col, UP, true);
      for (let i = 0; i <= N; i++) {
        const t = clamp((len * i) / N, 0.06, len - 0.06);
        if (!o.lod || i % 3 === 0) bar(k, A(t, u, -0.1), A(t, u, H), 0.1, 0.1, col, [0, 0, 1]);
        if (i < N && (!o.lod || i % 2 === 0)) {
          const t2 = (len * (i + 1)) / N, rising = i < N / 2;
          bar(k, A(t, u, rising ? -0.08 : H - 0.04), A(Math.min(t2, len - 0.06), u, rising ? H - 0.04 : -0.08), 0.08, 0.09, sc(col, 0.95), [1, 0, 0]);
        }
      }
      if (!o.lod) {
        bar(k, A(0, u - s * 0.07, 0.1), A(len, u - s * 0.07, 0.1), 0.04, 0.08, col);
        bar(k, A(0, u - s * 0.07, H - 0.1), A(len, u - s * 0.07, H - 0.1), 0.04, 0.05, col);
      }
      if (o.near) {
        const f = use(o.fine(mid[0], mid[2]), STEEL), v = u - s * 0.07;
        for (let t = 0.12; t < len - 0.1; t += 0.12) {
          const a = A(t, v, 0.12), e = A(t, v, H - 0.1);
          qd(f, [[a[0], a[1], a[2] - 0.014], [a[0], a[1], a[2] + 0.014], [e[0], e[1], e[2] + 0.014], [e[0], e[1], e[2] - 0.014]], [-s, 0, 0], col);
          qd(f, [[a[0], a[1], a[2] - 0.014], [a[0], a[1], a[2] + 0.014], [e[0], e[1], e[2] + 0.014], [e[0], e[1], e[2] - 0.014]], [s, 0, 0], col);
        }
      }
    }
    if (!o.lod) {
      for (const s of [-0.4, 0.4]) bar(k, A(0, s, -0.14), A(len, s, -0.14), 0.08, 0.16, sc(col, 0.8));
      for (let i = 0; i <= N; i++) { const t = clamp((len * i) / N, 0.08, len - 0.08); bar(k, A(t, -off, -0.2), A(t, off, -0.2), 0.1, 0.14, sc(col, 0.8)); }
    }
    const w = use(o.mid, PLANK), hw = off - 0.07;
    bar(w, A(0, 0, -0.05), A(len, 0, -0.05), hw * 2, 0.1, sc(PLANK.col, 0.6), UP, true);
    if (!o.lod) for (const s of [-1, 1]) bar(w, A(0.05, s * (off - 0.115), 0.86), A(len - 0.05, s * (off - 0.115), 0.86), 0.045, 0.14, PLANK.col, UP, true);
    const m = soil(o, 'wood', mid[0], mid[2]), grey: RGB = [0.95, 1.4, 1.99], y = 0.012;
    m.bias = 5;
    qd(m, [A(0, -hw, y), A(0, hw, y), A(len, hw, y), A(len, -hw, y)], UP, sc(grey, o.lod ? 1 : 0.4), [[0, 0], [2 * hw, 0], [2 * hw, len], [0, len]]);
    if (!o.lod) {
      m.bias = 6;
      const n = Math.round(len / 0.16);
      for (let i = 0; i < n; i++) {
        const t0 = (len * i) / n + 0.007, t1 = (len * (i + 1)) / n - 0.007, r = hash2(i, 77), cc = sc(grey, 0.8 + 0.35 * r);
        const worn = sc(cc, 1.1), edge = sc(cc, 0.85);
        for (const [u0, u1, c0, c1] of [[-hw, 0, edge, worn], [0, hw, worn, edge]] as [number, number, RGB, RGB][])
          qd(m, [A(t0, u0, y), A(t0, u1, y), A(t1, u1, y), A(t1, u0, y)], UP, [c0, c1, c1, c0], [[r * 5 + u0, r * 3], [r * 5 + u1, r * 3], [r * 5 + u1, r * 3 + 0.15], [r * 5 + u0, r * 3 + 0.15]]);
      }
    }
  });

  for (const side of [0, 1]) {
    const q = B.col(side, 515), top = b.deck(side ? 0.4 : len - 0.4) - 0.27, g = q.g, k0 = side ? 0 : 4;
    const zf = q.z0 + g * (q.d[k0] - 0.1), zb = side ? -422.0 : -430.8, hw = 1.08, foot = side ? q.L - 0.6 : q.y[4] - 0.3;
    c.box(515, foot, (zf + zb) / 2, hw * 2, top - foot, Math.abs(zb - zf));
    c.draw(515, zf, (o) => {
      const k = use(o.mid, CONC), L = side ? q.L : q.y[4] - 0.5;
      panel(o, k, CONC, [515 - hw, zf], [515 + hw, zf], foot, top, L, [0, 0, -g]);
      for (const s of [-1, 1]) panel(o, k, CONC, [515 + s * hw, zf], [515 + s * hw, zb], foot, top, L, [s, 0, 0]);
      qd(k, [[515 - hw, top, zf], [515 + hw, top, zf], [515 + hw, top, zb], [515 - hw, top, zb]], UP, CONC.col);
    });
  }
}

function plant(B: Built) {
  const { c } = B, G = garden(c, 'banks');
  for (let x = 494.7; x < 550.5; x += 0.65 + G.R() * 0.35) {
    if (Math.abs(x - 515) < 2.2 || onStair(SITE, x, 1.2)) continue;
    const q = B.col(0, x), depth = q.d[4] - q.d[2];
    if (depth < 0.5) continue;
    const zone = noise(x / 7, 0.5, 61), d = q.d[2] + depth * (0.35 + G.R() * 0.35), p = B.at(q, d, B.h(q, d)), s = 0.8 + G.R() * 0.35;
    const kind: Copy['kind'] = zone < 0.35 ? G.pick(['fern', 'hosta', 'fern'] as const) : zone < 0.55 ? G.pick(['fountain', 'reed', 'fountain'] as const) : zone < 0.7 ? G.pick(['drift_shasta', 'fountain', 'cone'] as const) : G.pick(['privet', 'viburnum', 'fern'] as const);
    G.put(kind, p, kind === 'privet' || kind === 'viburnum' ? s * 0.75 : kind === 'reed' ? s * 0.8 : s, kind === 'cone' ? { color: 0xc8a434 } : {});
    if (depth > 1.0 && G.R() < 0.8) { const e = q.d[2] + 0.3, xx = x + 0.5, r = B.col(0, xx); G.put(G.pick(['fern', 'hosta', 'fountain'] as const), B.at(r, e, B.h(r, e)), 0.7); }
  }
  for (let x = 522; x < 545; x += 3 + G.R() * 4) {
    const z = B.rim(0, x) - 0.55;
    if (z < -431.5 || !c.free(x, z, 0.3)) continue;
    G.put(G.pick(['privet', 'viburnum', 'yew'] as const), [x, c.grade(x, z), z], 0.6 + G.R() * 0.25);
  }
  for (const x of [500, 527]) { const q = B.col(1, x); G.put('ivy_wide', [x, q.L + 0.5, q.z0 + 0.02], 1, { yaw: 0, sx: 1.3, sy: (q.y[1] - q.L - 0.4) / 3.6, sz: 1 }); }
  sowBars(B, G, 0.75);
  G.done();
  c.trees((t) => {
    if (t.x < SITE.x0 || t.x > END + 2.3) return;
    const x = clamp(t.x, SITE.x0, END), zn = B.rim(0, x), zs = B.rim(1, x);
    if (t.z > zn - 0.5 && t.z < zs + 0.5) { if (t.z < -426 && zn - 0.6 > -431.6) t.move(t.x, zn - 0.6); else t.remove(); }
  });
  c.tree(536, -431.3, { species: 'redbud', height: 5 });
  c.tree(546, -431.2, { species: 'redbud', height: 6 });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  exits: false, guards: false,
  blend: 6,
  banks: [{ mode: 'lowered', profile: { edge: 'concrete', shift: -1.2, run: 0.15, bare: true } }],
  water: { channel: (d) => waterOf(SITE, PLAN, d) },
  build(c) {
    if (c.mode !== 'lowered') return;
    for (const it of c.items(4)) if (it.kind === 'lot_lamp' && Math.abs(it.x - 515) < 1.3 && it.z > -423 && it.z < -419.5) c.move(it, 512.9, -421.3, { y: c.grade(512.9, -421.3) });
    const B = layOut(SITE, PLAN, c);
    cutGround(B);
    drawBanks(B);
    const m = culvert(B, SITE.mouths[0]);
    const [l0, l1] = SITE.stairs.map((t) => stair(B, t))[0];
    boulders(B);
    const b = c.bridge('osm:way/625792318');
    if (b) truss(B, b);
    const gx = END + 0.2;
    guard(c, [[gx, m.top + 0.06, B.rim(0, END)], [gx, m.top + 0.06, B.rim(1, END)]], GREEN, 0.75);
    rimGuard(B, 1, SITE.x0, 513.98); rimGuard(B, 1, 516.02, END);
    rimGuard(B, 0, SITE.x0, l0);
    guard(c, [B.crest(0, l1, 0.18), B.crest(0, 493.85, 0.18), B.crest(0, 494.05, 0.18)].map((p, i) => (i === 2 ? [493.85, p[1], p[2]] : p)));
    guard(c, [[551.15, B.crest(0, 551.1, 0)[1], B.crest(0, 550.95, 0.18)[2]], B.crest(0, 551.15, 0.18), B.crest(0, END, 0.18)]);
    if (c.run.ends[0].closed) guard(c, endWall(B, SITE.x0, -1), GREEN, 0.95);
    plant(B);
  },
};
