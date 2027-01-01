
import { rngFrom } from '../site.ts';
import { growSet } from '../exterior/planting-grow.ts';
import { isSet } from '../exterior/planting-pack.ts';

export type Rect = [number, number, number, number];
export type Cells = Record<string, Rect>;
type V = [number, number, number];
import { reworked } from '../climb/shrub-b/index.ts';
import { WILD, WILD_KINDS, WILD_SIZE } from '../climb/lamps/index.ts';
import { BROAD_KINDS, BROAD_SIZE, SOURCE, broaden, isBroad, type BroadKind } from './seams-plants-broad.ts';

export const KINDS = ['boxwood', 'yew', 'viburnum', 'privet', 'hydrangea', 'hedge_box', 'hedge_yew', 'marigold', 'shasta', 'cone', 'annual', 'salvia', 'hosta', 'hosta_pale', 'fern', 'reed', 'fountain', 'ivy', 'ivy_wide', 'ivy_tall', 'cover', 'trail', 'drift_marigold', 'drift_shasta', 'drift_cone', 'drift_annual', 'drift_salvia', 'bed_mix_a', 'bed_mix_b', ...WILD_KINDS, ...BROAD_KINDS] as const;
export type Kind = (typeof KINDS)[number];

export interface Grown { pos: Float32Array; nor: Float32Array; uv: Float32Array; tint: Float32Array; look: Float32Array; idx: Uint32Array }
export interface Growth { kind: Kind; lods: Grown[] }

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const UP: V = [0, 1, 0];
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;

interface Card {
  gain?: V | number;
  paint?: number;
  sway?: number;
  own?: number;
  bend?: number;
  segs?: number;
  fold?: number;
  dark?: number;
  gloss?: number;
}

export class Grower {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; tint: number[] = []; look: number[] = []; idx: number[] = [];
  r: () => number;
  cells: Cells;
  out: (p: V) => V = (p) => norm([p[0], p[1] * 0.8 + 0.2, p[2]]);
  open: (p: V) => number = (p) => clamp(0.35 + p[1] * 1.2);
  sway = 0.02;
  gain: V = [1, 1, 1];
  gloss = 0.3;
  constructor(cells: Cells, seed: number) { this.cells = cells; this.r = rngFrom(seed); }

  u(a = 0, b = 1) { return a + (b - a) * this.r(); }
  pick<T>(l: readonly T[]) { return l[Math.floor(this.r() * l.length)]; }
  rnd(k = 1): V { return [(this.r() - 0.5) * 2 * k, (this.r() - 0.5) * 2 * k, (this.r() - 0.5) * 2 * k]; }
  rect(c: string) { const q = this.cells[c]; if (!q) throw new Error(`planting atlas lacks ${c}`); return q; }
  aspect(c: string) { const q = this.rect(c); return (q[2] - q[0]) / (q[3] - q[1]); }

  vert(p: V, n: V, u: number, v: number, g: V, paint: number, sway: number, open: number, gloss: number) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.tint.push(g[0], g[1], g[2], paint); this.look.push(sway, open, gloss);
    return this.pos.length / 3 - 1;
  }
  vary(a = 0.12, w = 0.07): V { const k = this.u(1 - a, 1 + a), t = this.u(-w, w); return [k * (1 + t), k, k * (1 - t)]; }

  card(c: string, o: V, dir: V, len: number, face: V, opt: Card = {}, wide = 1) {
    const [u0, v0, u1, v1] = this.rect(c);
    const d = norm(dir);
    let s = cross(d, face);
    if (dot(s, s) < 1e-4) s = cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0]);
    s = norm(s);
    const f = cross(s, d), half = (len * this.aspect(c) * wide) / 2;
    const g0 = opt.gain ?? this.vary(), g: V = typeof g0 === 'number' ? [g0, g0, g0] : g0;
    const segs = opt.segs ?? 1, fold = opt.fold ?? 0, cols = fold ? 3 : 2, bend = opt.bend ?? 0, own = opt.own ?? 0.35, dark = opt.dark ?? 0.8;
    const amp = opt.sway ?? this.sway, flip = !fold && this.r() < 0.5, base = this.pos.length / 3;
    let p = o, along = d;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      if (i) { along = norm(add(d, f, -bend * (t - 0.5 / segs) * 2)); p = add(p, along, len / segs); }
      const n = cross(s, along), shade = dark + (1 - dark) * Math.min(1, t * 1.6);
      for (let j = 0; j < cols; j++) {
        const x = (j / (cols - 1)) * 2 - 1;
        const q = add(add(p, s, x * half), n, Math.abs(x) * fold * half);
        let sn = fold ? norm(add(n, s, -x * fold * 1.5)) : n;
        const vol = this.out(q);
        if (dot(sn, vol) < 0) sn = mul(sn, -1);
        const sw = amp * (0.35 + 0.65 * t) * clamp(0.3 + q[1] * 1.2, 0.3, 1.3) + 0.0005;
        const uu = (flip ? -x : x) * 0.5 + 0.5;
        this.vert(q, norm(mix(vol, sn, own)), u0 + (u1 - u0) * uu, v1 + (v0 - v1) * t, [g[0] * this.gain[0] * shade, g[1] * this.gain[1] * shade, g[2] * this.gain[2] * shade], opt.paint ?? 0, sw, this.open(q), opt.gloss ?? this.gloss);
        if (i && j) { const e = base + i * cols + j; this.idx.push(e - cols - 1, e - cols, e, e - cols - 1, e, e - 1); }
      }
    }
  }
  patch(c: string, p: V, dir: V, size: number, face: V, opt: Card = {}) {
    const len = size / Math.max(1, this.aspect(c));
    this.card(c, add(p, norm(dir), -len / 2), dir, len, face, { dark: 0.95, ...opt });
  }
  stem(a: V, b: V, r: number) {
    const [u0, v0, u1, v1] = this.rect('stem'), u = u0 + (u1 - u0) * 0.25, v = (v0 + v1) / 2;
    const d = norm(add(b, a, -1)), s = norm(cross(d, [0.3, 0.1, 1])), t = cross(d, s), base = this.pos.length / 3;
    for (let i = 0; i < 3; i++) {
      const n = norm(add(mul(s, Math.cos(i * 2.094)), t, Math.sin(i * 2.094)));
      for (const [p, k] of [[a, 1], [b, 0.6]] as [V, number][]) {
        const sw = this.sway * clamp(0.3 + p[1] * 1.2, 0.3, 1.3) + 0.0005;
        this.vert(add(p, n, r * k), mix(n, this.out(p), 0.5), u, v, [0.75, 0.75, 0.75], 0, sw, this.open(p), 0);
      }
    }
    for (let i = 0; i < 3; i++) { const x = base + i * 2, y = base + ((i + 1) % 3) * 2; this.idx.push(x, y, y + 1, x, y + 1, x + 1); }
  }
  limb(a: V, b: V, r0: number, r1: number, sides = 5) {
    const [u0, v0, u1, v1] = this.rect('bark'), d = norm(add(b, a, -1)), s = norm(cross(d, [0.2, 0.1, 1])), t = cross(d, s), base = this.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const n = add(mul(s, Math.cos((i / sides) * TAU)), t, Math.sin((i / sides) * TAU)), u = u0 + ((u1 - u0) * i) / sides;
      this.vert(add(a, n, r0), n, u, v1, [0.9, 0.9, 0.9], 0, -0.0005, this.open(a), 0);
      this.vert(add(b, n, r1), n, u, v0, [0.9, 0.9, 0.9], 0, -0.0005, this.open(b), 0);
      if (i) { const e = base + i * 2; this.idx.push(e - 2, e, e + 1, e - 2, e + 1, e - 1); }
    }
  }
  shell(c: string, nu: number, nv: number, at: (u: number, v: number) => V, shade = 0.7) {
    const [u0, v0, u1, v1] = this.rect(c), e = 0.01, du = (u1 - u0) * 0.5, dv = (v1 - v0) * 0.5;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const ou = u0 + (u1 - u0) * (e + this.u(0, 0.47)), ov = v0 + (v1 - v0) * (e + this.u(0, 0.47));
      const k = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
        const p = at((i + a) / nu, (j + b) / nv), g = shade;
        return this.vert(p, this.out(p), ou + a * du, ov + b * dv, [this.gain[0] * g, this.gain[1] * g, this.gain[2] * g], 0, 0.0005, this.open(p) * 0.8, 0.1);
      });
      this.idx.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    }
  }
  done(): Grown {
    const f = (a: number[]) => Float32Array.from(a);
    return { pos: f(this.pos), nor: f(this.nor), uv: f(this.uv), tint: f(this.tint), look: f(this.look), idx: Uint32Array.from(this.idx) };
  }
}

function dome(g: Grower, R: number, H: number, lump = 0.1, box = 2, waist = 0.35) {
  const ph = [g.u(0, 6), g.u(0, 6), g.u(0, 6)], cy = H * waist, up = H - cy;
  const lobe = (d: V) => Math.sin(d[0] * 4.1 + d[1] * 2.3 + ph[0]) + Math.sin(d[2] * 4.7 - d[1] * 3.1 + ph[1]) * 0.8 + Math.sin(d[0] * 8 - d[2] * 7 + ph[2]) * 0.4, bump = (d: V) => 1 + lump * lobe(d) * 0.6;
  const squ = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / box);
  const at = (d: V, k = 1): V => {
    const b = bump(d) * k, y = d[1] >= 0 ? cy + squ(d[1]) * up * b : Math.max(0.02, cy + d[1] * (cy + 0.25 * H));
    const w = d[1] >= 0 ? 1 : 1.05;
    return [squ(d[0]) * R * b * w, y, squ(d[2]) * R * b * w];
  };
  const depth = (p: V) => { const y = p[1] - cy; return Math.hypot(p[0] / R, Math.max(y, 0) / up, p[2] / R); };
  const dirOf = (p: V): V => norm([p[0] / R, (p[1] - cy) / up, p[2] / R]);
  g.out = (p) => norm(add(norm([p[0] / R, Math.max(p[1] - cy * 0.7, -0.1) / up, p[2] / R]), [1.5 * lump * Math.sin(p[2] * 6 + ph[1] + p[1] * 3), 0.3, 1.5 * lump * Math.sin(p[0] * 6 + ph[0] - p[1] * 3)]));
  g.open = (p) => { const d = dirOf(p); return clamp(clamp((depth(p) / bump(d) - 0.6) / 0.45) * clamp(0.5 + (p[1] / H) * 1.2) * (0.9 + lobe(d) * lump)); };
  const dirs = (n: number, low = -0.25) => Array.from({ length: n }, (_, i): V => {
    const y = clamp(low + ((1 - low) * (i + g.r())) / n, -1, 1), a = i * 2.39996 + g.u(-0.3, 0.3), r = Math.sqrt(1 - y * y);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  const core = (c: string, k: number, n: number, shade = 0.65, rows = Math.max(3, n >> 1)) => g.shell(c, n, rows, (u, v) => {
    const e = -0.3 + v * (Math.PI / 2 + 0.3), a = u * TAU;
    const p = at([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], k);
    return v === 0 ? [p[0], 0, p[2]] : p;
  }, shade);
  return { at, dirs, core };
}
type Dome = ReturnType<typeof dome>;

function sprays(g: Grower, D: Dome, cells: string[], n: number, len: number, o: Card & { lift?: number; lean?: number; low?: number; deep?: number; vary?: number } = {}) {
  const lean = o.lean ?? 0.9, lift = o.lift ?? 0.5, deep = o.deep ?? 0.8;
  for (const d of D.dirs(n, o.low ?? -0.25)) {
    const L = len * g.u(0.8, 1.2), tip = D.at(d, g.u(0.97, 1.06)), nrm = g.out(tip);
    let t = norm(add(mul(UP, lift), g.rnd(0.8))); t = norm(add(t, nrm, -dot(t, nrm)));
    const dir = norm(mix(nrm, t, lean));
    const root = add(tip, dir, -L * deep);
    g.card(g.pick(cells), root, dir, L, norm(add(nrm, g.rnd(o.vary ?? 0.5))), o);
  }
}
function clumps(g: Grower, D: Dome, cells: string[], n: number, size: number, o: Card & { low?: number; k?: number; vary?: number; cross?: boolean } = {}) {
  for (const d of D.dirs(n, o.low ?? -0.25)) {
    const p = D.at(d, (o.k ?? 0.95) * g.u(0.93, 1.05)), nrm = norm(add(g.out(p), g.rnd(o.vary ?? 0.35)));
    let up = norm(add(UP, nrm, -nrm[1])); if (Math.abs(nrm[1]) > 0.97) up = norm([g.u(-1, 1), 0, 1]);
    g.patch(g.pick(cells), p, add(up, g.rnd(0.4)), size * g.u(0.85, 1.15), nrm, o);
    if (o.cross) g.patch(g.pick(cells), add(p, nrm, -size * 0.15), nrm, size * 0.7, norm(add(up, g.rnd(0.8))), o);
  }
}

type Gen = (g: Grower, l: number) => void;
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];

function hedge(g: Grower, l: number, cells: string[], mat: string, core: string) {
  const W = 0.46, H = 0.96, Lh = 1, r = 0.2;
  const per = 2 * (H - r) + 2 * (W - r) + Math.PI * r;
  const sec = (u: number, inset = 0): [number, number, number, number] => {
    let t = u * per;
    const sg = t < per / 2 ? 1 : -1; if (sg < 0) t = per - t;
    const k = r - inset;
    if (t < H - r) return [sg * (W - inset), t, sg, 0];
    t -= H - r;
    if (t < (Math.PI * r) / 2) { const a = t / r; return [sg * (W - r + Math.cos(a) * k), H - r + Math.sin(a) * k, sg * Math.cos(a), Math.sin(a)]; }
    return [sg * Math.max(0, W - r - (t - (Math.PI * r) / 2)), H - inset, 0, 1];
  };
  g.out = (p) => norm([p[0] / W, Math.max(0, p[1] - 0.45) * 2.2 + 0.35, p[2] * clamp((Math.abs(p[2]) - 1.02) * 5, 0, 0.6)]);
  g.open = (p) => clamp(0.4 + p[1] * 0.7);
  g.sway = 0.006;
  const n = by(l, 14, 10, 8), m = by(l, 8, 5, 3), k = 0.05;
  g.shell(core, n, m, (u, v) => { const [x, y] = sec(u, k); return [x, y, (v * 2 - 1) * Lh]; }, 0.75);
  for (const e of [-1, 1]) g.shell(core, 8, 1, (u, v) => { const [x, y] = sec(u, k); return v ? [x, y, e * Lh] : [0, 0.45, e * Lh]; }, 0.75);
  const calm = () => g.vary(0.07, 0.04);
  const spot = (i: number, sal: number): [V, V] => {
    const z = (((i * 0.7548777 + sal) % 1) * 2 - 1) * (Lh + 0.02), [x, y, nx, ny] = sec((0.04 + ((i * 0.618034 + sal) % 1) * 0.92));
    return [[x, y, z], [nx, ny, 0]];
  };
  const mats = by(l, 110, 70, 30), size = by(l, 0.4, 0.48, 0.62);
  for (let i = 0; i < mats; i++) {
    const [p, nn] = spot(i, 0.1);
    if (p[1] < 0.15) p[1] = 0.15 + (p[1] % 0.1);
    g.patch(mat, add(p, nn, -0.02), add(UP, [0, 0, 0.6 + g.u(-1, 1) * 2]), size * g.u(0.9, 1.1), norm(add(nn, g.rnd(0.2))), { own: 0.2, gain: calm(), segs: l === 0 ? 2 : 1, bend: 0.12, gloss: 0.3 });
  }
  for (const e of [-1, 1]) for (let i = 0; i < by(l, 9, 6, 3); i++) g.patch(mat, [g.u(-0.3, 0.3), g.u(0.2, 0.8), e * (Lh + 0.03)], UP, 0.4, norm([g.u(-.2, .2), 0.1, e]), { gain: calm() });
  const N = by(l, 700, 160, 24), len = by(l, 0.17, 0.26, 0.4);
  for (let i = 0; i < N; i++) {
    const [p, nn] = spot(i, 0.37);
    if (p[1] < 0.12) continue;
    let t = norm(add([0, 0.7, 0], g.rnd(1))); t = norm(add(t, nn, -dot(t, nn)));
    const dir = norm(mix(nn, t, g.u(0.55, 0.8))), L = len * g.u(0.85, 1.15);
    g.card(g.pick(cells), add(p, dir, -L * 0.65), dir, L, norm(add(nn, g.rnd(0.6))), { own: 0.25, gain: calm(), dark: 0.9 });
  }
}

function mound(g: Grower, l: number, R: number, H: number, bloom: string, one: string | null, leaf: string[], full = 1) {
  g.gloss = 0.15;
  const D = dome(g, R, H, 0.16, 2.2, 0.3), open = g.open;
  g.open = (p) => 0.4 + 0.6 * open(p);
  if (l < 2) D.core('herb_core', 0.74, by(l, 10, 8), 0.7);
  sprays(g, D, leaf, by(l, 36, 10, 0), R * by(l, 0.6, 0.85), { low: -0.45, lean: 0.7, lift: 0.4, deep: 0.75 });
  clumps(g, D, [bloom], Math.round(by(l, 70, 22, 9) * full), R * by(l, 0.62, 0.95, 1.5), { paint: 1, low: -0.35, k: by(l, 1.02, 1.02, 0.9), cross: l === 0, own: 0.3, gloss: 0.1 });
  if (one && l === 0) clumps(g, D, [one], 26, R * 0.24, { paint: 1, low: -0.2, k: 1.1, vary: 0.4, own: 0.6, segs: 2, bend: 0.35, gloss: 0.1 });
}

function drift(g: Grower, l: number, H: number, bloom: string, leaf: string[], full = 1) {
  const R = 0.62;
  g.gloss = 0.15;
  const D = dome(g, R, H, 0.2, 2.4, 0.4), open = g.open, out = g.out;
  g.open = (p) => 0.45 + 0.55 * open(p);
  g.out = (p) => norm(add(out(p), [0, 0.35, 0]));
  const n = Math.round(by(l, 100, 24, 8) * full);
  if (l < 2) D.core('herb_core', 0.78, by(l, 10, 6), 0.7, by(l, 4, 2));
  sprays(g, D, leaf, Math.round(by(l, 34, 8, 2) + (1 - full) * by(l, 60, 16, 4)), by(l, 0.26, 0.36, 0.6), { low: -0.45, lean: 0.7, lift: 0.4, deep: 0.75 });
  if (l < 2) clumps(g, D, [bloom], n, by(l, 0.26, 0.42), { paint: 1, low: -0.35, k: 1, cross: false, own: 0.3, gloss: 0.1 });
  else {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + g.u(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), top = i % 3 === 0, r = top ? 0.3 : 0.75;
      g.patch(bloom, [c * R * r, H * (top ? 0.85 : 0.5), s * R * r], top ? [s, 0.1, -c] : UP, top ? 0.95 : Math.max(0.6, H * 1.25), top ? [c * 0.3, 1, s * 0.3] : [c, 0.45, s], { paint: 1, own: 0.2, gloss: 0.1 });
    }
  }
}

function rosette(g: Grower, l: number, c: string) {
  g.gloss = 0.5;
  g.out = (p) => norm([p[0] * 0.8, 0.6, p[2] * 0.8]);
  g.open = (p) => clamp(0.3 + p[1] * 2.2 + Math.hypot(p[0], p[2]) * 0.5);
  const rings = by(l, [[13, 0.25, 0.36], [12, 0.5, 0.36], [10, 0.8, 0.34], [8, 1.1, 0.3], [4, 1.35, 0.24]], [[11, 0.3, 0.4], [9, 0.75, 0.38], [5, 1.15, 0.32]], [[6, 0.4, 0.5], [3, 0.95, 0.45]]);
  for (const [n, e, L] of rings) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + g.u(-0.25, 0.25) + e * 3, el = e + g.u(-0.1, 0.1), c0 = Math.cos(a), s0 = Math.sin(a);
    const rr = 0.26 - e * 0.17, o: V = [c0 * rr, 0.12 + e * 0.17, s0 * rr];
    if (l === 0) g.stem([c0 * 0.03, 0, s0 * 0.03], o, 0.012);
    g.card(c, o, [c0 * Math.cos(el), Math.sin(el), s0 * Math.cos(el)], L * g.u(0.85, 1.15), norm([c0 * Math.sin(el) + g.u(-.2, .2), Math.cos(el), s0 * Math.sin(el)]), { segs: by(l, 4, 2, 1), bend: by(l, 0.7, 0.5, 0), fold: by(l, 0.22, 0, 0), own: 0.6, dark: 0.75 }, 1.15);
  }
}

function grasses(g: Grower, l: number, tall: boolean) {
  g.gain = [0.85, 1.08, 0.95];
  g.sway = 0.05; g.gloss = 0.1;
  const H = tall ? 0.95 : 0.7, R = tall ? 0.14 : 0.18;
  g.out = (p) => norm([p[0], p[1] * 0.6 + 0.15, p[2]]);
  g.open = (p) => clamp(0.2 + (p[1] / H) * 1.1);
  const n = by(l, 34, 12, 5);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, r = R * Math.sqrt(g.r()), c = Math.cos(a), sn = Math.sin(a), lean = (tall ? 0.25 : 0.45) * (0.4 + r / R);
    const face: V = i % 2 ? [c, 0.1, sn] : [-sn, 0.2, c];
    g.card(tall ? 'grass_a' : 'grass_b', [c * r, -0.02, sn * r], [c * lean, 1, sn * lean], H * g.u(0.75, 1.1), add(face, g.rnd(0.3)), { segs: by(l, 3, 2, 1), bend: i % 2 ? (tall ? 0.12 : 0.4) : 0, own: 0.2, dark: 0.6, gain: g.vary(0.15) }, by(l, tall ? 1.5 : 1.1, tall ? 2 : 1.35, tall ? 2.6 : 1.55));
  }
  if (l === 0) for (let i = 0; i < 70; i++) {
    const a = g.u(0, TAU), c = Math.cos(a), sn = Math.sin(a), lean = g.u(0.1, tall ? 0.45 : 0.9);
    g.card('blade', [c * R * 0.7, 0, sn * R * 0.7], [c * lean, 1, sn * lean], H * g.u(0.6, 1.05), [-c, 0.8, -sn], { segs: 4, bend: tall ? 0.2 : 0.6, dark: 0.6 }, 0.14);
  }
  const keep = g.gain; g.gain = tall ? [0.72, 1.15, 0.9] : [0.8, 1.15, 0.9];
  const m = by(l, tall ? 11 : 10, 6, 2);
  for (let i = 0; i < m; i++) {
    const a = i * 2.39996, c = Math.cos(a), sn = Math.sin(a), lean = g.u(0.03, tall ? 0.25 : 0.8), d = norm([c * lean, 1, sn * lean]);
    const top = add([g.u(-.1, .1), 0, g.u(-.1, .1)], d, (tall ? 0.3 : 0.35) * g.u(0.7, 1.3)), face = norm(i % 2 ? [c, 0, sn] : [-sn, 0, c + 0.01]);
    g.card(tall ? 'plume_a' : 'plume_b', top, d, (tall ? 1.0 : 0.5) * g.u(0.8, 1.1) * by(l, 1, 1.05, 1.1), face, { segs: by(l, 3, 2, 1), bend: i % 2 && !tall ? 0.4 : 0, own: 0.2, dark: 0.9 }, by(l, 1, 1.3, 1.7));
  }
  g.gain = keep;
}

function uprights(g: Grower, l: number, R: number, H: number, n: number, lean: number, k = 1) {
  g.sway = 0.03;
  g.out = (p) => norm([p[0], 0.35, p[2]]);
  g.open = (p) => clamp(0.35 + p[1] / H);
  const out = g.out, open = g.open, D = dome(g, R * 0.95, H * 0.6, 0.15, 2, 0.3);
  Object.assign(g, { out, open });
  if (l < 2) D.core('herb_core', 0.8, by(l, 8, 6), 0.65);
  sprays(g, D, ['herb_a', 'herb_b'], Math.round(by(l, 30, 12, 5) * k), by(l, 0.3, 0.38, 0.55) * Math.sqrt(k), { low: -0.4, lean: 0.6, lift: 0.7, deep: 0.7 });
  const m = Math.round(n * by(l, 1, 0.5, 0.25));
  for (let i = 0; i < m; i++) {
    const a = i * 2.39996, r = R * Math.sqrt((i + 0.5) / m) * 0.8, o: V = [Math.cos(a) * r, 0, Math.sin(a) * r], d: V = [Math.cos(a) * lean * (r / R), 1, Math.sin(a) * lean * (r / R)];
    const f = g.u(0, TAU), L = H * g.u(0.8, 1.1) * (1 - 0.25 * (r / R));
    g.card('salvia', o, d, L, [Math.cos(f), 0.1, Math.sin(f)], { paint: 1, gain: g.u(0.8, 1.1), segs: by(l, 2, 1), dark: 0.9, own: 0.3 }, by(l, 1, 1.2, 1.5));
  }
}

function ivy(g: Grower, l: number, slope: number, rise: number) {
  g.sway = 0.006; g.gloss = 0.25; g.gain = [0.62, 0.74, 0.66];
  g.out = (p) => norm([p[0] * 0.15, 0.45, -1]);
  g.open = (p) => clamp(0.3 - p[2] * 3.5);
  const ph = g.u(0, 6), top = (x: number) => Math.min(3.8, rise - 0.15 + slope * x + 0.45 * Math.sin(x * 2.3 + ph) + 0.3 * Math.sin(x * 5.3 + ph * 2));
  const n = by(l, 520, 160, 40), size = by(l, 0.42, 0.7, 1.2);
  for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
    const x = g.u(-1.8, 1.8), y = g.u(0.15, 3.9), gap = top(x) - y;
    if (g.r() > (1.85 - Math.abs(x)) / 0.6 + 0.2 || gap < 0 || (gap < 0.7 && Math.sin(x * 9 + ph + y) * 0.5 + 0.5 > gap / 0.7 + 0.2)) continue;
    i++;
    const bulge = 0.06 + 0.06 * Math.sin(x * 2.5 + y * 2 + ph);
    g.patch('ivy_a', [x, y, -(bulge + g.u(0, 0.08))], [g.u(-.4, .4), 1, -0.08], size * g.u(0.8, 1.2) * (gap < 0.5 ? 0.7 : 1), norm([g.u(-.3, .3), g.u(0.1, .5), -1]), { own: 0.25 });
  }
  for (let i = 0; i < by(l, 9, 7, 4); i++) {
    const x = g.u(-1.4, 1.4), y = top(x) - 0.5;
    g.card('ivy_b', [x, y - 0.3, -0.02], [g.u(-.45, .45), 1, 0], g.u(0.9, 1.4), [0, 0.2, -1], { own: 0.25 });
  }
}

const GEN: Record<Exclude<Kind, BroadKind>, Gen> = {
  ...WILD,
  boxwood(g, l) {
    g.sway = 0.008; g.gloss = 0.5;
    const D = dome(g, 0.62, 0.95, 0.07, 2.4, 0.42);
    D.core('box_core', 0.84, by(l, 14, 10, 8));
    if (l < 2) sprays(g, D, ['box_a', 'box_b'], by(l, 520, 110), by(l, 0.24, 0.36), { lean: 0.72, lift: 0.8, deep: 0.75, low: -0.3 });
    clumps(g, D, ['box_m'], by(l, 60, 60, 26), by(l, 0.32, 0.46, 0.72), { k: 0.9, low: -0.3 });
  },
  yew(g, l) {
    g.sway = 0.012; g.gloss = 0.45;
    const D = dome(g, 0.78, 1.15, 0.16, 2.6, 0.5);
    D.core('yew_core', 0.8, by(l, 14, 10, 8));
    sprays(g, D, ['yew_a', 'yew_b'], by(l, 520, 170, 50), by(l, 0.36, 0.5, 0.8), { lean: by(l, 0.62, 0.7, 0.85), lift: 0.6, deep: by(l, 0.7, 0.75, 0.85), low: -0.4, vary: 0.6 });
  },
  viburnum(g, l) {
    g.sway = 0.025; g.gloss = 0.35;
    const D = dome(g, 0.78, 1.45, 0.3, 2, 0.55);
    if (l === 0) for (const d of D.dirs(7, 0.2)) g.limb([d[0] * 0.08, 0, d[2] * 0.08], D.at(d, 0.65), 0.02, 0.008);
    D.core('herb_core', 0.72, by(l, 12, 10, 8), 0.55);
    sprays(g, D, ['vib_a', 'vib_b'], by(l, 300, 80, 0), by(l, 0.42, 0.6), { lean: 0.6, lift: 0.7, deep: 0.72, low: -0.35, segs: by(l, 2, 1), bend: 0.2 });
    clumps(g, D, ['vib_m'], by(l, 50, 45, 28), by(l, 0.5, 0.65, 0.95), { k: 0.86, low: -0.35 });
  },
  privet(g, l) {
    g.sway = 0.02;
    const D = dome(g, 0.7, 1.2, 0.26, 2, 0.5);
    D.core('herb_core', 0.74, by(l, 12, 10, 8), 0.6);
    sprays(g, D, ['privet'], by(l, 340, 100, 34), by(l, 0.34, 0.5, 0.8), { lean: by(l, 0.6, 0.7, 0.85), lift: 0.7, deep: by(l, 0.72, 0.75, 0.85), low: -0.35 });
  },
  hydrangea(g, l) {
    g.sway = 0.025;
    const D = dome(g, 0.8, 1.3, 0.2, 2, 0.45);
    if (l === 0) for (const d of D.dirs(7, 0.2)) g.limb([d[0] * 0.08, 0, d[2] * 0.08], D.at(d, 0.65), 0.018, 0.008);
    D.core('herb_core', 0.74, by(l, 12, 10, 8), 0.55);
    sprays(g, D, ['hyd_a'], by(l, 240, 60, 0), by(l, 0.46, 0.6), { lean: 0.6, lift: 0.5, deep: 0.72, low: -0.35, segs: by(l, 2, 1), bend: 0.2 });
    clumps(g, D, ['hyd_m'], by(l, 50, 45, 28), by(l, 0.5, 0.65, 0.95), { k: 0.88, low: -0.35 });
    for (const d of D.dirs(by(l, 30, 24, 14), 0.15)) {
      const p = add(D.at(d, 1.04), g.out(D.at(d)), 0.12), n = norm(add(g.out(p), g.rnd(0.2))), size = 0.34 * g.u(0.8, 1.2) * by(l, 1, 1.1, 1.35);
      let up = add(UP, n, -n[1]); if (dot(up, up) < 0.01) up = [1, 0, 0];
      g.patch('hyd_head', p, up, size, n, { paint: 1, gain: g.u(0.85, 1.1), segs: by(l, 3, 2, 1), bend: by(l, 0.6, 0.4, 0), fold: by(l, -0.3, 0, 0), own: 0.6, gloss: 0 });
    }
  },
  hedge_box: (g, l) => hedge(g, l, ['box_a', 'box_b'], 'box_cut', 'box_core'),
  hedge_yew: (g, l) => hedge(g, l, ['yew_a', 'yew_b'], 'yew_cut', 'yew_core'),
  marigold: (g, l) => mound(g, l, 0.32, 0.4, 'marigold', 'marigold1', ['herb_b']),
  shasta: (g, l) => mound(g, l, 0.36, 0.58, 'shasta', null, ['herb_a'], 0.85),
  annual: (g, l) => mound(g, l, 0.32, 0.38, 'annual', 'peri1', ['herb_a']),
  cone: (g, l) => mound(g, l, 0.36, 0.62, 'cone', 'cone1', ['herb_b', 'herb_a']),
  drift_marigold: (g, l) => drift(g, l, 0.42, 'marigold', ['herb_b']),
  drift_shasta: (g, l) => drift(g, l, 0.6, 'shasta', ['herb_a'], 0.7),
  drift_annual: (g, l) => drift(g, l, 0.4, 'annual', ['herb_a']),
  drift_cone: (g, l) => drift(g, l, 0.66, 'cone', ['herb_b', 'herb_a']),
  drift_salvia: (g, l) => uprights(g, l, 0.52, 0.72, 16, 0.4, 1.5),
  salvia: (g, l) => uprights(g, l, 0.3, 0.6, 8, 0.45),
  bed_mix_a: () => {}, bed_mix_b: () => {},
  hosta: (g, l) => rosette(g, l, 'hosta_a'),
  hosta_pale: (g, l) => rosette(g, l, 'hosta_b'),
  fern(g, l) {
    g.sway = 0.03;
    g.out = (p) => norm([p[0], 0.5, p[2]]); g.open = (p) => clamp(0.35 + p[1] * 1.6);
    const n = by(l, 26, 14, 8);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, e = 0.85 + ((i % 5) / 4) * 0.65 + g.u(-.1, .1), c = Math.cos(a), sn = Math.sin(a);
      g.card(g.pick(['fern_a', 'fern_b']), [c * 0.04, 0, sn * 0.04], [c * Math.cos(e), Math.sin(e), sn * Math.cos(e)], g.u(0.65, 0.85), [-c, 0.6, -sn], { segs: by(l, 5, 3, 1), bend: 0.8, fold: by(l, 0.25, 0, 0), own: 0.5, dark: 0.6 }, by(l, 1.5, 1.9, 2.6));
    }
  },
  reed: (g, l) => grasses(g, l, true),
  fountain: (g, l) => grasses(g, l, false),
  ivy: (g, l) => ivy(g, l, 0, 3.4), ivy_wide: (g, l) => ivy(g, l, 0.15, 3.1), ivy_tall: (g, l) => ivy(g, l, 0.35, 3.4),
  cover(g, l) {
    g.sway = 0.003; g.gloss = 0.5;
    g.out = (p) => norm([p[0] * 0.1, 1, p[2] * 0.1]); g.open = (p) => clamp(0.3 + p[1] * 5);
    const n = by(l, 110, 44, 14);
    for (let i = 0; i < n; i++) {
      const a = g.u(0, TAU), x = ((i * 0.618) % 1) * 2.2 - 1.1, z = ((i * 0.755) % 1) * 2.2 - 1.1;
      g.patch('ivy_a', [x, g.u(0.05, 0.14), z], [Math.cos(a), g.u(0, .4), Math.sin(a)], by(l, 0.6, 0.85, 1.3), norm([g.u(-.3, .3), 1, g.u(-.3, .3)]), { own: 0.5 });
    }
  },
  trail(g, l) {
    g.sway = 0.015;
    g.out = (p) => norm([p[0], 0.2, p[2]]); g.open = () => 0.9;
    const n = by(l, 22, 12, 8);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + g.u(-.2, .2), c = Math.cos(a), sn = Math.sin(a);
      g.card('trail', [c * 0.4, 0.1, sn * 0.4], l < 2 ? [c, -0.5, sn] : [c * 0.3, -1, sn * 0.3], g.u(0.35, 0.6), [c * 0.5, 1, sn * 0.5], { segs: by(l, 4, 2, 1), bend: by(l, 0.9, 0.6, 0), own: 0.5 });
    }
  },
};

export const SIZE: Record<Kind, V> = {
  ...WILD_SIZE,
  ...BROAD_SIZE,
  boxwood: [1.3, 1.0, 1.3], yew: [1.65, 1.2, 1.65], viburnum: [1.65, 1.5, 1.65], privet: [1.45, 1.25, 1.45], hydrangea: [1.7, 1.45, 1.7],
  hedge_box: [1, 1, 2], hedge_yew: [1, 1, 2], marigold: [0.7, 0.46, 0.7], shasta: [0.78, 0.66, 0.78], cone: [0.8, 0.72, 0.8], annual: [0.7, 0.44, 0.7],
  drift_marigold: [1.35, 0.48, 1.35], drift_shasta: [1.35, 0.68, 1.35], drift_cone: [1.35, 0.76, 1.35], drift_annual: [1.35, 0.46, 1.35], drift_salvia: [1.25, 0.74, 1.25],
  salvia: [0.7, 0.62, 0.7], hosta: [1.15, 0.55, 1.15], hosta_pale: [1.15, 0.55, 1.15], fern: [1.1, 0.6, 1.1],
  reed: [0.9, 1.35, 0.9], fountain: [1.1, 0.9, 1.1], ivy: [3.2, 4, 0.3], ivy_wide: [3.2, 4, 0.3], ivy_tall: [3.2, 4, 0.3], cover: [2, 0.15, 2], trail: [1, 0.5, 1],
  bed_mix_a: [2.4, 1.4, 2.4], bed_mix_b: [2.4, 1.4, 2.4],
};

export function grow(kind: Kind, cells: Cells): Growth {
  if (isSet(kind)) return growSet(kind, cells, Grower);
  if (isBroad(kind)) { const W = SIZE[SOURCE[kind]][0]; return { kind, lods: grow(SOURCE[kind], cells).lods.map((m) => broaden(m, W / 2)) }; }
  const out = Array.from({ length: 3 }, (_, l) => {
    const g = new Grower(cells, 977 + KINDS.indexOf(kind) * 31);
    GEN[kind](g, l);
    return g.done();
  });
  return reworked(kind, cells) ?? { kind, lods: out };
}
