
import type { Kit, V3 } from '../../../dressing/kit.ts';
import type { SharedAtlas } from './atlas-share.ts';

export const FLORA = '@flora';
const TAU = Math.PI * 2;
const NEED = ['herb_a', 'herb_b', 'herb_core', 'annual', 'peri1', 'shasta', 'cone', 'cone1', 'marigold', 'marigold1', 'salvia',
  'privet', 'box_a', 'box_m', 'box_core', 'yew_a', 'yew_b', 'yew_core', 'grass_a', 'plume_b', 'trail', 'ivy_b'];

const atlases = new WeakMap<Kit, SharedAtlas>();

export function plantWith(k: Kit, a: SharedAtlas | undefined) {
  if (!a) return;
  const cells = a.cells.privet || !a.cells.sa_privet_a ? a.cells : { ...a.cells, privet: a.cells.sa_privet_a };
  if (NEED.every((c) => cells[c])) atlases.set(k, cells === a.cells ? a : { ...a, cells });
}
export const grows = (k: Kit) => atlases.has(k);

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const UP: V3 = [0, 1, 0];
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const rgb = (h: number): V3 => [lin(((h >> 16) & 255) / 255), lin(((h >> 8) & 255) / 255), lin((h & 255) / 255)];

function petal(h: number, ref: number): V3 {
  const c = rgb(h), grey = (c[0] + c[1] + c[2]) / 3;
  const s = c.map((v) => grey + (v - grey) * 0.85) as V3;
  return mul(s, Math.min(1, 0.45 / Math.max(...s, 1e-3)) / ref);
}

interface Card { gain?: number; paint?: number; own?: number; segs?: number; bend?: number; dark?: number; wide?: number; tint?: V3 }

class Grower {
  k: Kit;
  a: SharedAtlas;
  R: () => number;
  o: V3;
  out: (p: V3) => V3 = () => UP;
  open: (p: V3) => number = () => 1;
  paint: V3 = [1, 1, 1];
  leaf: V3 = [1, 1, 1];
  private s: ReturnType<Kit['sink']>;
  constructor(k: Kit, o: V3) {
    this.k = k; this.a = atlases.get(k)!; this.R = k.vary; this.o = o; this.s = k.sink(FLORA);
  }
  u(a = 0, b = 1) { return a + (b - a) * this.R(); }
  rnd(k = 1): V3 { return [this.u(-k, k), this.u(-k, k), this.u(-k, k)]; }
  pick<T>(l: readonly T[]) { return l[Math.floor(this.R() * l.length)]; }
  bloom(h: number, kind: string) { this.paint = petal(h, this.a.ref[kind] ?? 0.2); }
  aspect(c: string) { const q = this.a.cells[c]; return (q[2] - q[0]) / (q[3] - q[1]); }

  vert(p: V3, n: V3, u: number, v: number, gain: number, paint: number, tint: V3) {
    const { b, m, n: q } = this.s, x = p[0] + this.o[0], y = p[1] + this.o[1], z = p[2] + this.o[2];
    b.pos.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
    const nx = q[0] * n[0] + q[3] * n[1] + q[6] * n[2], ny = q[1] * n[0] + q[4] * n[1] + q[7] * n[2], nz = q[2] * n[0] + q[5] * n[1] + q[8] * n[2], l = Math.hypot(nx, ny, nz) || 1;
    b.nor.push(nx / l, ny / l, nz / l);
    b.uv.push(u, v);
    const c = paint > 0 ? this.paint : tint;
    b.col.push(c[0], c[1], c[2]);
    b.srf.push(gain, paint, clamp(this.open(p)));
    return b.pos.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number) { this.s.b.idx.push(a, b, c, a, c, d); }

  card(c: string, o: V3, dir: V3, len: number, face: V3, opt: Card = {}) {
    const [u0, v0, u1, v1] = this.a.cells[c], d = norm(dir);
    let s = cross(d, face);
    if (dot(s, s) < 1e-4) s = cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0]);
    s = norm(s);
    const f = cross(s, d), half = (len * this.aspect(c) * (opt.wide ?? 1)) / 2;
    const segs = opt.segs ?? 1, bend = opt.bend ?? 0, own = opt.own ?? 0.3, dark = opt.dark ?? 0.8;
    const gain = opt.gain ?? this.u(0.88, 1.12), flip = this.R() < 0.5, tint = opt.tint ?? this.leaf;
    let p = o, along = d, prev = -1;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      if (i) { along = norm(add(d, f, -bend * (t - 0.5 / segs) * 2)); p = add(p, along, len / segs); }
      const n = cross(s, along), sh = dark + (1 - dark) * Math.min(1, t * 1.6), v = v1 + (v0 - v1) * t;
      const at = (x: number) => {
        const q = add(p, s, x * half), vol = this.out(q), sn = dot(n, vol) < 0 ? mul(n, -1) : n;
        return this.vert(q, norm(mix(vol, sn, own)), u0 + (u1 - u0) * ((flip ? -x : x) * 0.5 + 0.5), v, gain * sh, opt.paint ?? 0, tint);
      };
      const i0 = at(-1); at(1);
      if (prev >= 0) this.quad(prev, prev + 1, i0 + 1, i0);
      prev = i0;
    }
  }
  patch(c: string, p: V3, dir: V3, size: number, face: V3, opt: Card = {}) {
    const len = size / Math.max(1, this.aspect(c));
    this.card(c, add(p, norm(dir), -len / 2), dir, len, face, { dark: 0.95, ...opt });
  }
  shell(c: string, nu: number, nv: number, at: (u: number, v: number) => V3, gain = 0.65) {
    const [u0, v0, u1, v1] = this.a.cells[c], du = (u1 - u0) * 0.5, dv = (v1 - v0) * 0.5;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const ou = u0 + (u1 - u0) * this.u(0.01, 0.48), ov = v0 + (v1 - v0) * this.u(0.01, 0.48);
      const k = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
        const p = at((i + a) / nu, (j + b) / nv);
        return this.vert(p, this.out(p), ou + a * du, ov + b * dv, gain, -1, this.leaf);
      });
      this.quad(k[0], k[1], k[2], k[3]);
    }
  }
}

function dome(g: Grower, rx: number, H: number, rz = rx, lump = 0.12) {
  const cy = H * 0.32, up = H - cy, ph = g.u(0, 6), ph2 = g.u(0, 6);
  const lobe = (d: V3) => Math.sin(d[0] * 4.1 + d[1] * 2.3 + ph) + Math.sin(d[2] * 4.7 - d[1] * 3.1 + ph2) * 0.8;
  const bump = (d: V3) => 1 + lump * lobe(d) * 0.6;
  const at = (d: V3, k = 1): V3 => {
    const b = bump(d) * k;
    return [d[0] * rx * b, d[1] >= 0 ? cy + d[1] * up * b : Math.max(0, cy + d[1] * cy * 1.6), d[2] * rz * b];
  };
  g.out = (p) => norm([p[0] / rx + lump * Math.sin(p[2] * 6 + ph2 + p[1] * 3), Math.max(p[1] - cy * 0.6, -0.05) / up + 0.3, p[2] / rz + lump * Math.sin(p[0] * 6 + ph - p[1] * 3)]);
  g.open = (p) => {
    const d = norm([p[0] / rx, (p[1] - cy) / up, p[2] / rz]), depth = Math.hypot(p[0] / rx, Math.max(p[1] - cy, 0) / up, p[2] / rz) / bump(d);
    return clamp(0.35 + 0.65 * clamp((depth - 0.6) / 0.45) * clamp(0.55 + p[1] / H) * (0.92 + lobe(d) * lump));
  };
  const dirs = (n: number, low = -0.3) => Array.from({ length: n }, (_, i): V3 => {
    const y = clamp(low + ((1 - low) * (i + g.R())) / n, -1, 1), a = i * 2.39996 + ph + g.u(-0.3, 0.3), r = Math.sqrt(1 - y * y);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  const core = (c: string, k: number, n: number, rows: number, gain = 0.65) => g.shell(c, n, rows, (u, v) => {
    const e = -0.3 + v * (Math.PI / 2 + 0.3), a = u * TAU, p = at([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], k);
    return v === 0 ? [p[0], 0, p[2]] : p;
  }, gain);
  return { at, dirs, core };
}
type Dome = ReturnType<typeof dome>;

function sprays(g: Grower, D: Dome, cells: readonly string[], n: number, len: number, o: Card & { low?: number; lean?: number } = {}) {
  for (const d of D.dirs(n, o.low ?? -0.35)) {
    const c = g.pick(cells), L = (len * g.u(0.8, 1.2)) / Math.sqrt(Math.max(1, g.aspect(c))), tip = D.at(d, g.u(0.95, 1.08)), nrm = g.out(tip);
    let t = norm(add([0, 0.5, 0], g.rnd(0.8))); t = norm(add(t, nrm, -dot(t, nrm)));
    const dir = norm(mix(nrm, t, o.lean ?? 0.65));
    g.card(c, add(tip, dir, -L * 0.75), dir, L, norm(add(nrm, g.rnd(0.5))), { gain: g.u(0.78, 1.15), ...o });
  }
}
function clumps(g: Grower, D: Dome, cells: readonly string[], n: number, size: number, o: Card & { low?: number; k?: number } = {}) {
  for (const d of D.dirs(n, o.low ?? -0.3)) {
    const p = D.at(d, (o.k ?? 1) * g.u(0.93, 1.06)), nrm = norm(add(g.out(p), g.rnd(0.4)));
    const up = Math.abs(nrm[1]) > 0.97 ? norm([g.u(-1, 1), 0, 1]) : norm(add(UP, nrm, -nrm[1]));
    g.patch(g.pick(cells), p, add(up, g.rnd(0.45)), size * g.u(0.85, 1.15), nrm, o);
  }
}

export type Bloom = 'annual' | 'shasta' | 'cone' | 'marigold' | 'salvia';
const ONE: Partial<Record<Bloom, string>> = { annual: 'peri1', cone: 'cone1', marigold: 'marigold1' };
const TALL: Record<Bloom, number> = { annual: 1.15, shasta: 1.35, cone: 1.4, marigold: 1.2, salvia: 1.8 };

export function flowers(k: Kit, x: number, y: number, z: number, r: number, kind: Bloom, color: number, h = r * TALL[kind]) {
  const g = new Grower(k, [x, y, z]), near = k.near;
  g.bloom(color, kind);
  if (kind === 'salvia') {
    const D = dome(g, r * 0.9, h * 0.55);
    if (near) D.core('herb_core', 0.75, 6, 2);
    sprays(g, D, ['herb_a', 'herb_b'], near ? 16 : 5, r * (near ? 0.9 : 1.4));
    g.out = (p) => norm([p[0], h * 0.5, p[2]]);
    const n = near ? 9 : 3;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, q = r * 0.7 * Math.sqrt((i + 0.5) / n), c = Math.cos(a), s = Math.sin(a), f = g.u(0, TAU);
      g.card('salvia', [c * q, 0, s * q], [c * 0.35 * (q / r), 1, s * 0.35 * (q / r)], h * g.u(0.85, 1.1), [Math.cos(f), 0.1, Math.sin(f)], { paint: 1, segs: near ? 2 : 1, dark: 0.9, wide: near ? 1.1 : 1.6 });
    }
    return;
  }
  const D = dome(g, r, h);
  if (!near) { clumps(g, D, [kind], 7, r * 1.5, { paint: 1, k: 0.85, own: 0.2 }); return; }
  D.core('herb_core', 0.72, 7, 2);
  sprays(g, D, kind === 'cone' || kind === 'marigold' ? ['herb_b', 'herb_a'] : ['herb_a'], 22, r * 0.75, { low: -0.45 });
  clumps(g, D, [kind], 40, r * 0.7, { paint: 1, k: 1.0, low: -0.4 });
  const one = ONE[kind];
  if (one) clumps(g, D, [one], 10, r * 0.3, { paint: 1, k: 1.1, low: -0.1, own: 0.6 });
}

export type Leaf = 'privet' | 'box' | 'yew' | 'herb';
const LEAVES: Record<Leaf, { core: string; spray: string[]; clump?: string }> = {
  privet: { core: 'herb_core', spray: ['privet'] },
  box: { core: 'box_core', spray: ['box_a'], clump: 'box_m' },
  yew: { core: 'yew_core', spray: ['yew_a', 'yew_b'] },
  herb: { core: 'herb_core', spray: ['herb_a', 'herb_b'] },
};

export function shrub(k: Kit, x: number, y: number, z: number, r: number, h: number, kind: Leaf = 'privet', tone = 1) {
  const g = new Grower(k, [x, y, z]), L = LEAVES[kind], D = dome(g, r, h, r, 0.28), near = k.near;
  g.leaf = [tone * 0.82, tone * 0.9, tone * 0.8];
  const size = clamp(Math.min(r, h * 0.6) * 0.6, 0.12, 0.3);
  if (!near) {
    D.core(L.core, 0.85, 4, 2, 0.8);
    clumps(g, D, L.clump ? [L.clump] : L.spray, 4, Math.max(r, h * 0.5) * 1.2, { k: 0.9, own: 0.2 });
    return;
  }
  D.core(L.core, 0.72, 7, 3, 0.55);
  const n = Math.round(clamp(((r * r + 2 * r * h) / (size * size)) * 4.5, 24, 90));
  sprays(g, D, L.spray, n, size * 1.3, { lean: 0.6 });
  if (L.clump) clumps(g, D, [L.clump], Math.round(n * 0.4), size * 1.2, { k: 0.92 });
}

export function spire(k: Kit, x: number, y: number, z: number, h: number, r: number) {
  const g = new Grower(k, [x, y, z]), near = k.near;
  const rad = (t: number) => r * Math.min(1, 0.7 + t * 1.8) * Math.max(0, 1 - t * t * 0.98) ** 0.8;
  g.out = (p) => norm([p[0], r * 0.45, p[2]]);
  g.open = (p) => clamp(0.45 + 0.55 * (Math.hypot(p[0], p[2]) / Math.max(rad(clamp(p[1] / h)), 0.02) - 0.4));
  g.shell('yew_core', near ? 7 : 5, near ? 4 : 2, (u, v) => { const a = u * TAU, q = rad(v) * 0.72; return [Math.cos(a) * q, v * h * 0.95, Math.sin(a) * q]; }, 0.6);
  const n = near ? Math.round(clamp(h * r * 160, 40, 150)) : 12;
  for (let i = 0; i < n; i++) {
    const t = 0.04 + 0.94 * ((i + g.R()) / n), a = i * 2.39996, c = Math.cos(a), s = Math.sin(a), q = rad(t);
    const L = clamp(q * 1.1 + 0.12, 0.16, 0.5) * (near ? 1 : 1.7), dir = norm([c * 0.45, 1, s * 0.45]);
    const tip: V3 = [c * q * 1.05, t * h + L * 0.3, s * q * 1.05];
    g.card(g.pick(['yew_a', 'yew_b']), add(tip, dir, -L * 0.8), dir, L, norm([c + g.u(-0.4, 0.4), 0.3, s + g.u(-0.4, 0.4)]));
  }
}

export function grass(k: Kit, x: number, y: number, z: number, h: number, spread = h * 0.55) {
  const g = new Grower(k, [x, y, z]), near = k.near, tint: V3 = [0.85, 1.08, 0.95];
  g.out = (p) => norm([p[0], p[1] * 0.6 + 0.15, p[2]]);
  g.open = (p) => clamp(0.3 + p[1] / h);
  const n = near ? 14 : 3, R = spread * 0.25, wide = clamp((spread * 1.5) / (h * g.aspect('grass_a')), 0.45, 1.4);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a), q = R * Math.sqrt(g.R()), lean = (0.15 + 0.45 * (q / R)) * clamp(spread / h * 1.6, 0.5, 1.3);
    g.card('grass_a', [c * q, -0.02, s * q], [c * lean, 1, s * lean], h * g.u(0.7, 0.95), i % 2 ? [c, 0.1, s] : [-s, 0.2, c],
      { segs: near ? 2 : 1, bend: i % 2 ? 0.3 : 0, own: 0.2, dark: 0.6, wide: wide * (near ? 1 : 1.3), tint });
  }
  for (let i = 0, m = near ? 5 : 0; i < m; i++) {
    const a = i * 2.39996 + 1, c = Math.cos(a), s = Math.sin(a), d = norm([c * 0.35, 1, s * 0.35]);
    g.card('plume_b', mul(d, h * g.u(0.35, 0.5)), d, h * g.u(0.45, 0.6), [-s, 0.1, c], { segs: near ? 2 : 1, bend: 0.3, own: 0.2, dark: 0.9, wide: clamp(wide, 0.6, 1.2) * (near ? 1 : 1.3), tint: [0.8, 1.15, 0.9] });
  }
}

export function cover(k: Kit, x: number, y: number, z: number, rx: number, h: number, rz: number) {
  const g = new Grower(k, [x, y, z]), near = k.near, D = dome(g, rx, h, rz);
  D.core('herb_core', 0.9, near ? 8 : 5, 2, 0.7);
  const n = near ? Math.round(clamp(rx * rz * 40, 6, 36)) : 4;
  clumps(g, D, ['herb_a', 'herb_b'], n, near ? 0.26 : 0.5, { low: 0.1, k: 1 });
}

export function runner(k: Kit, x: number, y: number, z: number, dx: number, dz: number, L: number, o: { cell?: string; bloom?: number; kind?: Bloom; segs?: number; twist?: number; wide?: number; tone?: number } = {}) {
  const g = new Grower(k, [x, y, z]), l = Math.hypot(dx, dz) || 1, c = dx / l, s = dz / l;
  g.out = () => norm([c, 0.5, s]);
  g.open = (p) => clamp(1 + p[1] * 0.5, 0.6, 1);
  const tw = o.twist ?? g.u(-0.6, 0.6), face: V3 = [c * Math.cos(tw) - s * Math.sin(tw), 0.6, s * Math.cos(tw) + c * Math.sin(tw)];
  if (o.bloom !== undefined) g.bloom(o.bloom, o.kind ?? 'annual');
  const tone = o.tone ?? 1;
  g.card(o.cell ?? 'trail', [0, 0, 0], [c, -0.35, s], L, face, { segs: o.segs ?? 3, bend: 0.8, own: 0.45, dark: 0.85, wide: o.wide ?? 1, paint: o.bloom !== undefined ? 1 : 0, tint: [tone, tone, tone] });
}

export function basket(k: Kit, x: number, y: number, z: number, r: number, bloom: number) {
  const g = new Grower(k, [x, y, z]), R = r * 1.3, H = r * 1.3;
  g.bloom(bloom, 'annual');
  const D = dome(g, R, H, R, 0.16);
  if (!k.near) { clumps(g, D, ['annual'], 7, R * 1.5, { paint: 1, k: 0.85, own: 0.2 }); return; }
  D.core('herb_core', 0.72, 7, 2, 0.55);
  sprays(g, D, ['herb_a', 'herb_b'], 18, R * 0.6, { low: -0.6, lean: 0.7 });
  for (const [i, d] of D.dirs(48, -0.6).entries()) {
    const p = D.at(d, g.u(0.95, 1.06)), nrm = norm(add(g.out(p), g.rnd(0.45)));
    const up = Math.abs(nrm[1]) > 0.97 ? norm([g.u(-1, 1), 0, 1]) : norm(add(UP, nrm, -nrm[1]));
    g.patch('annual', p, add(up, g.rnd(0.6)), R * g.u(0.5, 0.64), nrm, { paint: 1, segs: i % 2 ? 1 : 2, bend: 0.3 });
  }
  clumps(g, D, ['peri1'], 8, R * 0.24, { paint: 1, k: 1.1, low: -0.1, own: 0.6 });
  g.out = (p) => norm([p[0], 0.25, p[2]]);
  g.open = (p) => clamp(1 + p[1] * 0.4, 0.7, 1);
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + g.u(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a), tw = g.u(-0.6, 0.6);
    const face: V3 = [c * Math.cos(tw) - s * Math.sin(tw), g.u(0.3, 0.7), s * Math.cos(tw) + c * Math.sin(tw)];
    const cell = i % 4 === 1 ? 'ivy_b' : 'trail', tone = g.u(0.85, 1.1), L = g.u(0.3, 0.5);
    const root: V3 = [c * r * 0.85, 0.08, s * r * 0.85];
    g.card(cell, root, [c, -0.7, s], L, face, { segs: 3, bend: 0.8, own: 0.45, dark: 0.85, wide: cell === 'ivy_b' ? 0.65 : 0.95, tint: [tone, tone, tone] });
    if (i % 2 === 0) {
      const q: V3 = [c * (r * 0.85 + 0.08), -0.04, s * (r * 0.85 + 0.08)];
      g.patch('annual', q, [c * 0.3, -1, s * 0.3], g.u(0.13, 0.17), norm([c, 0.35, s]), { paint: 1, own: 0.4 });
    }
  }
}
