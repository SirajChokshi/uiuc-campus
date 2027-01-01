
import { Grower, type Cells, type Grown } from '../realism/planting-grow.ts';
import { hydrangeaGrower } from './leaf-hydrangea.ts';
import { withPainted } from './leaf-atlas.ts';
import { SHRUB_MODELS, mopheads, shrubGen, type ShrubModel } from './leaf-grow-shrubs.ts';
import { OPEN_GEN, OPEN_MODELS, type OpenModel } from './leaf-grow-open.ts';
import { VINE_GEN, VINE_MODELS, isPied, vineModels, type VineModel, type Vines } from './leaf-grow-vines.ts';
import { MORE_GEN, MORE_MODELS, type MoreModel } from './leaf-grow-more.ts';

type V = [number, number, number];
export type LeafModel = 'leaf_box' | 'leaf_yew' | 'leaf_loose' | 'leaf_privet' | 'leaf_hydrangea' | 'leaf_hosta' | 'leaf_hosta_pale' | 'leaf_tall' | 'leaf_rose' | 'leaf_column' | 'leaf_spruce' | 'leaf_juniper' | 'leaf_cube' | 'leaf_mat' | 'leaf_sapling' | MoreModel | ShrubModel | OpenModel | VineModel;
export const LEAF_MODELS: Record<LeafModel, { size: V; lum: number; casts: boolean; ref?: number }> = {
  leaf_box: { size: [1.3, 1.0, 1.3], lum: 0.075, casts: true },
  leaf_yew: { size: [1.7, 1.2, 1.7], lum: 0.055, casts: true },
  leaf_loose: { size: [1.7, 1.5, 1.7], lum: 0.085, casts: true },
  leaf_privet: { size: [1.5, 1.25, 1.5], lum: 0.08, casts: true },
  leaf_hydrangea: { size: [1.7, 1.4, 1.7], lum: 0.085, casts: true, ref: 0.24 },
  leaf_hosta: { size: [1.1, 0.55, 1.1], lum: 0.12, casts: true },
  leaf_hosta_pale: { size: [1.1, 0.55, 1.1], lum: 0.1, casts: true },
  leaf_tall: { size: [2.2, 2.6, 2.2], lum: 0.085, casts: true },
  leaf_rose: { size: [0.9, 0.85, 0.9], lum: 0.08, casts: true, ref: 0.24 },
  leaf_column: { size: [1.1, 3, 1.1], lum: 0.06, casts: true },
  leaf_spruce: { size: [2.4, 4.5, 2.4], lum: 0.055, casts: true },
  leaf_juniper: { size: [1.8, 0.6, 1.8], lum: 0.055, casts: true },
  leaf_cube: { size: [1.4, 1.1, 1.4], lum: 0.055, casts: true },
  leaf_sapling: { size: [1.1, 2.8, 1.1], lum: 0.085, casts: true },
  leaf_mat: { size: [1, 0.2, 1], lum: 0.075, casts: false },
  ...MORE_MODELS,
  ...SHRUB_MODELS,
  ...OPEN_MODELS,
  ...VINE_MODELS,
};

export const CRISP = 2;

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const len3 = (a: V) => Math.hypot(a[0], a[1], a[2]);
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const UP: V = [0, 1, 0];
const TAU = Math.PI * 2;

function spread(i: number, n: number, low = -1, turn = 0, jit = 0): V {
  const y = clamp(1 - ((1 - low) * (i + 0.5)) / n, -1, 1), a = i * 2.39996 + turn + jit, r = Math.sqrt(1 - y * y);
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}
function across(g: Grower, n: V, lift = 0.5): V {
  let t = add(g.rnd(1), UP, lift);
  t = add(t, n, -dot(t, n));
  return len3(t) < 0.05 ? norm(cross(n, [0.3, 0.1, 1])) : norm(t);
}

export interface Tuft { c: V; r: number; out: V; k: number }

export interface Habit {
    R: number; H: number; foot?: number;
    waist?: number;
    box?: number;
  tufts: number;   tuft: number;
    stray?: number;
  sprays: string[]; mats: string[];
    n: number; len: number;
    poke?: number;
  lift?: number;
    deep?: number; ball?: number;
  core?: string; coreK?: number;
  stems?: number; stemR?: number;
    gaps?: number;
  fresh?: V;
    low?: number;
    shear?: boolean;
}

function crown(g: Grower, l: number, h: Habit): Tuft[] {
  const { R, H } = h, foot = h.foot ?? 0, tall = H - foot, cy = foot + tall * (h.waist ?? 0.45), up = H - cy, down = cy - foot;
  const e = 2 / (h.box ?? 2);
  const body = (d: V, inset: number): V => {
    const n = 2 / e, k = 1 / (Math.abs(d[0]) ** n + Math.abs(d[1]) ** n + Math.abs(d[2]) ** n) ** (1 / n);
    return [d[0] * k * (R - inset), cy + d[1] * k * ((d[1] > 0 ? up : down) - inset), d[2] * k * (R - inset)];
  };
  const vol = (p: V): V => norm([p[0] / R, (p[1] - cy) / (p[1] > cy ? up : down) + 0.35, p[2] / R]);
  const depth = (p: V) => Math.hypot(p[0] / R, (p[1] - cy) / (p[1] > cy ? up : down), p[2] / R);
  const tufts: Tuft[] = [], turn = g.u(0, TAU), low = h.low ?? (foot > 0.2 ? -0.75 : -0.6);
  for (let i = 0; i < h.tufts; i++) {
    const d = spread(i, h.tufts, low, turn, g.u(-0.25, 0.25)), r = R * h.tuft * g.u(0.8, 1.2), s = g.u(-1, 1) * (h.stray ?? 0.06) * R, k = g.u(0.86, 1.14), gone = g.r() < (h.gaps ?? 0) && i > 2;
    if (gone) continue;
    const c = body(d, r * 0.85 - s);
    c[1] = Math.max(c[1], foot + r * (foot > 0.08 ? 0.6 : 0.35));
    tufts.push({ c, r, out: vol(c), k });
  }
  const deep = h.deep ?? 0.4, ball = h.ball ?? 0.5, poke = h.poke ?? 0.35, lift = h.lift ?? 0.5, fresh = h.fresh ?? [1.08, 1.06, 0.92];
  let at: Tuft = tufts[0];
  g.out = (p) => norm(mix(vol(p), norm(add(add(p, at.c, -1), UP, at.r * 0.25)), ball));
  g.open = (p) => clamp(0.15 + 0.6 * clamp((depth(p) - 0.55) / 0.45) + 0.3 * clamp((p[1] - foot) / tall) + 0.25 * (len3(add(p, at.c, -1)) / at.r - 0.7));
  const shade = (p: V) => {
    const t = clamp((depth(p) - 0.6) / 0.4), y = clamp((p[1] - foot) / (tall * 0.6));
    return (deep + (1.12 - deep) * t) * (0.62 + 0.45 * y) * at.k;
  };

  if (h.stems && l < 2) for (let i = 0; i < h.stems; i++) {
    const t = tufts[(i * 5 + 3) % tufts.length], a = Math.atan2(t.c[2], t.c[0]), r0 = (h.stemR ?? 0.016) * (l ? 1.4 : 1);
    if (l === 1 && i % 2) continue;
    const o: V = [Math.cos(a) * R * 0.14, -0.05, Math.sin(a) * R * 0.14], m = mix(o, t.c, 0.45);
    const knee: V = [m[0] * g.u(0.9, 1.3), m[1] + g.u(-0.05, 0.1), m[2] * g.u(0.9, 1.3)];
    if (l === 0) {
      g.limb(o, knee, r0, r0 * 0.75, 4); g.limb(knee, t.c, r0 * 0.75, r0 * 0.35, 3);
      const fork = tufts[(i * 5 + 8) % tufts.length];
      g.limb(mix(knee, t.c, 0.3), fork.c, r0 * 0.5, r0 * 0.25, 3);
    } else g.limb(o, t.c, r0, r0 * 0.4, 3);
  }
  if (h.core) {
    const k = (h.coreK ?? 0.6) + by(l, 0, 0.06, 0.14), n = by(l, 8, 7, 6), keep = g.out;
    g.out = vol;
    g.shell(h.core, n, by(l, 4, 3, 3), (u, v) => {
      const a = u * TAU, el = -1.1 + v * 2.67, d: V = [Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)], p = body(d, 0);
      return [p[0] * k, Math.max(foot + 0.04, cy + (p[1] - cy) * k), p[2] * k];
    }, by(l, deep * 0.8, deep, deep * 1.5));
    g.out = keep;
  }

  const per = l === 2 ? 0 : Math.max(2, Math.round((h.n * by(l, 1, 0.24)) / h.tufts)), L0 = h.len * by(l, 1, 1.45, 2);
  const mats = by(l, h.tufts > 28 ? 2 : 3, 2, h.tufts > 28 ? 1 : h.core ? 2 : 3);
  tufts.forEach((t, ti) => {
    at = t;
    for (let i = 0; i < mats; i++) {
      const d = norm(add(t.out, g.rnd(l === 2 ? 0.5 : 0.9), 1)), p = add(t.c, d, t.r * by(l, 0.25, 0.4, 0.55)), s = shade(add(t.c, d, t.r * 0.6)) * by(l, 0.62, 0.8, 0.95);
      const size = l === 2 ? Math.min(t.r * (mats > 1 ? 2.5 : 3.2), Math.max(0.5, tall * 0.6)) : t.r * by(l, 1.9, 2.4);
      const face = l === 2 && i === 2 ? across(g, d, 0) : norm(add(d, g.rnd(0.25)));
      g.patch(l === 2 && h.mats[0] === 'box_m' ? 'box_cut' : g.pick(h.mats), p, across(g, face, 0.6), size, face, { own: 0.2, gain: s });
    }
    for (let i = 0; i < per; i++) {
      let d = spread(i, per, -0.8, ti * 1.7, g.u(-0.4, 0.4));
      const inward = dot(d, t.out);
      if (inward < -0.2) d = norm(add(d, t.out, -inward * 1.6));
      const L = L0 * g.u(0.8, 1.2);
      let tip = add(t.c, d, t.r * g.u(0.95, 1.15));
      if (h.shear) {
        const o = spread(i * tufts.length + ti, per * tufts.length, low, turn, g.u(-0.15, 0.15)), p = body(o, 0), k = g.u(0.95, 1.02) + (g.r() < 0.1 ? 0.07 : 0);
        tip = [p[0] * k, cy + (p[1] - cy) * k, p[2] * k];
        at = tufts.reduce((m, q) => (len3(add(q.c, tip, -1)) < len3(add(m.c, tip, -1)) ? q : m));
        d = norm(mix(vol(tip), norm(add(tip, at.c, -1)), 0.3));
      }
      if (tip[1] < 0.06) tip[1] = 0.06 + g.u(0, 0.06);
      const go = norm(mix(across(g, d, lift), d, poke * g.u(0.6, 1.4)));
      const outer = h.shear ? g.u(0.5, 1) : clamp(dot(d, t.out) * 0.6 + 0.5), w = g.u(-0.08, 0.08);
      const inner = h.shear && i % 4 === 0;
      if (inner) tip = [tip[0] * 0.88, cy + (tip[1] - cy) * 0.88, tip[2] * 0.88];
      const s = shade(tip) * (inner ? 0.6 : 0.7 + 0.4 * outer) * g.u(0.8, 1.2);
      const f = mix([1, 1, 1], fresh, outer * clamp(d[1] + 0.6));
      g.card(g.pick(h.sprays), add(tip, go, -L * 0.75), go, L, norm(add(d, g.rnd(0.55))), { own: 0.45, dark: 0.5, gain: [s * f[0] * (1 + w), s * f[1], s * f[2] * (1 - w)] });
    }
  });
  g.out = vol;
  return tufts;
}

function head(g: Grower, l: number, cell: string, p: V, n: V, size: number) {
  const t = across(g, n, 1);
  g.patch(cell, p, t, size, n, { paint: 1, gain: g.u(0.85, 1.1), segs: by(l, 2, 1), bend: by(l, 0.5, 0), fold: by(l, -0.3, 0), own: 0.55, gloss: 0 });
}

function hosta(g: Grower, l: number, c: string) {
  g.gloss = 0.4; g.gain = [0.82, 0.86, 0.8];
  g.out = (p) => norm([p[0] * 0.9, 0.55, p[2] * 0.9]);
  g.open = (p) => clamp(0.2 + p[1] * 1.8 + Math.hypot(p[0], p[2]) * 0.6);
  const rings = by(l, [[16, 0.2, 0.27], [15, 0.45, 0.27], [13, 0.72, 0.26], [10, 1.0, 0.24], [6, 1.3, 0.2]], [[11, 0.25, 0.33], [9, 0.7, 0.32], [5, 1.15, 0.28]], [[6, 0.35, 0.44], [3, 0.95, 0.4]]);
  for (const [n, e, L] of rings) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + g.u(-0.25, 0.25) + e * 3, el = e + g.u(-0.12, 0.12), c0 = Math.cos(a), s0 = Math.sin(a), rr = 0.3 - e * 0.2;
    const o: V = [c0 * rr, 0.1 + e * 0.2, s0 * rr], k = (0.62 + e * 0.4) * g.u(0.85, 1.12);
    g.card(c, o, [c0 * Math.cos(el), Math.sin(el), s0 * Math.cos(el)], L * g.u(0.85, 1.15), norm([c0 * Math.sin(el) + g.u(-0.25, 0.25), Math.cos(el), s0 * Math.sin(el)]), { segs: by(l, 3, 2, 1), bend: by(l, 0.7, 0.5, 0), fold: by(l, 0.25, 0, 0), own: 0.6, dark: 0.55, gain: k }, 1.1);
  }
  if (l === 0) for (let i = 0; i < 8; i++) { const a = i * 0.8; g.stem([Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04], [Math.cos(a) * 0.24, 0.16, Math.sin(a) * 0.24], 0.012); }
}

function conifer(g: Grower, l: number, H: number, R: number, profile: (t: number) => number, o: { n: number; len: number; whorls?: number; droop?: number; foot?: number }) {
  const foot = o.foot ?? 0.1;
  g.out = (p) => norm([p[0], 0.25 + (p[1] / H) * 0.3, p[2]]);
  const rad = (p: V) => Math.max(0.05, profile(clamp((p[1] - foot) / (H - foot))));
  g.open = (p) => clamp(0.2 + 0.6 * clamp((Math.hypot(p[0], p[2]) / rad(p) - 0.4) / 0.6) + 0.25 * (p[1] / H));
  g.sway = 0.012; g.gloss = 0.3;
  if (l < 2) g.limb([0, -0.1, 0], [0, H * 0.8, 0], R * 0.09 + 0.02, 0.015, by(l, 6, 4));
  g.shell('yew_core', by(l, 8, 7, 6), by(l, 6, 4, 4), (u, v) => { const a = u * TAU, r = profile(v) * by(l, 0.55, 0.62, 0.75); return [Math.cos(a) * r, foot + 0.1 + v * (H - foot - 0.25), Math.sin(a) * r]; }, by(l, 0.4, 0.5, 0.75));
  const n = Math.round(o.n * by(l, 1, 0.3, 0.1)), L0 = o.len * by(l, 1, 1.5, 2.3);
  for (let i = 0; i < n; i++) {
    let t = (i + g.r()) / n;
    if (o.whorls) t = clamp((Math.floor((1 - Math.sqrt(1 - t * 0.995)) * o.whorls) + g.u(-0.1, 0.9)) / o.whorls);
    const a = i * 2.39996 + g.u(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a), r = profile(t) * g.u(o.whorls ? 0.75 : 0.85, 1.08) * (1 + 0.08 * Math.sin(a * 3 + t * 9));
    const y = foot + t * (H - foot), L = Math.min(L0 * g.u(0.8, 1.2), Math.max(0.18, r * 1.6 + 0.12));
    const out: V = [c, 0, s], go = norm(o.whorls ? [c, (o.droop ?? -0.25) + g.u(-0.3, 0.35), s] : [c * 0.45, 1, s * 0.45]);
    const tip: V = [c * r, y, s * r], k = g.u(0.8, 1.18) * (0.75 + 0.35 * t);
    const face = o.whorls ? norm(add([c * 0.5, 1, s * 0.5], g.rnd(0.5))) : norm(add(i % 3 ? out : [-s, 0.2, c], g.rnd(0.5)));
    g.card(l === 2 ? 'yew_cut' : g.pick(['yew_a', 'yew_b']), add(tip, go, -L * 0.85), go, L, face, { own: 0.4, dark: 0.5, gain: [k * 1.04, k * 1.04, k * 0.96] });
  }
}

const GEN: Record<LeafModel, (g: Grower, l: number) => void> = {
  leaf_box(g, l) {
    g.sway = 0.008; g.gloss = 0.55;
    g.gain = [0.85, 0.95, 0.88];
    crown(g, l, { R: 0.64, H: 1.0, waist: 0.45, box: 2.3, tufts: 30, tuft: 0.36, stray: 0.02, low: -0.8, shear: true, sprays: ['privet', 'vib_b', 'box_a', 'herb_a'], mats: ['box_m', 'box_cut'], n: 570, len: 0.205, poke: 0.5, deep: 0.4, ball: 0.25, core: 'box_core', coreK: 0.72 });
  },
  leaf_cube(g, l) {
    g.sway = 0.006; g.gloss = 0.4;
    crown(g, l, { R: 0.68, H: 1.08, waist: 0.5, box: 5, tufts: 36, tuft: 0.4, stray: 0.02, low: -0.85, shear: true, sprays: ['yew_a', 'yew_b'], mats: ['yew_cut'], n: 540, len: 0.24, poke: 0.25, deep: 0.4, ball: 0.3, core: 'yew_core', coreK: 0.86 });
  },
  leaf_yew(g, l) {
    g.sway = 0.012; g.gloss = 0.4;
    crown(g, l, { R: 0.8, H: 1.16, waist: 0.45, box: 2.4, tufts: 20, tuft: 0.4, stray: 0.12, sprays: ['yew_a', 'yew_b'], mats: ['yew_cut'], n: 520, len: 0.3, poke: 0.55, lift: 0.3, deep: 0.35, ball: 0.6, core: 'yew_core', coreK: 0.55 });
  },
  leaf_juniper(g, l) {
    g.sway = 0.01; g.gloss = 0.3;
    crown(g, l, { R: 0.86, H: 0.58, waist: 0.4, box: 2.6, tufts: 16, tuft: 0.36, stray: 0.14, sprays: ['yew_a', 'yew_b'], mats: ['yew_cut'], n: 360, len: 0.3, poke: 0.5, lift: 0.1, deep: 0.38, ball: 0.55, core: 'yew_core', coreK: 0.5 });
  },
  leaf_loose(g, l) {
    g.sway = 0.025; g.gloss = 0.35;
    crown(g, l, { R: 0.8, H: 1.46, foot: 0.12, waist: 0.5, tufts: 15, tuft: 0.4, stray: 0.16, gaps: 0.12, sprays: ['vib_a', 'vib_b', 'privet'], mats: ['vib_m'], n: 480, len: 0.3, poke: 0.5, lift: 0.6, deep: 0.4, ball: 0.6, stems: 7 });
  },
  leaf_privet(g, l) {
    g.sway = 0.02; g.gloss = 0.35;
    crown(g, l, { R: 0.72, H: 1.22, foot: 0.05, waist: 0.5, tufts: 16, tuft: 0.4, stray: 0.14, sprays: ['privet', 'herb_a'], mats: ['vib_m'], n: 330, len: 0.3, poke: 0.5, lift: 0.7, deep: 0.4, ball: 0.55, stems: 4 });
  },
  leaf_tall(g, l) {
    g.sway = 0.03; g.gloss = 0.3;
    crown(g, l, { R: 1.08, H: 2.55, foot: 0.7, waist: 0.48, tufts: 15, tuft: 0.4, stray: 0.14, gaps: 0.1, sprays: ['vib_a', 'vib_b', 'vib_a', 'privet'], mats: ['vib_m'], n: 520, len: 0.4, poke: 0.5, lift: 0.5, deep: 0.42, ball: 0.6, stems: 7, stemR: 0.03 });
  },
  leaf_hydrangea(g, l) {
    g.sway = 0.025; g.gloss = 0.3;
    const T = crown(g, l, { R: 0.8, H: 1.32, foot: 0.05, waist: 0.45, tufts: 16, tuft: 0.42, stray: 0.1, sprays: ['hyd_a'], mats: ['hyd_m'], n: 340, len: 0.34, poke: 0.4, deep: 0.4, ball: 0.5, stems: 5 });
    mopheads(g, l, T);
  },
  leaf_rose(g, l) {
    g.sway = 0.02; g.gloss = 0.45; g.gain = [0.9, 0.95, 0.9];
    const T = crown(g, l, { R: 0.43, H: 0.82, foot: 0.1, waist: 0.55, tufts: 11, tuft: 0.42, stray: 0.16, sprays: ['privet', 'vib_b'], mats: ['vib_m'], n: 220, len: 0.2, poke: 0.5, lift: 0.8, deep: 0.42, ball: 0.55, stems: 6, stemR: 0.01 });
    g.open = () => 1; g.gain = [1, 1, 1];
    T.forEach((t, i) => {
      if (t.out[1] < -0.1) return;
      const m = by(l, 3, 2, i % 2);
      for (let j = 0; j < m; j++) {
        const d = norm(add(add(t.out, UP, 0.4), g.rnd(0.7)));
        if (l < 2) head(g, l, 'marigold1', add(t.c, d, t.r * 1.25 + 0.06), d, 0.12 * g.u(0.8, 1.25) * by(l, 1, 1.3));
        else g.patch('marigold', add(t.c, d, t.r * 1.3), across(g, d), 0.4, d, { paint: 1, gloss: 0 });
      }
    });
  },
  leaf_hosta: (g, l) => hosta(g, l, 'hosta_a'),
  leaf_hosta_pale: (g, l) => hosta(g, l, 'hosta_b'),
  leaf_column(g, l) {
    conifer(g, l, 3, 0.55, (t) => 0.55 * (t < 0.3 ? 0.7 + t : Math.max(0.06, (1 - ((t - 0.3) / 0.7) ** 1.7) ** 0.75)), { n: 620, len: 0.32, foot: 0.15 });
  },
  leaf_spruce(g, l) {
    conifer(g, l, 4.5, 1.2, (t) => 1.2 * Math.max(0.04, (1 - t) ** 0.95), { n: 640, len: 0.5, whorls: 13, droop: -0.2, foot: 0.35 });
  },
  leaf_mat(g, l) {
    g.sway = 0.003; g.gloss = 0.5;
    g.out = (p) => norm([p[0] * 0.3, 1, p[2] * 0.3]);
    g.open = (p) => clamp(0.3 + p[1] * 5);
    g.shell('herb_core', 2, 2, (u, v) => [(u - 0.5) * 1.04, 0.06 + (u === 0.5 && v === 0.5 ? 0.03 : 0), (v - 0.5) * 1.04], by(l, 0.5, 0.6, 0.85));
    const n = by(l, 44, 18, 6), size = by(l, 0.32, 0.46, 0.7);
    for (let i = 0; i < n; i++) {
      const a = g.u(0, TAU), x = ((i * 0.618034 + 0.1) % 1) * 1.08 - 0.54, z = ((i * 0.7548777 + 0.3) % 1) * 1.08 - 0.54, y = g.u(0.1, 0.2), k = (0.7 + ((y - 0.1) / 0.1) * 0.45) * g.u(0.85, 1.15);
      g.patch(i % 3 === 2 && l < 2 ? 'box_cut' : 'ivy_a', [x, y, z], [Math.cos(a), g.u(0, 0.3), Math.sin(a)], size * g.u(0.85, 1.15), norm([g.u(-0.35, 0.35), 1, g.u(-0.35, 0.35)]), { own: 0.5, gain: k });
    }
  },
  leaf_sapling(g, l) {
    g.sway = 0.03; g.gloss = 0.3;
    const top: V = [0.02, 1.35, 0], r = by(l, 0.032, 0.04, 0.05);
    g.limb([0, -0.1, 0], top, r, r * 0.7, by(l, 6, 4, 3));
    const T = crown(g, l, { R: 0.52, H: 2.72, foot: 1.25, waist: 0.42, tufts: 12, tuft: 0.5, stray: 0.1, sprays: ['vib_a', 'vib_b', 'privet'], mats: ['vib_m'], n: 260, len: 0.27, poke: 0.55, lift: 0.6, deep: 0.6, ball: 0.5 });
    g.limb(top, [0, 2.5, 0.02], r * 0.7, r * 0.3, by(l, 4, 3));
    if (l < 2) T.forEach((t, i) => { if (i % by(l, 1, 2) === 0) g.limb([0.01, Math.max(1.3, t.c[1] - 0.35), 0], t.c, r * 0.4, r * 0.2, 3); });
  },
  ...MORE_GEN,
  ...shrubGen(crown),
  ...OPEN_GEN,
  ...VINE_GEN,
};

const PLAIN = new Set<LeafModel>(['leaf_feather', 'leaf_lily', 'leaf_border', 'leaf_border_one', 'leaf_hostas', 'leaf_woodland', 'leaf_arch', 'leaf_miscanthus']);

export function growLeaf(kind: LeafModel, cells: Cells): Grown[] {
  return [0, 1, 2].map((l) => {
    const seed = 8101 + Object.keys(GEN).indexOf(kind) * 29, g = kind === 'leaf_hydrangea' ? hydrangeaGrower(cells, seed) : new Grower(withPainted(cells), seed);
    GEN[kind](g, l);
    const o = g.done();
    for (let i = 0; i < o.look.length; i += 3) if (o.look[i] >= 0 && !o.tint[(i / 3) * 4 + 3] && !PLAIN.has(kind) && !isPied(kind)) o.look[i + 2] += CRISP;
    return o;
  });
}

export const FINER: Record<string, LeafModel> = {
  boxwood: 'leaf_box', yew: 'leaf_yew', viburnum: 'leaf_loose', privet: 'leaf_privet', hydrangea: 'leaf_hydrangea',
  hosta: 'leaf_hosta', hosta_pale: 'leaf_hosta_pale', stemmed: 'leaf_tall',
};
export const finerOf = (model: string): LeafModel | undefined => FINER[model] ?? (Object.hasOwn(LEAF_MODELS, model) ? (model as LeafModel) : undefined);
export type GrownLeaves = Partial<Record<LeafModel, Grown[]>>;

type Dressed = { carpet?: { kind?: string }; run?: { kind: string; color?: number } };
export const carpetModel = (c: { kind?: string }): LeafModel => (c.kind === 'hosta' ? 'leaf_hostas' : c.kind === 'woodland' ? 'leaf_woodland' : 'leaf_mat');
export const runModels = (r: { kind: string; color?: number }): LeafModel[] => (r.kind === 'ivy' ? ['leaf_ivy', 'leaf_ivy_top'] : [r.color === undefined ? 'leaf_border' : 'leaf_border_one']);
export const needsPaint = (list: readonly LeafModel[]) => list.some((m) => PLAIN.has(m) || m === 'leaf_azalea' || isPied(m));

export function leavesFor(plants: readonly { model: string; soil?: Dressed; vines?: Vines; spill?: Vines }[] | undefined): LeafModel[] {
  const want = new Set<LeafModel>();
  for (const p of plants ?? []) {
    const m = finerOf(p.model);
    if (m) want.add(m);
    for (const v of vineModels(p)) want.add(v);
    if (p.soil?.carpet) want.add(carpetModel(p.soil.carpet));
    if (p.soil?.run) for (const r of runModels(p.soil.run)) want.add(r);
  }
  return [...want];
}
export function growLeaves(list: readonly LeafModel[] | undefined, cells: Cells | undefined, move: Transferable[]): GrownLeaves | undefined {
  if (!list?.length || !cells) return undefined;
  const out: GrownLeaves = {};
  for (const m of list) for (const l of (out[m] = growLeaf(m, cells))) move.push(...[l.pos, l.nor, l.uv, l.tint, l.look, l.idx].map((b) => b.buffer as ArrayBuffer));
  return out;
}
