import { area, clamp, dist, hash2, inRing, lerp, noise, rng, smooth, Line, segDist } from '../../util.ts';
import { capOf, catenary, type Kit, type V } from '../../infra/kit.ts';
import type { Sink } from '../../infra/types.ts';
import { Axis, Frame, UP, DOWN, apply, bake, fin, quadK, type Fin } from '../../infra/bridges/geo.ts';
import { COVER, MIX_RIPRAP, MIX_SOIL, vert as coverVert } from '../../infra/earthworks/shared.ts';
import { L as GROUND, type LayerId } from '../../surfaces.ts';
import { fillToTrack, weldNormals } from '../../terrainfix/rail/seams-bridges-fill.ts';
import { inMouth } from '../seams-creek2.ts';
import { creekWater } from '../water.ts';
import { banks, plants, rails, type Channel, type Creek, type Segment, type Species, type V3, type XZ } from '../kit/index.ts';
import { creekFinish, creekPaint, creekPanel, creekPiece, creekWeather, type CreekMatRef, type CreekWeather } from '../kit/ext-materials.ts';

type Fn = (s: number) => number;
type H = (x: number, z: number) => number;
const axisOf = (p: XZ[]) => new Axis(new Line(p));
function even(a: number, b: number, step: number) { const n = Math.max(1, Math.ceil((b - a) / step - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)); }
const face = (k: Kit, a: V, b: V, c: V, d: V, n: V) => k.faceTo(a, b, c, d, n[0], n[1], n[2]);
const ccw = (r: XZ[]) => (area(r) < 0 ? [...r].reverse() : r);
const boxR = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const xzOf = (p: V): XZ => [p[0], p[2]];
const mix3 = (a: V, b: V, t: number, y = lerp(a[1], b[1], t)): V => [lerp(a[0], b[0], t), y, lerp(a[2], b[2], t)];
const mix2 = (a: XZ, b: XZ, t: number): XZ => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const at3 = (p: XZ, y: number): V => [p[0], y, p[1]];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const thin = <T,>(rows: T[], k: number) => rows.filter((_, i) => i % k === 0 || i === rows.length - 1);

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
function soften(len: number, step: number, f: Fn, passes = 3): Fn {
  const ss = even(0, len, step);
  let v = ss.map(f);
  for (let k = 0; k < passes; k++) v = v.map((y, i) => (v[Math.max(0, i - 1)] + 2 * y + v[Math.min(v.length - 1, i + 1)]) / 4);
  return table(ss.map((s, i) => [s, v[i]]));
}
function lineDist(p: XZ[], x: number, z: number) {
  let d = Infinity;
  for (let i = 1; i < p.length; i++) d = Math.min(d, segDist(x, z, p[i - 1], p[i]));
  return d;
}

class Solid {
  pos: number[] = []; idx: number[] = [];
  quad(a: V, b: V, c: V, d: V) { const i = this.pos.length / 3; this.pos.push(...a, ...b, ...c, ...d); this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  wall(a: XZ, b: XZ, lo: number, ha: number, hb = ha) { this.quad(at3(a, lo), at3(b, lo), at3(b, hb), at3(a, ha)); }
}


interface Soup { pos: number[]; idx: number[] }
function loft(rows: V[][]): Soup {
  const pos: number[] = [], idx: number[] = [], n = rows[0].length;
  for (const r of rows) for (const p of r) pos.push(p[0], p[1], p[2]);
  const tri = (a: number, b: number, c: number) => {
    const cr = (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) - (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]);
    if (Math.abs(cr) < 1e-7) return;
    if (cr < 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j, b = a + n; tri(a, b, b + 1); tri(a, b + 1, a + 1); }
  return { pos, idx };
}
const rimOf = (rows: V[][]): XZ[] => [...rows.map((r) => xzOf(r[0])), ...rows.map((r) => xzOf(r[r.length - 1])).reverse()];
const lay = (c: Creek, rows: V[][], key: string, trees = false) => c.reshape({ ring: rimOf(rows), ...loft(rows), finish: null, edge: null, cutPaths: true, trees, key });

type Mix = [number, number, number];
const lawnTone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

function ground(o: Sink, rows: V[][], blend: boolean, rock: boolean, mix: (p: V, i: number, j: number) => Mix, skip?: (i: number, j: number) => boolean) {
  const n = rows[0].length, M = rows.map((r, i) => r.map((p, j) => mix(p, i, j)));
  const N = rows.map((r, i) => r.map((_, j): V => {
    const a = rows[Math.max(0, i - 1)][j], b = rows[Math.min(rows.length - 1, i + 1)][j], c = r[Math.max(0, j - 1)], d = r[Math.min(n - 1, j + 1)];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.abs(m[1]) < 1e-6) return UP;
    return norm(m[1] < 0 ? m.map((q) => -q) : m);
  }));
  const cells = (f: (i: number, j: number) => void) => { for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) if (!skip?.(i, j)) f(i, j); };
  if (blend && o.quality !== 'low') {
    const k = o.own(COVER), i0 = k.n, grain = rock ? 1.5 : 1;
    let u = 0;
    rows.forEach((r, i) => {
      if (i) { const m = n >> 1, q = rows[i - 1][m]; u += Math.hypot(r[m][0] - q[0], r[m][2] - q[2]); }
      let v = 0;
      r.forEach((p, j) => {
        if (j) v += Math.hypot(p[0] - r[j - 1][0], p[1] - r[j - 1][1], p[2] - r[j - 1][2]);
        const N1 = N[i][j], w = M[i][j];
        coverVert(k, p[0], p[1], p[2], N1[0], N1[1], N1[2], u * grain, 100 + v * grain, rock ? MIX_RIPRAP : MIX_SOIL, w[0], w[1], 1, w[2]);
      });
    });
    cells((i, j) => { const a = i0 + i * n + j, b = a + n; k.up(a, b, b + 1); k.up(a, b + 1, a + 1); });
    return;
  }
  const made = new Map<number, number>();
  const id = (w: number, i: number, j: number) => {
    const key = (i * n + j) * 3 + w;
    let v = made.get(key);
    if (v !== undefined) return v;
    const p = rows[i][j], N1 = N[i][j], l = M[i][j][2];
    const m = w === 0 ? o.world.g.use(GROUND.grass, 0xffffff, l * lawnTone(p[0], p[2]), 1) : w === 1 ? creekPaint(o.flat, 'soil', l) : o.flat.paint('ballast', 0xf0f0f4, 1.2 * l, 0.1);
    made.set(key, (v = m.v(p[0], p[1], p[2], N1[0], N1[1], N1[2], p[0], p[2])));
    return v;
  };
  cells((i, j) => {
    const q = [M[i][j], M[i + 1][j], M[i + 1][j + 1], M[i][j + 1]], a = q.reduce((s, m) => s + m[0], 0) / 4, b = q.reduce((s, m) => s + m[1], 0) / 4;
    const w = b > 0.5 || (rock && a > 0.5) ? 2 : a > 0.5 ? 1 : 0, m = w ? o.flat : o.world.g;
    const A = id(w, i, j), B = id(w, i + 1, j), C = id(w, i + 1, j + 1), D = id(w, i, j + 1);
    m.up(A, B, C); m.up(A, C, D);
  });
}

function pave(o: Sink, ring: XZ[], y: number | H, layer: LayerId, tint = 0xffffff, k = 1.05, bias = 3) {
  const Y = typeof y === 'number' ? () => y : y, g = o.world.g.use(GROUND[layer], tint, k, bias);
  const ids = ring.map(([x, z]) => g.v(x, Y(x, z), z, 0, 1, 0, x, z));
  for (const [a, b, c] of capOf(ring)) g.up(ids[a], ids[b], ids[c]);
}


const OLD = creekFinish('concrete', 0x8a877f, { family: 'concrete', wear: 0.7 });
const INNER = creekFinish('concrete', 0x9a978f, { family: 'concrete', wear: 0.5 });
const CAST = creekFinish('concrete', 0xa5a298, { family: 'concrete', wear: 0.55 });
const BLACK = fin('painted', 0x26282a, 1.1, 0.3);

function panel(k: Kit, mat: CreekMatRef, w: CreekWeather, a: XZ, b: XZ, lo: number, ha: number, hb: number, toward: XZ, detail = 1, step?: number, shade = 1) {
  const right = -(b[1] - a[1]) * toward[0] + (b[0] - a[0]) * toward[1] > 0;
  if (right) creekPanel(k, mat, w, a[0], a[1], b[0], b[1], lo, ha, { hi1: hb, detail, step, shade });
  else creekPanel(k, mat, w, b[0], b[1], a[0], a[1], lo, hb, { hi1: ha, detail, step, shade });
}

function retaining(o: Sink, st: [number, number, number][], lo: number, thick: number, back: number, mat: CreekMatRef, w: CreekWeather, rear = true) {
  const k = o.big, L = new Line(st.map((p) => [p[0], p[1]] as XZ)), A = new Axis(L);
  const front = st.map((p) => [p[0], p[1]] as XZ), rearP = st.map((_, i) => { const m = A.m[i]; return [front[i][0] + m[0] * thick * back, front[i][1] + m[1] * thick * back] as XZ; });
  const d = o.lod ? 0 : 1;
  for (let i = 0; i + 1 < st.length; i++) {
    const m = A.side((L.s[i] + L.s[i + 1]) / 2), out: XZ = [-m[0] * back, -m[1] * back], ha = st[i][2], hb = st[i + 1][2];
    panel(k, mat, w, front[i], front[i + 1], lo, ha, hb, out, d, 1.6);
    const i0 = k.n;
    creekPaint(k, mat, 1.08);
    face(k, at3(front[i], ha), at3(front[i + 1], hb), at3(rearP[i + 1], hb), at3(rearP[i], ha), UP);
    if (rear) { creekPaint(k, mat, 0.9); face(k, at3(rearP[i], lo), at3(rearP[i + 1], lo), at3(rearP[i + 1], hb), at3(rearP[i], ha), [-out[0], 0, -out[1]]); }
    if (!o.lod) creekWeather(k, i0, w, 'concrete');
  }
  creekPaint(k, mat, 0.95);
  for (const [i, g] of [[0, -1], [st.length - 1, 1]]) {
    const a = L.at(L.s[i]);
    face(k, at3(front[i], lo), at3(rearP[i], lo), at3(rearP[i], st[i][2]), at3(front[i], st[i][2]), [a[2] * g, 0, a[3] * g]);
  }
}

function lampPost(c: Creek, x: number, z: number, y: number) {
  c.post(x, y, z, 0.1, 4, 'lamp');
  c.light({ x, y: y + 3.9, z, color: 0xffd9a8, power: 1.5, range: 15 });
  c.draw(x, z, (o) => {
    const k = apply(o.mid, BLACK), seg = o.lod ? 3 : 6;
    k.tube([x, y - 0.3, z], [x, y + 3.9, z], 0.06, seg, 0.045);
    if (o.lod) return;
    k.tube([x, y - 0.3, z], [x, y + 0.35, z], 0.1, seg, 0.08);
    k.paint('lamp', 0xffe2b8, 1, 0);
    k.tube([x, y + 3.9, z], [x, y + 4.15, z], 0.1, 8, 0.14);
    apply(k, BLACK);
    k.lathe(x, y + 4.15, z, [[0, 0], [0.32, 0.02], [0.05, 0.1]], 10);
  });
}


const CULV = { seam: -828.8, north: -835.3, w0: 1575.4, w1: 1579.8, p0: 1580.5, p1: 1585.0, floor: -7.15, crown: -4.15, top: -2.2, level: -7.715, bed: -8.0 };
const LV0 = CULV.level, LV1 = -7.8, EDGE = 1636;
const END_X = 1631.2, END_Z = -894.0, END_HALF = 2.1, END_TOP = -6.0, END_CROWN = -6.55;
const zN = END_Z - END_HALF - 1.2, zS = END_Z + END_HALF + 0.8;

const COURSE = new Line(curve([[1577.6, CULV.north], [1578.0, -838.0], [1580.6, -841.6], [1584.6, -845.8], [1588.6, -850.5], [1591, -856], [1592.6, -861.5], [1595, -867], [1599.3, -872.8], [1604.8, -878.4], [1610.5, -883.4], [1616.5, -887.8], [1622.5, -891.3], [1627.5, -893.4], [END_X, END_Z], [EDGE, END_Z]], 2));
const AX = new Axis(COURSE);
const S_END = COURSE.project(END_X, END_Z)[0];
const levelAt: Fn = (s) => lerp(LV0, LV1, clamp(s / S_END, 0, 1));
const level: H = (x, z) => levelAt(COURSE.project(x, z)[0]);
const halfL = table([[0, 2.2], [4, 2.3], [10, 2.7], [20, 3.0], [32, 3.0], [48, 2.8], [70, 2.7], [S_END - 4, 2.4], [S_END, END_HALF], [AX.len, END_HALF]]);
const halfR = table([[0, 2.2], [8, 2.3], [20, 2.9], [32, 2.7], [44, 2.2], [58, 2.0], [70, 2.1], [S_END - 4, 2.2], [S_END, END_HALF], [AX.len, END_HALF]]);
const wob = (s: number, k: number) => ((noise(s / 7, k, 5) - 0.5) * 0.8 + (noise(s / 2.6, k, 9) - 0.5) * 0.35) * smooth(4, 12, s) * smooth(S_END - 1, S_END - 9, s);
const across = (s: number, o: number): XZ => {
  const p = AX.xz(s, o), c = AX.xz(s), a = 1 - smooth(0, 6, s), b = smooth(S_END - 8, S_END - 1, s);
  const q = mix2(p, [c[0] + o, c[1]], a);
  return mix2(q, [c[0], c[1] + o], b);
};
const SS = [...even(0, S_END, 2), S_END + 2.6];
const shoreL: XZ[] = SS.map((s) => across(s, -halfL(s) - wob(s, 1)));
const shoreR: XZ[] = SS.map((s) => across(s, halfR(s) + wob(s, 2)));
const WATER = ccw([[CULV.w1, CULV.seam], ...shoreR, ...[...shoreL].reverse(), [CULV.w0, CULV.seam]]);

const WALK = axisOf(curve([[1582.75, CULV.north], [1583.2, -837.6], [1585.6, -840.4], [1589.8, -842.8], [1593.6, -843.6], [1597.2, -844.8], [1599.9, -847.6], [1600.9, -851.2], [1600.3, -857.5], [1601, -862.7], [1604.6, -868.8], [1612.3, -877.0], [1617.1, -881.0], [1622.8, -884.5], [1627.6, -886.9], [END_X, -888.0], [EDGE, -888.6]], 1.5));
const W_END = WALK.line.project(END_X, -888.0)[0];
const HW = 1.35;
const hw: Fn = (s) => lerp((CULV.p1 - CULV.p0) / 2, HW, smooth(0.3, 6, s));
const walkAt = (s: number, o: number): XZ => {
  const p = WALK.xz(s, o), c = WALK.xz(s), a = 1 - smooth(0, 3, s), b = smooth(W_END - 8, W_END - 1, s);
  return mix2(mix2(p, [c[0] + o, c[1]], a), [Math.min(EDGE, c[0]), c[1] + o], b);
};

const PIPE_S = COURSE.project(1590.2, -853.6)[0], PIPE_C = AX.xz(PIPE_S), PIPE_D = AX.side(PIPE_S);
const PIPE_F = new Frame(PIPE_C[0], PIPE_C[1], PIPE_D[0], PIPE_D[1]);
const PIPE_Y = -6.85, PIPE_R = 0.27, PIPE_W = 0.62;
const AB_W = -halfL(PIPE_S) - 0.1, AB_E = halfR(PIPE_S) + 0.5;
const pipeUW = (x: number, z: number): [number, number] => { const dx = x - PIPE_C[0], dz = z - PIPE_C[1]; return [dx * PIPE_F.ax + dz * PIPE_F.az, -dx * PIPE_F.az + dz * PIPE_F.ax]; };

const DECK_Y = -3.95;
const DECK_S = COURSE.project(1604.8, -878.4)[0];
const DECK: XZ[] = [[1589.0, -879.4], across(DECK_S - 4.5, -4.9), across(DECK_S, -4.9), across(DECK_S + 4.5, -4.9), [1605.4, -891.6], [1588.7, -891.6]];

const HOOKS: [number, number, number][] = [];
for (const s0 of [9, 44]) for (let i = 0; i < 6; i++) {
  const t = i / 5, [x, z] = AX.xz(s0 - 2.4 * t * t + 0.12 * Math.sin(i * 2.3), -halfL(s0) + 0.2 + 2.6 * Math.sin(t * 1.4));
  HOOKS.push([x, z, 1.05 - 0.2 * t + 0.15 * hash2(i, s0, 3)]);
}
for (const s of [15.5, 17, 28.5, 33, 34.2, 38.5, 51, 55.5, 56.8, 60.5, 64, 65.1, 68.5, 72, 73.3, 76.5]) {
  const [x, z] = AX.xz(s, -halfL(s) + 0.2 + 0.3 * hash2(Math.round(s * 3), 2, 1));
  HOOKS.push([x, z, (s > 53 ? 1.0 : 0.85) + 0.35 * hash2(Math.round(s * 3), 1, 1)]);
}
const hookSeat = (x: number, z: number, size: number) => level(x, z) - size * 0.16;

function channel(_d: Channel, i: number): Partial<Channel> | null {
  if (i > 0) return null;
  const course = [{ at: [1577.6, CULV.seam] as XZ, level: LV0, depth: 0.35, speed: 0.35, rough: 0.25 },
    ...[...even(0, S_END, 8), S_END + 2.6].map((s) => ({ at: AX.xz(s), level: +levelAt(s).toFixed(3), depth: 0.35, speed: 0.4, rough: 0.3 }))];
  return {
    kind: 'creek', edge: 'natural', extend: 0.25, outline: [WATER], course,
    replaces: [[1564, CULV.seam], [1564, -846], [1584, -872], [1604, -894], [1618, -901], [EDGE, -901], [EDGE, -884], [1614, -874], [1603, -862], [1601, -848], [1592, -836], [1588, CULV.seam]],
    edges: [
      { edge: 'concrete', line: [[CULV.w0, CULV.seam], [CULV.w0, CULV.north]] },
      { edge: 'concrete', line: [[CULV.w1, CULV.seam], [CULV.w1, CULV.north]] },
      { edge: 'stone', line: shoreL },
    ],
    rocks: HOOKS.map(([x, z, r]) => ({ at: [x, z] as XZ, r: r * 0.42, top: hookSeat(x, z, r) + r * 0.47 })),
    covers: [
      { outline: boxR(CULV.w0, CULV.north, CULV.p1, CULV.seam), under: CULV.crown, top: CULV.top },
      { outline: boxR(END_X, END_Z - 2.5, END_X + 3, END_Z + 2.5), under: END_CROWN, top: END_TOP },
    ],
    steps: [],
  };
}


function trackOf(c: Creek) {
  const hits = c.M.g.near(1580, -829, 8, (e) => e.cls === 'rail');
  const h = hits.find((q) => q.e.bridge) ?? hits[0];
  const deck = h ? c.M.L.deck(c.M.L.streets[h.e.i], h.s) : -2.31;
  const cache = new Map<number, [number, number]>();
  const on = (x: number): [number, number] => {
    const key = Math.round(x * 2);
    let v = cache.get(key);
    if (!v) {
      const guess = -828.4 + (x - 1587.3) * 0.075, q = c.M.g.near(x, guess, 6, (e) => e.cls === 'rail')[0];
      v = q ? [q.z + ((x - q.x) * q.dz) / (q.dx || 1), c.M.L.deck(c.M.L.streets[q.e.i], q.s)] : [guess, deck];
      cache.set(key, v);
    }
    return v;
  };
  return { deck, z: (x: number) => on(x)[0], y: (x: number) => on(x)[1], off: (x: number, z: number) => on(x)[0] - z };
}
type Track = ReturnType<typeof trackOf>;


const HEAD_W = CULV.w0 - 0.8, HEAD_E = CULV.p1 + 0.7, TIP_W = 1568.5, TIP_E = 1590;

function build(c: Creek) {
  for (const r of c.runs) for (const e of [0, 1] as const) r.ownEnd(e, { collide: false });
  const G: H = (x, z) => c.grade(x, z), solid = new Solid(), T = trackOf(c);
  const style = banks.styleFor(c, { pale: { layer: 'rockface', tint: 0xf6f2ee, k: 1.3, wear: 0.15 } });
  style.stone = 'pale';
  const blend = style.ground === 'blend';
  const alone = !sunkAt(1570.9, -819.7), meet = G(1582.75, CULV.seam);
  const crown = alone ? Math.min(T.deck - 0.85, Math.max(CULV.crown, meet + 2.6)) : CULV.crown;
  const start = alone ? Math.max(CULV.floor, Math.min(meet, crown - 3.1)) : CULV.floor;
  const cellY: Fn = (z) => (alone ? lerp(meet, start, clamp((CULV.seam - z) / (CULV.seam - CULV.north), 0, 1)) : CULV.floor);
  const top = T.deck + 0.12, crest: Fn = (x) => T.y(x) - 0.06;
  const wallTop: Fn = (x) => (x < HEAD_W ? lerp(top - 0.4, G(TIP_W, CULV.north) - 0.2, clamp((HEAD_W - 0.4 - x) / (HEAD_W - 0.4 - TIP_W), 0, 1)) : top);

  const endC = WALK.xz(WALK.len), endY = G(endC[0], endC[1]);
  const raw = soften(WALK.len, 2, (s) => { const [x, z] = WALK.xz(s); return Math.min(G(x, z), level(x, z) + 0.7); }, 3);
  const wy: Fn = (s) => lerp(lerp(start, raw(s), alone ? smooth(0, 12, s) : smooth(0, 8, s)), endY, smooth(WALK.len - 20, WALK.len - 1, s));
  const ease: Fn = (s) => smooth(WALK.len - 7, WALK.len, s);
  const walkY = (s: number, p: XZ) => lerp(wy(s), G(p[0], p[1]), ease(s));

  const ripS = [0, 1, 2, 3.2, ...even(4.5, S_END, 2)];
  const rimAt = (s: number): XZ => {
    const a = across(s, -halfL(s)), m = AX.side(s);
    let w = 5.0 + 1.0 * noise(s / 9, 3, 8);
    const limX = a[1] > -855.5 ? 1574.6 : a[1] > -876 ? 1583.6 : 0;
    if (m[0] > 0.2 && limX) w = Math.min(w, (a[0] - limX) / m[0]);
    if (m[1] > 0.2) w = Math.min(w, (a[1] + 900.3) / m[1]);
    return across(s, -halfL(s) - Math.max(3.4, w));
  };
  const rimW = soften(S_END, 2, (s) => dist(across(s, -halfL(s)), rimAt(s)), 3);
  const FAN = 14, fanEnd = across(FAN, -halfL(FAN) - rimW(FAN));
  const wLine = new Line(curve([[TIP_W, CULV.north], [1570.5, -838.6], [1574.2, -841.2], fanEnd], 1));
  const ripRim = (s: number): XZ => (s < FAN ? wLine.pt((wLine.len * s) / FAN) : across(s, -halfL(s) - rimW(s)));
  const rimY = soften(S_END, 2, (s) => { const [x, z] = ripRim(s); return Math.max(G(x, z), levelAt(s) + 1.0); }, 2);
  const deckFront = DECK.slice(1, 4);
  const FR = [0.14, 0.3, 0.47, 0.64, 0.82, 1];
  const ripRows = ripS.map((s): V[] => {
    const a = across(s, -halfL(s) - wob(s, 1)), b = ripRim(s), L = levelAt(s), w = dist(a, b);
    const hi = lerp(G(b[0], b[1]), rimY(s), smooth(0, 5, s) * smooth(S_END, S_END - 8, s)), near = 1 - smooth(0, 7, s);
    const row = [at3(mix2(a, b, -0.7 / w), L - 0.4), at3(a, L - 0.04)];
    for (const f of FR) {
      const q = mix2(a, b, f);
      let y = lerp(L - 0.04, hi, 0.75 * f + 0.25 * smooth(0, 1, f));
      if (f < 1) {
        if (near > 0) y = Math.max(y, lerp(y, Math.min(wallTop(q[0]) - 0.45, L + f * w * 1.0), near * (1 - smooth(0.8, 1, f))));
        if (q[0] > END_X - 3.5) y = Math.max(y, lerp(y, Math.max(y, END_TOP - 0.15), smooth(END_X - 3.5, END_X - 0.3, q[0]) * smooth(zN + 1.2, zN - 0.6, q[1])));
        const dk = inRing(DECK, q[0], q[1]) ? 0 : lineDist(deckFront, q[0], q[1]);
        if (dk < 1.5) y = Math.min(y, lerp(DECK_Y - 1.4, y, smooth(0, 1.5, dk)));
        y += (noise(q[0] / 3, q[1] / 3, 4) - 0.5) * 0.2;
      }
      row.push(at3(q, y));
    }
    return row;
  });
  const ripAt = lay(c, ripRows, 'gravel');

  const wS = [0, 1, 2, 3, 4, ...even(5, W_END, 2)];
  let pair = wS.map((s) => COURSE.project(...WALK.xz(s))[0]);
  for (let k = 0; k < 10; k++) {
    pair = pair.map((v, i) => (i === 0 ? 0 : i === pair.length - 1 ? S_END : (pair[i - 1] + 2 * v + pair[i + 1]) / 4));
    for (let i = 1; i < pair.length - 1; i++) pair[i] = Math.max(pair[i], pair[i - 1] + 0.4);
    for (let i = pair.length - 2; i > 0; i--) pair[i] = Math.min(pair[i], pair[i + 1] - 0.4);
  }
  const HOUSE: XZ[] = [[1607.2, -836.6], [1609.9, -858.5], [1620.3, -869.9], [1637.1, -867.9]];
  const slopeW = soften(WALK.len, 2, (s) => {
    let w = 7.5;
    while (w > 2.5 && lineDist(HOUSE, ...WALK.xz(s, HW + w)) < 1.2) w -= 0.25;
    return w;
  }, 4);
  const EFAN = 24, eEnd = WALK.xz(EFAN, HW + slopeW(EFAN));
  const eLine = new Line(curve([[1589.5, CULV.north], [1596, -833.6], [1602, -833.8], [1605.5, -838], [eEnd[0] + 0.5, eEnd[1] + 5], eEnd], 1));
  const berm: H = (x, z) => crest(x) - 0.15 - Math.max(0, T.off(x, z) - 5) * 0.4;
  const HOLD = 12, hold = (q: number) => 1 - smooth(HOLD - 7, HOLD, q);
  const mound = (x: number, z: number, y: number) => {
    const [u, w] = pipeUW(x, z);
    if (u < AB_E - 0.5) return y;
    const d = Math.hypot(Math.max(0, AB_E + 1.4 - u), Math.max(0, Math.abs(w) - 0.9));
    return Math.max(y, lerp(PIPE_Y + 0.45, y - 0.01, smooth(0, 3.4, d)));
  };
  const rows = wS.map((s, i): V[] => {
    const q = pair[i], r = across(q, halfR(q) + wob(q, 2)), l = across(q, -halfL(q) - wob(q, 1)), L = levelAt(q), y = wy(s);
    const A = at3(l, L - 0.05), B = at3(r, L - 0.04), C = at3(walkAt(s, -hw(s)), y), D = at3(walkAt(s, hw(s)), y);
    const bp = s < EFAN ? eLine.pt((eLine.len * s) / EFAN) : walkAt(s, HW + slopeW(s));
    const lift = 1 - smooth(EFAN - 12, EFAN, s);
    const E = at3(bp, lerp(G(bp[0], bp[1]), Math.max(G(bp[0], bp[1]), berm(bp[0], bp[1])), lift));
    const gap = dist(r, xzOf(C)), h = hold(q);
    const f0 = Math.min(0.2, 0.1 / gap), f1 = f0 + Math.min(0.1, 0.2 / gap);
    const lump = (noise(r[0] / 2.5, r[1] / 2.5, 6) - 0.5) * 0.3;
    const nat = (f: number) => clamp(0.55 * f + 0.45 * smooth(0, 1, f) + lump * Math.sin(f * 3.14), 0, 1);
    const held = (f: number, k: number) => {
      const p = mix3(B, C, f, lerp(B[1], y, lerp(nat(f), k, h)));
      p[1] = Math.max(p[1], lerp(mound(p[0], p[2], p[1]), p[1], smooth(0.55, 1, f)));
      return p;
    };
    const steep = 1 - smooth(8, 26, s);
    const rise = (f: number) => lerp(0.5 * f + 0.5 * smooth(0, 1, f), Math.min(1, 1.08 * (1 - (1 - f) ** 2.2)), steep);
    const back = [0.08, 0.25, 0.48, 0.74].map((f) => mix3(D, E, f, lerp(y, E[1], rise(f) * (f < 0.1 ? 0.6 : 1))));
    return [A, mix3(A, B, 0.25, L - 0.4), mix3(A, B, 0.75, L - 0.4), B, held(f0, 0), held(f1, 0.85), held(lerp(f1, 1, 0.35), 0.92), held(lerp(f1, 1, 0.7), 0.97), C, D, ...back, E];
  });
  const landAt = lay(c, rows, 'grass', true);
  const ring = rimOf(rows), ripRing = rimOf(ripRows);

  const fillA = [...even(CULV.w0 - 0.3, TIP_W, 1.5), TIP_W - 2.5].map((x): V[] => {
    const z0 = CULV.north + 0.3, z1 = T.z(x) - 2.5, edge = x < TIP_W;
    const fr = edge ? G(x, z0) : Math.max(G(x, z0), Math.min(crest(x), wallTop(x) - 0.2)), rear = crest(x) - (edge ? 0.25 : 0.12);
    return [[x, fr, z0], [x, Math.max(lerp(fr, rear, 0.6), Math.min(crest(x), fr + 1.2)), lerp(z0, z1, 0.5)], [x, rear, z1]];
  });
  const edgeE = [...rows[0].slice(9)];
  for (let i = 1; i < rows.length && wS[i] < 12 && (wS[i] < 5 || rows[i][14][2] > -834.2); i++) edgeE.push(rows[i][14]);
  const fillB = fillToTrack(edgeE, 5, (x) => T.z(x) - 2.5, (x) => crest(x) - 0.1, G);
  const fillAAt = lay(c, fillA, 'gravel'), fillBAt = lay(c, fillB, 'grass');

  const front: V[] = [...ripRows[ripRows.length - 1].slice(1).reverse(), ...rows[rows.length - 1].slice(1)];
  const J0 = 14;
  const lidY = (p: V) => Math.max(p[1], lerp(END_TOP - 0.1, p[1], smooth(0, 2.4, Math.max(0, zN - p[2], p[2] - zS))));
  const lidS = [W_END, ...[0.25, 0.3, 1.8, 3.3].map((d) => WALK.line.project(END_X + d, WALK.xz(W_END + d)[1])[0]), WALK.len];
  const lid = [front, ...lidS.slice(1).map((s, i) => {
    const d = WALK.xz(s)[0] - END_X, a = walkAt(s, -HW), b = walkAt(s, HW), ya = walkY(s, a), yb = walkY(s, b), e = smooth(0.8, EDGE - END_X, d);
    return front.map((p, j): V => {
      if (j === J0) return at3(a, ya);
      if (j === J0 + 1) return at3(b, yb);
      const x = END_X + d, z = p[2];
      if (i === 0) return [x, p[1], z];
      let y = lerp(lidY(p), G(EDGE, z), e);
      if (j > J0 + 1 && j < front.length - 1) y = Math.max(y, lerp(yb, y, 0.5));
      if (j < J0 && z > zS) y = lerp(y, ya, smooth(zS, a[1], z) * (1 - e));
      return [x, y, z];
    });
  })];
  const lidAt = lay(c, [...lid, lid[5].map((p): V => [p[0] + 1.0, G(p[0] + 1.0, p[2]), p[2]])], 'grass');
  const lap = [lid[5], ...[[1.0, 0.02], [1.5, 0.08], [2.6, 0.02]].map(([d, u]) => lid[5].map((p): V => [p[0] + d, G(p[0] + d, p[2]) + u, p[2]]))];
  const lapN = [0, 1].map((k) => lid.map((r): V => [r[0][0], r[0][1] + k * 0.03, r[0][2] - k * 1.0]));
  const gr: H = (x, z) => { for (const f of [landAt, ripAt, lidAt, fillAAt, fillBAt]) { const y = f(x, z); if (!Number.isNaN(y)) return y; } return c.ground(x, z); };

  const soilMix = (p: V): Mix => {
    const [x, y, z] = p, h = y - level(x, z), n = noise(x / 3.5, z / 3.5, 12), m = noise(x / 1.4, z / 1.4, 13);
    if (h < -0.1) return [1, 0.55 + 0.4 * n, 0.55];
    const soil = Math.max(1 - smooth(0.05, 0.36, h + (n - 0.5) * 0.3 + (m - 0.5) * 0.15), 0.4 * smooth(0.55, 0.85, n) * (1 - smooth(0.5, 0.9, h)));
    const grav = (1 - smooth(0.02, 0.28, h)) * smooth(0.4, 0.65, noise(x / 5, z / 5, 14));
    return [soil, grav, lerp(0.6, 1, smooth(0, 0.4, h)) * (0.93 + 0.12 * m)];
  };
  const rockMix = (p: V, f: number): Mix => {
    const [x, y, z] = p, h = y - level(x, z), n = noise(x / 2.5, z / 2.5, 21);
    const k = f > 0.99 ? 0 : f > 0.8 ? 0.5 + 0.5 * n : 1;
    return [Math.min(1, k * 1.3), Math.min(1, k), lerp(0.55, 1.05, smooth(-0.05, 0.45, h)) * (0.92 + 0.15 * n)];
  };
  const heldRows = pair.findIndex((q) => q > HOLD);
  c.draw(1600, -865, (o) => {
    const k0 = blend ? o.own(COVER).n : 0;
    if (o.lod) {
      ground(o, thin(rows, 4).map((r) => [r[0], r[2], r[3], r[5], r[8], r[9], r[11], r[14]]), blend, false, soilMix);
      ground(o, thin(ripRows, 4).map((r) => [r[1], r[4], r[7]]), blend, true, (p, _i, j) => rockMix(p, j / 2));
    } else {
      ground(o, rows, blend, false, soilMix, (i, j) => j === 8 || (j === 4 && i < heldRows));
      ground(o, ripRows, blend, true, (p, _i, j) => rockMix(p, j < 2 ? 0 : FR[j - 2]));
    }
    ground(o, fillA, blend, true, (_p, _i, j) => [1, j ? 0.2 : 0.8, 0.95]);
    ground(o, fillB, blend, false, (_p, _i, j) => [0, j === 4 ? 0.7 : j === 3 ? 0.3 : 0, 1]);
    if (blend) weldNormals(o.own(COVER), k0, o.own(COVER).n, fillB.map((r) => r[0]));
    ground(o, lap, blend, false, () => [0, 0, 1]);
    ground(o, lapN, blend, false, () => [0, 0, 1]);
    ground(o, o.lod ? [lid[0], lid[2], lid[5]] : lid, blend, false, (_p, i, j) => (j < 6 && i <= 2 && !o.lod ? [0.5, 0.3, 0.95] : [0, 0, 1]), (i, j) => j === J0 || (i < (o.lod ? 1 : 2) && inMouth(front[j][2], front[j + 1][2], END_Z - END_HALF, END_Z + END_HALF, zN, zS)));
  });

  culvert(c, solid, T, alone, cellY, crown, top);
  const wetW: CreekWeather = { water: LV0, age: 0.8, damp: 0.7, flood: 1.1, moss: 0.3 };
  const zf = CULV.north;
  const stW: [number, number, number][] = [[HEAD_W + 0.05, zf, top - 0.4], ...even(HEAD_W - 0.4, TIP_W, 2).map((x): [number, number, number] => [x, zf, wallTop(x)])];
  const stE: [number, number, number][] = [[HEAD_E - 0.05, zf - 0.05, top - 0.4], [1588.3, zf - 0.05, top - 1.0], [TIP_E, zf - 0.05, Math.min(top - 1.2, gr(TIP_E - 0.1, zf - 0.05) - 0.2)]];
  for (const st of [stW, stE]) for (let i = 0; i + 1 < st.length; i++) solid.wall([st[i][0], st[i][1]], [st[i + 1][0], st[i + 1][1]], LV0 - 0.5, st[i][2], st[i + 1][2]);
  const kerb: [number, number, number][] = [];
  for (let i = 0; i <= heldRows; i++) { const p = rows[i][4]; kerb.push([p[0] - 0.05, p[2], rows[i][5][1] + 0.12 * hold(pair[i]) - 0.05]); }
  kerb[0] = [CULV.w1, zf, kerb[0][2]];
  for (let i = 0; i + 1 < kerb.length; i++) solid.wall([kerb[i][0], kerb[i][1]], [kerb[i + 1][0], kerb[i + 1][1]], LV0 - 0.5, kerb[i][2], kerb[i + 1][2]);
  c.draw(1580, -837, (o) => {
    retaining(o, stW, LV0 - 0.6, 0.45, -1, OLD, wetW, false);
    retaining(o, stE, start - 0.6, 0.45, 1, OLD, { ground: start, age: 0.8, moss: 0.3 }, true);
    retaining(o, kerb, LV0 - 0.6, 0.4, 1, OLD, wetW, false);
  });

  riprap(c, ripRows, style);

  const fence: V3[] = even(HEAD_E, 1604, 2.5).map((x) => { const z = T.z(x) - 3.4; return [x, Math.max(gr(x, z), crest(x) - 0.35), z]; });
  rails.placeRail(c, fence, { preset: 'chainlink', height: 1.6, lean: true });
  const allS = [...wS, ...lidS.slice(1)];
  const edgeAt = (s: number, k: number): V => { const p = walkAt(s, k * hw(s)); return at3(p, walkY(s, p)); };
  c.draw(1600, -860, (o) => {
    const ss = o.lod ? thin(allS, 5) : allS;
    const strip: [V, V, number][] = [alone ? CULV.seam : CULV.seam + 0.15, (CULV.seam + CULV.north) / 2].map((z) => [[CULV.p0 - 0.05, cellY(z), z], [CULV.p1 + 0.05, cellY(z), z], CULV.north - z]);
    for (const s of ss) strip.push([edgeAt(s, -1), edgeAt(s, 1), s]);
    const g = o.world.g;
    let prev = -1;
    strip.forEach(([a, b, s], i) => {
      const n0 = strip[Math.max(0, i - 1)][0], n1 = strip[Math.min(strip.length - 1, i + 1)][0];
      const run = Math.hypot(n1[0] - n0[0], n1[2] - n0[2]) || 1, sl = (n1[1] - n0[1]) / run;
      const N = norm([(-(n1[0] - n0[0]) / run) * sl, 1, (-(n1[2] - n0[2]) / run) * sl]);
      const lift = 0.03 * (1 - ease(s)) + 0.012, w = Math.hypot(b[0] - a[0], b[2] - a[2]);
      g.use(GROUND.concrete, 0xf2eee6, (s < 0 ? 0.9 : 1.0) * (0.97 + 0.06 * noise(s / 6, 1, 3)), 3);
      const id = g.v(a[0], a[1] + lift, a[2], N[0], N[1], N[2], -w / 2, s);
      g.v(b[0], b[1] + lift, b[2], N[0], N[1], N[2], w / 2, s);
      if (prev >= 0) { g.up(prev, prev + 1, id + 1); g.up(prev, id + 1, id); }
      prev = id;
    });
    if (o.lod) return;
    creekPaint(o.flat, 'concrete', 0.8);
    for (let i = 2; i + 1 < strip.length; i++) for (const k of [0, 1]) {
      const a = strip[i][k] as V, b = strip[i + 1][k] as V, q = strip[i][1 - k] as V;
      face(o.flat, [a[0], a[1] - 0.35, a[2]], [b[0], b[1] - 0.35, b[2]], [b[0], b[1] + 0.04, b[2]], [a[0], a[1] + 0.04, a[2]], [a[0] - q[0], 0, a[2] - q[2]]);
    }
    if (o.near) for (let s = 4; s < WALK.len - 2; s += 4.5) {
      const k = o.fine(...WALK.xz(s));
      k.paint('matte', 0x77746e, 1, 0);
      const P = (t: number, e: number): V => { const p = edgeAt(t, e); return [p[0], p[1] + 0.03 * (1 - ease(t)) + 0.02, p[2]]; };
      face(k, P(s, -0.99), P(s + 0.025, -0.99), P(s + 0.025, 0.99), P(s, 0.99), UP);
    }
  });

  rails.placeRail(c, even(0.4, 14, 2.7).map((s) => { const p = walkAt(s, -hw(s) + 0.22); return [p[0], wy(s) + 0.03, p[1]]; }), { preset: 'handrail', bay: 2.7, lean: true });

  sewer(c, gr);
  deck(c, gr);
  endWall(c, solid, gr);
  c.mesh(solid.pos, solid.idx, false);

  const lamps = [15, 34, 51, 69].map((s) => WALK.xz(s, HW + 0.7));
  for (const [x, z] of lamps) lampPost(c, x, z, gr(x, z));
  const bs = 60, bench = WALK.xz(bs, HW + 0.8);
  seat(c, bs, wy(bs));

  const onPipe = (x: number, z: number, m: number) => { const [u, w] = pipeUW(x, z); return u > AB_W - 2.6 - m && u < AB_E + 2.4 + m && Math.abs(w) < 1.3 + m; };
  const deckRing = [...DECK, DECK[0]];
  c.trees((t) => {
    const { x, z } = t;
    if (inRing(DECK, x, z) || lineDist(deckRing, x, z) < 1.2) { t.move(1608.5, -896.5, gr(1608.5, -896.5) - 0.2); return; }
    if (inRing(WATER, x, z)) {
      const s = COURSE.project(x, z)[0], p = across(s, -halfL(s) - rimW(s) * 0.8);
      if (onPipe(p[0], p[1], 2) || inRing(DECK, p[0], p[1])) t.remove(); else t.move(p[0], p[1], gr(p[0], p[1]) - 0.2);
      return;
    }
    if (WALK.line.project(x, z)[1] < HW + 1.2 || onPipe(x, z, 1.5) || (x > END_X - 2 && z < -889 && z > -900) || (x < 1594 && z > -839)) t.remove();
    else if (inRing(ripRing, x, z)) t.move(x, z, gr(x, z) - 0.2);
  }, 20);
  const trees: XZ[] = [];
  const tree = (p: XZ, species: Species, height: number) => { trees.push(p); c.tree(p[0], p[1], { species, height, y: gr(p[0], p[1]) - 0.15 }); };
  for (const [s, sp] of [[27, 'redbud'], [39, 'locust'], [54, 'redbud'], [73, 'locust']] as [number, Species][]) tree(WALK.xz(s, HW + Math.min(4.0, slopeW(s) - 1.2)), sp, sp === 'redbud' ? 6.5 : 9);
  tree(across(31, -halfL(31) - rimW(31) * 0.85), 'elm', 15);
  tree(across(68, -halfL(68) - rimW(68) * 0.85), 'oak', 14);

  const clear = (x: number, z: number, m: number) => {
    const [s, d] = WALK.line.project(x, z);
    return d > hw(s) + m && inRing(ring, x, z) && !inRing(WATER, x, z) && !onPipe(x, z, m * 0.5) && x < END_X - 0.6 && z < zf - 0.3
      && lamps.every((p) => dist(p, [x, z]) > 0.6) && dist(bench, [x, z]) > 1.7;
  };
  const edges = (s: number, j0: number, j1: number): [XZ, XZ] => {
    let i = 0;
    while (i < wS.length - 2 && wS[i + 1] < s) i++;
    const t = clamp((s - wS[i]) / (wS[i + 1] - wS[i]), 0, 1);
    return [mix2(xzOf(rows[i][j0]), xzOf(rows[i + 1][j0]), t), mix2(xzOf(rows[i][j1]), xzOf(rows[i + 1][j1]), t)];
  };
  const R = c.rng('green'), list: plants.PlantAt[] = [], dens = clamp(c.scale, 0.5, 1);
  const add = (stock: plants.PlantStock, x: number, z: number, k: number) => {
    const S = plants.STOCK[stock], y = Math.min(gr(x, z), gr(x + 0.25, z), gr(x - 0.25, z), gr(x, z + 0.25), gr(x, z - 0.25));
    list.push({ stock, x, z, y: Math.max(y, gr(x, z) - 0.25) - 0.05, yaw: R() * 6.28, w: S.w * k, h: S.h * k * (0.85 + R() * 0.3), seed: R() });
  };
  const reach = (s: number, full: number) => Math.min(full - 0.35, (1.2 + 3.4 * smooth(0.25, 0.75, noise(s / 7, 2, 31))) * (full < 3 ? 1.6 : 1.3));
  const BLOOMS: plants.PlantStock[] = ['coneflower', 'daisy', 'daisy', 'susan'];
  for (let s = 0.8; s < W_END - 0.8; s += 0.5 / dens) {
    const t = s + R() * 0.4, [a, b] = edges(t, 3, 8), full = dist(a, b), D = reach(t, full);
    const n = Math.max(1, Math.round(D / 1.3));
    for (let i = 0; i < n; i++) {
      const d = 0.3 + ((i + R()) / n) * Math.max(0.1, D - 0.3), [x, z] = mix2(a, b, d / full), q = R(), k = 0.75 + R() * 0.5;
      const clump = noise(x / 3, z / 3, 33);
      if (clump < 0.25 || !clear(x, z, 0.4) || onPipe(x, z, 1.2)) continue;
      const bloom = noise(x / 5, z / 5, 34);
      if (bloom > 0.7 && d > 0.8 && q < 0.5) add(BLOOMS[Math.floor(noise(x / 9, z / 9, 35) * 12) % 4], x, z, k * 1.1);
      else if (q < 0.22 && clump > 0.5) add('reed', x, z, k * 0.7);
      else if (q < 0.32) add('fern', x, z, k * 0.9);
      else add(d < 1 ? 'sedge' : 'grass', x, z, k * (full < 2.6 ? 0.85 : 1));
    }
  }
  for (let i = 0; i < 22; i++) {
    const side = i % 2 ? 1 : -1, [x, z] = PIPE_F.xz(AB_E + 1.4 + R() * 2.6, side * (1.7 + R() * 1.6));
    if (clear(x, z, 0.4)) add(i % 7 === 0 ? 'coneflower' : 'sedge', x, z, 0.8 + R() * 0.3);
  }
  for (const [u, w] of [[3.4, 0.6], [3.3, -0.9]]) { const [x, z] = PIPE_F.xz(AB_E + u, w); if (clear(x, z, 0.6)) add('privet', x, z, 0.7); }
  for (let s = 22; s < W_END - 4; s += 6.5) {
    const [x, z] = WALK.xz(s + R() * 3, HW + Math.min(3.2 + R() * 2, slopeW(s) - 1));
    if (clear(x, z, 1) && trees.every((p) => dist(p, [x, z]) > 1.5)) add('viburnum', x, z, 0.9 + R() * 0.4);
  }
  for (const [x, z, k] of [[1584.6, -862, 1.1], [1585.2, -870, 1.2], [1590.5, -877.6, 1.1], [1593.5, -877.8, 0.9], [1606.8, -893.2, 1.1], [1612, -897.5, 1.0]] as number[][]) if (!inRing(ripRing, x, z)) add('viburnum', x, z, k);
  for (let i = 0; i < 18; i++) add(i % 8 ? 'grass' : 'privet', lerp(END_X + 1.2, EDGE - 0.6, R()), lerp(-899.8, -890.8, R()), 0.7 + R() * 0.4);
  plants.sowInto(c, list);

  plants.keepClear(c, (x, z, r) => !clear(x, z, Math.max(0.4, r)));
  const band = (s0: number, s1: number, depth: (s: number, f: number) => number, inset: number): plants.Strip => ({
    s0, s1,
    depth: (s) => { const [a, b] = edges(s, 9, 14), f = dist(a, b) - inset - 0.3; return Math.max(0.05, Math.min(f, depth(s, f))); },
    at: (s, d) => { const [a, b] = edges(s, 9, 14); return mix2(a, b, (d + inset) / (dist(a, b) || 1)); },
  });
  const seatOn = { y: gr, anywhere: true, ledge: true };
  plants.field(c, band(2, 20, (_s, f) => f, 0.6), { ...seatOn, scheme: 'sedges', height: 0.7, max: 50, undergrowth: 1.0, seed: 'wall' });
  plants.strip(c, band(20, W_END - 1, (s, f) => f * (0.4 + 0.6 * noise(s / 8, 5, 3)), 0.9), { ...seatOn, scheme: 'terrace', mix: [['coneflower', 3], ['daisy', 2], ['grass', 3], ['susan', 1.5]], shrubs: 0.05, gaps: 0.3, max: 100, undergrowth: 0.5, seed: 'back' });

  if (blend) {
    const shore: banks.BankFace = {
      s0: 0.5, s1: W_END - 0.5, water: (s) => level(...edges(s, 3, 8)[0]), y: gr,
      span: (s) => { const [a, b] = edges(s, 3, 8); return [0.1, Math.max(0.4, reach(s, dist(a, b)) + 0.3)]; },
      at: (s, d) => { const [a, b] = edges(s, 3, 8); return mix2(a, b, d / (dist(a, b) || 1)); },
    };
    const rim: banks.BankFace = { s0: 8, s1: S_END - 2, span: () => [0, 1.6], at: (s, d) => across(s, -halfL(s) - rimW(s) + 1.2 - d), y: gr, water: levelAt };
    c.draw(1600, -870, (o) => {
      banks.drawGrowth(o, shore, { style, density: 3, height: 0.6, flowers: 0.12, clump: 0.35, above: 0.02, seed: 5, clear: (x, z) => clear(x, z, 0.25) });
      banks.drawGrowth(o, rim, { style, density: 1.2, height: 0.5, flowers: 0.1, seed: 7, clear: (x, z) => !inRing(DECK, x, z) });
    });
  }
}

function culvert(c: Creek, solid: Solid, T: Track, alone: boolean, floor: Fn, crown: number, top: number) {
  const { w0, w1, p0, p1, level: lv, bed, seam, north: z0 } = CULV, ch = 0.55;
  const X0 = HEAD_W, X1 = HEAD_E, roof = T.deck - 0.12, lo = bed - 0.6;
  c.reshape({ ring: boxR(w0, z0, w1, seam), y: bed, finish: null, edge: null, cutPaths: true, trees: false, key: 'concrete' });
  const fl: V[][] = [z0, seam].map((z) => [[w1, floor(z), z], [p1, floor(z), z]]);
  lay(c, fl, 'concrete');
  c.platform(boxR(X0, z0, X1, seam), roof);
  solid.wall([w0, z0], [w0, seam], bed - 0.2, crown); solid.wall([w1, z0], [w1, seam], bed - 0.2, crown);
  solid.wall([p0, z0], [p0, seam], floor(z0) - 0.3, crown); solid.wall([p1, z0], [p1, seam], floor(z0) - 0.3, crown);
  solid.wall([w1, z0], [p0, z0], bed - 0.2, top);
  if (alone) solid.wall([w0, seam], [w1, seam], bed - 0.2, crown);
  c.light({ x: (p0 + p1) / 2, y: crown - 0.25, z: (z0 + seam) / 2, color: 0xffe0b0, power: 1.0, range: 8 });
  const W: CreekWeather = { water: lv, top: top - 0.3, age: 0.85, damp: 0.7, flood: 1.2, lip: 0.35, lipReach: 0.6 };

  c.draw(1580, (z0 + seam) / 2, (o) => {
    const k = o.big, d = o.lod ? 0 : 2, N: XZ = [0, -1];
    const P = (a: number, b: number, y0: number, w = W) => panel(k, OLD, w, [a, z0], [b, z0], y0, top, top, N, d, 0.7);
    const dry: CreekWeather = { ...W, water: undefined, ground: floor(z0) };
    P(X0, w0, lo); P(w1, p0, lo); P(p1, X1, floor(z0) - 0.5, dry);
    for (const [a, b] of [[w0, w1], [p0, p1]]) {
      const w = a === w0 ? W : dry;
      P(a, b, crown, w);
      const i0 = k.n;
      creekPaint(k, OLD);
      k.tri([a, crown - ch, z0], [a + ch, crown, z0], [a, crown, z0], [0, 0, -1]);
      k.tri([b, crown - ch, z0], [b - ch, crown, z0], [b, crown, z0], [0, 0, -1]);
      if (!o.lod) creekWeather(k, i0, w, 'concrete');
    }
    creekPaint(k, OLD, 1.1);
    const f = new Frame(0, z0, -1, 0);
    f.box(k, -X1 - 0.06, -X0 + 0.06, top - 0.32, top + 0.06, -0.55, 0.1, o.lod ? 0 : 0.03, true);
    face(k, [X0, top, z0 + 0.5], [X1, top, z0 + 0.5], [X1, roof, z0 + 0.5], [X0, roof, z0 + 0.5], [0, 0, 1]);
    creekPaint(o.flat, 'gravelGrey', 0.95);
    face(o.flat, [X0, roof, z0 + 0.5], [X1, roof, z0 + 0.5], [X1, roof, seam], [X0, roof, seam], UP);
    creekPaint(k, OLD, 0.85);
    for (const [x, g] of [[X0, -1], [X1, 1]]) face(k, [x, lo, z0], [x, lo, seam], [x, roof, seam], [x, roof, z0], [g, 0, 0]);

    const m = o.big, n = o.lod ? 1 : 3;
    for (const [a, b, l0, l1] of [[w0, w1, bed - 0.3, bed - 0.3], [p0, p1, floor(z0) - 0.4, floor(seam) - 0.4]]) {
      const dark = alone && a === w0, sh = (t: number) => lerp(0.9, dark ? 0.12 : alone ? 0.75 : 0.6, t);
      const ringAt = (t: number) => { const l = lerp(l0, l1, t); return [[a, l], [a, crown - ch], [a + ch, crown], [b - ch, crown], [b, crown - ch], [b, l]]; };
      const cx = (a + b) / 2, cy = (l0 + crown) / 2, i0 = m.n;
      creekPaint(m, INNER);
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n, A = lerp(z0, seam, t0), B = lerp(z0, seam, t1), r0 = ringAt(t0), r1 = ringAt(t1);
        for (let i = 0; i < 5; i++) {
          const p = r0[i], q = r0[i + 1], to: V = [cx - (p[0] + q[0]) / 2, cy - (p[1] + q[1]) / 2, 0];
          const cuts = !o.lod && (i === 0 || i === 4) ? [0, 0.12, 0.3, 0.6, 1] : [0, 1];
          for (let e = 0; e + 1 < cuts.length; e++) {
            const Y = (r: number[][], t: number) => lerp(r[i][1], r[i + 1][1], t), X = lerp(p[0], q[0], cuts[e]), X2 = lerp(p[0], q[0], cuts[e + 1]);
            quadK(m, [[X, Y(r0, cuts[e]), A], [X2, Y(r0, cuts[e + 1]), A], [X2, Y(r1, cuts[e + 1]), B], [X, Y(r1, cuts[e]), B]], to, [sh(t0), sh(t0), sh(t1), sh(t1)]);
          }
        }
      }
      if (!o.lod) creekWeather(m, i0, a === w0 ? { water: lv, age: 0.7, flood: 1.2 } : { ground: (_x, z) => floor(z), age: 0.6 }, 'concrete');
    }
    creekPaint(o.flat, 'gravelGrey', 0.6);
    face(o.flat, [w0, bed, z0], [w1, bed, z0], [w1, bed, seam], [w0, bed, seam], UP);
    if (alone) {
      creekPaint(m, 'void', 0.6);
      face(m, [w0, bed - 0.3, seam], [w1, bed - 0.3, seam], [w1, crown, seam], [w0, crown, seam], [0, 0, -1]);
      const y = floor(seam), g = o.world.g.use(GROUND.concrete, 0xf2eee6, 0.9, 4);
      let prev = -1;
      for (const [t, half] of [[0, 2.25], [1.2, 2.0], [2.6, 1.75]]) {
        const z = seam + t - (t ? 0 : 0.05), x = 1582.75 - 0.47 * t - (t ? 0.2 : 0), Y = (px: number) => (t ? c.grade(px, z) + 0.05 : y + 0.042);
        const id = g.v(x - half, Y(x - half), z, 0, 1, 0, -half, CULV.north - z);
        g.v(x + half, Y(x + half), z, 0, 1, 0, half, CULV.north - z);
        if (prev >= 0) { g.up(prev, prev + 1, id + 1); g.up(prev, id + 1, id); }
        prev = id;
      }
    }
    if (!o.lod) {
      creekPaint(m, 'lampWarm');
      m.block([(p0 + p1) / 2, crown - 0.04, (z0 + seam) / 2], [1, 0, 0], UP, [0, 0, 1], 0.12, 0.04, 0.5);
    }
  });
}

const ROCK: Fin = fin('tinted', 0xb4b0ac, 1.0, 0.2);
const TINTS = [0xb8b4b0, 0xc8c4be, 0xa4a2a0, 0xbcb2a4, 0xaeafb2, 0xc0b8b0];

function chunk(k: Kit, p: V, n: V, r: number, seed: number, tone: number, tint: number) {
  const Q = rng(seed), a = Q() * 6.283, ca = Math.cos(a), sa = Math.sin(a), dt = ca * n[0] + sa * n[2];
  const t = norm([ca - n[0] * dt, -n[1] * dt, sa - n[2] * dt]), b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  const P = (u: number, h: number, v: number): V => [p[0] + (t[0] * u + n[0] * h + b[0] * v) * r, p[1] + (t[1] * u + n[1] * h + b[1] * v) * r, p[2] + (t[2] * u + n[2] * h + b[2] * v) * r];
  const e = 1.0 + Q() * 0.5, h = 0.5 + Q() * 0.45, s = 0.55 + Q() * 0.3, ou = (Q() - 0.5) * 0.6, ov = (Q() - 0.5) * 0.5;
  const C = [0, 1, 2, 3, 4].map((i) => { const an = (i + (Q() - 0.5) * 0.5) * 1.2566, q = 0.8 + Q() * 0.4; return [Math.cos(an) * q * e, Math.sin(an) * q]; });
  const lo = C.map(([u, v]) => P(u, -0.35, v));
  const map = [0, 0, 1, 2, 2];
  const hi = [[0, 1], [2, 2], [3, 4]].map(([i, j]) => P(((C[i][0] + C[j][0]) / 2) * s * (j === i ? 0.8 : 1.1) + ou, h * (0.7 + Q() * 0.5), ((C[i][1] + C[j][1]) / 2) * s * (j === i ? 0.8 : 1.1) + ov));
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5, mu = (C[i][0] + C[j][0]) / 2, mv = (C[i][1] + C[j][1]) / 2;
    const out: V = [t[0] * mu + b[0] * mv + n[0] * 0.4, t[1] * mu + b[1] * mv + n[1] * 0.4, t[2] * mu + b[2] * mv + n[2] * 0.4];
    k.shade(tint, tone * (0.9 + Q() * 0.15));
    if (map[i] === map[j]) triK(k, lo[i], lo[j], hi[map[i]], out, [0.4, 0.4, 0.95]);
    else quadK(k, [lo[i], lo[j], hi[map[j]], hi[map[i]]], out, [0.4, 0.4, 0.95, 0.95]);
  }
  k.shade(tint, tone * 1.08);
  k.tri(hi[0], hi[1], hi[2], n);
}
function triK(k: Kit, a: V, b: V, c: V, n: V, ks: number[]) {
  const i0 = k.n;
  k.tri(a, b, c, n);
  if (k.n - i0 < 3) return;
  const flip = k.pos[i0 * 3] !== a[0] || k.pos[i0 * 3 + 2] !== a[2];
  for (let i = 0; i < 3; i++) for (let e = 0; e < 3; e++) k.col[(i0 + i) * 4 + e] = Math.min(255, k.c[e] * ks[flip ? 2 - i : i]);
}

function riprap(c: Creek, rows: V[][], style: banks.BankStyle) {
  for (const [x, z, r] of HOOKS) c.post(x, level(x, z) - 0.5, z, r * 0.38, 0.5 + r * 0.28);
  c.draw(1600, -868, (o) => {
    HOOKS.forEach(([x, z, r], i) => {
      if (o.lod && i % 3) return;
      const opt: banks.StoneOptions = { size: r, shape: i % 4 === 3 ? 'slab' : 'block', flat: i % 4 === 3 ? 1.5 : 1, bury: 0.3, water: level(x, z), detail: 0, style, seed: 100 + i * 17, moss: 0.1 };
      if (o.near) { banks.stone(o.mid, x, hookSeat(x, z, r), z, { ...opt, size: r * 0.8 }); banks.stone(o.fine(x, z), x, hookSeat(x, z, r), z, { ...opt, detail: 1 }); }
      else banks.stone(o.mid, x, hookSeat(x, z, r), z, opt);
    });
  });

  interface Stone { p: V; n: V; r: number; seed: number; k: number; tint: number; big: boolean }
  let stones: Stone[] | null = null;
  const plan = () => {
    const out: Stone[] = [], R = c.rng('rip');
    const cells: { q: V[]; n: V; lu: number; lv: number; top: boolean; toe: boolean }[] = [];
    let total = 0;
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < 7; j++) {
      const a = rows[i][j], b = rows[i + 1][j], d = rows[i][j + 1], e = rows[i + 1][j + 1];
      const v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], w = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
      let n = norm([v[1] * w[2] - v[2] * w[1], v[2] * w[0] - v[0] * w[2], v[0] * w[1] - v[1] * w[0]]);
      if (n[1] < 0) n = n.map((q) => -q);
      const len = (p: V, q: V) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const lu = (len(a, b) + len(d, e)) / 2, lv = (len(a, d) + len(b, e)) / 2;
      if (lu * lv < 0.02) continue;
      cells.push({ q: [a, b, d, e], n, lu, lv, top: j === 6, toe: j <= 1 });
      total += lu * lv;
    }
    const step = Math.max(0.36, Math.sqrt(total / (2300 * clamp(c.scale, 0.4, 1))));
    for (const { q: [a, b, d, e], n, lu, lv, top, toe } of cells) {
      const nu = Math.max(1, Math.round(lu / step)), nv = Math.max(1, Math.floor(lv / step + R()));
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const s = (i + 0.1 + R() * 0.8) / nu, t = (j + 0.1 + R() * 0.8) / nv, p = mix3(mix3(a, b, s), mix3(d, e, s), t);
        const r1 = R(), r2 = R(), r3 = R(), r4 = R();
        const edge = top ? 1 - smooth(0.3, 1, t + (noise(p[0] / 2.5, p[2] / 2.5, 21) - 0.5) * 0.6) : 1;
        if (r4 > edge) continue;
        const [pu, pw] = pipeUW(p[0], p[2]);
        if (pu < AB_W + 0.1 && pu > AB_W - 2.4 && Math.abs(pw) < 1.15) continue;
        const big = r1 > 0.93 || (toe && r1 > 0.8);
        const r = step * (big ? 0.95 + r2 * 0.3 : 0.55 + r2 * 0.4) * (0.75 + 0.25 * edge);
        const L = level(p[0], p[2]);
        const tilt = norm([n[0] + (r3 - 0.5) * 0.6, n[1], n[2] + (r4 - 0.5) * 0.6]);
        out.push({ p, n: tilt, r, seed: out.length * 7 + 13, k: (0.8 + r3 * 0.32) * lerp(0.62, 1, smooth(-0.05, 0.35, p[1] - L)), tint: TINTS[Math.floor(r2 * 97) % TINTS.length], big });
      }
    }
    return out;
  };
  c.draw(1600, -870, (o) => {
    if (o.lod) return;
    const list = (stones ??= plan());
    list.forEach((s, i) => {
      if (o.near) {
        const k = o.fine(s.p[0], s.p[2]);
        if (s.big) banks.stone(k, s.p[0], s.p[1], s.p[2], { size: s.r * 2.1, shape: i % 3 ? 'block' : 'slab', up: s.n, bury: 0.4, water: level(s.p[0], s.p[2]), detail: 0, style, seed: s.seed });
        else chunk(apply(k, ROCK), s.p, s.n, s.r, s.seed, s.k, s.tint);
      } else if (i % 30 === 0) chunk(apply(o.flat, ROCK), s.p, s.n, s.r * 1.7, s.seed, s.k, s.tint);
    });
  });
}

function seat(c: Creek, s: number, y: number) {
  const a = WALK.xz(s - 0.9, HW + 0.8), b = WALK.xz(s + 0.9, HW + 0.8), f = Frame.between(a, b), L = dist(a, b), m = f.xz(L / 2);
  c.box(m[0], y, m[1], 0.6, 0.5, L, Math.atan2(f.ax, f.az), 'infra');
  c.draw(m[0], m[1], (o) => {
    if (o.lod) return;
    creekPaint(o.flat, 'concrete', 1.0);
    f.box(o.flat, -0.4, L + 0.4, y - 0.4, y + 0.04, -0.9, 0.5, 0, false);
    creekPaint(o.mid, 'timber');
    for (const w of [-0.2, -0.05, 0.1]) f.box(o.mid, 0, L, y + 0.42, y + 0.46, w - 0.06, w + 0.06);
    for (const h of [0.6, 0.78]) f.box(o.mid, 0, L, y + h, y + h + 0.12, 0.24, 0.28);
    apply(o.mid, BLACK);
    for (const u of [0.2, L - 0.2]) { f.box(o.mid, u - 0.03, u + 0.03, y - 0.1, y + 0.42, -0.22, 0.2); f.box(o.mid, u - 0.03, u + 0.03, y + 0.4, y + 0.9, 0.28, 0.32); }
  });
}

function sewer(c: Creek, gr: H) {
  const f = PIPE_F, lv = levelAt(PIPE_S), y = PIPE_Y, r = PIPE_R, yaw = Math.atan2(f.ax, f.az);
  const PIPE = creekFinish('painted', 0x6e6a66, { family: 'paint', wear: 0.7 });
  const CON = creekFinish('concrete', 0x9c9a90, { family: 'concrete', wear: 0.75 });
  const W: CreekWeather = { water: lv, top: y + 0.75, age: 0.95, damp: 0.6, flood: 1.0, algae: 0.8, moss: 0.6 };
  const mid = f.xz((AB_W + AB_E) / 2);
  c.box(mid[0], y - r, mid[1], 2 * (PIPE_W + r), 2 * r, AB_E - AB_W, yaw, 'infra');
  const ends: [number, number][] = [[AB_W, -1], [AB_E, 1]];
  for (const [u, g] of ends) { const [x, z] = f.xz(u + g * 1.2); c.box(x, lv - 0.6, z, 2.5, y + 0.7 - lv + 0.6, 2.4, yaw, 'infra'); }
  c.draw(mid[0], mid[1], (o) => {
    const near = o.lod === 0;
    for (const w of [-PIPE_W, PIPE_W]) {
      creekPaint(o.big, PIPE);
      const i0 = o.big.n, seg = near ? 14 : 5;
      const n = near ? 6 : 1;
      o.big.pipe(even(AB_W - 0.1, AB_E + 0.1, (AB_E - AB_W + 0.2) / n).map((u) => f.P(u, y, w)), r, seg);
      if (near) {
        bake(o.big, i0, (px, _py, pz, _nx, ny) => { const v = (0.82 + 0.3 * noise(px / 1.2, pz / 1.2, 4)) * (0.75 + 0.3 * Math.max(0, ny)); return [v * 1.04, v, v * 0.96]; });
        creekPaint(o.mid, PIPE, 0.75);
        for (const u of [AB_W + 0.08, (AB_W + AB_E) / 2, AB_E - 0.08]) o.mid.tube(f.P(u - 0.06, y, w), f.P(u + 0.06, y, w), r + 0.03, 14);
      }
    }
    for (const [u0, g] of ends) {
      const U = (d: number) => u0 + g * d, lo = Math.min(lv - 0.6, gr(...f.xz(U(0))) - 0.4), hi = y + 0.72, sh = y + 0.36, i0 = o.big.n;
      creekPaint(o.big, CON);
      f.prism(o.big, [[U(-0.15), lo], [U(-0.15), y - 0.05], [U(0), y - 0.05], [U(0), sh], [U(0.35), sh], [U(1.3), hi], [U(2.6), hi], [U(2.6), lo]], -1.2, 1.2);
      if (near) {
        creekPaint(o.big, CON, 1.06);
        for (const w of [-1, 1]) f.prism(o.big, [[U(-0.15), lo], [U(-0.15), y + 0.1], [U(0.3), sh + 0.12], [U(1.3), hi + 0.1], [U(2.6), hi + 0.1], [U(2.6), lo]], w * 1.0, w * 1.28);
        creekPaint(o.big, CON, 1.12);
        f.box(o.big, U(1.45), U(2.3), hi, hi + 0.05, -0.8, 0.8, 0.015, false);
        creekWeather(o.big, i0, W, 'concrete');
        if (o.near) {
          const k = o.fine(...f.xz(U(1)));
          for (const w of [-1, 1]) for (let i = 0; i < 4; i++) {
            const d = 0.5 + i * 0.5 + hash2(i, g + 3, w + 2) * 0.2, t = Math.min(hi + 0.1, lerp(sh + 0.12, hi + 0.1, (d - 0.3))), len = 0.5 + hash2(i, 5, g + 2) * 0.6;
            creekPaint(k, CON, 0.7);
            quadK(k, [f.P(U(d), t - len, w * 1.285), f.P(U(d + 0.05), t - len, w * 1.285), f.P(U(d + 0.12), t - 0.05, w * 1.285), f.P(U(d - 0.06), t - 0.05, w * 1.285)], f.dir(w), [1.3, 1.3, 0.8, 0.8]);
          }
        }
      }
    }
  });
}

const TIMBER = creekFinish('timber', 0x7d7266, { family: 'wood', wear: 0.5, vary: 0.12 });

function tableSet(o: Sink, x: number, y: number, z: number, i: number) {
  const k = o.mid;
  apply(k, BLACK);
  k.tube([x, y, z], [x, y + 0.74, z], 0.04, 4);
  creekPaint(k, 'timberDark', 1.2);
  k.cyl(x, y + 0.72, z, 0.5, 0.5, 0.04, 10);
  if (o.near) {
    const f = o.fine(x, z);
    for (let q = 0; q < 4; q++) {
      const a = i * 0.7 + q * 1.5708, F = new Frame(x + Math.cos(a) * 0.78, z + Math.sin(a) * 0.78, -Math.sin(a), Math.cos(a));
      const g = F.dir(1)[0] * Math.cos(a) + F.dir(1)[2] * Math.sin(a) > 0 ? 1 : -1;
      creekPaint(f, 'timber', 1.1);
      F.box(f, -0.21, 0.21, y + 0.43, y + 0.47, -0.21, 0.21, 0, false);
      F.box(f, -0.21, 0.21, y + 0.62, y + 0.88, g * 0.19, g * 0.22);
      apply(f, BLACK);
      for (const [u, w] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) f.tube(F.P(u, y, w), F.P(u, y + (w * g > 0 ? 0.7 : 0.44), w), 0.018, 3);
    }
  }
  if (i % 2 === 0) {
    apply(k, BLACK);
    k.tube([x, y + 0.76, z], [x, y + 2.6, z], 0.025, 4);
    k.paint('cloth', i % 4 ? 0x8a3b30 : 0xc9b99a, 1.1, 0.2);
    const n = 8, apex: V = [x, y + 2.65, z];
    for (let q = 0; q < n; q++) {
      const A = (q / n) * 6.2832, B = ((q + 1) / n) * 6.2832, p: V = [x + Math.cos(A) * 1.35, y + 2.15, z + Math.sin(A) * 1.35], r: V = [x + Math.cos(B) * 1.35, y + 2.15, z + Math.sin(B) * 1.35];
      k.shade(i % 4 ? 0x8a3b30 : 0xc9b99a, q % 2 ? 1.1 : 0.95); k.tri(p, r, apex, UP);
      k.shade(i % 4 ? 0x8a3b30 : 0xc9b99a, 0.6); k.tri(p, r, apex, DOWN);
    }
  }
}

function balustrade(o: Sink, a: XZ, b: XZ, y: number) {
  const f = Frame.between(a, b), L = dist(a, b), n = Math.max(1, Math.round(L / 2.2));
  creekPaint(o.mid, TIMBER, 1.15);
  f.box(o.mid, -0.06, L + 0.06, y + 1.0, y + 1.06, -0.09, 0.09);
  creekPaint(o.mid, TIMBER, 0.95);
  f.box(o.mid, 0, L, y + 0.1, y + 0.18, -0.04, 0.04, 0, false);
  for (let i = 0; i <= n; i++) { const u = (L * i) / n; f.box(o.mid, u - 0.07, u + 0.07, y, y + 1.0, -0.07, 0.07, 0, false); }
  const k = o.near ? o.fine(...f.xz(L / 2)) : o.flat, gap = o.near ? 0.16 : 2;
  for (let u = 0.18; u < L - 0.1; u += gap) {
    creekPaint(k, creekPiece(TIMBER, hash2(Math.round(u * 10), Math.round(a[0]), 3)));
    for (const g of [-1, 1]) quadK(k, [f.P(u, y + 0.18, g * 0.02), f.P(u + 0.05, y + 0.18, g * 0.02), f.P(u + 0.05, y + 1.0, g * 0.02), f.P(u, y + 1.0, g * 0.02)], f.dir(g), [0.8, 0.8, 1, 1]);
  }
}

function deck(c: Creek, gr: H) {
  const y = DECK_Y;
  c.platform(DECK, y);
  c.clearTrees(DECK);
  const sx = 1594, sz = DECK[4][1], foot = gr(sx, sz - 2.6), n = Math.max(2, Math.round((y - foot) / 0.18)), rise = (y - foot) / n, run = 0.3;
  const stair: V[][] = [[[sx - 0.8, y, sz], [sx + 0.8, y, sz]], [[sx - 0.8, foot, sz - n * run], [sx + 0.8, foot, sz - n * run]]];
  const st = loft(stair);
  c.mesh(st.pos, st.idx, true);
  const rail: XZ[] = [[sx + 0.85, sz], DECK[4], DECK[3], DECK[2], DECK[1], DECK[0]], rail2: XZ[] = [DECK[5], [sx - 0.85, sz]];
  for (const l of [rail, rail2]) c.wall(l.map((p): V3 => [p[0], y, p[1]]), 1.05, 0.12, 'railing');

  const edges = DECK.slice(0, 5).map((p, i) => [p, DECK[i + 1]] as [XZ, XZ]);
  const posts: XZ[] = [];
  for (const [a, b] of edges) { const A = axisOf([a, b]); for (const s of even(0, A.len, 2.6).slice(0, -1)) posts.push(A.xz(s)); }
  const tables: XZ[] = [[1593, -882], [1593.2, -888.6], [1597.6, -883.4], [1597.4, -888.8], [1601.6, -888.6], across(DECK_S + 1.5, -6.6)];
  for (const [x, z] of tables) c.post(x, y, z, 0.5, 0.8, 'infra');
  const masts: XZ[] = [[1590, -880], [1590, -891], DECK[2], DECK[4]];
  c.light({ x: 1597, y: y + 2.8, z: -886, color: 0xffc98a, power: 1.2, range: 12 });

  c.draw(1597, -885, (o) => {
    const near = o.lod === 0;
    pave(o, DECK, y, 'wood', 0xc4beb8, 1.15);
    creekPaint(o.big, 'timberDark', 0.7);
    const under = DECK.map(([x, z]): V => [x, y - 0.3, z]);
    for (const [a, b, d] of capOf(DECK)) o.big.tri(under[a], under[b], under[d], DOWN);
    edges.forEach(([a, b], i) => {
      const f = Frame.between(a, b);
      creekPaint(o.big, creekPiece(TIMBER, hash2(i, 1, 1)), 0.95);
      f.box(o.big, -0.04, dist(a, b) + 0.04, y - 0.34, y + 0.01, -0.06, 0.06, 0, false);
    });
    posts.forEach(([x, z], i) => {
      if (!near && i % 3) return;
      const g = gr(x, z) - 0.4;
      creekPaint(o.mid, creekPiece(TIMBER, hash2(i, 2, 1)), 0.85);
      o.mid.block([x, (g + y - 0.3) / 2, z], [1, 0, 0], UP, [0, 0, 1], 0.09, (y - 0.3 - g) / 2, 0.09, 0, false);
      if (near && y - g > 1.6) { creekPaint(o.flat, 'concrete', 0.8); o.flat.block([x, g + 0.3, z], [1, 0, 0], UP, [0, 0, 1], 0.2, 0.3, 0.2, 0, false); }
    });
    creekPaint(o.mid, TIMBER);
    if (!near) { face(o.mid, stair[0][0], stair[0][1], stair[1][1], stair[1][0], UP); return; }
    for (let i = 0; i < n; i++) o.mid.block([sx, y - (i + 1) * rise + rise - 0.03, sz - (i + 0.5) * run], [1, 0, 0], UP, [0, 0, 1], 0.8, 0.03, run / 2);
    for (const d of [-0.78, 0.78]) {
      o.mid.strut([sx + d, y - 0.15, sz], [sx + d, foot - 0.05, sz - n * run], 0.06, 0.25);
      o.mid.strut([sx + d, y + 0.95, sz], [sx + d, foot + 0.95, sz - n * run], 0.08, 0.06);
      o.mid.strut([sx + d, foot - 0.2, sz - n * run], [sx + d, foot + 0.95, sz - n * run], 0.1, 0.1);
    }
    creekPaint(o.mid, TIMBER, 0.75);
    for (let i = 0; i + 1 < posts.length; i++) {
      const a = posts[i], b = posts[i + 1];
      if (lineDist(DECK.slice(1, 4), ...mix2(a, b, 0.5)) > 0.1) continue;
      const lo = Math.max(gr(a[0], a[1]), gr(b[0], b[1])) + 0.3;
      if (y - lo < 1) continue;
      o.mid.strut(at3(a, i % 2 ? lo : y - 0.4), at3(b, i % 2 ? y - 0.4 : lo), 0.06, 0.14);
    }
    for (const l of [rail, rail2]) for (let i = 0; i + 1 < l.length; i++) balustrade(o, l[i], l[i + 1], y);
    tables.forEach(([x, z], i) => { if (o.near || i % 2 === 0) tableSet(o, x, y, z, i); });
    apply(o.mid, BLACK);
    for (const m of masts) o.mid.tube(at3(m, y), at3(m, y + 3.1), 0.04, 4);
    for (const [a, b] of [[0, 2], [1, 2], [1, 3], [0, 3]]) {
      const line = catenary(at3(masts[a], y + 3.05), at3(masts[b], y + 3.05), 0.5, 8);
      if (o.near) { const k = apply(o.fine(1597, -886), BLACK); for (let i = 0; i < 8; i++) k.tube(line[i], line[i + 1], 0.01, 3); }
      creekPaint(o.mid, 'lampWarm');
      for (let i = 1; i < 8; i++) { const p = line[i]; o.mid.tube([p[0], p[1] - 0.12, p[2]], [p[0], p[1] - 0.02, p[2]], 0.05, 4, 0.03); }
    }
  });
}

function endWall(c: Creek, solid: Solid, gr: H) {
  const f = new Frame(END_X, zS, 0, -1), L = zS - zN, u0 = zS - (END_Z + END_HALF), u1 = zS - (END_Z - END_HALF), lo = LV1 - 0.7, deep = 2.5, ch = 0.3;
  const W: CreekWeather = { water: LV1, top: END_TOP, age: 0.8, flood: 0.8, moss: 0.4 };
  solid.wall(f.xz(0), f.xz(L), lo, END_TOP);
  const wing = (z: number, g: number): [number, number, number][] => {
    const e: XZ = [END_X - 3.2, z + g * 0.9], m: XZ = [END_X - 0.6, z];
    return [[END_X + 0.1, z, END_TOP], [m[0], m[1], END_TOP - 0.05], [e[0], e[1], Math.max(LV1 + 0.4, Math.min(END_TOP - 0.6, gr(e[0], e[1] + g * 0.4) + 0.1))]];
  };
  const wn = wing(zN + 0.4, -1), ws = wing(zS - 0.4, 1);
  for (const w of [wn, ws]) for (let i = 0; i < 2; i++) solid.wall([w[i][0], w[i][1]], [w[i + 1][0], w[i + 1][1]], lo, w[i][2], w[i + 1][2]);
  rails.placeRail(c, [[END_X + 0.3, END_TOP, zN + 0.2], [END_X + 0.3, END_TOP, zS - 0.2]], { preset: 'utility', height: 1.0, lean: true });
  c.draw(END_X, END_Z, (o) => {
    const k = o.big, d = o.lod ? 0 : 1;
    const P = (a: number, b: number, y0: number) => panel(k, OLD, W, [END_X, zS - a], [END_X, zS - b], y0, END_TOP, END_TOP, [-1, 0], d, 1);
    P(0, u0, lo); P(u0, u1, END_CROWN); P(u1, L, lo);
    creekPaint(k, OLD);
    k.tri(f.P(u0, END_CROWN - ch), f.P(u0 + ch, END_CROWN), f.P(u0, END_CROWN), [-1, 0, 0]);
    k.tri(f.P(u1, END_CROWN - ch), f.P(u1 - ch, END_CROWN), f.P(u1, END_CROWN), [-1, 0, 0]);
    creekPaint(k, OLD, 1.1);
    f.box(k, -0.05, L + 0.05, END_TOP - 0.15, END_TOP + 0.04, -0.08, 0.6, o.lod ? 0 : 0.025, true);
    creekPaint(k, OLD, 0.9);
    for (const u of [0, L]) face(k, f.P(u, lo, 0), f.P(u, lo, 1.5), f.P(u, END_TOP, 1.5), f.P(u, END_TOP, 0), [0, 0, u ? -1 : 1]);
    const ring = [[u0, lo], [u0, END_CROWN - ch], [u0 + ch, END_CROWN], [u1 - ch, END_CROWN], [u1, END_CROWN - ch], [u1, lo]], n = o.lod ? 1 : 3;
    creekPaint(k, OLD, 0.9);
    for (let i = 0; i < 5; i++) for (let j = 0; j < n; j++) {
      const p = ring[i], q = ring[i + 1], w0 = (deep * j) / n, w1 = (deep * (j + 1)) / n, a = lerp(0.7, 0.1, j / n), b = lerp(0.7, 0.1, (j + 1) / n);
      quadK(k, [f.P(p[0], p[1], w0), f.P(q[0], q[1], w0), f.P(q[0], q[1], w1), f.P(p[0], p[1], w1)], [0, (lo + END_CROWN) / 2 - (p[1] + q[1]) / 2, (p[0] + q[0]) / 2 - (u0 + u1) / 2], [a, a, b, b]);
    }
    creekPaint(k, 'void', 0.6);
    face(k, f.P(u0, lo, deep), f.P(u1, lo, deep), f.P(u1, END_CROWN, deep), f.P(u0, END_CROWN, deep), [-1, 0, 0]);
    creekPaint(o.flat, 'void', 0.6);
    f.box(o.flat, u0 - 0.5, u1 + 0.5, END_CROWN + 0.02, END_TOP - 0.14, 0.2, deep + 0.1, 0, false);
    for (const u of [u0 - 0.5, u1 + 0.02]) f.box(o.flat, u, u + 0.48, lo, END_CROWN + 0.02, 0.2, deep + 0.1, 0, false);
    retaining(o, wn, lo, 0.4, 1, OLD, W);
    retaining(o, ws, lo, 0.4, -1, OLD, W);
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  free: [0, 1],
  lining: false,
  banks: [{ mode: 'lowered', profile: { edge: 'concrete', shift: -1, run: 0.2, bare: true } }],
  water: { depth: 0.35, speed: 0.4, channel },
  build(c) { if (c.mode === 'lowered') build(c); },
};
