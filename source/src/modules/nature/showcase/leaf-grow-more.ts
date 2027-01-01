
import type { Grower } from '../realism/planting-grow.ts';
import { LILY_LUM } from './leaf-atlas.ts';

type V = [number, number, number];
export type MoreModel = 'leaf_feather' | 'leaf_lily' | 'leaf_hostas' | 'leaf_border' | 'leaf_border_one' | 'leaf_ivy' | 'leaf_ivy_top';
const PETAL = 0.28;
export const MORE_MODELS: Record<MoreModel, { size: V; lum: number; casts: boolean; ref?: number }> = {
  leaf_feather: { size: [0.7, 1.5, 0.7], lum: 0.07, casts: true },
  leaf_lily: { size: [0.7, 0.6, 0.7], lum: 0.08, casts: true, ref: LILY_LUM },
  leaf_hostas: { size: [1, 0.3, 1], lum: 0.1, casts: false },
  leaf_border: { size: [1, 0.25, 0.3], lum: 0.09, casts: false },
  leaf_border_one: { size: [1, 0.25, 0.3], lum: 0.09, casts: false, ref: PETAL },
  leaf_ivy: { size: [2, 3, 0.3], lum: 0.075, casts: false },
  leaf_ivy_top: { size: [2, 3, 0.3], lum: 0.075, casts: false },
};

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const TAU = Math.PI * 2;
const lin = (h: number, k = 1): V => [16, 8, 0].map((s) => (((h >> s) & 255) / 255) ** 2.2 * k) as V;

function stalk(g: Grower, a: V, b: V, r: number) {
  const [u0, v0, u1, v1] = g.rect('stem'), u = u0 + (u1 - u0) * 0.25, v = (v0 + v1) / 2, c: V = [0.3, 0.5, 0.35];
  for (const s of [[r, 0, 0], [0, 0, r]] as V[]) {
    const q = [add(a, s, -1), add(a, s), add(b, s, 0.7), add(b, s, -0.7)].map((p, i) => g.vert(p, g.out(p), u, v, c, 0, g.sway * (i > 1 ? 0.8 : 0.2) + 0.0005, g.open(p), 0));
    g.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
}

function trumpet(g: Grower, l: number, p: V, n: V, size: number) {
  const [u0, v0, u1, v1] = g.rect('lily'), s = norm(cross(n, [0.2, 1, 0.1])), t = cross(s, n), k = g.u(0.85, 1.1), sw = g.sway * 0.8 + 0.0005;
  const at = (x: number, y: number, deep: number, shade: number) => {
    const q = add(add(add(p, s, x * size), t, y * size), n, -deep * size);
    return g.vert(q, norm(add(add(n, s, x), t, y)), u0 + (u1 - u0) * (x + 0.5), v0 + (v1 - v0) * (y + 0.5), [k * shade, k * shade, k * shade], 1, sw, 1, 0.1);
  };
  const c = [at(-0.5, -0.5, 0, 1), at(0.5, -0.5, 0, 1), at(0.5, 0.5, 0, 1), at(-0.5, 0.5, 0, 1)];
  if (l) { g.idx.push(c[0], c[1], c[2], c[0], c[2], c[3]); return; }
  const m = at(0, 0, 0.35, 0.7);
  for (let i = 0; i < 4; i++) g.idx.push(m, c[i], c[(i + 1) % 4]);
}

const MIXED = [0xa02a28, 0xbc7090, 0xc4742c, 0xa02a28, 0xb4b2a8, 0xbc7090, 0x7a5ca8, 0xc8aa34].map((h) => lin(h, 1 / 0.467));

function border(g: Grower, l: number, one: boolean) {
  g.sway = 0.012; g.gloss = 0.2;
  g.out = (p) => norm([0, 0.25, p[2] * 1.5]);
  g.open = (p) => clamp(0.4 + p[1] * 3);
  const leaves = by(l, 10, 5, 2);
  for (let i = 0; i < leaves; i++) {
    const x = -0.5 + (i + 0.5) / leaves, side = i % 2 ? 1 : -1;
    g.card(i % 2 ? 'herb_a' : 'herb_b', [x, 0, side * 0.06], [0, 1, side * 0.3], by(l, 0.17, 0.2, 0.24), [g.u(-0.4, 0.4), 0.6, side], { own: 0.3, dark: 0.7 });
  }
  if (l < 2) g.shell('herb_core', 2, 1, (u, v) => [(u - 0.5) * 1.02, 0.1, (v - 0.5) * 0.2], 0.6);
  const n = by(l, one ? 14 : 12, 6, 3);
  for (let i = 0; i < n; i++) {
    const x = -0.5 + ((i + g.u(0.2, 0.8)) / n), top = i % 3 === 0, side = i % 2 ? 1 : -1, a = g.u(0, TAU);
    const p: V = [x, top ? g.u(0.19, 0.24) : g.u(0.12, 0.17), top ? g.u(-0.05, 0.05) : side * 0.1];
    const face: V = top ? norm([g.u(-0.3, 0.3), 1, g.u(-0.3, 0.3)]) : norm([g.u(-0.4, 0.4), 0.8, side]);
    g.patch(one ? 'annual' : 'posy', p, top ? [Math.cos(a), 0, Math.sin(a)] : [0, 1, -side * 0.8], by(l, one ? 0.2 : 0.26, 0.3, 0.38), face, { paint: one ? 1 : 0, own: 0.3, gloss: 0.05, gain: g.u(0.85, 1.1) });
  }
  if (l === 0) for (let i = 0; i < 10; i++) {
    const p: V = [g.u(-0.5, 0.5), g.u(0.16, 0.26), g.u(-0.13, 0.13)], face = norm([g.u(-0.5, 0.5), 1, p[2] * 6]);
    g.patch('peri1', p, [1, 0, 0.3], g.u(0.05, 0.065), face, one ? { paint: 1, gain: PETAL / 0.467, own: 0.5, gloss: 0.05 } : { gain: g.pick(MIXED), own: 0.5, gloss: 0.05 });
  }
}

function ivy(g: Grower, l: number, top: boolean) {
  g.sway = 0.004; g.gloss = 0.3; g.gain = [0.85, 0.95, 0.85];
  const ph = g.u(0, 6);
  const swell = (x: number, y: number) => 0.5 + 0.3 * Math.sin(x * 2.1 + y * 1.3 + ph) + 0.2 * Math.sin(x * 4.7 - y * 3.9 + ph * 2);
  const crown = (x: number) => (top ? 2.45 + 0.4 * Math.sin(x * 2.6 + ph) + 0.25 * Math.sin(x * 7.1 + ph * 3) : 3.1);
  g.out = (p) => norm([(swell(p[0] - 0.2, p[1]) - swell(p[0] + 0.2, p[1])) * 1.2, 0.4 + (swell(p[0], p[1] - 0.2) - swell(p[0], p[1] + 0.2)) * 1.2, -1]);
  g.open = (p) => clamp(0.35 - p[2] * 3);
  g.shell('herb_core', by(l, 3, 3, 2), by(l, 4, 3, 2), (u, v) => {
    const x = (u - 0.5) * 2.1;
    return [x, v * (top ? crown(x) - 0.45 : 3.05), -0.03];
  }, by(l, 0.45, 0.55, 0.8));
  const n = by(l, 170, 60, 18), size = by(l, 0.46, 0.75, 1.25);
  for (let i = 0, tries = 0; i < n && tries < n * 5; tries++) {
    const x = g.u(-1.08, 1.08), y = g.u(0.1, 3.05), gap = crown(x) - y;
    if (gap < 0) continue;
    if (gap < 0.6 && g.r() > gap / 0.6 + 0.3) continue;
    i++;
    const w = swell(x, y), out = g.u(0, 1), k = (0.7 + 0.35 * w) * (0.8 + 0.35 * out) * g.u(0.9, 1.1);
    const s = size * g.u(0.8, 1.2) * (gap < 0.5 ? 0.7 : 1);
    g.patch('ivy_a', [x, Math.max(y, s * 0.3), -(0.06 + w * 0.08 + out * 0.07)], [g.u(-0.5, 0.5), 1, -0.1], s, norm([g.u(-0.4, 0.4), g.u(0.1, 0.6), -1]), { own: 0.3, gain: k });
  }
  if (top) for (let i = 0; i < by(l, 6, 4, 2); i++) {
    const x = g.u(-0.9, 0.9);
    g.card('ivy_b', [x, crown(x) - 0.7, -0.05], [g.u(-0.4, 0.4), 1, 0], g.u(0.8, 1.1), [0, 0.2, -1], { own: 0.25 });
  }
}

export const MORE_GEN: Record<MoreModel, (g: Grower, l: number) => void> = {
  leaf_feather(g, l) {
    g.sway = 0.04; g.gloss = 0.1;
    g.out = (p) => norm([p[0], 0.25 + p[1] * 0.3, p[2]]);
    g.open = (p) => clamp(0.25 + p[1] * 0.9);
    const n = by(l, 26, 14, 5);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a), r = 0.13 * Math.sqrt(g.r()), f = a + (i % 2) * 1.57;
      g.card('fine_grass', [c * r, -0.02, s * r], [c * 0.14, 1, s * 0.14], g.u(0.8, 1.1), [Math.cos(f), 0.1, Math.sin(f)], { segs: by(l, 2, 1), own: 0.15, dark: 0.7, gain: g.vary(0.15) }, by(l, 0.6, 0.7, 0.8));
    }
    if (l === 0) for (let i = 0; i < 40; i++) {
      const a = g.u(0, TAU), c = Math.cos(a), s = Math.sin(a), lean = g.u(0.05, 0.3);
      g.card('blade', [c * 0.1, 0, s * 0.1], [c * lean, 1, s * lean], g.u(0.6, 1.0), [-c, 0.6, -s], { segs: 3, bend: 0.12, dark: 0.6, gain: [0.26, 0.34, 0.42] }, 0.06);
    }
    const m = by(l, 8, 6, 3);
    for (let i = 0; i < m; i++) {
      const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a), r = g.u(0.02, 0.14), lean = g.u(0.03, 0.18), f = g.u(0, TAU), k = g.u(0.9, 1.2);
      g.card('fine_plume', [c * r, g.u(0.25, 0.55), s * r], [c * lean, 1, s * lean], g.u(0.9, 1.02), [Math.cos(f), 0, Math.sin(f)], { segs: by(l, 2, 1), own: 0.15, dark: 0.8, gain: k }, by(l, 0.6, 0.7, 0.8));
    }
  },
  leaf_lily(g, l) {
    g.sway = 0.025; g.gloss = 0.25;
    g.out = (p) => norm([p[0], 0.3, p[2]]);
    g.open = (p) => clamp(0.3 + p[1] * 2);
    const n = by(l, 20, 12, 4);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a), f = a * 1.3;
      g.card('straps', [c * 0.12, -0.03, s * 0.12], [c * 0.35, 1, s * 0.35], g.u(0.45, 0.56), [Math.cos(f), 0.2, Math.sin(f)], { segs: by(l, 2, 1), own: 0.2, dark: 0.75, gain: g.vary(0.12) }, 1.25);
    }
    if (l === 0) for (let i = 0; i < 24; i++) {
      const a = g.u(0, TAU), c = Math.cos(a), s = Math.sin(a), lean = g.u(0.2, 0.7);
      g.card('blade', [c * 0.06, 0, s * 0.06], [c * lean, 1, s * lean], g.u(0.4, 0.55), [-c, 0.6, -s], { segs: 3, bend: 0.7, dark: 0.6, gain: [0.45, 0.6, 0.55] }, 0.16);
    }
    const m = by(l, 6, 5, 4);
    for (let i = 0; i < m; i++) {
      const a = i * 2.39996 + g.u(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), r = g.u(0.1, 0.24), tip: V = [c * r, g.u(0.44, 0.56), s * r];
      if (l < 2) stalk(g, [c * 0.04, 0, s * 0.04], tip, by(l, 0.005, 0.007));
      for (let j = 0; j < (l === 0 && i % 2 ? 2 : 1); j++) {
        const b = a + j * 1.6, d = norm([Math.cos(b), g.u(0.5, 1.1), Math.sin(b)]);
        trumpet(g, l, add(tip, d, 0.05), d, g.u(0.12, 0.15) * by(l, 1, 1.15, 1.5));
      }
    }
  },
  leaf_hostas(g, l) {
    g.sway = 0.004; g.gloss = 0.4; g.gain = [1.1, 1.15, 1.05];
    g.out = (p) => norm([p[0] * 0.3, 1, p[2] * 0.3]);
    g.open = (p) => clamp(0.35 + p[1] * 2.5);
    g.shell('herb_core', by(l, 2, 1), by(l, 2, 1), (u, v) => [(u - 0.5) * 1.02, 0.1 + (u === 0.5 && v === 0.5 ? 0.04 : 0), (v - 0.5) * 1.02], 0.45);
    const spots = [[-0.25, -0.25], [0.25, -0.22], [-0.22, 0.25], [0.26, 0.26]];
    if (l === 0) for (const [x0, z0] of spots) {
      const x = x0 + g.u(-0.06, 0.06), z = z0 + g.u(-0.06, 0.06), turn = g.u(0, TAU), tone = g.u(0.9, 1.1);
      g.out = (p) => norm([(p[0] - x) * 1.5, 0.5, (p[2] - z) * 1.5]);
      for (const [n, e, L, y] of [[8, 0.25, 0.28, 0.1], [7, 0.5, 0.26, 0.15], [5, 0.8, 0.21, 0.2]]) for (let i = 0; i < n; i++) {
        const a = turn + (i / n) * TAU + e * 3 + g.u(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a), el = e + g.u(-0.1, 0.1);
        g.card('hosta_b', [x + c * 0.05, y, z + s * 0.05], [c * Math.cos(el), Math.sin(el), s * Math.cos(el)], L * g.u(0.85, 1.15), norm([c * Math.sin(el), Math.cos(el), s * Math.sin(el)]), { segs: 2, bend: 0.5, own: 0.5, dark: 0.6, gain: (0.7 + e * 0.4) * tone * g.u(0.9, 1.1) }, 1.15);
      }
    }
    g.out = (p) => norm([p[0] * 0.3, 1, p[2] * 0.3]);
    const n = by(l, 0, 12, 5);
    for (let i = 0; i < n; i++) {
      const [x, z] = spots[i % 4], a = g.u(0, TAU), up = i >= 4, k = up ? 0.5 : 1;
      g.patch('hostas', [x * k * 1.1, up ? 0.26 : 0.17, z * k * 1.1], [Math.cos(a), 0.1, Math.sin(a)], by(l, 0.6, up ? 0.55 : 0.7, 0.85), norm([x, 1, z]), { own: 0.4, gain: up ? 1.15 : 0.95 });
    }
  },
  leaf_border: (g, l) => border(g, l, false),
  leaf_border_one: (g, l) => border(g, l, true),
  leaf_ivy: (g, l) => ivy(g, l, false),
  leaf_ivy_top: (g, l) => ivy(g, l, true),
};
