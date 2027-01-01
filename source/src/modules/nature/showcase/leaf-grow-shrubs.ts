
import type { Grower } from '../realism/planting-grow.ts';
import { TRUSS_LUM } from './leaf-atlas.ts';
import type { Habit, Tuft } from './leaf-grow.ts';

type V = [number, number, number];
type Crown = (g: Grower, l: number, h: Habit) => Tuft[];
export type ShrubModel = 'leaf_airy' | 'leaf_airy_low' | 'leaf_legged' | 'leaf_azalea' | 'leaf_spread' | 'leaf_woodland' | 'leaf_dome';
export const SHRUB_MODELS: Record<ShrubModel, { size: V; lum: number; casts: boolean; ref?: number }> = {
  leaf_airy: { size: [2.4, 3, 2.4], lum: 0.085, casts: true },
  leaf_airy_low: { size: [1.2, 1.1, 1.2], lum: 0.085, casts: true },
  leaf_legged: { size: [1.6, 2, 1.6], lum: 0.08, casts: true },
  leaf_azalea: { size: [1.3, 1.0, 1.3], lum: 0.08, casts: true, ref: TRUSS_LUM },
  leaf_spread: { size: [2.2, 0.7, 2.2], lum: 0.05, casts: true },
  leaf_dome: { size: [3, 2, 3], lum: 0.055, casts: true },
  leaf_woodland: { size: [1, 0.4, 1], lum: 0.11, casts: false },
};

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const TAU = Math.PI * 2;
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function across(g: Grower, n: V, lift = 0.5): V {
  const t = add(g.rnd(1), [0, lift, 0]), q = add(t, n, -dot(t, n));
  return Math.hypot(...q) < 0.05 ? norm(cross(n, [0.3, 0.1, 1])) : norm(q);
}
const FINE = ['privet', 'vib_b', 'herb_a', 'privet'];

function airy(g: Grower, l: number, R: number, H: number, o: { stems: number; foot: number; per: number; len: number; r: number }) {
  g.sway = 0.03; g.gloss = 0.3;
  const cy = H * (o.foot + 0.55 * (1 - o.foot));
  const vol = (p: V): V => norm([p[0] / R, (p[1] - cy) / (H * 0.4) + 0.4, p[2] / R]);
  g.out = vol;
  g.open = (p) => clamp(0.45 + 0.35 * (Math.hypot(p[0], p[2]) / R) + 0.3 * (p[1] / H));
  const turn = g.u(0, TAU), r = o.r * by(l, 1, 1.3, 1.6);
  for (let i = 0; i < o.stems; i++) {
    const f = (i + 0.5) / o.stems, a = turn + i * 2.39996 + g.u(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a);
    const reach = R * (0.25 + 0.6 * Math.sqrt(f)) * g.u(0.85, 1.1), top = H * (0.93 - 0.4 * f) * g.u(0.92, 1.04);
    const root: V = [c * R * 0.08, -0.05, s * R * 0.08], tip: V = [c * reach, top, s * reach];
    const knee: V = [c * reach * 0.85, top * 0.4, s * reach * 0.85];
    const along = (t: number) => mix(mix(root, knee, t), mix(knee, tip, t), t);
    if (l === 0) { g.limb(root, along(0.45), r, r * 0.7, 4); g.limb(along(0.45), along(0.9), r * 0.7, r * 0.3, 3); }
    else if (l === 1 || i % 2 === 0) g.limb(root, along(0.85), r, r * 0.4, 3);
    const clusters = by(l, 5, 3, 2);
    for (let k = 0; k < clusters; k++) {
      const t = 1 - ((k + (k ? g.u(-0.2, 0.4) : 0)) / clusters) * (1 - o.foot), base = along(t), b = a + (k % 2 ? 1.3 : -1.3) + g.u(-0.5, 0.5);
      const off = k ? R * g.u(0.22, 0.38) : 0, at = add(base, [Math.cos(b) * off, off * 0.6, Math.sin(b) * off]);
      if (k && k < 4 && l === 0) g.limb(along(t - 0.12), at, r * 0.4, r * 0.2, 3);
      const size = R * 0.27, shade = g.u(0.85, 1.15) * (0.75 + 0.35 * (at[1] / H));
      g.out = (p) => norm(mix(vol(p), norm(add(add(p, at, -1), [0, size * 0.4, 0])), 0.45));
      const n = by(l, Math.round(o.per / 5), 3, 0);
      for (let j = 0; j < n; j++) {
        const d = norm(add(g.rnd(1), [c * 0.5, 0.45, s * 0.5])), L = o.len * by(l, 1, 1.5) * g.u(0.8, 1.2), q = add(at, d, size * g.u(0, 0.75));
        const go = norm(add(d, [0, 0.5, 0])), w = shade * g.u(0.8, 1.2);
        g.card(g.pick(FINE), add(q, go, -L * 0.4), go, L, norm(add(vol(q), g.rnd(0.7))), { own: 0.45, dark: 0.6, gain: [w * 1.03, w, w * 0.95] });
      }
      for (let j = 0; j < by(l, 0, 1, 3); j++) {
        const d = norm(add(vol(at), g.rnd(0.9)));
        g.patch('vib_m', add(at, d, size * 0.4), norm(add(g.rnd(0.6), [0, 1, 0])), size * by(l, 1.5, 2.2, 2.8), d, { own: 0.25, gain: shade * by(l, 0.75, 0.9, 1) });
      }
    }
    g.out = vol;
  }
}

export function mopheads(g: Grower, l: number, T: Tuft[]) {
  const keep = g.out, m = by(l, 3, 4, 1);
  g.open = () => 1;
  for (const t of T) {
    if (t.out[1] < -0.1) continue;
    for (let j = 0; j < m; j++) {
      const d = norm(add(add(t.out, [0, 0.35, 0]), g.rnd(0.75))), p = add(t.c, d, t.r * 1.2 + 0.06);
      const r = 0.15 * g.u(0.85, 1.15), k = g.u(0.95, 1.1);
      if (l) {
        const c = add(p, d, -r);
        g.out = (v) => norm(add(add(v, c, -1), [0, r, 0]));
        g.patch('hyd_head', p, across(g, d, 1), r * by(l, 2, 2.4, 3.2), d, { paint: 1, gain: k, own: 0.2, gloss: 0 });
        continue;
      }
      const [u0, v0, u1, v1] = g.rect('hyd_head');
      const vert = (x: V, y: V, i: number, h: number) => {
        const o = add(mul(x, i), y, h), n = norm(add(add(mul(o, 0.8), d, 0.6), [0, 0.45, 0]));
        const w = k * (0.72 + 0.4 * clamp(0.5 + o[1] * 0.5 + (i || h ? 0 : 0.3)));
        return g.vert(add(p, o, r), n, u0 + (u1 - u0) * (0.5 + i * 0.5), v0 + (v1 - v0) * (0.5 - h * 0.5), [w, w, w], 1, 0.02, 1, 0);
      };
      const card = (x: V, y: V) => {
        const c = vert(x, y, 0, 0);
        vert(x, y, -1, -1); vert(x, y, 1, -1); vert(x, y, 1, 1); vert(x, y, -1, 1);
        g.idx.push(c, c + 1, c + 2, c, c + 2, c + 3, c, c + 3, c + 4, c, c + 4, c + 1);
      };
      const a = g.u(0, TAU), e1: V = [Math.cos(a), 0, Math.sin(a)], e2: V = [-e1[2], 0, e1[0]];
      card(e1, [0, 1, 0]);
      card(e2, [0, 1, 0]);
      const s = across(g, d, 0);
      card(s, cross(d, s));
    }
  }
  g.out = keep;
}

export function shrubGen(crown: Crown): Record<ShrubModel, (g: Grower, l: number) => void> {
  return {
    leaf_airy: (g, l) => airy(g, l, 1.2, 3, { stems: 8, foot: 0.12, per: 55, len: 0.35, r: 0.03 }),
    leaf_airy_low: (g, l) => airy(g, l, 0.6, 1.1, { stems: 7, foot: 0.22, per: 35, len: 0.18, r: 0.015 }),
    leaf_legged(g, l) {
      g.sway = 0.01; g.gloss = 0.4;
      const r = by(l, 0.03, 0.04, 0.06), n = by(l, 6, 4, 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + g.u(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a);
        g.limb([c * 0.14, -0.05, s * 0.14], [c * 0.4, 0.85, s * 0.4], r, r * 0.6, by(l, 4, 3));
        if (l === 0) g.limb([c * 0.25, 0.35, s * 0.25], [Math.cos(a + 0.6) * 0.5, 0.8, Math.sin(a + 0.6) * 0.5], r * 0.5, r * 0.3, 3);
      }
      crown(g, l, { R: 0.78, H: 1.98, foot: 0.6, waist: 0.5, box: 4, tufts: 30, tuft: 0.38, stray: 0.03, low: -0.9, shear: true, sprays: ['privet', 'vib_b', 'box_a', 'herb_a'], mats: ['box_m', 'box_cut'], n: 540, len: 0.26, poke: 0.45, deep: 0.42, ball: 0.25, core: 'box_core', coreK: 0.78 });
    },
    leaf_azalea(g, l) {
      g.sway = 0.015; g.gloss = 0.35;
      const T = crown(g, l, { R: 0.6, H: 0.95, foot: 0.05, waist: 0.45, box: 2.3, tufts: 16, tuft: 0.42, stray: 0.1, sprays: ['privet', 'vib_b'], mats: ['vib_m'], n: 160, len: 0.24, poke: 0.45, deep: 0.4, ball: 0.5, core: 'box_core', coreK: 0.7 });
      g.open = () => 0.95;
      const m = by(l, 16, 5, 2);
      for (const t of T) for (let j = 0; j < m; j++) {
        const d = norm(add(add(t.out, [0, 0.15, 0]), g.rnd(by(l, 0.9, 0.7, 0.3))));
        if (d[1] < -0.5) continue;
        const p = add(t.c, d, t.r * by(l, 1.2, 1.15, 1.0)), a = g.u(0, TAU);
        g.patch('truss', p, [Math.cos(a), g.u(0.2, 1), Math.sin(a)], by(l, 0.22, 0.34, 0.45) * g.u(0.8, 1.2), norm(add(d, g.rnd(0.3))), { paint: 1, own: 0.35, gloss: 0.05, gain: g.u(0.8, 1.15) });
      }
    },
    leaf_spread(g, l) {
      g.sway = 0.008; g.gloss = 0.35; g.gain = [0.85, 0.92, 0.88];
      crown(g, l, { R: 1.05, H: 0.68, waist: 0.5, box: 3.2, tufts: 22, tuft: 0.34, stray: 0.08, low: -0.5, sprays: ['yew_a', 'yew_b'], mats: ['yew_cut'], n: 480, len: 0.28, poke: 0.4, lift: 0.2, deep: 0.38, ball: 0.4, core: 'yew_core', coreK: 0.75 });
    },
    leaf_dome(g, l) {
      g.sway = 0.005; g.gloss = 0.35; g.gain = [0.9, 0.95, 0.9];
      const R = 1.45, H = 1.95, cy = 0.45;
      const lump = (d: V) => 1 + 0.025 * Math.sin(d[0] * 7 + d[1] * 5) * Math.sin(d[2] * 6 - d[1] * 4);
      const at = (d: V, k0 = 1): V => { const k = k0 * lump(d); return [d[0] * R * k, Math.max(0.03, cy + d[1] * (d[1] > 0 ? H - cy : cy + 0.4) * k), d[2] * R * k]; };
      const face = (p: V): V => norm([p[0] / (R * R), (p[1] - cy) / (p[1] > cy ? (H - cy) ** 2 : 0.72), p[2] / (R * R)]);
      g.out = (p) => norm(add(face(p), [0, 0.3, 0]));
      g.open = (p) => clamp(0.45 + 0.5 * (p[1] / H));
      const light = (p: V) => 0.6 + 0.5 * clamp(p[1] / (H * 0.7));
      g.shell('yew_core', by(l, 14, 10, 8), by(l, 6, 4, 4), (u, v) => {
        const a = u * TAU, e = -0.6 + v * (0.6 + Math.PI / 2);
        return at([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], by(l, 0.9, 0.9, 0.93));
      }, by(l, 0.5, 0.6, 0.8));
      const n = by(l, 680, 220, 56), turn = g.u(0, TAU);
      for (let i = 0; i < n; i++) {
        const y = 1 - (1.5 * (i + g.r())) / n, a = i * 2.39996 + turn + g.u(-0.1, 0.1), r = Math.sqrt(1 - y * y);
        const o: V = [Math.cos(a) * r, y, Math.sin(a) * r], inner = l === 0 && i % 2 === 0, p = at(o, inner ? 0.95 : g.u(0.97, 1.01)), d = face(p);
        const k = light(p) * (1 + (lump(o) - 1) * 6) * g.u(0.85, 1.15) * (inner ? 0.8 : 1), look = norm(add(d, g.rnd(0.35)));
        if (l === 2 || inner || (l === 1 && i % 2)) g.patch('yew_cut', p, across(g, d), by(l, 0.5, 0.75, 1.0), look, { own: 0.15, gain: k });
        else {
          const L = by(l, 0.28, 0.45) * g.u(0.85, 1.15), go = norm(mix(across(g, d, 0.6), d, g.u(0.2, 0.5)));
          g.card(g.pick(['yew_a', 'yew_b']), add(p, go, -L * 0.8), go, L, look, { own: 0.3, dark: 0.6, gain: [k * 1.04, k * 1.03, k * 0.95] });
        }
      }
    },
    leaf_woodland(g, l) {
      g.sway = 0.01; g.gloss = 0.3;
      const flat = (p: V): V => norm([p[0] * 0.3, 1, p[2] * 0.3]);
      g.out = flat;
      g.open = (p) => clamp(0.35 + p[1] * 2);
      g.shell('herb_core', by(l, 2, 1), by(l, 2, 1), (u, v) => [(u - 0.5) * 1.02, 0.1 + (u === 0.5 && v === 0.5 ? 0.04 : 0), (v - 0.5) * 1.02], 0.45);
      const spots: [number, number, string][] = [[-0.24, -0.22, 'fern'], [0.25, -0.24, 'hosta_a'], [-0.25, 0.25, 'hosta_b'], [0.24, 0.24, 'fern']];
      for (const [x0, z0, kind] of spots) {
        const x = x0 + g.u(-0.06, 0.06), z = z0 + g.u(-0.06, 0.06), turn = g.u(0, TAU), fern = kind === 'fern';
        g.out = (p) => norm([(p[0] - x) * 1.5, 0.5, (p[2] - z) * 1.5]);
        if (fern && l < 2) {
          const n = by(l, 13, 6);
          for (let i = 0; i < n; i++) {
            const a = turn + i * 2.39996, e = 0.45 + ((i % 4) / 3) * 0.6, c = Math.cos(a), s = Math.sin(a);
            g.card(i % 2 ? 'fern_a' : 'fern_b', [x + c * 0.03, 0.08, z + s * 0.03], [c * Math.cos(e), Math.sin(e), s * Math.cos(e)], g.u(0.42, 0.52), [-c, 0.6, -s], { segs: by(l, 3, 2), bend: 0.7, own: 0.5, dark: 0.6 }, by(l, 1.6, 2.2));
          }
        } else if (l === 0) {
          for (const [n, e, L, y] of [[8, 0.3, 0.3, 0.1], [6, 0.65, 0.27, 0.16], [4, 0.95, 0.22, 0.2]]) for (let i = 0; i < n; i++) {
            const a = turn + (i / n) * TAU + e * 3, c = Math.cos(a), s = Math.sin(a);
            g.card(kind, [x + c * 0.05, y, z + s * 0.05], [c * Math.cos(e), Math.sin(e), s * Math.cos(e)], L * g.u(0.85, 1.15), norm([c * Math.sin(e), Math.cos(e), s * Math.sin(e)]), { segs: 2, bend: 0.5, own: 0.5, dark: 0.6, gain: 0.7 + e * 0.4 }, 1.15);
          }
        } else g.patch(fern ? 'fronds' : 'hostas', [x, fern ? 0.3 : 0.2, z], [Math.cos(turn), 0.1, Math.sin(turn)], by(l, 0.7, 0.75, 0.85), norm([x, 1, z]), { own: 0.4 });
      }
      g.out = flat;
      for (let i = 0; i < by(l, 3, 3, 1); i++) {
        const a = i * 2.1;
        g.patch('hostas', [Math.cos(a) * 0.15, 0.14 + i * 0.03, Math.sin(a) * 0.15], [Math.cos(a), 0, Math.sin(a)], 0.65, [0, 1, 0], { own: 0.3, gain: 0.75 });
      }
    },
  };
}
