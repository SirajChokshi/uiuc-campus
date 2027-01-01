
import { Grower, type Cells, type Grown } from '../realism/planting-grow.ts';

type V = [number, number, number];
export type BedModel = 'spill' | 'drape' | 'tree' | 'blossom' | 'edge_steel' | 'edge_stone' | 'edge_brick' | 'edge_timber';
export const BED_MODELS: Record<BedModel, { size: V; lum: number; casts: boolean; ref?: number }> = {
  spill: { size: [1.1, 0.45, 0.2], lum: 0.085, casts: false },
  drape: { size: [0.7, 0.6, 0.7], lum: 0.09, casts: true },
  tree: { size: [3, 4, 3], lum: 0.085, casts: true },
  blossom: { size: [3, 3.6, 3], lum: 0.085, casts: true, ref: 0.3 },
  edge_steel: { size: [1, 0.1, 0.02], lum: 0.23, casts: false, ref: 0.23 },
  edge_stone: { size: [1, 0.14, 0.2], lum: 0.23, casts: false, ref: 0.23 },
  edge_brick: { size: [1, 0.1, 0.11], lum: 0.23, casts: false, ref: 0.23 },
  edge_timber: { size: [1, 0.14, 0.14], lum: 0.11, casts: false, ref: 0.11 },
};

const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const TAU = Math.PI * 2;

function runner(g: Grower, l: number, o: V, c: number, s: number, len: number, out = 0.35) {
  const cell = l === 0 && g.r() < 0.3 ? 'ivy_b' : 'trail';
  g.card(cell, o, [c * out, l < 2 ? -0.55 : -1, s * out], len, [c, 0.8, s], { segs: by(l, 4, 2, 1), bend: by(l, 0.75, 0.5, 0), own: 0.4, dark: 0.85, gain: g.vary(0.15, 0.1) }, by(l, 1, 1.3, 1.7));
}

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

function tree(g: Grower, l: number, bloom: boolean) {
  const [W, H] = BED_MODELS[bloom ? 'blossom' : 'tree'].size, R = W / 2, low = H * (bloom ? 0.36 : 0.4), cy = (H + low) / 2, ry = (H - low) / 2;
  g.sway = 0.03; g.gloss = 0.25;
  const mid: V = [0, cy, 0];
  let heart: V = mid, reach = 0.7;
  g.out = (p) => norm(add(norm([p[0] / R, (p[1] - cy) / ry + 0.35, p[2] / R]), norm(add(p, heart, -1)), 0.6));
  g.open = (p) => clamp(0.35 + 0.45 * (Math.hypot(p[0] - heart[0], p[1] - heart[1], p[2] - heart[2]) / reach) + 0.25 * ((p[1] - low) / (H - low)));
  const sides = by(l, 6, 4, 3);
  const lead = (y: number): V => [0.06 * Math.sin(y * 1.3), y, 0.05 * Math.cos(y * 1.1)];
  if (!bloom) {
    const ys = l === 2 ? [-0.15, cy] : [-0.15, low * 0.5, low, cy + 0.2], rs = l === 2 ? [0.09, 0.04] : [0.1, 0.075, 0.06, 0.03];
    for (let i = 1; i < ys.length; i++) g.limb(add(lead(ys[i - 1]), [0, i > 1 ? -0.03 : 0, 0]), lead(ys[i]), rs[i - 1], rs[i], sides);
  }
  const stems: V[] = [];
  if (bloom) for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.3, c = Math.cos(a), z = Math.sin(a), foot: V = [c * 0.08, -0.15, z * 0.08], knee: V = [c * 0.25, low * 0.55, z * 0.25], top: V = [c * 0.6, low + 0.35, z * 0.6], r = by(l, 0.05, 0.055, 0.07);
    if (l === 2) g.limb(foot, top, r, 0.035, 3); else { g.limb(foot, knee, r, 0.042, by(l, 5, 4)); g.limb(knee, top, 0.042, 0.03, by(l, 5, 4)); }
    stems.push(top);
  }
  const n = 10, clusters: { c: V; r: number }[] = [];
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, t = i / (n - 1), a = i * 2.4 + 0.4, e = -0.45 + t * 1.7, k = last ? 0.08 : 0.56 + 0.08 * Math.sin(i * 7.1);
    const c: V = [Math.cos(a) * Math.cos(e) * R * k, cy + Math.sin(e) * ry * (last ? 0.55 : 0.6), Math.sin(a) * Math.cos(e) * R * k];
    clusters.push({ c, r: 0.56 + 0.1 * Math.sin(i * 3.3) });
    if ((l === 2 && i % 2) || (last && !bloom)) continue;
    const from = bloom ? stems.reduce((m, q) => (Math.hypot(q[0] - c[0], q[2] - c[2]) < Math.hypot(m[0] - c[0], m[2] - c[2]) ? q : m)) : lead(Math.max(low - 0.2, c[1] - 0.75 + (i % 2) * 0.2));
    const b = mix(from, c, 0.5), knee: V = [b[0], b[1] + 0.18, b[2]];
    if (l === 0) { g.limb(from, knee, 0.035, 0.024, 4); g.limb(knee, c, 0.024, 0.01, 3); } else g.limb(from, c, 0.035, 0.012, 3);
  }
  const leaf = bloom ? ['privet', 'vib_b'] : ['vib_a', 'vib_b', 'privet'];
  for (const { c, r } of clusters) {
    heart = c; reach = r;
    const dir = (i: number, m: number): V => { const y = 1 - (1.8 * (i + 0.5)) / m, a = i * 2.4 + g.u(-0.4, 0.4), q = Math.sqrt(1 - y * y); return [Math.cos(a) * q, y, Math.sin(a) * q]; };
    const mats = by(l, 8, 6, 3);
    for (let i = 0; i < mats; i++) {
      const d = dir(i, mats), p = add(c, [d[0] * r * 0.6, d[1] * r * 0.5, d[2] * r * 0.6]);
      g.patch('vib_m', p, add([0, 1, 0], g.rnd(0.6)), by(l, 0.7, 0.85, 1.25), norm(add(d, g.rnd(0.4))), { own: 0.25, gain: g.vary(0.12) });
    }
    const sprays = by(l, bloom ? 28 : 40, 10, 0);
    for (let i = 0; i < sprays; i++) {
      const d = dir(i, sprays), tip = add(c, [d[0] * r * 1.1, d[1] * r * 0.85, d[2] * r * 1.1]), go = norm(add(d, [0, 0.5, 0])), L = by(l, 0.45, 0.65) * g.u(0.8, 1.2);
      g.card(g.pick(leaf), add(tip, go, -L * 0.8), go, L, norm(add(d, g.rnd(0.6))), { own: 0.3 });
    }
    if (bloom) {
      const m = by(l, 26, 10, 3);
      for (let i = 0; i < m; i++) {
        const d = dir(i, m), k = g.u(0.8, 1.05), p = add(c, [d[0] * r * k, d[1] * r * k * 0.8, d[2] * r * k]);
        g.patch(i % 3 ? 'annual' : 'cone', p, add([0, 1, 0], g.rnd(0.8)), by(l, 0.24, 0.38, 0.75) * g.u(0.75, 1.25), norm(add(d, g.rnd(0.7))), { paint: 1, own: 0.3, gloss: 0.05, gain: g.u(0.8, 1.05) });
      }
    }
  }
}

function block(g: Grower, x0: number, x1: number, h: number, d: number, bevel: number, k: number, ends: boolean, grain = false, tilt = 0) {
  const [u0, v0, u1, v1] = g.rect(grain ? 'bark' : 'stem'), du = u1 - u0, dv = v1 - v0, ou = g.u(0.05, 0.4);
  const uv = (a: number, b: number): [number, number] => (grain ? [u0 + du * (ou + a * 0.5), v0 + dv * (0.1 + b * 0.8)] : [u0 + du * (0.65 + a * 0.2), v0 + dv * (0.3 + b * 0.4)]);
  const face = (q: V[], n: V, lo: number, hi: number) => {
    const i = q.map((p, j) => { const [u, v] = uv(j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0), s = k * (j > 1 ? hi : lo); return g.vert([p[0], p[1] + p[0] * tilt, p[2]], n, u, v, [s, s, s], 0, -0.0001, 1, 0); });
    g.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  };
  const z = d / 2, y0 = -0.12, y1 = h - bevel, zi = z - bevel;
  face([[x0, h, -zi], [x1, h, -zi], [x1, h, zi], [x0, h, zi]], [0, 1, 0], 1, 1);
  for (const s of [-1, 1]) {
    face([[x0, y0, s * z], [x1, y0, s * z], [x1, y1, s * z], [x0, y1, s * z]], [0, 0, s], 0.55, 0.9);
    if (bevel) face([[x0, y1, s * z], [x1, y1, s * z], [x1, h, s * zi], [x0, h, s * zi]], norm([0, 1, s]), 0.95, 1.05);
  }
  if (ends) for (const [x, s] of [[x0, -1], [x1, 1]]) face([[x, y0, -z], [x, y0, z], [x, h - bevel * 0.5, z - bevel * 0.5], [x, h - bevel * 0.5, -z + bevel * 0.5]], [s, 0, 0], 0.4, 0.6);
}
function course(g: Grower, l: number, n: number, h: number, d: number, bevel: number, vary: number) {
  if (l === 2) return block(g, -0.5, 0.5, h, d, 0, 0.95, false);
  const w = 1 / n, gap = 0.006;
  for (let i = 0; i < n; i++) {
    const x = -0.5 + i * w;
    block(g, x + gap, x + w - gap, h + g.u(-vary, vary) * 0.05, d, l === 0 ? bevel : 0, 1 + g.u(-vary, vary), l === 0, false, g.u(-0.02, 0.02));
  }
  if (l === 0) block(g, -0.5, 0.5, h - bevel - 0.01, d - 0.03, 0, 0.35, false);
}

const GEN: Record<BedModel, (g: Grower, l: number) => void> = {
  edge_steel: (g, l) => block(g, -0.505, 0.505, 0.09, 0.018, l === 0 ? 0.004 : 0, 1, false),
  edge_stone: (g, l) => course(g, l, 3, 0.13, 0.2, 0.025, 0.12),
  edge_brick: (g, l) => course(g, l, 5, 0.1, 0.11, 0.012, 0.22),
  edge_timber: (g, l) => block(g, -0.5, 0.5, 0.14, 0.14, l === 0 ? 0.015 : 0, 1, false, true),
  tree: (g, l) => tree(g, l, false),
  blossom: (g, l) => tree(g, l, true),
  spill(g, l) {
    g.sway = 0.012; g.gloss = 0.35;
    g.out = (p) => norm([p[0] * 0.2, 0.55, 1]);
    g.open = (p) => Math.max(0.55, Math.min(1, 1 + p[1]));
    const n = by(l, 13, 7, 4), ph = g.u(0, 6);
    for (let i = 0; i < n; i++) {
      const x = ((i + g.u(0.2, 0.8)) / n - 0.5) * 1.15, swell = 0.75 + 0.3 * Math.sin(x * 5 + ph), a = g.u(-0.35, 0.35);
      runner(g, l, [x, 0.07 + g.u(0, 0.05), -0.06], Math.sin(a), Math.cos(a), 0.55 * swell * g.u(0.7, 1.15));
    }
    const m = by(l, 9, 5, 2);
    for (let i = 0; i < m; i++) {
      const x = ((i + 0.5) / m - 0.5) * 1.1 + g.u(-0.05, 0.05);
      g.patch('ivy_a', [x, 0.06 + g.u(0, 0.04), 0.0], [g.u(-0.6, 0.6), -0.3, 1], by(l, 0.3, 0.4, 0.6), norm([g.u(-0.2, 0.2), 1, 0.6]), { own: 0.4, gain: 0.95 });
    }
  },
  drape(g, l) {
    g.sway = 0.015; g.gloss = 0.3;
    g.out = (p) => norm([p[0], 0.3 + Math.max(0, p[1]) * 0.5, p[2]]);
    g.open = (p) => Math.max(0.5, Math.min(1, 0.8 + p[1]));
    const R = 0.35, n = by(l, 20, 11, 7);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + g.u(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a);
      runner(g, l, [c * R * 0.8, 0.1, s * R * 0.8], c, s, g.u(0.3, 0.55), 0.45);
    }
    const m = by(l, 16, 8, 4);
    for (let i = 0; i < m; i++) {
      const a = i * 2.4, c = Math.cos(a), s = Math.sin(a), r = R * g.u(0.4, 0.95);
      g.card(g.pick(['herb_a', 'herb_b']), [c * r * 0.6, 0.02, s * r * 0.6], [c, g.u(0.3, 0.9), s], by(l, 0.3, 0.36, 0.5), norm([c * 0.6, 1, s * 0.6]), { own: 0.4 });
    }
    const k = by(l, 9, 5, 3);
    for (let i = 0; i < k; i++) {
      const a = i * 2.4, c = Math.cos(a), s = Math.sin(a), lean = g.u(0.15, 0.5);
      g.card('grass_a', [c * 0.05, 0, s * 0.05], [c * lean, 1, s * lean], g.u(0.5, 0.68), i % 2 ? [c, 0.2, s] : [-s, 0.2, c], { segs: by(l, 3, 2, 1), bend: i % 2 ? 0.25 : 0, own: 0.2, dark: 0.6, sway: 0.03 }, by(l, 1.1, 1.4, 1.8));
    }
  },
};

export function growBed(kind: BedModel, cells: Cells): Grown[] {
  return [0, 1, 2].map((l) => { const g = new Grower(cells, 5303 + Object.keys(GEN).indexOf(kind) * 17); GEN[kind](g, l); return g.done(); });
}
