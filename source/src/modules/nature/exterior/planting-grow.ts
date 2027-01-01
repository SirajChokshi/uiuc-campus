
import { fits as overlaid } from '../climb/shrub-b/atlas.ts';
import { HYD, hydrangea as mophead, type Hyd } from '../climb/shrub-b/hydrangea.ts';
import type { Cells, Grower, Grown, Growth, Kind } from '../realism/planting-grow.ts';
import { rngFrom } from '../site.ts';
import { BLOOM, EVERGREEN, GRASS, HOSTA, LEAFY, SETS, markSlot, type BedSet } from './planting-pack.ts';

type V = [number, number, number];
type Make = new (cells: Cells, seed: number) => Grower;

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): V => mul(a, 1 / (len3(a) || 1));
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const UP: V = [0, 1, 0];
const TAU = Math.PI * 2;

function spread(i: number, n: number, low: number, turn: number): V {
  const y = clamp(1 - ((1 - low) * (i + 0.5)) / n, -1, 1), a = i * 2.39996 + turn, r = Math.sqrt(1 - y * y);
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}
function across(g: Grower, n: V, lift = 0.5): V {
  let t = add(g.rnd(1), UP, lift);
  t = add(t, n, -dot(t, n));
  return len3(t) < 0.05 ? norm(cross(n, [0.3, 0.1, 1])) : norm(t);
}

interface Mass { c: V; r: V; k: number }

interface Habit {
  seed: number;
  masses: [number, number, number, number, number][];
  sprays: string[]; mats: string[]; far: string;
  core: string; coreK: number;
    n: number; len: number;
    poke: number;
  lift: number;
  gain: V; fresh: V;
  stems?: number;
    midK?: number; farK?: number;
    stray: number;
}

function shrub(g: Grower, l: number, H: Habit) {
  const r = rngFrom(H.seed), u = (a: number, b: number) => a + (b - a) * r();
  const masses: Mass[] = H.masses.map(([x, y, z, a, b]) => ({ c: [x + u(-0.04, 0.04), y + u(-0.03, 0.03), z + u(-0.04, 0.04)], r: [a, b, a * u(0.9, 1.1)], k: u(0.9, 1.1) }));
  const top = Math.max(...masses.map((m) => m.c[1] + m.r[1])), wide = Math.max(...masses.map((m) => Math.hypot(m.c[0], m.c[2]) + m.r[0]));
  const mid: V = [0, top * 0.4, 0];
  const whole = (p: V): V => norm([p[0] / wide, (p[1] - mid[1]) / (top * 0.6) + 0.55, p[2] / wide]);
  const inside = (m: Mass, p: V) => Math.hypot((p[0] - m.c[0]) / m.r[0], (p[1] - m.c[1]) / m.r[1], (p[2] - m.c[2]) / m.r[2]);
  const at = (m: Mass, d: V, k = 1): V => [m.c[0] + d[0] * m.r[0] * k, Math.max(0.05, m.c[1] + d[1] * m.r[1] * k), m.c[2] + d[2] * m.r[2] * k];
  const buried = (m: Mass, p: V) => masses.reduce((b, o) => (o === m ? b : Math.max(b, clamp((1.15 - inside(o, p)) / 0.5))), 0);
  let cur = masses[0];
  const local = (p: V): V => norm([(p[0] - cur.c[0]) / cur.r[0], (p[1] - cur.c[1]) / cur.r[1] + 0.2, (p[2] - cur.c[2]) / cur.r[2]]);
  g.out = (p) => norm(mix(whole(p), local(p), 0.4));
  g.open = (p) => clamp((0.2 + 0.8 * clamp((inside(cur, p) - 0.6) / 0.45)) * clamp(0.5 + (p[1] / top) * 1.1) - 0.35 * buried(cur, p));
  const shade = (p: V, d: V) => (0.62 + 0.48 * clamp(p[1] / (top * 0.8))) * (0.82 + 0.25 * clamp(d[1] * 0.7 + 0.5)) * (1 - 0.35 * buried(cur, p)) * cur.k;

  if (H.stems && l === 0) for (let i = 0; i < H.stems; i++) {
    const m = masses[i % masses.length], a = Math.atan2(m.c[2], m.c[0]) + i;
    g.limb([Math.cos(a) * 0.1, -0.03, Math.sin(a) * 0.1], add(m.c, UP, -m.r[1] * 0.3), 0.022, 0.01, 3);
  }

  const area = masses.map((m) => m.r[0] * (m.r[0] + m.r[1])), sum = area.reduce((s, a) => s + a, 0);
  const total = Math.round(H.n * by(l, 1, 0.17, 0)), L0 = H.len * by(l, 1, 1.65, 2);
  g.gain = mul(H.gain, by(l, 1, H.midK ?? 0.95, H.farK ?? 0.85));
  masses.forEach((m, mi) => {
    cur = m;
    const share = area[mi] / sum, ph = mi * 1.9;
    if (l === 2 && mi === 0) g.shell(H.core, 6, 2, (s, t) => {
      const a = s * TAU, e = t * (Math.PI / 2);
      return [Math.cos(e) * Math.cos(a) * wide * 0.66, Math.sin(e) * top * 0.82, Math.cos(e) * Math.sin(a) * wide * 0.66];
    }, 0.65);
    if (mi < by(l, 5, 3, 0)) {
      const k = H.coreK + by(l, 0, 0.05);
      g.shell(H.core, by(l, 6, 5, 5), by(l, 3, 2, 2), (s, t) => {
        const a = s * TAU + ph, e = -0.9 + t * (Math.PI / 2 + 0.9);
        return at(m, [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], k);
      }, by(l, 0.5, 0.55));
    }
    const mats = Math.max(by(l, 4, 3, 3), Math.round(by(l, 36, 22, 18) * share));
    for (let i = 0; i < mats; i++) {
      const d = spread(i, mats, -0.55, ph + g.u(-0.3, 0.3)), p = at(m, d, by(l, 0.78, 0.82, 0.8));
      if (buried(m, p) > 0.8) continue;
      const face = l === 2 && i % 3 === 2 ? across(g, d, 0) : norm(add(d, g.rnd(0.3)));
      const size = Math.min(m.r[0] * by(l, 1.3, 1.7, 2.0), by(l, 0.6, 0.75, 0.9));
      g.patch(l === 2 ? H.far : g.pick(H.mats), p, across(g, face, 0.7), size * g.u(0.9, 1.1), face, { own: 0.2, gain: shade(at(m, d), d) * by(l, 0.8, 0.95, 1.05) });
    }
    const n = Math.round(total * share);
    for (let i = 0; i < n; i++) {
      const d = spread(i, n, -0.6, ph + 1 + g.u(-0.4, 0.4)), tip = at(m, d, g.u(0.92, 1.04) + (g.r() < 0.18 ? H.stray * g.u(0.5, 1) : 0));
      if (buried(m, tip) > 0.7) continue;
      const cell = g.pick(H.sprays), L = (L0 * g.u(0.8, 1.2)) / Math.max(1, g.aspect(cell) * 0.8);
      const go = norm(mix(across(g, d, H.lift), d, H.poke * g.u(0.6, 1.4)));
      const f = mix([1, 1, 1], H.fresh, clamp(d[1] + 0.5)), s = shade(tip, d) * g.u(0.85, 1.15), w = g.u(-0.06, 0.06);
      g.card(cell, add(tip, go, -L * 0.72), go, L, norm(add(d, g.rnd(0.5))), { own: 0.35, dark: 0.62, gain: [f[0] * s * (1 + w), f[1] * s, f[2] * s * (1 - w)] });
    }
  });
  g.gain = [1, 1, 1];
  g.out = whole;
  g.open = (p) => clamp(0.4 + (0.6 * p[1]) / top);
  return { masses, at, buried, whole };
}

const FRESH: V = [1.05, 1.05, 0.95];

const YEW: Habit = {
  seed: 11, masses: [[0.14, 0.5, 0.05, 0.5, 0.46], [-0.36, 0.34, 0.12, 0.42, 0.34], [0.32, 0.32, -0.32, 0.4, 0.32], [-0.02, 0.28, 0.42, 0.36, 0.28], [-0.22, 0.4, -0.34, 0.36, 0.34]],
  sprays: ['yew_a', 'yew_b'], mats: ['yew_cut'], far: 'yew_cut', core: 'yew_core', coreK: 0.72, n: 230, len: 0.36, poke: 0.45, lift: 0.6, gain: [0.92, 0.98, 1.02], fresh: FRESH, stray: 0.16, midK: 0.9, farK: 0.8,
};
const BOX: Habit = {
  seed: 23, masses: [[-0.15, 0.48, 0, 0.54, 0.47], [0.38, 0.34, 0.1, 0.4, 0.35], [-0.1, 0.32, -0.4, 0.36, 0.32], [0.05, 0.28, 0.42, 0.34, 0.28]],
  sprays: ['box_a', 'box_b'], mats: ['box_cut'], far: 'box_cut', core: 'box_core', coreK: 0.78, n: 240, len: 0.3, poke: 0.3, lift: 0.7, gain: [0.92, 1, 1.05], fresh: FRESH, stray: 0.1, midK: 0.9, farK: 0.68,
};
const VIBURNUM: Habit = {
  seed: 37, masses: [[0.1, 0.72, 0.05, 0.48, 0.46], [-0.36, 0.46, 0.15, 0.4, 0.44], [0.38, 0.44, -0.18, 0.39, 0.42], [-0.1, 0.52, -0.38, 0.36, 0.42], [0.14, 0.34, 0.38, 0.38, 0.34]],
  sprays: ['vib_a', 'vib_b'], mats: ['vib_m', 'vib_a', 'vib_b'], far: 'vib_b', core: 'herb_core', coreK: 0.7, n: 220, len: 0.44, poke: 0.5, lift: 0.7, gain: [0.92, 0.98, 1.0], fresh: FRESH, stray: 0.22, stems: 3, midK: 0.97, farK: 1.0,
};
const HYDRANGEA: Habit = {
  seed: 41, masses: [[0.05, 0.7, 0, 0.54, 0.46], [-0.36, 0.46, 0.15, 0.38, 0.38], [0.36, 0.48, -0.1, 0.38, 0.38], [0, 0.42, 0.38, 0.36, 0.34], [-0.05, 0.5, -0.38, 0.36, 0.36]],
  sprays: ['hyd_a'], mats: ['hyd_m'], far: 'hyd_m', core: 'herb_core', coreK: 0.72, n: 170, len: 0.46, poke: 0.4, lift: 0.5, gain: [1, 1, 1], fresh: FRESH, stray: 0.12, stems: 3,
};

const CREAM: V = [0xbc, 0xbe, 0xae].map((v) => (v / 255) ** 2.2 / 0.27) as V;

const MOPHEAD: Hyd = {
  ...HYD, seed: 3119, R: 0.62, H: 1.06, lump: 0.55, r: 0.105,
  levels: [
    { sprays: 130, spray: 0.46, clumps: 32, clump: 0.5, core: 8, canes: 2, heads: 11, head: 1, parts: 5 },
    { sprays: 20, spray: 0.6, clumps: 20, clump: 0.66, core: 6, canes: 0, heads: 9, head: 1.2, parts: 2 },
    { sprays: 0, spray: 0.8, clumps: 11, clump: 0.85, core: 4, canes: 0, heads: 5, head: 1.4, parts: 1 },
  ],
};

function takeHydrangea(g: Grower, m: Grown) {
  const base = g.pos.length / 3;
  for (let v = 0; v < m.pos.length / 3; v++) {
    const t: V = [m.tint[v * 4], m.tint[v * 4 + 1], m.tint[v * 4 + 2]], w = m.tint[v * 4 + 3];
    const gain: V = w > 0 ? [t[0] * CREAM[0], t[1] * CREAM[1], t[2] * CREAM[2]] : t;
    g.vert([m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]], [m.nor[v * 3], m.nor[v * 3 + 1], m.nor[v * 3 + 2]], m.uv[v * 2], m.uv[v * 2 + 1], gain, 0, m.look[v * 3], m.look[v * 3 + 1], m.look[v * 3 + 2]);
  }
  for (const i of m.idx) g.idx.push(base + i);
}

function hydrangea(g: Grower, l: number) {
  const S = shrub(g, l, HYDRANGEA);
  const r = rngFrom(77), seats: { p: V; n: V; k: number }[] = [];
  for (let i = 0; seats.length < 14 && i < 200; i++) {
    const m = S.masses[i % S.masses.length], d = spread((i * 7) % 23, 23, 0.05, i * 0.7), p = S.at(m, d, 1.0);
    if (S.buried(m, p) > 0.2 || seats.some((s) => len3(add(s.p, p, -1)) < 0.3)) continue;
    seats.push({ p, n: norm(mix(d, UP, 0.3)), k: 0.85 + r() * 0.3 });
  }
  const n = Math.min(seats.length, by(l, 14, 10, 6));
  g.open = () => 0.8;
  for (let i = 0; i < n; i++) {
    const { p, n: d, k } = seats[Math.floor((i * seats.length) / n)], size = 0.28 * k * by(l, 1, 1.15, 1.4);
    g.patch('hyd_head', add(p, d, 0.08), across(g, d, 1), size, d, { gain: mul(CREAM, g.u(0.85, 1.05)), segs: by(l, 2, 1), bend: by(l, 0.6, 0), fold: by(l, -0.3, 0), own: 0.6, gloss: 0 });
  }
}

function grass(g: Grower, l: number, upright: boolean) {
  g.sway = 0.045; g.gloss = 0.1;
  const H = 0.85;
  g.out = (p) => norm([p[0], p[1] * 0.4 + 0.12, p[2]]);
  g.open = (p) => clamp(0.2 + (p[1] / H) * 0.9);
  g.gain = upright ? mul([0.68, 0.9, 0.88], by(l, 1, 0.85, 1)) : mul([0.7, 0.94, 0.88], by(l, 1, 1.05, 1.2));
  const n = by(l, 20, 9, 5);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a), rr = 0.2 * Math.sqrt(g.r());
    const lean = (upright ? 0.22 : 0.42) * g.u(0.4, 1.2), face: V = i % 2 ? [c, 0.1, s] : [-s, 0.2, c];
    const cell = upright || i % 3 === 0 ? 'grass_a' : 'grass_b', L = (cell === 'grass_a' ? H : H * 0.8) * g.u(0.8, 1.1);
    g.card(cell, [c * rr, -0.02, s * rr], [c * lean, 1, s * lean], L, add(face, g.rnd(0.3)), { segs: by(l, 3, 2, 1), bend: i % 2 ? (upright ? 0.15 : 0.35) : 0, own: 0.2, dark: 0.55, gain: g.vary(0.15) }, (cell === 'grass_a' ? 1.15 : 0.9) * by(l, 1, 1.15, 1.25));
  }
  if (l === 0) {
    g.gain = [0.6, 0.72, 0.7];
    for (let i = 0; i < 18; i++) {
      const a = g.u(0, TAU), c = Math.cos(a), s = Math.sin(a), lean = g.u(0.15, upright ? 0.4 : 0.8);
      g.card('blade', [c * 0.12, 0, s * 0.12], [c * lean, 1, s * lean], H * g.u(0.7, 1.1), [-c, 0.8, -s], { segs: 3, bend: upright ? 0.2 : 0.55, dark: 0.6 }, 0.16);
    }
  }
  g.gain = [0.62, 0.95, 0.78];
  for (let i = 0; i < by(l, 6, 3, 2); i++) {
    const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a), lean = g.u(0.05, upright ? 0.25 : 0.55), d = norm([c * lean, 1, s * lean]);
    g.card(upright ? 'plume_a' : 'plume_b', add([0, 0, 0], d, 0.4), d, (upright ? 0.68 : 0.55) * g.u(0.85, 1.1), i % 2 ? [c, 0, s] : [-s, 0, c + 0.01], { segs: by(l, 2, 1), bend: upright ? 0 : 0.3, own: 0.2, dark: 0.9 }, by(l, 1.1, 1.4, 1.8));
  }
  g.gain = [1, 1, 1];
}

function hosta(g: Grower, l: number, cell: string, gain: V) {
  g.gloss = 0.3; g.gain = mul(gain, by(l, 1, 1, 1.15));
  g.out = (p) => norm([p[0] * 0.8, 0.6, p[2] * 0.8]);
  g.open = (p) => clamp(0.3 + p[1] * 2.2 + Math.hypot(p[0], p[2]) * 0.5);
  const rings = by(l, [[13, 0.25, 0.34], [12, 0.55, 0.34], [10, 0.9, 0.31], [6, 1.25, 0.26]], [[7, 0.3, 0.42], [5, 0.8, 0.4], [2, 1.2, 0.34]], [[5, 0.5, 0.48], [3, 1.0, 0.44]]);
  for (const [n, e, L] of rings) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + g.u(-0.25, 0.25) + e * 3, el = e + g.u(-0.1, 0.1), c = Math.cos(a), s = Math.sin(a), rr = 0.24 - e * 0.16;
    g.card(cell, [c * rr, 0.08 + e * 0.17, s * rr], [c * Math.cos(el), Math.sin(el), s * Math.cos(el)], L * g.u(0.85, 1.15), norm([c * Math.sin(el) + g.u(-0.2, 0.2), Math.cos(el), s * Math.sin(el)]),
      { segs: by(l, 3, 2, 1), bend: by(l, 0.7, 0.5, 0), own: 0.55, dark: 0.7, gain: (0.75 + e * 0.3) * g.u(0.9, 1.1) }, 1.15);
  }
  g.gain = [1, 1, 1];
}

function drift(g: Grower, l: number, bloom: string, spikes: boolean) {
  g.gloss = 0.15; g.sway = 0.025;
  const humps: [V, number, number][] = [[[0.1, 0, 0.05], 0.36, spikes ? 0.36 : 0.56], [[-0.24, 0, 0.1], 0.28, spikes ? 0.3 : 0.44], [[0.12, 0, -0.24], 0.27, spikes ? 0.3 : 0.46]];
  g.out = (p) => norm([p[0], 0.45, p[2]]);
  g.open = (p) => clamp(0.45 + p[1] * 1.2);
  const on = (h: [V, number, number], d: V, k = 1): V => [h[0][0] + d[0] * h[1] * k, Math.max(0.04, h[2] * (0.3 + 0.7 * d[1]) * k), h[0][2] + d[2] * h[1] * k];
  if (l < 2) g.shell('herb_core', by(l, 7, 5), 2, (s, t) => { const a = s * TAU, e = t * 1.57; return [Math.cos(a) * Math.cos(e) * 0.36, Math.sin(e) * humps[0][2] * 0.75, Math.sin(a) * Math.cos(e) * 0.36]; }, 0.6);
  const leaves = by(l, 40, 10, spikes ? 4 : 3);
  for (let i = 0; i < leaves; i++) {
    const h = humps[i % 3], d = spread(i, leaves, -0.2, g.u(0, 1)), tip = on(h, d, 1.05), cell = i % 2 ? 'herb_a' : 'herb_b', L = by(l, 0.2, 0.28, 0.36);
    const go = norm(mix(across(g, d, 0.5), d, 0.35));
    g.card(cell, add(tip, go, -L * 0.7), go, L, norm(add(d, g.rnd(0.4))), { dark: 0.7 });
  }
  if (spikes) {
    const n = by(l, 12, 7, 4);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, rr = 0.36 * Math.sqrt((i + 0.5) / n), c = Math.cos(a), s = Math.sin(a), f = g.u(0, TAU);
      g.card(bloom, [c * rr, 0, s * rr], [c * rr, 1, s * rr], 0.66 * g.u(0.8, 1.1) * (1 - rr * 0.5), [Math.cos(f), 0.1, Math.sin(f)], { paint: 1, gain: g.u(0.8, 1.05), segs: by(l, 2, 1), dark: 0.9, own: 0.3 }, by(l, 1, 1.2, 1.5));
    }
    return;
  }
  const n = by(l, 60, 14, 5);
  for (let i = 0; i < n; i++) {
    const h = humps[i % 3], d = spread(i, n, -0.1, g.u(0, 1)), p = on(h, d, by(l, 1.05, 1.05, 0.9)), face = norm(add(add(d, UP, 0.3), g.rnd(0.3)));
    g.patch(bloom, p, across(g, face, 0.8), by(l, 0.26, 0.4, 0.55) * g.u(0.85, 1.15), face, { paint: 1, own: 0.3, gloss: 0.1, gain: g.u(0.85, 1.05) });
  }
}

export function growSet(kind: BedSet, cells: Cells, Make: Make): Growth {
  const a = kind === SETS[0], mop = !a && overlaid(cells) ? mophead(cells, MOPHEAD).lods : null;
  const parts: [number, (g: Grower, l: number) => void][] = a ? [
    [EVERGREEN, (g, l) => { g.sway = 0.01; g.gloss = 0.4; shrub(g, l, YEW); }],
    [LEAFY, (g, l) => { g.sway = 0.025; g.gloss = 0.35; shrub(g, l, VIBURNUM); }],
    [GRASS, (g, l) => grass(g, l, false)],
    [HOSTA, (g, l) => hosta(g, l, 'hosta_b', [0.9, 0.95, 0.95])],
    [BLOOM, (g, l) => drift(g, l, 'cone', false)],
  ] : [
    [EVERGREEN, (g, l) => { g.sway = 0.008; g.gloss = 0.45; shrub(g, l, BOX); }],
    [LEAFY, (g, l) => { g.sway = 0.022; g.gloss = 0.3; if (mop) takeHydrangea(g, mop[l]); else hydrangea(g, l); }],
    [GRASS, (g, l) => grass(g, l, true)],
    [HOSTA, (g, l) => hosta(g, l, 'hosta_a', [0.78, 0.84, 0.88])],
    [BLOOM, (g, l) => drift(g, l, 'salvia', true)],
  ];
  const lods = [0, 1, 2].map((l): Grown => {
    const g = new Make(cells, a ? 5101 : 6203);
    for (const [slot, grow] of parts) {
      const from = g.look.length;
      g.sway = 0.02; g.gloss = 0.3; g.gain = [1, 1, 1];
      grow(g, l);
      for (let i = from; i < g.look.length; i += 3) g.look[i + 2] = markSlot(slot, g.look[i + 2]);
    }
    return g.done();
  });
  return { kind: kind as Kind, lods };
}

export function settleSets(models: (Growth & { ref: number })[]) {
  const of = (k: string) => models.find((m) => m.kind === k);
  for (const [set, like] of [[SETS[0], 'drift_cone'], [SETS[1], 'drift_salvia']]) {
    const m = of(set), o = of(like);
    if (m && o) m.ref = o.ref;
  }
}
