import type { Grower } from '../realism/planting-grow.ts';

type V = [number, number, number];
export type OpenModel = 'leaf_arch' | 'leaf_miscanthus' | 'leaf_dogwood' | 'leaf_court';
export const OPEN_MODELS: Record<OpenModel, { size: V; lum: number; casts: boolean }> = {
  leaf_arch: { size: [1.3, 1, 1.3], lum: 0.08, casts: true },
  leaf_miscanthus: { size: [1.5, 1.9, 1.5], lum: 0.08, casts: true },
  leaf_dogwood: { size: [4, 3.4, 4], lum: 0.085, casts: true },
  leaf_court: { size: [5, 8.5, 5], lum: 0.085, casts: true },
};

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const curve = (a: V, m: V, b: V, t: number) => mix(mix(a, m, t), mix(m, b, t), t);
const TAU = Math.PI * 2;

interface Ribbon { w0: number; w1: number; segs: number; dark: number; gain: V;}
function ribbon(g: Grower, cell: string, a: V, m: V, b: V, side: V, o: Ribbon) {
  const [u0, v0, u1, v1] = g.rect(cell), base = g.pos.length / 3;
  for (let i = 0; i <= o.segs; i++) {
    const t = i / o.segs, p = curve(a, m, b, t), w = (o.w0 + (o.w1 - o.w0) * t) / 2, k = o.dark + (1 - o.dark) * Math.min(1, t * 1.5);
    const c = mul(o.gain, k), sw = g.sway * (0.2 + 0.8 * t) + 0.0005, open = g.open(p), n = g.out(p);
    g.vert(add(p, side, -w), n, u0, v1 + (v0 - v1) * t, c, 0, sw, open, g.gloss);
    g.vert(add(p, side, w), n, u1, v1 + (v0 - v1) * t, c, 0, sw, open, g.gloss);
    if (i) { const e = base + i * 2; g.idx.push(e - 2, e - 1, e + 1, e - 2, e + 1, e); }
  }
}

function fountain(g: Grower, l: number, R: number, H: number, foot: number, dark: number, tint: V) {
  g.sway = 0.04; g.gloss = 0.15;
  g.out = (p) => norm([p[0] / R, 0.6 + (p[1] / H) * 0.6, p[2] / R]);
  g.open = (p) => clamp(0.3 + (p[1] / H) * 0.8 + (Math.hypot(p[0], p[2]) / R) * 0.3);
  const turn = g.u(0, TAU), n = by(l, 40, 20, 8), [u0, v0, u1, v1] = g.rect('sheaf');
  for (let i = 0; i < n; i++) {
    const a = turn + i * 2.39996, c = Math.cos(a), s = Math.sin(a), b = a + g.u(-0.7, 0.7), dx = Math.cos(b), dz = Math.sin(b);
    const r0 = -foot * g.u(0, 0.8), off = g.u(-0.7, 0.7) * foot, o: V = [c * r0 - s * off, -0.03, s * r0 + c * off];
    const w = R * g.u(0.95, 1.25), h = H * g.u(0.95, 1.2), lean = g.u(-0.25, 0.25) * H, k = g.u(0.85, 1.2), warm = g.u(-0.1, 0.1);
    const gain: V = [tint[0] * k * (1 + warm), tint[1] * k, tint[2] * k * (1 - warm)], base = g.pos.length / 3, segs = by(l, 3, 2, 1);
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, shade = dark + (1 - dark) * Math.min(1, t * 1.6), col = mul(gain, shade), sw = g.sway * (0.2 + 0.8 * t) + 0.0005;
      for (const e of [0, 1]) {
        const p: V = [o[0] + dx * w * e - dz * lean * t * t, o[1] + h * t, o[2] + dz * w * e + dx * lean * t * t];
        g.vert(p, g.out(p), u0 + (u1 - u0) * e, v1 + (v0 - v1) * t, col, 0, sw, g.open(p), g.gloss);
      }
      if (j) { const q = base + j * 2; g.idx.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); }
    }
  }
  if (l === 0) for (let i = 0; i < 50; i++) {
    const a = g.u(0, TAU), c = Math.cos(a), s = Math.sin(a), f = g.u(0.1, 1), at = (r: number, y: number): V => [c * r, y, s * r];
    const reach = R * (0.3 + 0.8 * f), high = H * g.u(0.9, 1.1);
    ribbon(g, 'blade', at(foot * f, 0), at(reach * 0.55, high * (0.8 + 0.5 * f)), at(reach, high * (1 - 0.45 * f * f)), norm([-Math.sin(a + 0.8), 0.4, Math.cos(a + 0.8)]), { w0: 0.02, w1: 0.005, segs: 4, dark, gain: [0.42 * tint[0], 0.55 * tint[1], 0.6 * tint[2]] });
  }
}

interface Pad { c: V; r: number; h: number }
interface Frame { wood: { a: V; m: V; b: V; r0: number; r1: number; rank: number }[]; pads: Pad[] }

function dress(g: Grower, l: number, F: Frame, o: { R: number; low: number; H: number; sprays: number; len: number; leaves: string[]; mats: string[] }) {
  g.sway = 0.03; g.gloss = 0.3;
  const cy = (o.low + o.H) / 2, ry = (o.H - o.low) / 2;
  const vol = (p: V): V => norm([p[0] / o.R, (p[1] - cy) / ry + 0.45, p[2] / o.R]);
  g.out = vol;
  g.open = (p) => clamp(0.5 + 0.3 * (Math.hypot(p[0], p[2]) / o.R) + 0.25 * ((p[1] - o.low) / (o.H - o.low)));
  for (const w of F.wood) {
    if (w.rank > by(l, 2, 1, 0) && !(l === 2 && w.rank === 1 && w.r0 > 0.07)) continue;
    const thick = by(l, 1, 1.15, 1.4), r0 = w.r0 * thick, r1 = w.r1 * thick, sides = by(l, w.rank ? 3 : 6, w.rank ? 3 : 4, 3);
    if (l === 0 || (l === 1 && !w.rank)) {
      const mid = curve(w.a, w.m, w.b, 0.5), r = (r0 + r1) / 2;
      g.limb(w.a, mid, r0, r, sides); g.limb(mid, w.b, r, r1, sides);
    } else g.limb(w.a, w.b, r0, r1, sides);
  }
  const per = Math.round(o.sprays / F.pads.length);
  F.pads.forEach((P, i) => {
    const lift = clamp((P.c[1] - o.low) / (o.H - o.low)), k0 = (0.8 + 0.4 * lift) * (0.92 + 0.12 * Math.sin(i * 5.3));
    g.out = (p) => norm(mix(vol(p), norm([(p[0] - P.c[0]) / P.r, (p[1] - P.c[1]) / P.h + 0.3, (p[2] - P.c[2]) / P.r]), 0.5));
    const on = (j: number, n: number, k: number): [V, V] => {
      const y = 1 - (1.8 * (j + 0.5)) / n, a = j * 2.39996 + i + g.u(-0.4, 0.4), q = Math.sqrt(Math.max(0, 1 - y * y)), d: V = [Math.cos(a) * q, y, Math.sin(a) * q];
      return [d, add(P.c, [d[0] * P.r * k, d[1] * P.h * k, d[2] * P.r * k])];
    };
    const mats = by(l, 1, 2, 3);
    for (let j = 0; j < mats; j++) {
      const a = j * 2.1 + i * 1.3, [d, p] = on(j, mats, 0.4);
      const flat = j === 0 && l !== 0, face: V = flat ? norm([d[0] * 0.3, 1, d[2] * 0.3]) : norm([Math.cos(a), 0.6, Math.sin(a)]);
      const size = P.r * by(l, 1.3, 1.7, 2.2);
      g.patch(g.pick(o.mats), flat ? add(P.c, [0, P.h * 0.3, 0]) : p, flat ? [Math.cos(a), 0, Math.sin(a)] : [-Math.sin(a), 0.15, Math.cos(a)], size, face, { own: 0.2, gain: k0 * by(l, 0.7, 0.85, 1) });
    }
    const n = by(l, per, Math.max(3, Math.round(per / 4)), 0);
    for (let j = 0; j < n; j++) {
      const [d, tip] = on(j, n, g.u(0.45, 1.3)), L = o.len * by(l, 1, 1.5) * g.u(0.75, 1.25);
      const go = norm([d[0] + (P.c[0] / o.R) * 0.6, d[1] * 0.4 + 0.2, d[2] + (P.c[2] / o.R) * 0.6]);
      const s = k0 * (0.7 + 0.4 * (d[1] * 0.5 + 0.5)) * g.u(0.85, 1.15), w = g.u(-0.08, 0.08);
      g.card(g.pick(o.leaves), add(tip, go, -L * 0.7), go, L, norm(add([d[0], d[1] + 0.8, d[2]], g.rnd(0.6))), { own: 0.4, dark: 0.6, gain: [s * (1 + w), s, s * (1 - w)] });
    }
  });
  g.out = vol;
}

const jit = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) - 0.5; };
const polar = (a: number, r: number, y: number): V => [Math.cos(a) * r, y, Math.sin(a) * r];

function dogwood(): Frame {
  const F: Frame = { wood: [], pads: [] };
  const tiers = [[1.45, 1.6, 5], [2.3, 1.3, 4], [3.05, 0.75, 3]];
  const stems = [0, 1, 2, 3].map((i) => {
    const a = i * 1.57 + jit(i, 1) * 0.5, A = polar(a, 0.1, -0.15), M = polar(a, 0.3, 1.2), B = polar(a, 0.75 + jit(i, 3) * 0.2, 2.95);
    F.wood.push({ a: A, m: M, b: B, r0: 0.065, r1: 0.018, rank: 0 });
    return (y: number) => curve(A, M, B, clamp(y / 2.95));
  });
  tiers.forEach(([y, reach, n], t) => {
    for (let i = 0; i < n; i++) {
      const id = t * 10 + i, a = (i / n) * TAU + t * 0.7 + jit(id, 4) * 0.5, end = polar(a, reach + jit(id, 5) * 0.3, y + jit(id, 6) * 0.25);
      const from = stems.map((s) => s(y - 0.45)).reduce((m, q) => (Math.hypot(q[0] - end[0], q[2] - end[2]) < Math.hypot(m[0] - end[0], m[2] - end[2]) ? q : m));
      const mid = add(mix(from, end, 0.45), [0, 0.15, 0]);
      F.wood.push({ a: from, m: mid, b: end, r0: 0.034 - t * 0.006, r1: 0.01, rank: 1 });
      F.pads.push({ c: add(end, [0, 0.1, 0]), r: 0.6, h: 0.12 });
      const fork = curve(from, mid, end, 0.6), twig = add(fork, polar(a + (i % 2 ? 1.1 : -1.1), 0.65, 0.12));
      F.wood.push({ a: fork, m: mix(fork, twig, 0.5), b: twig, r0: 0.016, r1: 0.007, rank: 2 });
      F.pads.push({ c: add(twig, [0, 0.08, 0]), r: 0.42, h: 0.12 });
    }
  });
  F.pads.push({ c: [0, 3.25, 0], r: 0.6, h: 0.16 });
  return F;
}

function court(): Frame {
  const F: Frame = { wood: [], pads: [] };
  const A: V = [0, -0.2, 0], M: V = [0.15, 3.5, 0.05], B: V = [-0.1, 7.4, 0.15];
  F.wood.push({ a: A, m: M, b: B, r0: 0.16, r1: 0.03, rank: 0 });
  const n = 8;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), from = curve(A, M, B, 0.33 + t * 0.52), a = i * 2.39996 + jit(i, 1) * 0.5;
    const reach = 2.1 - t * 1.0 + jit(i, 2) * 0.5, rise = 1.7 - t * 0.4 + jit(i, 3) * 0.6;
    const end = add(from, polar(a, reach, rise)), mid = add(from, polar(a, reach * 0.6, rise * 0.35));
    F.wood.push({ a: from, m: mid, b: end, r0: 0.085 - t * 0.03, r1: 0.018, rank: 1 });
    F.pads.push({ c: add(end, [0, 0.2, 0]), r: 0.92, h: 0.5 });
    for (const s of [-1, 1]) {
      const fork = curve(from, mid, end, s < 0 ? 0.5 : 0.7), twig = add(fork, polar(a + s * 0.8, 1.0 - t * 0.3, 0.8 + jit(i, s + 5) * 0.4));
      F.wood.push({ a: fork, m: add(mix(fork, twig, 0.5), [0, -0.1, 0]), b: twig, r0: 0.035, r1: 0.012, rank: 2 });
      F.pads.push({ c: add(twig, [0, 0.15, 0]), r: 0.88, h: 0.58 });
    }
  }
  F.pads.push({ c: add(B, [0, 0.4, 0]), r: 0.72, h: 0.42 });
  return F;
}

export const OPEN_GEN: Record<OpenModel, (g: Grower, l: number) => void> = {
  leaf_arch: (g, l) => fountain(g, l, 0.66, 1.05, 0.16, 0.3, [1.25, 1.2, 1.05]),
  leaf_miscanthus(g, l) {
    fountain(g, l, 0.76, 1.45, 0.22, 0.45, [1.2, 1.2, 1.1]);
    const keep = g.open;
    g.open = () => 1;
    const n = by(l, 26, 18, 9);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + g.u(-0.3, 0.3), f = Math.sqrt((i + 0.5) / n), lean = 0.15 + f * 0.4 + g.u(-0.05, 0.1);
      const top = polar(a, 0.15 + f * 0.5, 1.98 - f * 0.35 + g.u(-0.15, 0.08)), go = norm(polar(a, lean, 1)), L = by(l, 0.4, 0.48, 0.6) * g.u(0.85, 1.15);
      const neck = add(top, go, -L), k = g.u(0.8, 1.05), cell = i % 2 ? 'tassel' : 'tassel_b';
      if (l < 2) {
        const [u0, v0, u1, v1] = g.rect('stem'), u = u0 + (u1 - u0) * 0.75, v = (v0 + v1) / 2, root = polar(a, 0.1 + f * 0.15, 0.6), s = polar(a + 1.57, 0.008, 0), c: V = [1.3, 1.1, 0.8];
        const q = [add(root, s, -1), add(root, s), add(neck, go, 0.05)].map((p, j) => g.vert(p, g.out(p), u, v, c, 0, j > 1 ? 0.03 : 0.01, 0.8, 0));
        g.idx.push(q[0], q[1], q[2]);
      }
      const faces = l === 0 ? 2 : 1, turn = g.u(0, TAU);
      for (let j = 0; j < faces; j++) {
        const side = norm(cross(go, polar(turn + j * 1.57, 1, 0))), w = L * by(l, 0.45, 0.55, 0.7);
        ribbon(g, cell, neck, add(mix(neck, top, 0.5), [0, 0.04, 0]), add(top, polar(a, 0.06, 0)), side, { w0: w, w1: w, segs: by(l, 2, 1), dark: 0.85, gain: [k, k, k] });
      }
    }
    g.open = keep;
  },
  leaf_dogwood: (g, l) => dress(g, l, dogwood(), { R: 2, low: 1.3, H: 3.4, sprays: 560, len: 0.34, leaves: ['vib_a', 'vib_b', 'privet'], mats: ['vib_a', 'vib_b'] }),
  leaf_court: (g, l) => dress(g, l, court(), { R: 2.5, low: 3.2, H: 8.5, sprays: 600, len: 0.7, leaves: ['vib_a', 'vib_b', 'privet'], mats: ['vib_a', 'vib_b'] }),
};
