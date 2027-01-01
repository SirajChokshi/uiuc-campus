
import type { Fit } from '../place.ts';
import { ALL, B, Brush, L, R, T, hash, paint, type P2 } from '../realism/mf-parts-core.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import { bareEntry } from '../realism/mf-craft-entry2.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import * as Craft from '../realism/mf-craft-rails.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as P from '../realism/mf-parts.ts';
import { site, type SiteKit } from '../realism/mf-site-kit.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { SURF, at, edgeAB, mixc, pt2, shade, type Door, type Edge, type MassSite, type Model, type P3, type Surf, type Wall } from './_api.ts';

const FLOOR = 0.8, EAVE = 3.9, PITCH = 0.75, PLINTH = 0.7;
const HEAD = 3.05, WH = 1.7, WW = 0.66, GAP = 0.1, DEPTH = 0.11, CASE = 0.1;
const GX = -1507.6, GH = 2.7, GRISE = 2.4, GK = GRISE / GH, LIFT = 0.12;
const valley = (drop: number) => GH + (LIFT + drop) / GK;
const LAND = 1.3, TREAD = 0.29, STEPS = 5, STAIR = 0.7, HALF = 0.78;
const BACK = 1.5, REAR_D = 1.15, REAR_W = 0.7, REAR_STEPS = 5;

const TRIM = paint(0x3a3835), SASH = paint(0xdcdad2), WOOD = paint(0x98816a, SURF.wood), POST = paint(0x85705c, SURF.wood), WORN = 0xb5a894;
const FOUND = paint(0x918d85, SURF.stucco), BRICK = paint(0x7d5444, SURF.brick2), LEAF = paint(0x4f3a2c), BACK_LEAF = paint(0xb9b3a6);
const DARK = paint(0x26272a), BRASS = paint(0xa88a50, SURF.metal), GREY = paint(0x8b8f91), CONC = paint(0x9a968d, SURF.concrete);

type Side = 'N' | 'S' | 'E' | 'W';
interface Group { side: Side; c: number; n: number; w?: number; h?: number; upper?: [number, number]; blinds?: number[]; ac?: boolean; kind?: 'hung' | 'fixed' }
const WINDOWS: Group[] = [
  { side: 'W', c: 2.05, n: 2, upper: [3, 1], blinds: [0.3, 0.3] },
  { side: 'S', c: 1.7, n: 1, blinds: [0.5] },
  { side: 'S', c: 5.8, n: 2, blinds: [0, 0.25] },
  { side: 'S', c: 10.9, n: 1, w: 0.8, h: 1.25, ac: true },
  { side: 'N', c: 3.8, n: 2, blinds: [0.2, 0.45] },
  { side: 'N', c: 11.2, n: 1, w: 0.6, h: 1.5 },
  { side: 'E', c: 5.6, n: 1, w: 0.95, h: 1.15, blinds: [0.35] },
  { side: 'E', c: 3.8, n: 1, w: 0.55, h: 0.85 },
];
const CELLAR: [Side, number][] = [['S', 1.7], ['S', 10.9]];
const HATCH = 3.3, HATCH_W = 0.4, HATCH_Y = -0.04, HATCH_TOP = 0.78;
const span = (q: Group) => q.n * (q.w ?? WW) + (q.n - 1) * GAP;

interface Plan { w: Record<Side, Wall>; door: Door; prof: Partial<Record<Side, number[]>> }
const plans = new WeakMap<Model, Plan>();
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const along = (e: Edge, x: number) => (x - e.a[0]) / e.tx;

function arrange(_c: unknown, m: Model) {
  const door = m.doors?.find((o) => o.main);
  if (m.masses.length !== 1 || !door) return;
  const d = m.detail![0], w = {} as Record<Side, Wall>;
  for (const q of d.walls) w[q.e.nx > 0.9 ? 'E' : q.e.nx < -0.9 ? 'W' : q.e.nz > 0 ? 'S' : 'N'] = q;
  if (!w.N || !w.S || !w.E || !w.W || door.wall !== w.W || d.roof.shape !== 'gabled') return;
  door.rise = m.base + FLOOR - door.ground; door.h = 2.1; door.w = 1.0; door.ramp = false; bareEntry(m, door);
  const b = m.base;
  for (const side of ['N', 'S', 'E', 'W'] as Side[]) {
    const cuts = fitOf(w[side]).cuts, len = w[side].e.len;
    cuts.push({ s0: 0, s1: len, y0: -1e4, y1: b + PLINTH, coat: FOUND, blank: true });
    if (side === 'N' || side === 'S') cuts.push({ s0: 0, s1: len, y0: -1e4, y1: -9e3 });
  }
  for (const q of WINDOWS) fitOf(w[q.side]).cuts.push({ s0: q.c - span(q) / 2, s1: q.c + span(q) / 2, y0: b + HEAD - (q.h ?? WH), y1: b + HEAD });
  for (const [side, c] of CELLAR) fitOf(w[side]).cuts.push({ s0: c - 0.4, s1: c + 0.4, y0: b + 0.2, y1: b + 0.56 });
  fitOf(w.N).cuts.push({ s0: HATCH - HATCH_W, s1: HATCH + HATCH_W, y0: b + HATCH_Y, y1: b + HATCH_TOP });
  fitOf(w.W).cuts.push({ s0: door.s - 0.5, s1: door.s + 0.5, y0: b + FLOOR, y1: b + FLOOR + 2.1 });
  fitOf(w.E).cuts.push({ s0: BACK - 0.45, s1: BACK + 0.45, y0: b + FLOOR, y1: b + FLOOR + 2.05 });
  const eaves = d.roof.eaves.flatMap((v) => {
    if (v.rake || Math.abs(v.q[1][0] - v.q[0][0]) < 8) return [v];
    const lerp = (p: P3, q: P3, x: number): P3 => { const t = (x - p[0]) / (q[0] - p[0]); return [x, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; };
    const [p0, p1, p2, p3] = v.q, dir = Math.sign(p1[0] - p0[0]), i = valley(0), o = valley(p0[1] - p3[1]);
    return [{ ...v, q: [p0, lerp(p0, p1, GX - dir * i), lerp(p3, p2, GX - dir * o), p3] }, { ...v, q: [lerp(p0, p1, GX + dir * i), p1, p2, lerp(p3, p2, GX + dir * o)] }];
  });
  d.roof = { ...d.roof, eaves };
  plans.set(m, { w, door, prof: {} });
}

const g = new Brush();
let K: MassSite, WALL: Surf, ROOF: Surf;
function on(e: Edge) {
  g.on(K.m, e);
  g.base = K.model.base; g.off = 0; g.col = !!K.col; g.lod = K.lod === 0 && !K.fine ? 1 : K.lod; g.hi = g.lod === 0; g.close = g.hi && K.close;
}
const ground = (s: number, o = 0) => { const [x, z] = pt2(g.e, s, o); return K.groundY(x, z) - g.base; };
const flat = (s0: number, s1: number, y: number, o0: number, o1: number, up: number, a = 1) => g.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, up, 0, a);
const cheek = (s: number, y0: number, y1: number, o0: number, o1: number, d: number, a = 1) => g.quad([s, y0, o0, s, y1, o0, s, y1, o1, s, y0, o1], d, 0, 0, a);
function shingles(p: P3[]) {
  K.m.paint(ROOF, FIN.slope).faceTo(p.map(([s, y, o]) => at(g.e, s, y + g.base, o)), 0, 1, 0);
  K.m.style = 0;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const NOISE = Float32Array.from({ length: 1024 }, (_, i) => hash(i, 5.1));
const cell = (i: number, j: number, seed: number) => NOISE[(i * 37 + j * 101 + seed * 263) & 1023];
function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const p = cell(i, j, seed), q = cell(i + 1, j, seed), r = cell(i, j + 1, seed), t = cell(i + 1, j + 1, seed);
  return p + (q - p) * u + (r + (t - r) * u - p - (q - p) * u) * v;
}
const SIDES: Side[] = ['W', 'S', 'E', 'N'];
const FADE: Record<Side, number> = { W: 1.03, S: 1.07, E: 0.99, N: 0.95 };
const DAMP: Record<Side, number> = { W: 1, S: 0.8, E: 1.1, N: 1.35 };
interface Lip { a: number; b: number; y: number; reach: number; k: number }
const spouts = (len: number) => [0.4, len - 0.4];

function lips(side: Side, len: number, door: number): Lip[] {
  const out: Lip[] = [], seed = SIDES.indexOf(side) + 1;
  const add = (a: number, b: number, y: number, reach: number, k: number) => {
    out.push({ a, b, y, reach: reach * (0.6 + 0.6 * hash(a, seed)), k: k * (0.6 + 0.6 * hash(b, seed + 9)) });
    for (const [x, n] of [[a, 1], [b, 2]]) if (hash(x, seed + n) > 0.3) out.push({ a: x - 0.07, b: x + 0.07, y, reach: reach * 1.7, k: k * 1.1 });
  };
  for (const q of WINDOWS) if (q.side === side) add(q.c - span(q) / 2 - 0.1, q.c + span(q) / 2 + 0.1, HEAD - (q.h ?? WH) - 0.06, 0.9, q.ac ? 0.3 : 0.22);
  for (const [sd, c] of CELLAR) if (sd === side) add(c - 0.4, c + 0.4, 0.2, 0.4, 0.12);
  if (side === 'N' || side === 'S') {
    for (const x of spouts(len)) out.push({ a: x - 0.12, b: x + 0.12, y: EAVE - 0.6, reach: 4.5, k: 0.22 });
    const c = along(g.e, GX);
    if (side === 'S') add(c - 0.4, c + 0.4, EAVE + 0.24, 0.5, 0.12); else add(c - 0.36, c + 0.36, EAVE + 0.55, 0.6, 0.13);
  } else if (side === 'W') {
    add(len / 2 - 0.7, len / 2 + 0.7, EAVE + 0.39, 0.5, 0.12);
    out.push({ a: door - 0.85, b: door + 0.85, y: FLOOR, reach: 1.2, k: 0.15 });
  } else {
    add(len / 2 - 0.45, len / 2 + 0.45, EAVE + 0.44, 0.5, 0.12);
    add(4.45, 4.75, 2.8, 1.1, 0.16);
  }
  return out;
}

function wallTone(side: Side, L0: Lip[], len: number, gc: number, gy: (s: number) => number, c: number, s: number, y: number, foot: boolean) {
  const seed = SIDES.indexOf(side) + 1, long = side === 'N' || side === 'S', damp = DAMP[side];
  const broad = noise(s / 3.2, y / 2.2, seed) - 0.5, fine = noise(s / 1.1, y / 0.8, seed + 20) - 0.5;
  let dirt = 0;
  for (let i = 0; i < L0.length; i++) {
    const l = L0[i], d = l.y - y;
    if (d < -0.01 || d > l.reach) continue;
    const t = 1 - d / l.reach, edge = clamp(1 - Math.max(l.a - s, s - l.b, 0) / 0.3);
    if (edge > 0) dirt += l.k * edge * t * t * (0.55 + 0.9 * noise(s / 0.45, 0.5, seed + 40));
  }
  if (foot) {
    const h = y - gy(s), rise = 0.3 + 0.35 * noise(s / 1.6, 3.3, seed);
    dirt += 0.38 * clamp(1 - h / rise) ** 1.2;
    const k = (0.97 + broad * 0.14 + fine * 0.08) * (1 - Math.min(0.42, dirt * damp));
    return mixc(shade(c, k), shade(0x6e6656, k), clamp(dirt * 1.6));
  }
  if (y < EAVE) {
    const roofed = !long || Math.abs(s - gc) > GH;
    if (roofed) dirt += (long ? 0.15 : 0.1) * clamp(1 - (EAVE - (long ? 0.6 : 0.16) - y) / (0.5 + 0.6 * noise(s / 2, 7.1, seed)));
    dirt += 0.14 * clamp(1 - (y - PLINTH) / (0.25 + 0.5 * noise(s / 1.8, 5.5, seed)));
  } else {
    const mid = long ? gc : len / 2, under = (long ? EAVE + GRISE - Math.abs(s - mid) * GK : EAVE + (len / 2 - Math.abs(s - mid)) * PITCH) - y;
    dirt += 0.12 * clamp(1 - under / 0.7);
  }
  const k = FADE[side] * (1 + broad * 0.18 + fine * 0.07), d = Math.min(0.34, dirt * damp);
  const sun = mixc(c, 0xc4c0b8, clamp((FADE[side] - 0.97) * 2.5 + broad * 0.3));
  return mixc(shade(sun, k * (1 - d)), shade(0x5f5a4c, 1.2), d * 0.5);
}

function roofTone(c: number, x: number, y: number, z: number) {
  const broad = noise(x / 3.5, z / 2.5, 61) - 0.5, run = noise(x / 0.9, z / 4, 62) - 0.5, low = clamp(1 - (y - EAVE) / 1.6);
  const k = 1.08 + broad * 0.4 + run * 0.18 - low * 0.1;
  return mixc(shade(c, k), shade(0x6a6458, k), clamp(0.25 + broad * 0.8 + (z < -193.3 ? 0.15 : 0)));
}

function splits(a: number, b: number, step: number, keep: number[]) {
  const pts = [a];
  for (const v of keep) if (v > a + 0.08 && v < b - 0.08) pts.push(v);
  if (pts.length > 1) pts.sort((p, q) => p - q);
  pts.push(b);
  const out = [a];
  for (let i = 1; i < pts.length; i++) {
    const p = out[out.length - 1], q = pts[i];
    if (q - p < 0.08 && i < pts.length - 1) continue;
    const n = Math.max(1, Math.round((q - p) / step));
    for (let j = 1; j <= n; j++) out.push(p + ((q - p) * j) / n);
  }
  return out;
}

function weather(p: Plan) {
  if (g.lod) return;
  const m = K.m, base = K.model.base, end = m.ni, step = g.close ? 0.8 : 2.2;
  const walls = SIDES.map((side) => {
    const e = p.w[side].e;
    on(e);
    const n = 8, prof = (p.prof[side] ??= Array.from({ length: n + 1 }, (_, i) => ground((e.len * i) / n, 0.3)));
    const gy = (s: number) => { const t = Math.max(0, Math.min(n - 1e-6, (s / e.len) * n)), i = Math.floor(t); return prof[i] + (prof[i + 1] - prof[i]) * (t - i); };
    const L0 = lips(side, e.len, p.door.s), xs: number[] = [], ys: number[] = [];
    for (const l of L0) {
      if (l.b - l.a < 0.2) { if (g.close) xs.push((l.a + l.b) / 2); continue; }
      if (g.close) xs.push(l.a - 0.3, l.a, l.b, l.b + 0.3); else xs.push((l.a + l.b) / 2);
      ys.push(l.y); if (g.close) ys.push(l.y - l.reach * 0.45);
    }
    const S = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, gc = along(e, GX);
    const of = (c: number, foot: boolean, s0: number, s1: number, y0: number, y1: number) => {
      const near = L0.filter((l) => l.b + 0.3 > s0 && l.a - 0.3 < s1 && l.y >= y0 - 0.01 && l.y - l.reach <= y1);
      return (x: number, y: number, z: number) => wallTone(side, near, e.len, gc, gy, c, S(x, z), y - base, foot);
    };
    return { e, gy, xs, ys, S, of };
  });
  const src = new Float32Array(40), colOf = (v: number) => (m.c[v * 4] << 16) | (m.c[v * 4 + 1] << 8) | m.c[v * 4 + 2];
  const put = (w0: number, w1: number, w2: number, w3: number, tone: (x: number, y: number, z: number) => number) => {
    const q = (i: number) => src[i] * w0 + src[10 + i] * w1 + src[20 + i] * w2 + src[30 + i] * w3;
    const x = q(0), y = q(1), z = q(2);
    m.col = tone(x, y, z);
    return m.v(x, y, z, src[3], src[4], src[5], q(6), q(7));
  };
  const dist = (j: number, k: number) => Math.hypot(src[j * 10] - src[k * 10], src[j * 10 + 1] - src[k * 10 + 1], src[j * 10 + 2] - src[k * 10 + 2]);
  const even = (l: number, st: number) => { const n = Math.max(1, Math.round(l / st)); return Array.from({ length: n + 1 }, (_, j) => j / n); };
  const roofT = (x: number, y: number, z: number) => roofTone(ROOF.c, x, y - base, z);
  for (let i = Math.max(0, end - 40000); i < end; i += 3) {
    const a = m.idx[i], sf = m.c[a * 4 + 3];
    if (sf !== WALL.s && sf !== FOUND.s && sf !== ROOF.s) continue;
    const f = m.f, A = a * 10;
    if (f[A] < GX - 9 || f[A] > GX + 9 || f[A + 2] < -198.3 || f[A + 2] > -188.3) continue;
    const b = m.idx[i + 1], c = m.idx[i + 2];
    if (a === b || b === c || colOf(a) !== (sf === ROOF.s ? ROOF.c : sf === FOUND.s ? FOUND.c : WALL.c)) continue;
    const roof = sf === ROOF.s, foot = sf === FOUND.s;
    if (roof && f[A + 9] !== FIN.slope) continue;
    const d = i + 5 < end && m.idx[i + 3] === a && m.idx[i + 4] === c ? m.idx[i + 5] : -1;
    for (let j = 0; j < 10; j++) { src[j] = f[A + j]; src[10 + j] = f[b * 10 + j]; src[20 + j] = f[c * 10 + j]; src[30 + j] = f[(d < 0 ? c : d) * 10 + j]; }
    let tone = roofT, U: number[], V: number[];
    if (roof) { U = even(dist(0, 1), step * 1.8); V = even(dist(0, d < 0 ? 2 : 3), step * 1.8); }
    else {
      const W = walls.find(({ e }) => src[3] * e.nx + src[5] * e.nz > 0.98 && Math.abs((src[0] - e.a[0]) * e.nx + (src[2] - e.a[1]) * e.nz) < 0.01);
      if (!W) continue;
      const { e, S } = W;
      const q0 = S(src[0], src[2]), q1 = S(src[10], src[12]), q2 = S(src[20], src[22]), q3 = S(src[30], src[32]);
      tone = W.of(foot ? FOUND.c : WALL.c, foot, Math.min(q0, q1, q2, q3), Math.max(q0, q1, q2, q3), Math.min(src[1], src[11], src[21], src[31]) - base, Math.max(src[1], src[11], src[21], src[31]) - base);
      if (d >= 0 && Math.abs(src[1] - src[11]) < 1e-3 && Math.abs(src[0] - src[30]) + Math.abs(src[2] - src[32]) < 1e-3 && src[31] > src[1]) {
        const s0 = S(src[0], src[2]), s1 = S(src[10], src[12]), y0 = src[1] - base, y1 = src[31] - base;
        if (y1 < -0.5) continue;
        U = splits(s0, s1, step, W.xs).map((v) => (v - s0) / (s1 - s0));
        const h = W.gy((s0 + s1) / 2);
        V = splits(Math.max(y0, -0.6), y1, step * 0.8, foot ? [h, h + 0.2, h + 0.45] : W.ys).map((v) => (v - y0) / (y1 - y0));
        V[0] = 0;
      } else { U = even(dist(0, 1), step * 1.3); V = even(dist(0, d < 0 ? 2 : 3), step * 1.3); }
    }
    m.surf = sf; m.bay = src[8]; m.style = src[9];
    m.idx[i + 1] = m.idx[i + 2] = a;
    const v0 = m.nv;
    if (d >= 0) {
      m.idx[i + 4] = m.idx[i + 5] = a; i += 3;
      const n = U.length;
      for (const v of V) for (const u of U) put((1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v, tone);
      for (let y = 0; y < V.length - 1; y++) for (let x = 0; x < n - 1; x++) { const k = v0 + y * n + x; m.q(k, k + 1, k + n + 1, k + n); }
    } else {
      const n = Math.max(U.length, V.length) - 1, row = (j: number) => v0 + j * (n + 1) - (j * (j - 1)) / 2;
      for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) put((n - j - k) / n, k / n, j / n, 0, tone);
      for (let j = 0; j < n; j++) for (let k = 0; k < n - j; k++) {
        m.tri(row(j) + k, row(j) + k + 1, row(j + 1) + k);
        if (k < n - j - 1) m.tri(row(j) + k + 1, row(j + 1) + k + 1, row(j + 1) + k);
      }
    }
  }
  m.style = 0; m.bay = 0;
}

function windows(host: CW.Host, q: Group, head = HEAD, mount: 'open' | 'cut' = 'open') {
  const w = q.w ?? WW, h = q.h ?? WH, a = q.c - span(q) / 2, b = a + span(q), y0 = head - h;
  for (let i = 0; i < q.n; i++) {
    const l = a + i * (w + GAP);
    CW.window(host, { s0: l, s1: l + w, y0, y1: head }, {
      kind: q.kind ?? 'hung', mount, depth: DEPTH, reveal: TRIM, frame: SASH, frameW: 0.035, sill: false, casing: 0, seed: i * 7 + 3,
      lights: [{ upper: q.upper, rail: q.upper ? 0.62 : 0.5, blinds: q.blinds?.[i] || undefined, ac: q.ac || undefined }],
    });
    if (i && g.lod < 2) {
      g.use(TRIM);
      if (g.lod) g.front(l - GAP, l, y0, head, 0.03);
      else if (mount === 'cut') g.box(l - GAP, l, y0, head, 0, 0.02, 0, L | R);
      else g.box(l - GAP, l, y0, head, -DEPTH, -0.03, 0, 0);
    }
  }
  if (g.lod > 1) return;
  g.use(TRIM);
  if (g.lod) { g.frame(a - CASE, b + CASE, y0 - 0.07, head + 0.12, CASE, 0.03, 0, 1, ALL, 0.07, false); return; }
  g.box(a - CASE, a, y0, head, 0, 0.03, 0.006, L | R); g.box(b, b + CASE, y0, head, 0, 0.03, 0.006, L | R);
  g.box(a - CASE, b + CASE, head, head + 0.12, 0, 0.034, 0.006, L | R | B);
  g.run(a - CASE - 0.02, b + CASE + 0.02, [[0, head + 0.12], [0.055, head + 0.12], [0.055, head + 0.145], [0, head + 0.17]], g.close);
  g.run(a - CASE - 0.03, b + CASE + 0.03, [[0, y0 - 0.06], [0.06, y0 - 0.06], [0.06, y0 - 0.02], [0, y0]]);
  flat(a, b, y0 + 0.004, -DEPTH, 0, 1, 0.8);
}

function gableRoof(c: number, h: number, y: number, rise: number, t: number, out: number, deep: number, deepTop: number) {
  const k = rise / h, top = y + rise;
  for (const d of [-1, 1]) {
    const x = c + d * h;
    shingles([[x, y, out], [x, y, deep], [c, top, deepTop], [c, top, out]]);
    if (g.lod > 1) continue;
    g.use(TRIM);
    g.quad([x, y - t, out, c, top - t, out, c, top, out, x, y, out], 0, 0, 1);
    g.quad([x, y - t, out, x, y - t, deep, c, top - t, deepTop, c, top - t, out], -d * k, -1, 0, 0.6);
    cheek(x, y - t, y, deep, out, d, 0.9);
    if (g.close) g.use(ROOF, 0.8).quad([c + d * 0.13, top - 0.13 * k + 0.012, out, c + d * 0.13, top - 0.13 * k + 0.012, deepTop, c, top + 0.02, deepTop, c, top + 0.02, out], d * k, 1, 0);
  }
}

function crossGable(host: CW.Host, lit: boolean) {
  const c = along(g.e, GX), k = GK, top = EAVE + GRISE + LIFT, out = 0.4, drop = out * PITCH, h = valley(drop), y = EAVE - drop;
  g.use(WALL).poly([[c - GH, EAVE], [c + GH, EAVE], [c, EAVE + GRISE]], 0);
  const back = (x: number) => -(top - Math.abs(x) * k - EAVE) / PITCH, t = 0.2;
  for (const d of [-1, 1]) {
    const x = c + d * h;
    shingles([[x, y, out], [c, top, back(0)], [c, top, out]]);
    if (g.lod > 1) continue;
    g.use(TRIM);
    g.quad([x, y - t, out, c, top - t, out, c, top, out, x, y, out], 0, 0, 1);
    g.quad([x, y - t, out, c + d * valley(0), EAVE - t, 0, c, top - t, 0, c, top - t, out], -d * k, -1, 0, 0.6);
    if (!g.lod) g.quad([x, y - t - 0.1, 0.03, c, top - t - 0.1, 0.03, c, top - t, 0.03, x, y - t, 0.03], 0, 0, 1, 0.8);
    if (g.close) g.use(ROOF, 0.8).quad([c + d * 0.13, top - 0.13 * k + 0.012, out, c + d * 0.13, top - 0.13 * k + 0.012, back(0), c, top + 0.02, back(0), c, top + 0.02, out], d * k, 1, 0);
  }
  if (lit) windows(host, { side: 'S', c, n: 1, w: 0.62, h: 1.15 }, EAVE + 1.45, 'cut');
  else if (g.lod < 2) {
    const y = EAVE + 0.55;
    g.use(TRIM).box(c - 0.36, c + 0.36, y, y + 0.8, 0, 0.03, 0);
    g.use(DARK).front(c - 0.28, c + 0.28, y + 0.08, y + 0.72, 0.036);
    if (!g.lod) { g.use(TRIM, 1.5); for (let i = 0; i < 7; i++) g.rail(y + 0.13 + i * 0.09, 0.06, c - 0.28, c + 0.28, 0.05, 0.036, 1, true); }
  }
}

function door(c: number, rear: boolean) {
  const hw = rear ? 0.45 : 0.5, a = c - hw, b = c + hw, y = FLOOR, top = y + (rear ? 2.05 : 2.1), cw = rear ? 0.09 : 0.12;
  if (g.lod < 2) g.use(TRIM).ring(a, b, y, top, 0, 0, -DEPTH, true, 0.9, 0.5, L | R | T);
  if (rear) craftDoor(K, { e: g.e, s0: a, s1: b, y0: y, y1: top }, { kind: 'toplight', color: BACK_LEAF, frame: TRIM, metal: GREY, inside: true, frameW: 0.04, o: -DEPTH, latch: 'left', lights: [3, 1], handle: 'knob', keep: true });
  else craftDoor(K, { e: g.e, s0: a, s1: b, y0: y, y1: top }, { kind: 'glazed', color: LEAF, frame: TRIM, metal: BRASS, inside: true, frameW: 0.04, o: -DEPTH, latch: 'right', lights: [3, 2], keep: true });
  if (g.lod > 1) return;
  g.use(TRIM);
  if (g.lod) { g.frame(a - cw, b + cw, y, top + cw, cw, 0.04, 0, 1, L | R | T, 0, false); return; }
  g.box(a - cw, a, y, top, 0, 0.035, 0.006, L | R); g.box(b, b + cw, y, top, 0, 0.035, 0.006, L | R);
  g.box(a - cw, b + cw, top, top + cw + 0.02, 0, 0.038, 0.006, L | R | B);
  g.run(a - cw - 0.03, b + cw + 0.03, [[0, top + cw + 0.02], [0.065, top + cw + 0.02], [0.065, top + cw + 0.05], [0, top + cw + 0.08]]);
}

const BOARD = 0.032;
const tone = (i: number, j: number) => shade(mixc(WOOD.c, 0x8f8a80, hash(i, j + 3.7) * 0.35), 0.93 + hash(i, j) * 0.14);

function board(a: number, b: number, y: number, o0: number, o1: number, col: number, under: boolean, screws: number[]) {
  g.paint(col, SURF.wood);
  if (!g.close) { flat(a, b, y, o0, o1, 1); g.front(a, b, y - BOARD, y, o1, 0.8); return; }
  const m = g.m, worn = mixc(col, WORN, 0.7), nose = mixc(col, WORN, 0.9), r = 0.008, v0 = m.nv;
  const cols = [0, 0.3, 0.5, 0.7, 1];
  for (const t of cols) {
    const x = a + (b - a) * t, mid = 1 - Math.abs(t - 0.5) * 2, top = mixc(col, worn, mid);
    m.col = top; g.v(x, y, o0, 0, 1, 0);
    m.col = mixc(top, nose, 0.3 + 0.7 * mid); g.v(x, y, o1 - r, 0, 1, 0);
  }
  for (let i = 0; i < cols.length - 1; i++) { const k = v0 + i * 2; m.q(k, k + 1, k + 3, k + 2); }
  m.col = nose; g.quad([a, y - r, o1, b, y - r, o1, b, y, o1 - r, a, y, o1 - r], 0, 1, 1);
  m.col = col;
  g.front(a, b, y - BOARD, y - r, o1, 0.85);
  cheek(a, y - BOARD, y, o0, o1, -1, 0.8); cheek(b, y - BOARD, y, o0, o1, 1, 0.8);
  if (under) flat(a, b, y - BOARD, o0, o1, -1, 0.5);
  g.use(paint(0x5a5249));
  for (const x of screws) for (const o of [o0 + 0.035, o1 - 0.035]) flat(x - 0.005, x + 0.005, y + 0.002, o - 0.005, o + 0.005, 1);
}

function deck(a: number, b: number, depth: number, gy: number) {
  const y = FLOOR, rim = y - BOARD;
  if (g.lod) { g.use(WOOD).cube(a, b, y - 0.2, y, 0, depth, 0, L | R | T | B); return; }
  const n = Math.round(depth / 0.145), p = depth / n;
  g.use(DARK); flat(a + 0.02, b - 0.02, rim - 0.005, 0, depth - 0.03, 1);
  for (let i = 0; i < n; i++) board(a - 0.02, b + 0.02, y, i * p + 0.004, (i + 1) * p - 0.004, tone(i, a), false, [a + 0.03, (a + b) / 2, b - 0.03]);
  g.use(POST).box(a, b, rim - 0.18, g.close ? rim : y, 0, depth - 0.025, 0, L | R | B);
  g.use(POST, 0.95);
  for (const x of [a + 0.04, b - 0.13]) g.cube(x, x + 0.09, gy - 0.4, rim - 0.18, depth - 0.15, depth - 0.06, 0, L | R);
}

function flight(c: number, half: number, o0: number, n: number, gy: number) {
  const r = (FLOOR - gy) / n, end = o0 + (n - 1) * TREAD, l = c - half, rr = c + half, S = [l + 0.08, c, rr - 0.08];
  if (g.lod > 1) { g.use(WOOD).quad([l, FLOOR, o0, rr, FLOOR, o0, rr, gy, end, l, gy, end], 0, 1, 0.6); return; }
  for (let i = 1; i < n; i++) {
    const y = FLOOR - i * r, o = o0 + (i - 1) * TREAD - 0.02, e = o + TREAD + 0.03;
    if (g.lod) { g.use(WOOD); flat(l, rr, y, o, e, 1); g.front(l, rr, y - 0.05, y, e, 0.7); continue; }
    if (g.close) for (const j of [0, 1]) { const m = (o + e) / 2; board(l, rr, y, j ? m + 0.004 : o, j ? e : m - 0.004, tone(i * 2 + j, c), true, S); }
    else g.use(WOOD, 0.94 + hash(i, c) * 0.12).cube(l, rr, y - 0.036, y, o, e, 0, L | R | T | B);
  }
  g.use(POST, 0.95);
  if (g.lod) {
    for (const [x, d] of [[S[0], -1], [S[2], 1]]) g.quad([x, FLOOR - 0.35, o0, x, gy - 0.1, end, x, gy + r - 0.04, end, x, FLOOR - 0.05, o0], d, 0, 0);
    return;
  }
  const k = r / TREAD, o = o0 - 0.02, throat = 0.17, low = (q: number) => FLOOR - BOARD - r - throat - (q - o) * k;
  const last = end - 0.02, foot = gy - 0.06, heel = Math.min(last - 0.05, o + (low(o) - foot) / k);
  const pts: P2[] = [[heel, foot], [o, low(o)], [o, FLOOR - BOARD]];
  for (let i = 1; i < n; i++) { const y = FLOOR - i * r - BOARD, q = o + (i - 1) * TREAD; pts.push([q, y], [q + TREAD, y]); }
  pts.push([last, foot]);
  for (const x of g.close ? S : [S[0], S[2]]) g.cheek(pts, x - 0.02, x + 0.02, 1, true);
}

function newel(s: number, o: number, y0: number, y1: number) {
  const w = 0.04;
  g.use(POST).cube(s - w, s + w, y0, y1, o - w, o + w, 0.005, L | R | T);
  if (g.close) {
    g.use(WOOD, 1.04).cube(s - 0.055, s + 0.055, y1, y1 + 0.022, o - 0.055, o + 0.055, 0.006);
    g.use(WOOD, 1.06).lathe(s, o, [[0.06, y1 + 0.022], [0.02, y1 + 0.05], [0, y1 + 0.05]], 4, 1, true, Math.PI / 4);
  }
}

function guard(a: P3, b: P3, H = 0.9) {
  if (g.lod > 1) return;
  const up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (len < 0.15) return;
  g.use(WOOD, 1.06).bar(up(a, H), up(b, H), 0.085, 0.03);
  if (g.close) g.use(POST).bar(up(a, H - 0.05), up(b, H - 0.05), 0.035, 0.07);
  g.use(POST, 0.97).bar(up(a, 0.1), up(b, 0.1), 0.035, 0.065);
  const n = Math.max(1, Math.round(len / (g.close ? 0.125 : g.lod ? 0.45 : 0.26)));
  const ds = (b[0] - a[0]) / len, dO = (b[2] - a[2]) / len;
  for (let i = 1; i < n; i++) {
    const t = i / n, s = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, o = a[2] + (b[2] - a[2]) * t;
    g.use(WOOD, 0.92 + hash(i, a[0] + a[2]) * 0.12);
    if (g.close) g.bar([s, y + 0.12, o], [s, y + H - 0.06, o], 0.03);
    else g.strip(s, y + 0.12, y + H, o, g.lod ? 0.06 : 0.04, dO, -ds);
  }
}

function frontStair(c: number) {
  const end = LAND + (STEPS - 1) * TREAD, gy = ground(c, end), r = (FLOOR - gy) / STEPS, a = c - HALF, b = c + HALF;
  deck(a, b, LAND, gy);
  flight(c, STAIR, LAND, STEPS, gy);
  if (g.lod > 1) return;
  if (!g.lod) {
    const n = g.close ? 6 : 3, top = FLOOR - 0.25;
    for (let i = 0; i < n; i++) {
      const y = top - (i * (top - gy)) / n, hgt = ((top - gy) / n) * 0.72;
      g.use(POST, 0.82 + hash(i, 4.4) * 0.12);
      for (const x of [a + 0.02, b - 0.04]) g.cube(x, x + 0.02, y - hgt, y, 0, LAND - 0.06, 0, L | R | T);
    }
  }
  for (const d of [-1, 1]) {
    const x = c + d * (HALF - 0.05), o = LAND - 0.08, foot = end - 0.12, low = gy + r;
    newel(x, o, FLOOR - 0.2, FLOOR + 0.96); newel(x, foot, gy - 0.2, low + 0.96);
    if (!g.lod) g.use(POST).cube(x - 0.03, x + 0.03, FLOOR, FLOOR + 0.92, 0, 0.04, 0, L | R);
    guard([x, FLOOR, 0.03], [x, FLOOR, o]);
    guard([x, FLOOR, o], [x, low, foot]);
  }
}

const rearFrame = (e: Edge) => edgeAB(pt2(e, BACK + REAR_W, REAR_D / 2 + 0.05), pt2(e, BACK + REAR_W, REAR_D / 2 - 0.95));

function rearStair(e: Edge) {
  const a = BACK - REAR_W, b = BACK + REAR_W, gy = ground(BACK, 0.6);
  deck(a, b, REAR_D, gy);
  if (g.lod < 2) {
    const o = REAR_D - 0.08;
    newel(b - 0.07, o, FLOOR - 0.2, FLOOR + 0.98); newel(a + 0.07, o, FLOOR - 0.2, FLOOR + 0.98);
    guard([a + 0.07, FLOOR, 0.03], [a + 0.07, FLOOR, o]);
    guard([b - 0.07, FLOOR, o], [a + 0.07, FLOOR, o]);
  }
  on(rearFrame(e));
  const end = (REAR_STEPS - 1) * TREAD, low = ground(0, end), r = (FLOOR - low) / REAR_STEPS, x = 0.13 - REAR_D / 2;
  flight(0, REAR_D / 2 - 0.1, 0, REAR_STEPS, low);
  if (g.lod < 2) g.use(CONC, 0.92).cube(-0.75, 0.6, low - 0.3, low + 0.05, end - 0.35, end + 2.4, 0.012, L | R | T);
  if (g.lod < 2) {
    newel(x, end - 0.1, low - 0.2, low + r + 0.98);
    guard([x, FLOOR, -0.07], [x, low + r, end - 0.1]);
  }
  on(e);
}

function hood(c: number) {
  const h = 0.82, y = FLOOR + 2.5, rise = 0.5, out = 1.0, over = 0.08, k = rise / h;
  g.use(TRIM).cube(c - h, c + h, y - 0.14, y, 0, out - 0.08, 0.008, L | R | B | T);
  g.use(WALL).poly([[c - h + 0.05, y - 0.02], [c + h - 0.05, y - 0.02], [c, y + rise - 0.02]], out - 0.1);
  gableRoof(c, h + over, y - over * k + 0.1, rise + over * k, 0.12, out + 0.04, 0, 0);
  if (g.lod) return;
  g.use(TRIM);
  for (const d of [-1, 1]) {
    const x = c + d * 0.72, t = y - 0.14;
    g.box(x - 0.04, x + 0.04, t - 0.75, t, 0, 0.08, 0.006, L | R | B);
    g.cube(x - 0.04, x + 0.04, t - 0.08, t, 0.08, 0.82, 0.006, L | R | B);
    g.bar([x, t - 0.66, 0.06], [x, t - 0.06, 0.66], 0.07, 0.08);
  }
}

function backHood(c: number) {
  const a = c - 0.7, b = c + 0.7, y = FLOOR + 2.3, D = 0.75, k = 0.3;
  g.use(TRIM).cheek([[0, y + D * 0.35], [D, y], [D, y + 0.1], [0, y + D * 0.35 + 0.1]], a, b);
  shingles([[a, y + D * 0.35 + 0.106, 0], [b, y + D * 0.35 + 0.106, 0], [b, y + 0.106, D], [a, y + 0.106, D]]);
  if (g.lod) return;
  g.use(TRIM);
  for (const x of [a + 0.08, b - 0.08]) g.bar([x, y - k, 0.02], [x, y + 0.08, D - 0.2], 0.06, 0.07);
}

function trimWall(len: number, long: boolean, gap?: number) {
  if (g.lod > 1) { g.use(FOUND).front(0, len, -0.5, PLINTH, 0.05); return; }
  g.use(TRIM);
  const runs = gap === undefined ? [[-0.05, len + 0.05]] : [[-0.05, gap - HATCH_W - 0.07], [gap + HATCH_W + 0.07, len + 0.05]];
  if (g.lod) { g.front(0, len, EAVE - 0.16, EAVE + 0.04, 0.03); for (const [a, b] of runs) g.front(Math.max(0, a), Math.min(len, b), PLINTH - 0.02, PLINTH + 0.08, 0.04); return; }
  for (const [a, b] of runs) g.run(a, b, [[0, PLINTH - 0.03], [0.05, PLINTH - 0.03], [0.05, PLINTH + 0.06], [0, PLINTH + 0.1]], gap !== undefined);
  g.box(-0.02, 0.11, PLINTH + 0.08, EAVE - 0.16, -0.02, 0.02, 0, R); g.box(len - 0.11, len + 0.02, PLINTH + 0.08, EAVE - 0.16, -0.02, 0.02, 0, L);
  g.box(-0.025, len + 0.025, EAVE - 0.16, EAVE + 0.04, -0.025, 0.025, 0, B | (long ? T : 0));
}

function cellar(host: CW.Host, c: number) {
  CW.window(host, { s0: c - 0.4, s1: c + 0.4, y0: 0.2, y1: 0.56 }, { kind: 'awning', grid: [3, 1], mount: 'open', depth: 0.12, reveal: { s: SURF.concrete, c: 0x77736c }, frame: TRIM, frameW: 0.04, muntin: 0.025, sill: 'slim', trim: CONC, lit: 0.05 });
}

function hatch() {
  const a = HATCH - HATCH_W, b = HATCH + HATCH_W, y0 = HATCH_Y, y1 = HATCH_TOP, D = -0.16, w = 0.07;
  if (g.lod > 1) { g.use(DARK).front(a, b, y0, y1, 0.06); return; }
  g.use(paint(0x1d1c1b)).front(a, b, y0, y1, D);
  g.use(paint(0x5c5852, SURF.concrete)).ring(a, b, y0, y1, 0, 0, D, true, 0.8, 0.3);
  g.use(TRIM);
  if (g.lod) { g.frame(a - w, b + w, y0 - 0.1, y1 + w, w, 0.03, 0, 1, L | R | T, 0, false); return; }
  g.box(a - w, a, y0 - 0.3, y1, 0, 0.03, 0.005, L | R); g.box(b, b + w, y0 - 0.3, y1, 0, 0.03, 0.005, L | R);
  g.box(a - w - 0.02, b + w + 0.02, y1, y1 + w, 0, 0.04, 0.005);
  g.use(paint(0x2e2b28));
  const n = g.close ? 6 : 1;
  for (let i = 0; i < n; i++) { const x = a + ((b - a) * i) / n; g.use(paint(0x34302c), 0.9 + hash(i, 8) * 0.2).front(x + 0.004, x + (b - a) / n - 0.004, y0, y1, D + 0.01, 0.6); }
  g.use(paint(0x3a3631));
  for (const y of [y0 + 0.22, y1 - 0.2]) {
    g.box(a + 0.03, b - 0.03, y, y + 0.09, D + 0.01, D + 0.03, 0);
    if (g.close) g.use(DARK).box(a + 0.02, a + 0.3, y + 0.03, y + 0.06, D + 0.03, D + 0.04, 0);
    g.use(paint(0x3a3631));
  }
}

function porchLamp(s: number, y: number) {
  if (g.lod) return;
  const iron = paint(0x2c2b29, SURF.metal);
  g.use(iron).box(s - 0.07, s + 0.07, y - 0.15, y + 0.15, 0, 0.025, 0.008);
  g.box(s - 0.03, s + 0.03, y + 0.06, y + 0.1, 0.02, 0.14, 0);
  const o = 0.15;
  g.lathe(s, o, [[0.085, y + 0.07], [0.085, y + 0.09], [0.03, y + 0.14], [0, y + 0.14]], 10);
  g.use(paint(0xffd9a6, SURF.lamp)).lathe(s, o, [[0, y - 0.13], [0.045, y - 0.12], [0.06, y - 0.08], [0.06, y + 0.07]], 10);
  if (!g.close) return;
  g.use(iron).lathe(s, o, [[0.066, y - 0.03], [0.066, y - 0.015]], 10);
  for (let i = 0; i < 4; i++) { const t = i * 1.5708 + 0.785, x = Math.cos(t) * 0.066, z = Math.sin(t) * 0.066; g.bar([s + x, y - 0.1, o + z], [s + x, y + 0.07, o + z], 0.01); }
}

function chimney() {
  const s = along(g.e, GX + 2.1), o = -2.9, top = 8.5, w = 0.22;
  g.use(BRICK).cube(s - w, s + w, 5.4, top, o - w, o + w, 0, L | R | T);
  if (g.lod > 1) return;
  g.use(BRICK, 0.93).cube(s - w - 0.04, s + w + 0.04, top - 0.24, top - 0.08, o - w - 0.04, o + w + 0.04, 0);
  if (g.lod) return;
  g.use(BRICK, 0.96).cube(s - w - 0.02, s + w + 0.02, top - 0.32, top - 0.24, o - w - 0.02, o + w + 0.02, 0);
  g.use(CONC).cube(s - w - 0.02, s + w + 0.02, top, top + 0.06, o - w - 0.02, o + w + 0.02, 0.01);
  g.use(paint(0x9a5a40)).cube(s - 0.11, s + 0.11, top + 0.06, top + 0.28, o - 0.11, o + 0.11, 0, L | R);
  g.use(DARK); flat(s - 0.11, s + 0.11, top + 0.27, o - 0.11, o + 0.11, 1);
  const y = (q: number) => EAVE - q * PITCH;
  g.use(GREY, 0.8).quad([s - w - 0.08, y(o + w + 0.1) + 0.03, o + w + 0.1, s + w + 0.08, y(o + w + 0.1) + 0.03, o + w + 0.1, s + w + 0.08, y(o - w - 0.1) + 0.03, o - w - 0.1, s - w - 0.08, y(o - w - 0.1) + 0.03, o - w - 0.1], 0, 1, 0.5);
}

function spout(s: number) {
  if (g.lod > 1) return;
  const gy = ground(s, 0.3), o = 0.1, top = EAVE - 0.42;
  g.use(TRIM, 1.25);
  const path: P3[] = [[s, top, 0.47], [s, top - 0.12, 0.47], [s, top - 0.5, o], [s, gy + 0.32, o], [s, gy + 0.12, o + 0.3]];
  for (let i = 0; i < path.length - 1; i++) g.bar(path[i], path[i + 1], 0.09, 0.07, 1, g.close);
  if (g.lod) return;
  g.use(TRIM);
  for (const y of [1.2, 2.6]) g.box(s - 0.06, s + 0.06, y, y + 0.04, 0, o + 0.045, 0, L | R);
  g.use(CONC).cheek([[0.15, gy - 0.1], [0.8, gy - 0.1], [0.8, gy + 0.04], [0.15, gy + 0.08]], s - 0.15, s + 0.15, 1, true);
}

function draw(k: MassSite) {
  const p = plans.get(k.model);
  if (!p) return;
  K = k; WALL = k.detail.style.wall; ROOF = k.detail.style.roof;
  for (const side of SIDES) {
    const e = p.w[side].e, long = side === 'S' || side === 'N';
    on(e);
    const host = CW.on(k, p.w[side]);
    trimWall(e.len, long, side === 'N' ? HATCH : undefined);
    for (const q of WINDOWS) if (q.side === side) windows(host, q);
    for (const [sd, x] of CELLAR) if (sd === side) cellar(host, x);
    if (long) {
      crossGable(host, side === 'S');
      for (const x of spouts(e.len)) spout(x);
      if (side === 'N') hatch();
    } else if (side === 'W') windows(host, { side, c: e.len / 2, n: 2, w: 0.55, h: 1.15, upper: [3, 1] }, EAVE + 1.6, 'cut');
    else windows(host, { side, c: e.len / 2, n: 1, w: 0.7, h: 1.1 }, EAVE + 1.6, 'cut');
  }
  on(p.w.S.e); chimney();
  on(p.w.W.e);
  const c = p.door.s;
  door(c, false); frontStair(c); hood(c);
  k.castLight(at(g.e, c, g.base + FLOOR + 2.0, 0.9), { color: 0xffd6a0, intensity: 1.2, range: 7 });
  Signs.lettering(Signs.frame(k, g.e), '610', c - 1.15, FLOOR + 1.95, { face: 'bold', h: 0.13, color: 0x2a2826, on: WALL });
  if (!g.lod) Craft.extra(Craft.frame(k, g.e), [c, FLOOR, 0.4], 'mat');
  on(p.w.E.e);
  door(BACK, true); rearStair(p.w.E.e); backHood(BACK);
  porchLamp(BACK + 0.85, FLOOR + 1.85);
  Lights.wash(Lights.frame(k, g.e), BACK + 0.85, FLOOR + 1.85, 0.3, { color: 0xffd6a0, range: 3.5 });
  weather(p);
}

function collide(k: MassSite) {
  const p = plans.get(k.model);
  if (!p) return;
  K = k;
  on(p.w.W.e);
  const c = p.door.s, end = LAND + (STEPS - 1) * TREAD, gy = ground(c, end);
  g.ramp(c - HALF, c + HALF, FLOOR, FLOOR, 0, LAND);
  g.ramp(c - STAIR, c + STAIR, FLOOR, gy, LAND, end + 0.2);
  g.solid(c - HALF, c - HALF + 0.1, gy - 0.5, FLOOR + 0.9, 0, LAND); g.solid(c + HALF - 0.1, c + HALF, gy - 0.5, FLOOR + 0.9, 0, LAND);
  const e = p.w.E.e, a = BACK - REAR_W, b = BACK + REAR_W;
  on(e);
  g.ramp(a, b, FLOOR, FLOOR, 0, REAR_D);
  const low = ground(BACK, 0.6);
  g.solid(a, a + 0.1, low - 0.5, FLOOR + 0.9, 0, REAR_D); g.solid(a, b, low - 0.5, FLOOR + 0.9, REAR_D - 0.1, REAR_D);
  on(rearFrame(e));
  const run = (REAR_STEPS - 1) * TREAD;
  g.ramp(-0.5, 0.5, FLOOR, ground(0, run), 0, run + 0.2);
}

function dress(k: SiteKit) {
  const p = plans.get(k.raw.model);
  if (!p) return;
  const of = (s: Side) => k.walls.find((q) => q.raw === p.w[s]);
  const w = of('W'), e = of('E'), n = of('N');
  if (w) { P.lantern(w, p.door.s + 1.1, FLOOR + 1.75, { over: true }); P.mailbox(w, p.door.s - 1.15, FLOOR + 1.5, { over: true }); }
  if (e) P.vent(e, 4.6, 2.9, { kind: 'hood' });
  if (n) {
    const [qx, , qz] = n.at(9.4, 0, 0.3), qy = k.groundAt(qx, qz);
    P.meter(n, 9.4, qy + 0.6, { kind: 'gas', ground: qy });
  }
}

export default site({
  id: 'osm:way/618536018',
  style(st) { st.bands = false; st.cornice = 0; st.plinthH = 0; st.feat = new Set(['no_sign', 'no_porch', 'no_clutter']); },
  arrange, draw, collide, build: dress,
});
