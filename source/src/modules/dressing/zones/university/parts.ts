import { catenary, glass, leaf, lib, shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';

export const BRICK = lib('brick_red', 0x8a4636);
export const BRICK_WARM = lib('brick_red', 0xa8664a);
export const LIME = lib('limestone', 0xcfc6b2);
export const PRECAST = lib('limestone', 0xb4b0a6);
export const PRECAST_DARK = lib('limestone', 0x6d6b68);
export const TIMBER = lib('wood', 0x8a5c3a);
export const SOIL = lib('mulch', 0x4a3528);
export const PAVE = lib('pavers', 0x9a6452);
export const PAVE_GREY = lib('pavers', 0x8e8a86);

export const IRON = solid(0x1d1f21, { rough: 0.45, metal: 0.6 });
export const STEEL = solid(0xa9adb0, { rough: 0.35, metal: 0.9 });
export const BRONZE = solid(0x5a5444, { rough: 0.5, metal: 0.8 });
export const CORTEN = solid(0x7a3f22, { rough: 0.85, metal: 0.3 });
export const NAVY = solid(0x13294b, { rough: 0.5 });
export const ORANGE = solid(0xe84a27, { rough: 0.5 });
export const CREAM = solid(0xf1ece0, { rough: 0.4, metal: 0.2 });
const BULB = solid(0xffc36a, { glow: 6, rough: 0.3 });

export interface Palette { green: number; accent: number; bloom: number[]; grass: number }
export const CAMPUS: Palette = { green: 0x3a5c2a, accent: 0x62803a, bloom: [0xe8503a, 0xf4f0e6, 0x7080e0], grass: 0x5c7c38 };
export const DOWNTOWN: Palette = { green: 0x426236, accent: 0x4f7050, bloom: [0xd84a64, 0xf4f0e6, 0x9a78cc], grass: 0x62843c };
export const PRAIRIE: Palette = { green: 0x56683a, accent: 0x6c8044, bloom: [0xf2d24a, 0xa080cc, 0xe88aa4], grass: 0x6e8a42 };
export const URBANA: Palette = { green: 0x345430, accent: 0x557a3a, bloom: [0xf4f0e6, 0xd85a78, 0x9a88d8], grass: 0x5a7a3c };

const TAU = Math.PI * 2;
const pickOf = <T,>(R: () => number, l: T[]) => l[Math.floor(R() * l.length)];


let density = 1;
export const setLeafDensity = (f: number) => { density = f; };

function mass(k: Kit, s: Surf, x: number, y: number, z: number, rx: number, ry: number, rz: number, lump = 0.12) {
  const n = k.pick(8, 6), m = k.pick(4, 3), ph = k.rng() * TAU, g: V3[][] = [], ns: V3[][] = [], ao: number[][] = [];
  for (let j = 0; j <= m; j++) {
    const e = -1.1 + (j / m) * (1.1 + Math.PI / 2), row: V3[] = [], nr: V3[] = [], ar: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * TAU, f = j === m ? 1 : 1 + lump * Math.sin(a * 3 + ph + j * 2.1) + lump * 0.6 * Math.sin(a * 5 - ph);
      const d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)];
      row.push([x + d[0] * rx * f, y + d[1] * ry * f, z + d[2] * rz * f]); nr.push(d); ar.push(0.55 + (0.6 * j) / m);
    }
    g.push(row); ns.push(nr); ao.push(ar);
  }
  k.grid(s, g, { normals: ns, ao });
}

function blade(k: Kit, s: Surf, c: V3, t: V3, n: V3, l: number, w: number, ao: number) {
  let sx = t[1] * n[2] - t[2] * n[1], sy = t[2] * n[0] - t[0] * n[2], sz = t[0] * n[1] - t[1] * n[0];
  const q = Math.hypot(sx, sy, sz) || 1; sx = (sx / q) * w; sy = (sy / q) * w; sz = (sz / q) * w;
  const m: V3 = [c[0] + t[0] * l * 0.5, c[1] + t[1] * l * 0.5, c[2] + t[2] * l * 0.5], tip: V3 = [c[0] + t[0] * l, c[1] + t[1] * l, c[2] + t[2] * l];
  const A: V3 = [m[0] + sx + n[0] * w * 0.4, m[1] + sy + n[1] * w * 0.4, m[2] + sz + n[2] * w * 0.4], B: V3 = [m[0] - sx, m[1] - sy, m[2] - sz];
  k.face(s, [c, A, tip, B], { toward: n, soft: [n, n, n, n], ao: [ao * 0.7, ao, ao * 1.15, ao] });
}

const unit = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

export function bush(k: Kit, x: number, y: number, z: number, r: number, h: number, color: number, o: { rz?: number; size?: number; dense?: number; tip?: number } = {}) {
  const R = k.vary, rz = o.rz ?? r, cy = y + h * 0.42, ry = h * 0.6, base = leaf(color), L = o.size ?? Math.min(0.13, Math.max(0.07, r * 0.28));
  const f0 = k.near ? 0.84 : 1;
  mass(k, shade(base, k.near ? 0.62 : 0.9), x, cy, z, r * f0, ry * f0, rz * f0);
  if (!k.near) return;
  const count = Math.min(170, Math.round((((r + rz) * ry + r * rz) / (L * L)) * 1.15 * density * (o.dense ?? 1)));
  const tipC = o.tip !== undefined ? leaf(o.tip) : base;
  for (let i = 0; i < count; i++) {
    const a = R() * TAU, v = R() * 1.35 - 0.35, q = Math.sqrt(1 - v * v), f = 0.72 + R() * 0.25;
    const d: V3 = [Math.cos(a) * q, v, Math.sin(a) * q], c: V3 = [x + d[0] * r * f, cy + d[1] * ry * f, z + d[2] * rz * f];
    const n = unit(d[0], d[1] + 0.5, d[2]), t = unit(d[0] + (R() - 0.5) * 1.6, d[1] * 0.5 + (R() - 0.4), d[2] + (R() - 0.5) * 1.6);
    const l = L * (0.75 + R() * 0.5);
    blade(k, shade(v > 0.2 && R() < 0.45 ? tipC : base, 0.75 + R() * 0.5), c, t, n, l, l * 0.36, 0.55 + (f - 0.72) * 1.8 + v * 0.2);
  }
}

export function flowers(k: Kit, x: number, y: number, z: number, r: number, color: number) {
  const R = k.vary, base = leaf(color), green = leaf(0x4a6e2e), h = r * 0.75;
  mass(k, shade(green, k.near ? 0.75 : 1.1), x, y + h * 0.35, z, r * (k.near ? 0.85 : 1), h * (k.near ? 0.7 : 0.75), r * (k.near ? 0.85 : 1), 0.1);
  if (!k.near) { mass(k, shade(base, 0.85), x, y + h * 0.85, z, r * 0.7, h * 0.3, r * 0.7); return; }
  const count = Math.min(60, Math.round((14 + r * r * 480) * density));
  for (let i = 0; i < count; i++) {
    const a = R() * TAU, v = R() * 1.15 - 0.15, q = Math.sqrt(1 - v * v), d: V3 = [Math.cos(a) * q, v, Math.sin(a) * q], f = 0.88 + R() * 0.14;
    const c: V3 = [x + d[0] * r * f, y + h * 0.35 + v * h * 0.75 * f, z + d[2] * r * f], n = unit(d[0], d[1] + 0.4, d[2]);
    if (v < 0.15 || R() < 0.2) { blade(k, shade(green, 0.9 + R() * 0.5), [c[0] - d[0] * 0.04, c[1] - 0.02, c[2] - d[2] * 0.04], unit(d[0], R() * 0.8 - 0.2, d[2]), n, 0.11, 0.04, 0.85); continue; }
    const s = shade(base, 0.85 + R() * 0.3), p = 0.05 + R() * 0.02;
    const u = unit(-d[2] + 1e-3, 0, d[0]), w: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    c[1] += 0.02;
    const top: V3 = [c[0], c[1], c[2]], ao = 1 + v * 0.2;
    const P = (i: number, j: number): V3 => [c[0] + (u[0] * i + w[0] * j) * p, c[1] + (u[1] * i + w[1] * j) * p, c[2] + (u[2] * i + w[2] * j) * p];
    const opt = { toward: n, soft: [n, n, n], ao: [ao * 1.1, ao * 1.1, ao * 0.8] };
    k.face(s, [P(1, 0), P(0, 1), top], opt);
    k.face(s, [P(0, 1), P(-1, 0), top], opt);
    k.face(s, [P(-1, 0), P(0, -1), top], opt);
    k.face(s, [P(0, -1), P(1, 0), top], opt);
  }
}

export function grass(k: Kit, x: number, y: number, z: number, h: number, color: number, plumes = 0xa8b484) {
  k.tuft(x, y, z, h, h * 0.55, color);
  if (!k.near) return;
  const R = k.vary, s = leaf(plumes);
  for (let i = 0, n = Math.round(4 + h * 5); i < n; i++) {
    const a = R() * TAU, o = h * (0.15 + R() * 0.3), top: V3 = [x + Math.cos(a) * o, y + h * (0.95 + R() * 0.3), z + Math.sin(a) * o];
    const t = unit(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6), stem: V3 = [x + (top[0] - x) * 0.8, y + (top[1] - y) * 0.8, z + (top[2] - z) * 0.8];
    blade(k, shade(leaf(color), 0.8), [x, y, z], unit(stem[0] - x, stem[1] - y, stem[2] - z), unit(Math.cos(a), 1, Math.sin(a)), Math.hypot(stem[0] - x, stem[1] - y, stem[2] - z), 0.008, 0.7);
    blade(k, shade(s, 0.85 + R() * 0.3), stem, t, unit(Math.cos(a), 0.8, Math.sin(a)), h * 0.28, h * 0.035, 1.05);
  }
}

export function perennial(k: Kit, x: number, y: number, z: number, h: number, color: number, green = 0x46682e) {
  const R = k.vary;
  if (!k.near) { mass(k, shade(leaf(green), 1), x, y + h * 0.3, z, h * 0.45, h * 0.5, h * 0.45); mass(k, shade(leaf(color), 0.8), x, y + h * 0.75, z, h * 0.35, h * 0.18, h * 0.35); return; }
  const g = leaf(green), c = leaf(color);
  for (let i = 0; i < 16; i++) {
    const a = R() * TAU, o = R() * h * 0.4;
    blade(k, shade(g, 0.7 + R() * 0.5), [x + Math.cos(a) * o * 0.5, y + R() * h * 0.45, z + Math.sin(a) * o * 0.5], unit(Math.cos(a), 1.1, Math.sin(a)), unit(Math.cos(a), 1.2, Math.sin(a)), h * 0.45, h * 0.07, 0.6 + R() * 0.4);
  }
  for (let i = 0; i < 11; i++) {
    const a = R() * TAU, o = (0.1 + R() * 0.9) * h * 0.4, p: V3 = [x + Math.cos(a) * o, y + h * (0.8 + R() * 0.25), z + Math.sin(a) * o], r = 0.045;
    const s = shade(c, 0.85 + R() * 0.3), n: V3 = [0, 1, 0];
    k.face(s, [[p[0] - r, p[1], p[2]], [p[0], p[1] + 0.012, p[2] - r], [p[0] + r, p[1], p[2]], [p[0], p[1] + 0.012, p[2] + r]], { toward: n, soft: [n, n, n, n] });
    const q = r * 0.75;
    k.face(shade(s, 0.8), [[p[0] - q, p[1] - 0.01, p[2] - q], [p[0] + q, p[1] - 0.01, p[2] - q], [p[0] + q, p[1] - 0.01, p[2] + q], [p[0] - q, p[1] - 0.01, p[2] + q]], { toward: n, soft: [n, n, n, n] });
  }
}

export function hosta(k: Kit, x: number, y: number, z: number, r: number, heart = 0x86a84c) {
  if (!k.near) return;
  const R = k.vary;
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + ring * 0.4 + R() * 0.2, t = unit(Math.cos(a), ring ? 1.3 : 0.35, Math.sin(a));
    blade(k, shade(leaf(ring ? heart : 0x46683c), 0.85 + R() * 0.3), [x, y + 0.02, z], t, [0, 1, 0], r * (ring ? 0.65 : 1), r * 0.4, 0.9);
  }
}

export function smallTree(k: Kit, x: number, y: number, z: number, h: number, color: number) {
  const R = k.rng, bark = solid(0x5b4a3e, { rough: 0.9 }), ph = R() * TAU, tips: V3[] = [];
  for (let i = 0; i < 3; i++) {
    const a = ph + (i / 3) * TAU + R() * 0.6, o = h * 0.2, tip: V3 = [x + Math.cos(a) * o, y + h * (0.62 + R() * 0.2), z + Math.sin(a) * o];
    tips.push(tip);
    if (k.near) k.tube(bark, [[x + Math.cos(a) * 0.05, y - 0.1, z + Math.sin(a) * 0.05], [x + Math.cos(a) * o * 0.35, y + h * 0.3, z + Math.sin(a) * o * 0.35], tip], [0.055, 0.04, 0.015], { seg: 6, caps: false });
    else if (!i) k.rod(bark, [x, y, z], [x, y + h * 0.7, z], 0.07, 6);
  }
  for (const t of tips) bush(k, t[0], t[1] - h * 0.15, t[2], h * 0.27, h * 0.42, color, { size: 0.17, dense: 0.7, tip: 0x7c9a44 });
}

export function boulder(k: Kit, x: number, y: number, z: number, r: number, s: Surf = lib('limestone', 0xa89f8c)) {
  const R = k.rng, ph = R() * TAU, sx = 0.9 + R() * 0.4, sz = 0.7 + R() * 0.3, sy = 0.55 + R() * 0.25, n = k.pick(9, 6), rows = k.pick(4, 2);
  const wob = Array.from({ length: n }, () => 0.8 + R() * 0.35);
  const ring = (j: number): V3[] => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU, t = j / rows, f = (j === rows ? 0.35 : 1 - t * t * 0.35) * wob[(i + (j >> 1)) % n];
    return [Math.cos(a) * r * sx * f, (t * 1.1 - 0.15) * r * sy * 1.3, Math.sin(a) * r * sz * f] as V3;
  });
  const rings = Array.from({ length: rows + 1 }, (_, j) => ring(j));
  k.at(x, y, z, ph, () => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const q = (i + 1) % n, a = rings[j][i], b = rings[j][q], out: V3 = [a[0] + b[0], r * (j / rows) * 1.5, a[2] + b[2]];
      k.face(shade(s, 0.9 + ((i * 7 + j * 3) % 5) * 0.04), [a, b, rings[j + 1][q], rings[j + 1][i]], { toward: out, ao: [0.6 + j * 0.15, 0.6 + j * 0.15, 0.8 + j * 0.1, 0.8 + j * 0.1] });
    }
    k.face(s, rings[rows], { toward: [0, 1, 0] });
  });
}

export type BedStyle = 'formal' | 'prairie' | 'mixed' | 'hedge';

export function plant(k: Kit, w: number, d: number, y: number, pal: Palette, style: BedStyle = 'mixed', tall = 1, cx = 0, cz = 0) {
  const R = k.rng, two = d > 0.75, gap = style === 'hedge' ? 0.8 : 0.68;
  const n = Math.max(1, Math.round(w / gap)), cols = w / n, depth = two ? d / 2 : d, rr = Math.min(cols, depth * 1.25) * 0.58;
  const hue = Math.floor(R() * pal.bloom.length), back = Math.floor(R() * 3);
  for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + (i + 0.5) * cols + (R() - 0.5) * cols * 0.25, z = cz + (two ? d * 0.22 : 0) + (R() - 0.5) * 0.08, v = 0.85 + R() * 0.3, r = Math.max(0.18, rr);
    const kind = style === 'hedge' ? 0 : style === 'formal' ? (i % 3 === 1 ? 1 : 0) : style === 'prairie' ? [1, 2, 1, 2, 3][(Math.floor(i / 2) + back) % 5] : [0, 1, 3][(Math.floor(i / 2) + back) % 3];
    if (kind === 0) bush(k, x, y, z, r * 1.05, (r * 1.5 + 0.15) * v * tall, pal.green);
    else if (kind === 1) grass(k, x, y, z, (0.55 + r * 0.8) * v * tall, pal.grass);
    else if (kind === 2) perennial(k, x, y, z, (0.45 + r * 0.5) * v * tall, pal.bloom[(hue + Math.floor(i / 3)) % pal.bloom.length], pal.green);
    else bush(k, x, y, z, r, (r * 1.6 + 0.15) * v * tall, pal.accent, { tip: 0x86a04c, size: 0.11 });
  }
  if (!two) return;
  const m = Math.max(1, Math.round(w / 0.45)), c2 = w / m;
  for (let i = 0; i < m; i++) {
    const x = cx - w / 2 + (i + 0.5) * c2 + (R() - 0.5) * 0.1, z = cz - d * 0.27 + (R() - 0.5) * 0.08, r = Math.min(0.26, Math.max(0.16, depth * 0.5)) * (0.85 + R() * 0.3);
    const c = pal.bloom[(hue + Math.floor(i / 3)) % pal.bloom.length];
    if (style === 'prairie') { if (i % 3 === 2) grass(k, x, y, z, 0.4, pal.grass); else perennial(k, x, y, z, 0.38 + R() * 0.12, c, pal.green); }
    else if (style === 'hedge') grass(k, x, y, z, 0.35, 0x5e7c3c, 0x8aa25a);
    else if (style === 'mixed' && (i + hue) % 5 === 0) hosta(k, x, y, z, r);
    else flowers(k, x, y, z, r, c);
  }
}


export function bed(k: Kit, w: number, d: number, pal: Palette, style: BedStyle, o: { edge?: Surf; tall?: number; rock?: boolean; tree?: number } = {}) {
  const n = k.pick(16, 8), ph = k.rng() * TAU, g0 = k.grime;
  const outline = (s: number): P2[] => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU, c = Math.cos(a), e = Math.sin(a), sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.3;
    return [sq(c) * (w / 2) * s * (1 + 0.03 * Math.sin(a * 3 + ph)), sq(e) * (d / 2) * s * (1 + 0.06 * Math.sin(a * 2 + ph))];
  });
  const outer = outline(1), inner = outline(0.8), H = 0.13;
  k.grime = 0.1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = outer[i], b = outer[j], c = inner[j], e = inner[i];
    k.face(SOIL, [[a[0], -0.12, a[1]], [b[0], -0.12, b[1]], [c[0], H, c[1]], [e[0], H, e[1]]], { toward: [a[0], 3, a[1]] });
  }
  k.face(SOIL, inner.map(([x, z]): V3 => [x, H, z]), { toward: [0, 1, 0] });
  k.grime = g0;
  if (o.edge) k.detail(() => { const e = o.edge as Surf; k.sweep(e, [...outer, outer[0]], [[0.02, -0.1], [0.02, 0.05], [-0.02, 0.05], [-0.02, -0.1]], false); });
  plant(k, w * 0.86, Math.max(0.5, d * 0.85), H - 0.03, pal, style, o.tall);
  if (o.rock) { boulder(k, w * 0.28, H, -d * 0.1, 0.42); boulder(k, w * 0.28 + 0.6, H, -d * 0.22, 0.24); }
  if (o.tree) smallTree(k, -w * 0.2, H, 0.05, 3.2, o.tree);
}

export function pad(k: Kit, outline: (u: number, v: number) => P2, nu: number, nv: number, gy: (x: number, z: number) => number, s: Surf = PAVE, lift = 0.07) {
  nu = k.near ? nu : Math.max(2, nu >> 1); nv = k.near ? nv : Math.max(2, nv >> 1);
  const g0 = k.grime; k.grime = 0;
  const g: V3[][] = [];
  for (let j = 0; j <= nv; j++) { const row: V3[] = []; for (let i = 0; i <= nu; i++) { const [x, z] = outline(i / nu, j / nv); row.push([x, gy(x, z) + lift, z]); } g.push(row); }
  const a = g[0][0], b = g[0][1], c = g[1][0], up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  k.grid(s, g, { flip: up < 0, normals: g.map((r) => r.map((): V3 => [0, 1, 0])) });
  const mid = g[nv >> 1][nu >> 1], rim = [...g[0], ...g.slice(1).map((r) => r[nu]), ...g[nv].slice(0, -1).reverse(), ...g.slice(0, -1).reverse().map((r) => r[0])];
  for (let i = 0; i + 1 < rim.length; i++) {
    const p = rim[i], q = rim[i + 1];
    k.face(shade(s, 0.7), [p, q, [q[0], q[1] - 0.3, q[2]], [p[0], p[1] - 0.3, p[2]]], { toward: [p[0] + q[0] - 2 * mid[0], 0, p[2] + q[2] - 2 * mid[2]] });
  }
  k.grime = g0;
}

export function linkWalk(k: Kit, cx: number, z: number, w: number, len: number, gy: (x: number, z: number) => number, s: Surf = PAVE) {
  if (len < 0.3) return;
  const n = Math.max(2, Math.ceil(len / 1.0)), g = (x: number, q: number) => gy(x, q) - Math.max(0, 1 - (len - (z - q)) / 1.5) * 0.055;
  pad(k, (u, v) => [cx + (u - 0.5) * w, z - v * len], 2, n, g, LIME, 0.07);
  pad(k, (u, v) => [cx + (u - 0.5) * (w - 0.4), z - v * (len - 0.2)], 2, n, g, s, 0.085);
}

export const rectPad = (k: Kit, w: number, d: number, gy: (x: number, z: number) => number, s: Surf = PAVE) => {
  pad(k, (u, v) => [(u - 0.5) * w, (v - 0.5) * d], Math.max(2, Math.ceil(w / 1.5)), Math.max(2, Math.ceil(d / 1.5)), gy, LIME, 0.075);
  pad(k, (u, v) => [(u - 0.5) * (w - 0.5), (v - 0.5) * (d - 0.5)], Math.max(2, Math.ceil(w / 1.5)), Math.max(2, Math.ceil(d / 1.5)), gy, s, 0.09);
};


export const arcPath = (R: number, cz: number, a0: number, a1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.sin(a) * R, cz + Math.cos(a) * R]; });

export function band(k: Kit, s: Surf, path: P2[], t: number, y0: number, y1: number, bevel = 0.02) {
  const h = t / 2;
  if (!k.near || path.length < 3) { k.sweep(s, path, bevel && k.near ? [[h, y0], [h, y1 - bevel], [h - bevel, y1], [-h + bevel, y1], [-h, y1 - bevel], [-h, y0]] : [[h, y0], [h, y1], [-h, y1], [-h, y0]]); return; }
  const off = path.map((p, i): P2 => { const a = path[Math.max(0, i - 1)], c = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; });
  const line = (o: number, y: number): V3[] => path.map((p, i) => [p[0] + off[i][0] * o, y, p[1] + off[i][1] * o]);
  const sec: P2[] = [...(y1 - y0 > 0.8 && y0 < 0.2 ? [[h, y0] as P2, [h, 0.55] as P2] : [[h, y0] as P2])];
  sec.push([h, y1 - bevel], [h - bevel, y1], [-h + bevel, y1], [-h, y1 - bevel]);
  if (y1 - y0 > 0.8 && y0 < 0.2) sec.push([-h, 0.55]);
  sec.push([-h, y0]);
  for (let j = 0; j + 1 < sec.length; j++) {
    const [o0, v0] = sec[j], [o1, v1] = sec[j + 1], l = Math.hypot(o1 - o0, v1 - v0), no = (v1 - v0) / l, ny = (o0 - o1) / l;
    const nr = off.map((d): V3 => [d[0] * no, ny, d[1] * no]), A = line(o0, v0), B = line(o1, v1);
    const cx = A[1][0] - A[0][0], cz = A[1][2] - A[0][2], rx = B[0][0] - A[0][0], ry = B[0][1] - A[0][1], rz = B[0][2] - A[0][2];
    const fn: V3 = [-cz * ry, cz * rx - cx * rz, cx * ry];
    k.grid(s, [A, B], { normals: [nr, nr], flip: fn[0] * nr[0][0] + fn[1] * nr[0][1] + fn[2] * nr[0][2] < 0 });
  }
  for (const [i, sg] of [[0, -1], [path.length - 1, 1]]) {
    const d = off[i];
    k.face(s, [[path[i][0] + d[0] * h, y0, path[i][1] + d[1] * h], [path[i][0] + d[0] * h, y1, path[i][1] + d[1] * h], [path[i][0] - d[0] * h, y1, path[i][1] - d[1] * h], [path[i][0] - d[0] * h, y0, path[i][1] - d[1] * h]], { toward: [d[1] * sg, 0, -d[0] * sg] });
  }
}

export function coping(k: Kit, s: Surf, len: number, y: number, h: number, t: number, z = 0) {
  if (!k.near) { k.cbox(s, 0, y, z, len, h, t); return; }
  const n = Math.max(1, Math.round(len / 1.3)), w = len / n;
  for (let i = 0; i < n; i++) k.cbox(shade(s, 0.95 + k.vary() * 0.1), -len / 2 + (i + 0.5) * w, y, z, w - 0.008, h, t, 0.018, ' ');
}

export function hip(k: Kit, s: Surf, x: number, y: number, z: number, w: number, h: number, flat = 0.2) {
  const a = w / 2, b = a * flat, C: P2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const p = C[i], q = C[(i + 1) % 4];
    k.face(s, [[x + p[0] * a, y, z + p[1] * a], [x + q[0] * a, y, z + q[1] * a], [x + q[0] * b, y + h, z + q[1] * b], [x + p[0] * b, y + h, z + p[1] * b]], { toward: [p[0] + q[0], 1, p[1] + q[1]] });
  }
  k.face(s, C.map((p): V3 => [x + p[0] * b, y + h, z + p[1] * b]), { toward: [0, 1, 0] });
}

export function pier(k: Kit, x: number, z: number, w: number, h: number, o: { brick?: Surf; cap?: 'hip' | 'ball' | 'flat' | 'lantern' } = {}) {
  const b = o.brick ?? BRICK, pl = Math.min(0.35, h * 0.25);
  k.cbox(LIME, x, -0.25, z, w + 0.1, pl + 0.25, w + 0.1, 0.03);
  k.cbox(b, x, pl, z, w, h - pl, w, 0.012, 'bt');
  k.cbox(LIME, x, h, z, w + 0.08, 0.06, w + 0.08, 0.012, ' ');
  k.cbox(LIME, x, h + 0.06, z, w + 0.16, 0.11, w + 0.16, 0.025, ' ');
  const top = h + 0.17;
  switch (o.cap ?? 'hip') {
    case 'hip': hip(k, LIME, x, top, z, w + 0.1, w * 0.16); break;
    case 'ball': hip(k, LIME, x, top, z, w + 0.1, 0.06, 0.45); k.ball(LIME, x, top + 0.06 + w * 0.24, z, w * 0.27, 16); break;
    case 'lantern': lantern(k, x, top, z); break;
    case 'flat': break;
  }
}

export function lantern(k: Kit, x: number, y: number, z: number) {
  k.cbox(IRON, x, y, z, 0.24, 0.06, 0.24, 0.01, 'b');
  k.cbox(IRON, x, y + 0.06, z, 0.12, 0.08, 0.12, 0, 'b');
  k.cbox(IRON, x, y + 0.14, z, 0.26, 0.04, 0.26, 0.008, ' ');
  k.cbox(solid(0xffd9a0, { glow: 3, rough: 0.3 }), x, y + 0.18, z, 0.18, 0.32, 0.18, 0, 'bt');
  k.detail(() => { for (const i of [-1, 1]) for (const j of [-1, 1]) k.cbox(IRON, x + i * 0.115, y + 0.18, z + j * 0.115, 0.03, 0.32, 0.03, 0, 'bt'); });
  k.cbox(IRON, x, y + 0.5, z, 0.3, 0.03, 0.3, 0.006, ' ');
  hip(k, IRON, x, y + 0.53, z, 0.36, 0.14, 0.15);
  k.detail(() => k.ball(IRON, x, y + 0.7, z, 0.04, 8));
}

export function seatWall(k: Kit, len: number, h = 0.46, t = 0.45, brick: Surf = BRICK, z = 0) {
  k.cbox(brick, 0, -0.25, z, len - 0.06, h - 0.1 + 0.25, t - 0.1, 0.01, 'bt');
  coping(k, LIME, len, h - 0.1, 0.1, t, z);
}

export function trough(k: Kit, w: number, d: number, h: number, pal: Palette, style: BedStyle = 'mixed', s: Surf = CORTEN) {
  const a = w / 2, b = d / 2, i = 0.05;
  const C: P2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let q = 0; q < 4; q++) {
    const p = C[q], r = C[(q + 1) % 4];
    k.face(s, [[p[0] * (a - i), -0.1, p[1] * (b - i)], [r[0] * (a - i), -0.1, r[1] * (b - i)], [r[0] * a, h, r[1] * b], [p[0] * a, h, p[1] * b]], { toward: [p[0] + r[0], 0, p[1] + r[1]] });
  }
  k.cbox(s, 0, h - 0.04, -b, w + 0.05, 0.05, 0.06, 0.008, ' '); k.cbox(s, 0, h - 0.04, b, w + 0.05, 0.05, 0.06, 0.008, ' ');
  for (const q of [-1, 1]) k.cbox(s, q * a, h - 0.04, 0, 0.06, 0.05, d, 0.008, ' ');
  k.detail(() => { for (let x = -a + 0.6; x < a - 0.3; x += 0.6) for (const q of [-1, 1]) k.beam(shade(s, 0.75), [x, 0.02, q * (b - i + 0.005)], [x, h - 0.05, q * b], 0.025, 0.02, 0); });
  k.face(SOIL, [[-a, h - 0.05, -b], [a, h - 0.05, -b], [a, h - 0.05, b], [-a, h - 0.05, b]], { toward: [0, 1, 0] });
  plant(k, w - 0.15, d - 0.1, h - 0.06, pal, style, 0.9);
}

export function urn(k: Kit, x: number, y: number, z: number, r: number, color: number, s: Surf = PRECAST) {
  const h = r * 1.5;
  k.lathe(s, x, y - 0.02, z, [[r * 0.62, 0], [r * 0.62, h * 0.1], [r * 0.45, h * 0.18], [r * 0.5, h * 0.35], [r * 0.85, h * 0.6], [r * 0.95, h * 0.88], [r * 1.05, h * 0.9], [r * 1.05, h], [r * 0.88, h], [r * 0.85, h * 0.92]], 18);
  k.cyl(SOIL, x, y + h * 0.88, z, r * 0.86, 0.02, { seg: 12 });
  grass(k, x, y + h * 0.9, z, r * 2.2, 0x5c8436, 0x9cbc5c);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; flowers(k, x + Math.cos(a) * r * 0.6, y + h * 0.88, z + Math.sin(a) * r * 0.6, r * 0.45, color); }
}


export function pickets(k: Kit, x0: number, x1: number, y: number, h: number, o: { spear?: boolean; ring?: boolean } = {}) {
  const L = x1 - x0, c = (x0 + x1) / 2;
  if (!k.near) { for (const v of [0.15, h - 0.15]) k.cbox(IRON, c, y + v, 0, L, 0.05, 0.04, 0, 'b'); for (let x = x0 + 0.3; x < x1; x += 0.6) k.cbox(IRON, x, y, 0, 0.05, h, 0.05, 0, 'bt'); return; }
  for (const v of [0.12, h - 0.2, ...(o.ring ? [h - 0.34] : [])]) k.cbox(IRON, c, y + v, 0, L, 0.035, 0.025, 0.004, 'lr');
  const n = Math.max(2, Math.round(L / 0.13)), s = L / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * s, top = y + h + (o.spear && i % 2 ? -0.06 : 0);
    k.prism(IRON, [[x - 0.011, 0], [x, -0.011], [x + 0.011, 0], [x, 0.011]], y + 0.04, top, null);
    if (o.spear) hipTip(k, x, top, 0.024);
    if (o.ring && i < n - 1) {
      const m = x + s / 2, yc = y + h - 0.25;
      k.tube(IRON, Array.from({ length: 7 }, (_, q): V3 => [m + Math.cos((q / 6) * TAU) * s * 0.38, yc + Math.sin((q / 6) * TAU) * 0.05, 0]), 0.007, { seg: 3, caps: false });
    }
  }
}
function hipTip(k: Kit, x: number, y: number, r: number) {
  const C: V3[] = [[x - r, y, 0], [x, y, -r], [x + r, y, 0], [x, y, r]];
  for (let i = 0; i < 4; i++) { const a = C[i], b = C[(i + 1) % 4], o: V3 = [(a[0] + b[0]) / 2 - x, 0, (a[2] + b[2]) / 2]; k.face(IRON, [a, b, [x, y + 0.09, 0]], { toward: o }); k.face(IRON, [a, b, [x, y - 0.03, 0]], { toward: o }); }
}

export function ironFence(k: Kit, len: number, h: number) {
  pickets(k, -len / 2, len / 2, 0, h, { spear: true, ring: true });
  for (const s of [-1, 1]) { k.cbox(IRON, (s * len) / 2, -0.2, 0, 0.08, h + 0.28, 0.08, 0.01); k.detail(() => k.ball(IRON, (s * len) / 2, h + 0.12, 0, 0.05, 8)); }
  k.cbox(solid(0x9a9488, { rough: 0.9 }), 0, -0.25, 0, len, 0.33, 0.22, 0.02);
}

export function bollard(k: Kit, x: number, z: number, s: Surf = IRON, h = 0.95) {
  k.lathe(s, x, -0.05, z, k.pick<P2[]>([[0.13, 0], [0.13, 0.1], [0.1, 0.14], [0.085, 0.3], [0.075, h - 0.2], [0.1, h - 0.18], [0.1, h - 0.14], [0.07, h - 0.12], [0.085, h - 0.05], [0.06, h + 0.02], [0, h + 0.05]], [[0.1, 0], [0.08, h], [0, h + 0.04]]), 14);
}

export function chainRun(k: Kit, len: number, n: number) {
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (len * i) / (n - 1);
    bollard(k, x, 0);
    k.detail(() => k.cyl(solid(0xc8a040, { metal: 0.8, rough: 0.35 }), x, 0.77, 0, 0.103, 0.03, { seg: 14, caps: false }));
    if (i) k.cable(IRON, [x - len / (n - 1), 0.7, 0], [x, 0.7, 0], 0.22, 0.018);
  }
}


export function bench(k: Kit, len = 1.8, wood: Surf = TIMBER) {
  if (!k.near) { k.cbox(wood, 0, 0.4, 0, len, 0.06, 0.45); k.cbox(wood, 0, 0.55, 0.24, len, 0.32, 0.05); for (const s of [-1, 1]) k.cbox(IRON, s * len * 0.42, 0, 0, 0.05, 0.4, 0.4, 0, 'bt'); return; }
  for (let i = 0; i < 5; i++) k.rot(0, 0.45 - Math.sin(i / 2) * 0.01, -0.2 + i * 0.1, (i - 2) * -0.06, 0, 0, () => k.cbox(shade(wood, 0.9 + k.vary() * 0.2), 0, 0, 0, len, 0.035, 0.085, 0.008, ' '));
  for (let i = 0; i < 4; i++) k.rot(0, 0.56 + i * 0.1, 0.25 + i * 0.025, 0.24, 0, 0, () => k.cbox(shade(wood, 0.9 + k.vary() * 0.2), 0, 0, 0, len, 0.08, 0.03, 0.008, ' '));
  for (const s of [-1, 1]) {
    const x = s * (len / 2 - 0.12);
    k.tube(IRON, [[x, -0.05, -0.24], [x, 0.25, -0.18], [x, 0.43, -0.2], [x, 0.64, -0.2], [x, 0.67, -0.12], [x, 0.66, 0.27]], 0.022, { seg: 6 });
    k.tube(IRON, [[x, -0.05, 0.3], [x, 0.22, 0.2], [x, 0.44, 0.22], [x, 0.95, 0.36]], 0.022, { seg: 6 });
    k.rod(IRON, [x, 0.43, -0.22], [x, 0.43, 0.24], 0.02, 6);
  }
}

export function blockBench(k: Kit, len = 2.2) {
  for (const s of [-1, 1]) k.cbox(PRECAST, s * (len / 2 - 0.3), -0.2, 0, 0.45, 0.58, 0.5, 0.03);
  if (!k.near) { k.cbox(TIMBER, 0, 0.38, 0, len, 0.08, 0.55); return; }
  for (let i = 0; i < 4; i++) k.cbox(shade(TIMBER, 0.9 + k.vary() * 0.2), 0, 0.38, -0.21 + i * 0.14, len, 0.08, 0.125, 0.012, ' ');
}

export function chair(k: Kit, s: Surf) {
  k.cbox(s, 0, 0.43, 0, 0.42, 0.03, 0.42, 0.01, ' ');
  if (!k.near) { k.cbox(s, 0, 0.6, 0.2, 0.42, 0.25, 0.03, 0); return; }
  for (const i of [-1, 1]) for (const j of [-1, 1]) k.rod(s, [i * 0.23, 0, j * 0.23], [i * 0.19, 0.44, j * 0.19], 0.014, 5);
  for (const i of [-1, 1]) k.rod(s, [i * 0.19, 0.44, 0.19], [i * 0.19, 0.88, 0.26], 0.014, 5);
  for (let i = 0; i < 3; i++) k.rot(0, 0.62 + i * 0.09, 0.225 + i * 0.014, 0.16, 0, 0, () => k.cbox(s, 0, 0, 0, 0.4, 0.065, 0.02, 0.005, ' '));
}

export function cafeSet(k: Kit, color: number) {
  const s = solid(color, { rough: 0.45, metal: 0.3 });
  k.cyl(IRON, 0, 0.72, 0, 0.42, 0.03, { seg: 20, caps: true });
  k.cyl(IRON, 0, 0, 0, 0.03, 0.72, { seg: 8 });
  k.cyl(IRON, 0, -0.02, 0, 0.25, 0.05, { seg: 12, top: 0.2 });
  const n = k.rng() < 0.5 ? 3 : 2, ph = k.rng() * TAU;
  for (let i = 0; i < n; i++) { const a = ph + (i / n) * TAU + k.rng() * 0.3; k.at(Math.sin(a) * 0.75, 0, Math.cos(a) * 0.75, a + (k.rng() - 0.5) * 0.4, () => chair(k, s)); }
}

export function festoon(k: Kit, a: V3, b: V3, sag = 0.4) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(2, Math.round(L / (k.near ? 0.7 : 1.4)));
  k.cable(IRON, a, b, sag, 0.008);
  for (let i = 1; i < n; i++) {
    const p = catenary(a, b, sag, i / n);
    if (k.near) { k.cbox(IRON, p[0], p[1] - 0.06, p[2], 0.035, 0.06, 0.035, 0, 'tb'); k.ball(BULB, p[0], p[1] - 0.1, p[2], 0.042, 6, 1.3); }
    else k.cbox(BULB, p[0], p[1] - 0.14, p[2], 0.07, 0.09, 0.07);
  }
}

export function lightPost(k: Kit, x: number, z: number, h: number, y = 0) {
  k.cyl(IRON, x, y - 0.2, z, 0.07, h + 0.2, { seg: 10, top: 0.045 });
  k.cyl(IRON, x, y - 0.2, z, 0.12, 0.45, { seg: 10, top: 0.1 });
  k.detail(() => k.ball(IRON, x, y + h + 0.03, z, 0.06, 8));
}

export function pergola(k: Kit, w: number, d: number, h: number, o: { wood?: Surf; post?: Surf; stone?: boolean } = {}) {
  const W = o.wood ?? TIMBER, P = o.post ?? W;
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const x = (i * w) / 2, z = (j * d) / 2;
    if (o.stone) pier(k, x, z, 0.5, 0.7, { cap: 'flat' });
    k.cbox(P, x, o.stone ? 0.85 : -0.25, z, 0.17, o.stone ? h - 0.85 : h + 0.25, 0.17, 0.015, 'b');
    k.detail(() => { for (const s of [-1, 1]) { const dx = -i; if (s > 0) k.beam(P, [x, h - 0.6, z], [x + dx * 0.5, h - 0.1, z], 0.07, 0.1, 0.01); else k.beam(P, [x, h - 0.5, z], [x, h + 0.05, z - j * 0.55], 0.07, 0.1, 0.01); } });
  }
  for (const j of [-1, 1]) for (const s of k.near ? [-1, 1] : [0]) k.cbox(W, 0, h - 0.22, (j * d) / 2 + s * 0.12, w + 0.8, 0.24, s ? 0.06 : 0.2, 0.01, ' ');
  const n = Math.round(w / (k.near ? 0.5 : 1));
  for (let i = 0; i <= n; i++) k.cbox(shade(W, 0.92 + k.vary() * 0.16), -w / 2 + (i * w) / n, h + 0.02, 0, 0.06, 0.18, d + 0.8, 0.01, ' ');
  k.detail(() => { for (let z = -d / 2; z <= d / 2 + 0.01; z += 0.4) k.cbox(W, 0, h + 0.2, z, w + 0.4, 0.05, 0.07, 0, 'b'); });
}


function wheel(k: Kit, x: number, y: number, r: number, t: number) {
  const n = 14;
  k.tube(solid(0x161616, { rough: 0.8 }), Array.from({ length: n + 1 }, (_, i): V3 => [x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r, 0]), t, { seg: 4, caps: false });
}

export function bike(k: Kit, color: number) {
  const f = solid(color, { rough: 0.35, metal: 0.4 }), r = 0.32;
  if (!k.near) { k.cbox(f, 0, 0.3, 0, 1.4, 0.5, 0.05, 0, 'b'); return; }
  wheel(k, -0.52, r, r, 0.02); wheel(k, 0.52, r, r, 0.02);
  const hubR: V3 = [-0.52, r, 0], hubF: V3 = [0.52, r, 0], bb: V3 = [-0.06, 0.28, 0], seat: V3 = [-0.2, 0.8, 0], head: V3 = [0.36, 0.82, 0], low: V3 = [0.4, 0.68, 0];
  for (const [a, b] of [[bb, seat], [seat, head], [bb, low], [low, [0.33, 0.95, 0]]] as [V3, V3][]) k.rod(f, a, b, 0.02, 5);
  for (const s of [-0.04, 0.04]) { k.rod(f, [hubR[0], r, s], bb, 0.012, 4); k.rod(f, [hubR[0], r, s], [-0.19, 0.75, s * 0.5], 0.011, 4); k.rod(f, [hubF[0], r, s], [low[0], low[1], s * 0.6], 0.013, 4); }
  const black = solid(0x1a1a1a, { rough: 0.6 });
  k.rod(STEEL, seat, [-0.23, 0.92, 0], 0.014, 5); k.cbox(black, -0.23, 0.92, 0, 0.26, 0.05, 0.14, 0.02, ' ');
  k.tube(black, [[0.26, 0.97, -0.28], [0.33, 0.97, -0.15], [0.33, 0.97, 0.15], [0.26, 0.97, 0.28]], 0.015, { seg: 5 });
  k.rot(0, 0, 0, Math.PI / 2, 0, 0, () => k.cyl(STEEL, -0.06, -0.06, -0.28, 0.09, 0.015, { seg: 10 }));
}

export function scooter(k: Kit, color = 0x2f9e6a) {
  const f = solid(color, { rough: 0.4 }), black = solid(0x202224, { rough: 0.6 });
  k.cbox(f, 0, 0.12, 0, 0.75, 0.06, 0.17, 0.015, ' ');
  k.beam(f, [0.38, 0.15, 0], [0.3, 1.05, 0], 0.05, 0.05, 0.01);
  k.cbox(black, 0.3, 1.05, 0, 0.05, 0.04, 0.5, 0.01, ' ');
  for (const x of [-0.45, 0.45]) k.rot(x, 0.12, 0, Math.PI / 2, 0, 0, () => k.cyl(black, 0, -0.03, 0, 0.12, 0.06, { seg: 12, caps: true }));
  k.detail(() => { k.cbox(f, -0.45, 0.22, 0, 0.3, 0.04, 0.12, 0.015, ' '); k.cbox(black, 0.3, 1.08, 0, 0.1, 0.03, 0.14, 0.01, ' '); });
}

export function corral(k: Kit, n: number, color: number) {
  const w = n * 0.9, rack = solid(color, { rough: 0.4, metal: 0.4 }), hues = [0x2b5c8a, 0xa8322a, 0xd8d4c8, 0x2e2e30, 0x3f7a55, 0xd9822b];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * 0.9, v = k.rng(), c = pickOf(k.rng, hues);
    k.tube(rack, [[x, -0.1, -0.35], [x, 0.7, -0.35], [x, 0.85, -0.22], [x, 0.85, 0.22], [x, 0.7, 0.35], [x, -0.1, 0.35]], 0.03, { seg: 8, caps: false });
    if (v < 0.5) k.at(x + 0.14, 0.06, 0, Math.PI / 2, () => k.rot(0, 0, 0, 0.1, 0, 0, () => bike(k, c)));
    else if (v < 0.75) k.at(x + 0.4, 0.06, 0.1, Math.PI / 2 + v, () => k.rot(0, 0, 0, -0.12, 0, 0, () => scooter(k)));
  }
}

export function bikeShelter(k: Kit, n: number) {
  const w = n * 0.9 + 0.4, roof: P2[] = Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI * 0.62; return [1.1 - 1.2 * (1 - Math.cos(a)), 1.5 + Math.sin(a) * 1.05]; });
  const frame = solid(0x30353a, { rough: 0.5, metal: 0.6 });
  for (let i = 0; i <= 2; i++) {
    const x = -w / 2 + (i * w) / 2;
    k.tube(frame, [[x, -0.2, 1.1], ...roof.map(([z, y]): V3 => [x, y, z])], 0.05, { seg: 8 });
  }
  for (const i of [2, 6, 10]) k.rod(frame, [-w / 2, roof[i][1], roof[i][0]], [w / 2, roof[i][1], roof[i][0]], 0.03, 6);
  k.grid(glass(0xa8c0c4), [roof.map(([z, y]): V3 => [-w / 2 - 0.1, y + 0.05, z]), roof.map(([z, y]): V3 => [w / 2 + 0.1, y + 0.05, z])]);
  corral(k, n, 0x9aa0a4);
}
