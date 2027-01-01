import { leaf, shade, type Kit, type Surf, type V3 } from '../../kit.ts';
import * as flora from '../../../world/climb/street/flora.ts';

export const GREENS = [0x5c8c3a, 0x6c9c42, 0x4e7f40, 0x7aa648];
export const GRASS = 0x6f9c46;

const PINK = 0xd966a6, BLUE = 0x6f7fe6, RED = 0xec4a62, WHITE = 0xf2f0ea;
export const WARM = [RED, PINK, PINK];
export const COOL = [BLUE, PINK, WHITE];
export const PAIR = [BLUE, PINK];
export const MIXED = [PINK, BLUE, RED];

const REED = 'veg_ornamental_grass_fountain';
export const FLOSS = 'veg_flower_ageratum';
const MODELS: Record<number, [string, number]> = { [BLUE]: [FLOSS, 0.27], [PINK]: ['veg_flower_coneflower', 0.46] };
export const modelled = (c: number) => c in MODELS;
const KINDS: Record<number, flora.Bloom> = { [BLUE]: 'annual', [PINK]: 'cone', [RED]: 'annual', [WHITE]: 'shasta' };
export function bedding(k: Kit, x: number, y: number, z: number, yaw: number, scale: number) {
  if (flora.grows(k)) flora.flowers(k, x, y, z, 0.24 * scale, 'annual', BLUE);
  else k.model(FLOSS, x, y, z, yaw, scale);
}

const TAU = Math.PI * 2;

function dome(k: Kit, s: Surf, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
  if (!k.near) s = { ...s, key: '@solid', rough: 0.9 };
  const n = 6, m = 2, g: V3[][] = [], ns: V3[][] = [], ao: number[][] = [];
  for (let j = 0; j <= m; j++) {
    const e = [-0.5, 0.6, 1.57][j], row: V3[] = [], nr: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * TAU, d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)], l = 0.88 + 0.14 * Math.sin((i % n) * 2.7 + j * 1.9 + x * 3);
      row.push([x + d[0] * rx * l, y + d[1] * ry, z + d[2] * rz * l]); nr.push(d);
    }
    g.push(row); ns.push(nr); ao.push(row.map(() => 0.65 + (0.45 * j) / m));
  }
  k.grid(s, g, { normals: ns, ao });
}

export const carpet = (k: Kit, x: number, y: number, z: number, rx: number, ry: number, rz: number) =>
  flora.grows(k) ? flora.cover(k, x, y, z, rx, ry, rz) : k.near ? k.bush(x, y, z, rx, ry, rz, { color: GREENS[0], fine: true }) : dome(k, shade(leaf(GREENS[0]), 0.8), x, y, z, rx, ry, rz);

export function mound(k: Kit, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number, bloom?: number) {
  if (flora.grows(k)) {
    const r = (rx + rz) / 2, foot = y - ry * 0.45;
    if (bloom === undefined) flora.shrub(k, x, foot, z, r, ry * 1.45, 'privet');
    else flora.flowers(k, x, foot, z, r, 'annual', bloom, ry * 1.5);
    return;
  }
  if (k.near) { k.bush(x, y, z, rx, ry, rz, { color, bloom }); return; }
  const base = leaf(color), fl = bloom === undefined ? base : leaf(bloom);
  const tint: Surf = bloom === undefined ? shade(base, 0.95) : { ...fl, c: [0, 1, 2].map((i) => (fl.c[i] * 0.4 + base.c[i] * 0.6) * 0.95) as V3 };
  dome(k, tint, x, y, z, rx * 1.1, ry * 1.1, rz * 1.1);
}

export function bush(k: Kit, x: number, y: number, z: number, r: number, color: number, bloom?: number) {
  if (flora.grows(k)) {
    if (bloom === undefined) flora.shrub(k, x, y, z, r, r * 1.15, 'privet', color === GREENS[3] ? 1.1 : color === GREENS[2] ? 0.92 : 1);
    else flora.flowers(k, x, y, z, r * 0.92, KINDS[bloom] ?? 'annual', bloom);
    return;
  }
  if (k.near && r > 0.2) {
    const m = bloom === undefined ? undefined : MODELS[bloom];
    if (m && k.model(m[0], x, y, z, (x * 7.1 + z * 3.3) % TAU, r / m[1])) return;
  }
  mound(k, x, y + r * 0.35, z, r, r * 0.78, r, color, bloom);
}

export function grass(k: Kit, x: number, y: number, z: number, h: number, spread = h * 0.5, color = GRASS) {
  if (flora.grows(k)) { flora.grass(k, x, y, z, h, spread); return; }
  if (k.near && k.model(REED, x, y, z, (x * 5.3 + z * 1.7) % TAU, h * 1.05)) return;
  const R = k.vary, base = leaf(color), count = k.pick(Math.round(18 + h * 14), 3);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + R(), c = Math.cos(a), d = Math.sin(a), reach = spread * (0.35 + R() * 0.8), H = h * (0.75 + R() * 0.35) * (1.2 - (reach / spread) * 0.4);
    const w = k.pick(0.016, 0.09) * (0.6 + h * 0.5), s = shade(base, 0.75 + R() * 0.5), n: V3 = [c, 1.6, d];
    const P = (t: number, sg: number): V3 => { const o = 0.04 + reach * t * t, q = w * (1 - t * 0.9) * sg; return [x + c * o - d * q, y + H * (1.7 * t - 0.75 * t * t), z + d * o + c * q]; };
    if (!k.near) { k.face(s, [P(0, -1), P(0, 1), P(1, 0)], { soft: [n, n, n] }); continue; }
    k.face(s, [P(0, -1), P(0, 1), P(0.6, 1), P(0.6, -1)], { soft: [n, n, n, n], ao: [0.5, 0.5, 0.95, 0.95] });
    k.face(s, [P(0.6, -1), P(0.6, 1), P(1, 0)], { soft: [n, n, n], ao: [0.95, 0.95, 1.15] });
  }
  if (!k.near || h < 0.6) return;
  const plume = leaf(0xe4e6cc), stalk = leaf(0x7d9a52);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3 + R(), c = Math.cos(a), d = Math.sin(a), o = spread * (0.25 + R() * 0.4), H = h * (1 + R() * 0.25);
    const m: V3 = [x + c * o, y + H, z + d * o], up: V3 = [c * 0.5, 1, d * 0.5];
    k.face(stalk, [[x - d * 0.01, y, z + c * 0.01], [x + d * 0.01, y, z - c * 0.01], m], { soft: [up, up, up] });
    k.face(plume, [[m[0] - c * 0.03, m[1] - 0.1, m[2] - d * 0.03], [m[0] - d * 0.04, m[1], m[2] + c * 0.04], [m[0] + c * 0.07, m[1] + 0.17, m[2] + d * 0.07], [m[0] + d * 0.04, m[1], m[2] - c * 0.04]], { soft: [up, up, up, up] });
  }
}

export function arborvitae(k: Kit, x: number, y: number, z: number, h: number, r = h * 0.24) {
  if (flora.grows(k)) { flora.spire(k, x, y, z, h, r); return; }
  const c = leaf(0x48683a), R = k.vary, rad = (t: number) => r * Math.min(1, 0.75 + t * 1.6) * (1 - t * t * 0.98) ** 0.9 * (1 - 0.25 * t);
  k.lathe(shade(c, k.near ? 0.6 : 0.95), x, y, z, [0.05, 0.3, 0.6, 0.85, 1].map((t): [number, number] => [rad(t) * k.pick(0.72, 0.95), t * h * 0.96]), 8);
  if (!k.near) return;
  const count = Math.round(h * r * 90);
  for (let i = 0; i < count; i++) {
    const t = 0.06 + 0.94 * ((i + R()) / count), a = i * 2.39996, cs = Math.cos(a), sn = Math.sin(a), q = rad(t) * (0.8 + R() * 0.3), L = 0.2 * (0.6 + rad(t));
    const cy = y + t * h, up: V3 = [cs, 0.7, sn], sf = shade(c, 0.8 + R() * 0.45 + t * 0.15);
    const P = (o: number, dy: number, sd: number): V3 => [x + cs * o - sn * sd, cy + dy, z + sn * o + cs * sd];
    k.face(sf, [P(q * 0.7, -L * 0.5, 0), P(q * 0.98, 0, L * 0.4), P(q * 1.12 + 0.03, L * 0.7, (R() - 0.5) * L * 0.5), P(q * 0.98, 0, -L * 0.4)], { soft: [up, up, up, up], ao: [0.7, 1, 1.2, 1] });
  }
}

export function fill(k: Kit, x: number, y: number, z: number, w: number, d: number, blooms: readonly number[], lush = 1) {
  const R = k.rng, shift = Math.floor(R() * blooms.length);
  const n = Math.max(1, Math.round(w / 0.62)), step = w / n, r = Math.max(0.24, Math.min(0.4, d * 0.5, step * 0.68));
  carpet(k, x, y, z, w * 0.52, k.near ? 0.17 : 0.2, d * 0.55);
  if (k.near) for (let i = 1; i < n; i += 2) {
    const u = x - w / 2 + 0.2 + ((w - 0.4) * i) / n;
    bedding(k, u, y - 0.02, z + (i % 4 === 1 ? 1 : -1) * d * 0.28, u * 3.1, 1.0);
  }
  for (let i = 0; i < n; i++) {
    const u = x - w / 2 + (i + 0.5) * step, off = z + (i % 2 ? 1 : -1) * (0.3 + R() * 0.5) * Math.max(0, d - r * 1.6) * 0.5, kind = (i + shift) % 5;
    const bloom = blooms[(Math.floor(i / 2) + shift) % blooms.length], size = r * (0.9 + R() * 0.25);
    if (kind === 0) grass(k, u, y, off, (0.6 + R() * 0.2) * lush, 0.4, i % 2 ? 0x82ab50 : GRASS);
    else if (kind === 3) bush(k, u, y, off, size * 1.1, GREENS[i % 4]);
    else bush(k, u, y, off, size, GREENS[i % 4], bloom);
  }
}
