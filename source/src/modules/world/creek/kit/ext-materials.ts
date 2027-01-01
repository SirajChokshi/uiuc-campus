
import type { Kit } from '../../infra/kit.ts';
import type { LayerDef } from '../../infra/layer.ts';
import { SHARED } from '../../infra/layers.ts';
import { clamp, hash2, lerp, noise, smooth } from '../../util.ts';
import type { Creek } from '../build.ts';
import type { Finish } from '../types.ts';

export type CreekRgb = [number, number, number];
export type CreekFamily = 'stone' | 'concrete' | 'brick' | 'metal' | 'paint' | 'wood' | 'ground' | 'inert';

export interface CreekMat {
  name: string;
  family: CreekFamily;
  layer: string;
  color: number;
  tint: number;
  k: number;
  wear: number;
  vary: number;
  mul: CreekRgb;
  tone?: CreekRgb;
}

export const CREEK_LAYERS: LayerDef[] = [
  { id: 'creek_stone', scans: ['mat_waterside_stone', 'infra_earthworks_rock'], key: 'concrete', tile: 1.8, color: 0xc8c8c8, recolor: 0xc8c8c8, contrast: 0.75, rough: 0.88, vary: 0.4, age: 'grime', bump: 1.3 },
  { id: 'creek_ledge', scans: ['mat_stone_scan_ledge', 'mat_stone_rubble'], key: 'limestone', tile: 2, color: 0xb0a48d, rough: 0.9, vary: 0.4, age: 'grime', bump: 1.2 },
];
const STAND_IN: Record<string, string> = { creek_stone: 'rockface', creek_ledge: 'stone' };
export type CreekMatRef = CreekMatName | CreekMat;

const BASE: Record<string, number> = {
  concrete: 0xa39e94, precast: 0xb0aa9d, tinted: 0xd0d0d0, stone: 0xaca290, brick: 0x875241, ballast: 0x707071,
  earth: 0x6a5a48, turf: 0x576b34, timber: 0x7a624f, steel: 0xe0e0e0, painted: 0xe0e0e0, rust: 0x6a4632,
  sheetmetal: 0xe0e0e0, matte: 0xe0e0e0, glass: 0x20262c, lamp: 0xe0e0e0,
  creek_stone: 0xc8c8c8, creek_ledge: 0xb0a48d, rockface: 0x8f8a80, constr_lumber: 0xe0e0e0, yards: 0xd0d0d0, polewood: 0x6c5947, rail_iron: 0x503c32,
};

const lin = (v: number) => Math.pow(v / 255, 2.2);
const rgb = (h: number): CreekRgb => [lin(h >> 16), lin((h >> 8) & 255), lin(h & 255)];
const enc = (v: number) => Math.round(clamp(Math.pow(Math.max(0, v), 1 / 2.2), 0, 1) * 255);
const hex = (c: CreekRgb) => (enc(c[0]) << 16) | (enc(c[1]) << 8) | enc(c[2]);

export function creekFinish(layer: string, color: number, o: { name?: string; family?: CreekFamily; wear?: number; vary?: number } = {}): CreekMat {
  const b = rgb(BASE[layer] ?? 0xd0d0d0), c = rgb(color);
  const mul: CreekRgb = [0, 1, 2].map((i) => Math.min(1.99, c[i] / Math.max(b[i], 0.005))) as CreekRgb;
  const k = Math.max(mul[0], mul[1], mul[2], 0.05);
  return { name: o.name ?? layer, family: o.family ?? 'stone', layer, color, tint: hex([mul[0] / k, mul[1] / k, mul[2] / k]), k, wear: o.wear ?? 0.3, vary: o.vary ?? 0.06, mul };
}
const F = (family: CreekFamily, layer: string, color: number, wear: number, vary: number) => creekFinish(layer, color, { family, wear, vary });

export const CREEK_MATS = {
  limestone: F('stone', 'creek_stone', 0x9d988b, 0.35, 0.13),
  limestoneBuff: F('stone', 'creek_stone', 0xb8a583, 0.3, 0.12),
  limestoneGrey: F('stone', 'creek_stone', 0x9f9d96, 0.35, 0.09),
  limestoneOld: F('stone', 'creek_stone', 0x85806f, 0.6, 0.12),
  limestoneTan: F('stone', 'creek_stone', 0x9c8c70, 0.35, 0.1),
  limestoneDark: F('stone', 'creek_stone', 0x6f665c, 0.55, 0.12),
  ashlar: F('stone', 'creek_stone', 0xc2ad86, 0.2, 0.14),
  limestoneCoursed: F('stone', 'creek_ledge', 0x9a9588, 0.35, 0.03),
  rubble: F('stone', 'stone', 0xb3a283, 0.35, 0.03),
  dressed: F('stone', 'tinted', 0xaea696, 0.3, 0.06),
  dressedOld: F('stone', 'tinted', 0xa39986, 0.45, 0.06),
  coping: F('stone', 'tinted', 0xbcb5a5, 0.25, 0.04),
  castStone: F('stone', 'tinted', 0xd2c8b0, 0.2, 0.03),
  mortar: F('stone', 'tinted', 0x7d776b, 0.4, 0.02),
  joint: F('inert', 'tinted', 0x3a362f, 0.3, 0.05),
  concrete: F('concrete', 'concrete', 0x9e998f, 0.4, 0.04),
  concreteNew: F('concrete', 'tinted', 0xb8b3a8, 0.15, 0.03),
  concreteOld: F('concrete', 'concrete', 0x8c877c, 0.65, 0.06),
  concreteDark: F('concrete', 'concrete', 0x6f6b63, 0.5, 0.05),
  precast: F('concrete', 'tinted', 0xb0aba0, 0.3, 0.04),
  precastPanels: F('concrete', 'precast', 0xaba598, 0.35, 0.03),
  paving: F('concrete', 'concrete', 0xb5afa4, 0.25, 0.03),
  concreteLight: F('concrete', 'tinted', 0xa9a79c, 0.3, 0.03),
  block: F('concrete', 'creek_stone', 0xaea48e, 0.35, 0.07),
  blockOld: F('concrete', 'creek_stone', 0x7a7468, 0.65, 0.08),
  brick: F('brick', 'brick', 0x875241, 0.35, 0.04),
  brickDark: F('brick', 'brick', 0x6c4436, 0.5, 0.05),
  brickBuff: F('brick', 'brick', 0xa07a5c, 0.3, 0.04),
  galvanized: F('metal', 'steel', 0xa3a6a6, 0.2, 0.04),
  steelDark: F('metal', 'steel', 0x4a4a48, 0.4, 0.05),
  railBlack: F('paint', 'painted', 0x2a2b2b, 0.15, 0.02),
  railBronze: F('paint', 'painted', 0x3d352c, 0.15, 0.02),
  railGreen: F('paint', 'painted', 0x2f4034, 0.2, 0.02),
  railGrey: F('paint', 'painted', 0x8d9090, 0.2, 0.02),
  railSage: F('paint', 'painted', 0x5c655a, 0.2, 0.02),
  railRed: F('paint', 'painted', 0x6e3a2c, 0.3, 0.02),
  copper: F('metal', 'steel', 0x6e8c80, 0.2, 0.04),
  rust: F('metal', 'rust', 0x6a4632, 0.5, 0.1),
  sheetPile: F('metal', 'rust', 0x5c4a40, 0.6, 0.12),
  sheetPileDark: F('metal', 'rust', 0x463a33, 0.6, 0.12),
  sheetPileGrey: F('metal', 'steel', 0x5d5852, 0.75, 0.1),
  iron: F('metal', 'rail_iron', 0x4a3b33, 0.5, 0.06),
  timber: F('wood', 'timber', 0x7a624f, 0.35, 0.1),
  timberGrey: F('wood', 'constr_lumber', 0x857d72, 0.4, 0.1),
  timberDark: F('wood', 'timber', 0x54453a, 0.5, 0.1),
  timberPale: F('wood', 'constr_lumber', 0xa29f93, 0.35, 0.08),
  timberNew: F('wood', 'constr_lumber', 0x9a7652, 0.2, 0.08),
  soil: F('ground', 'earth', 0x6a5a48, 0, 0.06),
  soilDark: F('ground', 'earth', 0x4f4337, 0, 0.06),
  mulch: F('ground', 'earth', 0x5a4232, 0, 0.06),
  silt: F('ground', 'earth', 0x7d705c, 0, 0.05),
  mud: F('ground', 'earth', 0x4a4136, 0, 0.05),
  gravel: F('ground', 'yards', 0x9a9284, 0, 0.05),
  gravelGrey: F('ground', 'ballast', 0x7c7a76, 0.2, 0.05),
  turf: F('ground', 'turf', 0x576b34, 0, 0.05),
  moss: F('ground', 'turf', 0x4f6a22, 0, 0.1),
  void: F('inert', 'matte', 0x121110, 0, 0),
  sealant: F('inert', 'matte', 0x2e2c2a, 0.2, 0),
  lampWarm: F('inert', 'lamp', 0xffd9a0, 0, 0),
};
export type CreekMatName = keyof typeof CREEK_MATS;
for (const [n, m] of Object.entries(CREEK_MATS)) m.name = n;

export const creekMat = (m: CreekMatRef): CreekMat => (typeof m === 'string' ? CREEK_MATS[m] ?? CREEK_MATS.concrete : m);

export function creekPiece(ref: CreekMatRef, seed: number, amount = 1): CreekMat {
  const m = creekMat(ref), s = Math.floor(seed * 1e6) ^ 0x5bd1, v = m.vary * amount;
  if (!v) return m;
  const b = 1 + (hash2(s, 1, 11) + hash2(s, 2, 11) - 1) * v * 1.6, w = (hash2(s, 3, 11) - 0.5) * v * (m.name === 'ashlar' ? 2.2 : 1.2);
  const mul: CreekRgb = [Math.min(1.99, m.mul[0] * b * (1 + w)), Math.min(1.99, m.mul[1] * b), Math.min(1.99, m.mul[2] * b * (1 - w * 1.3))];
  const k = Math.max(mul[0], mul[1], mul[2], 0.05);
  const p = m.tone ?? [1, 1, 1], tone: CreekRgb = [p[0] * b * (1 + w), p[1] * b, p[2] * b * (1 - w * 1.3)];
  return { ...m, mul, k, tone, tint: hex([mul[0] / k, mul[1] / k, mul[2] / k]), wear: clamp(m.wear + (hash2(s, 4, 11) - 0.5) * v * 2, 0, 1) };
}

export function creekPaint(k: Kit, ref: CreekMatRef, shade = 1, wear?: number): Kit {
  const m = creekMat(ref);
  let mul = m.mul;
  k.paint(m.layer, 0xffffff, 1, wear ?? m.wear);
  const alt = STAND_IN[m.layer];
  if (alt && k.layer === TINTED) {
    k.paint(alt, 0xffffff, 1, wear ?? m.wear);
    const a = standIn(m.color, alt), p = m.tone ?? [1, 1, 1];
    mul = [a[0] * p[0], a[1] * p[1], a[2] * p[2]];
  }
  k.c = [Math.min(255, mul[0] * shade * 128), Math.min(255, mul[1] * shade * 128), Math.min(255, mul[2] * shade * 128)];
  return k;
}
const TINTED = SHARED.findIndex((l) => l.id === 'tinted'), alts = new Map<string, CreekRgb>();
function standIn(color: number, layer: string) {
  const key = layer + color;
  let a = alts.get(key);
  if (!a) alts.set(key, (a = creekFinish(layer, color).mul));
  return a;
}


type At = number | ((x: number, z: number) => number);
const val = (a: At, x: number, z: number) => (typeof a === 'number' ? a : a(x, z));

export interface CreekStreak { x: number; y: number; z: number; len?: number; width?: number; strength?: number; rust?: number }

export interface CreekWeather {
  water?: At;
  ground?: At;
  top?: At;
  age?: number;
  damp?: number;
  flood?: number;
  algae?: number;
  lip?: number;
  lipReach?: number;
  light?: (x: number, y: number, z: number) => number;
  streaks?: CreekStreak[];
  moss?: number;
  seed?: number;
}

interface Take { wet: number; grow: number; dirt: number; rust: number }
const TAKE: Record<CreekFamily, Take> = {
  stone: { wet: 1, grow: 1, dirt: 1, rust: 0 },
  concrete: { wet: 1, grow: 0.9, dirt: 1, rust: 0 },
  brick: { wet: 0.85, grow: 0.7, dirt: 0.8, rust: 0 },
  metal: { wet: 0.6, grow: 0.35, dirt: 0.6, rust: 1 },
  paint: { wet: 0.35, grow: 0.2, dirt: 0.4, rust: 0.5 },
  wood: { wet: 1, grow: 0.9, dirt: 0.8, rust: 0 },
  ground: { wet: 0.8, grow: 0.15, dirt: 0.2, rust: 0 },
  inert: { wet: 0.2, grow: 0, dirt: 0.2, rust: 0 },
};

export interface CreekTone { r: number; g: number; b: number; wear: number }

export function creekTone(w: CreekWeather, x: number, y: number, z: number, nx = 0, ny = 0, nz = 1, family: CreekFamily = 'stone', out: CreekTone = { r: 1, g: 1, b: 1, wear: 0 }): CreekTone {
  const t = TAKE[family] ?? TAKE.stone, age = clamp(w.age ?? 0.5, 0, 1), A = 0.35 + age * 1.3, s = w.seed ?? 0;
  const along = x * 0.83 + z * 0.56, across = z * 0.83 - x * 0.56, wall = 1 - smooth(0.45, 0.85, Math.abs(ny));
  const broad = noise(along / 3.1 + y * 0.21, across / 3.1 + y / 2.7, s + 5);
  let k = 1 + (broad - 0.5) * 0.16 * t.dirt * (0.5 + age);
  let r = 1, g = 1, b = 1, wear = 0;
  const mix = (a: number, R: number, G: number, B: number) => { r *= 1 + (R - 1) * a; g *= 1 + (G - 1) * a; b *= 1 + (B - 1) * a; };

  if (w.water !== undefined) {
    const h = y - val(w.water, x, z);
    const reach = (w.damp ?? 0.5) * (0.6 + 0.8 * noise(along / 1.3, across / 1.3, s + 7));
    const wet = (1 - smooth(reach * 0.25, reach, h)) * t.wet;
    mix(wet, 0.42, 0.42, 0.4);
    if (h < 0) mix(smooth(0, 0.6, -h) * t.wet, 0.78, 0.76, 0.66);
    const grow = (w.algae ?? 0.6) * t.grow * (0.4 + age);
    if (grow > 0) {
      const band = smooth(-0.35, -0.02, h) * (1 - smooth(0.05, reach * 0.8, h));
      mix(clamp(band * grow * (0.55 + 0.9 * noise(along / 0.9, across / 0.9, s + 9)), 0, 1), 0.72, 0.9, 0.52);
    }
    const flood = w.flood ?? 0.9;
    if (flood > 0 && h < flood + 0.3) {
      const line = flood + (noise(along / 4, across / 4, s + 13) - 0.5) * 0.2;
      const f = (1 - smooth(line - 0.25, line + 0.08, h)) * t.dirt * clamp(A * 0.7, 0, 1);
      mix(f, 0.8, 0.76, 0.68);
      wear += f * 0.25;
    }
    wear += wet * (0.2 + t.rust * 0.3);
  } else if (w.ground !== undefined) {
    const h = y - val(w.ground, x, z), reach = 0.3 + 0.35 * noise(along / 1.5, across / 1.5, s + 7);
    const f = (1 - smooth(0, reach, h)) * wall * t.dirt * clamp(A, 0, 1.3);
    mix(Math.min(1, f), 0.68, 0.64, 0.58);
    wear += f * 0.2;
  }

  if (w.top !== undefined && wall > 0) {
    const d = val(w.top, x, z) - y;
    if (d > -0.02) {
      const lip = w.lip ?? 0.3, reach = w.lipReach ?? 0.5;
      const u = 1 - smooth(0, reach, d);
      k *= 1 - lip * u * u * wall;
      const run = noise(along / 0.45, across / 0.45, s + 17), len = 0.3 + run * 1.6;
      const f = (1 - smooth(0, len, d)) * smooth(0.35, 0.8, run) * wall * t.dirt * clamp(A * 0.8, 0, 1);
      mix(f, 0.68, 0.66, 0.62);
      wear += f * 0.3;
    }
  }
  if (ny < -0.3) k *= lerp(1, 0.72, smooth(0.3, 0.9, -ny));
  else if (ny > 0.7) mix(t.dirt * age * 0.5, 0.9, 0.88, 0.84);
  if (w.moss && ny > 0.2 && t.grow > 0.5) mix(clamp(w.moss * t.grow * smooth(0.35, 0.7, noise(x / 1.1, z / 1.1 + y * 0.7, s + 23)) * smooth(0.2, 0.7, ny), 0, 1), 0.62, 0.82, 0.4);

  if (w.streaks) for (const q of w.streaks) {
    const len = q.len ?? 1.2, fall = q.y - y;
    if (fall < -0.05 || fall > len) continue;
    const v = Math.max(0, fall) / len, wd = (q.width ?? 0.15) * (1 + 0.6 * v), off = Math.hypot(x - q.x, z - q.z);
    if (off >= wd) continue;
    const a = clamp((q.strength ?? 0.8) * (1 - smooth(0.2, 1, off / wd)) * (1 - v) ** 1.2, 0, 1), i = q.rust ?? 0;
    mix(a, lerp(0.55, 0.85, i), lerp(0.53, 0.55, i), lerp(0.5, 0.36, i));
    wear += a * 0.3;
  }
  if (w.light) k *= w.light(x, y, z);
  out.r = r * k; out.g = g * k; out.b = b * k; out.wear = wear;
  return out;
}

const BY_LAYER: Record<string, CreekFamily> = {
  concrete: 'concrete', precast: 'concrete', tinted: 'concrete', stone: 'stone', brick: 'brick', ballast: 'ground', earth: 'ground', turf: 'ground',
  timber: 'wood', steel: 'metal', painted: 'paint', rust: 'metal', sheetmetal: 'metal', louver: 'metal', matte: 'inert', glass: 'inert', lamp: 'inert', beacon: 'inert',
};
const FAMILY_AT: CreekFamily[] = SHARED.map((l) => BY_LAYER[l.id] ?? 'inert');

export function creekWeather(k: Kit, from: number, w: CreekWeather, mat?: CreekMatRef | CreekFamily): Kit {
  const fixed = mat === undefined ? undefined : typeof mat === 'string' && mat in TAKE ? (mat as CreekFamily) : creekMat(mat as CreekMatRef).family;
  const o: CreekTone = { r: 1, g: 1, b: 1, wear: 0 }, P = k.pos, N = k.nor, C = k.col;
  for (let i = from, n = k.n; i < n; i++) {
    const a = i * 3, c = i * 4, layer = C[c + 3] >> 3, fam = fixed ?? FAMILY_AT[layer] ?? 'stone';
    if (!fixed && (SHARED[layer]?.glow)) continue;
    creekTone(w, P[a], P[a + 1], P[a + 2], N[a] / 127, N[a + 1] / 127, N[a + 2] / 127, fam, o);
    C[c] = Math.min(255, C[c] * o.r); C[c + 1] = Math.min(255, C[c + 1] * o.g); C[c + 2] = Math.min(255, C[c + 2] * o.b);
    if (o.wear > 0.02) C[c + 3] = layer * 8 + Math.min(7, (C[c + 3] & 7) + Math.round(o.wear * 7));
  }
  return k;
}

export function creekVertex(k: Kit, w: CreekWeather, family: CreekFamily, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, shade = 1): number {
  const i = k.v(x, y, z, nx, ny, nz, u, v), c = i * 4, o = creekTone(w, x, y, z, nx, ny, nz, family, scratch);
  k.col[c] = Math.min(255, k.c[0] * o.r * shade); k.col[c + 1] = Math.min(255, k.c[1] * o.g * shade); k.col[c + 2] = Math.min(255, k.c[2] * o.b * shade);
  k.col[c + 3] = k.layer * 8 + Math.min(7, k.bias + Math.round(o.wear * 7));
  return i;
}
const scratch: CreekTone = { r: 1, g: 1, b: 1, wear: 0 };

export function creekRows(lo: number, hi: number, w: CreekWeather, x = 0, z = 0, detail = 2): number[] {
  if (detail <= 0 || hi - lo < 0.2) return [lo, hi];
  const want: number[] = [];
  if (w.water !== undefined) {
    const y = val(w.water, x, z), d = w.damp ?? 0.5, f = w.flood ?? 0.9;
    want.push(y + d * 0.3, y + d * 1.3);
    if (detail > 1) { want.push(y - 0.1, y + d * 0.75); if (f > 0) want.push(y + f - 0.25, y + f + 0.1); }
  } else if (w.ground !== undefined) {
    const y = val(w.ground, x, z);
    want.push(y + 0.05, y + 0.6);
    if (detail > 1) want.push(y + 0.25);
  }
  if (w.top !== undefined) {
    const y = val(w.top, x, z), r = w.lipReach ?? 0.5;
    want.push(y - r);
    if (detail > 1) want.push(y - r * 0.35);
  }
  const gap = detail > 1 ? 0.12 : 0.3, rows = [lo, hi];
  for (const y of want) if (y > lo + gap && y < hi - gap && rows.every((q) => Math.abs(q - y) >= gap)) rows.push(y);
  rows.sort((a, b) => a - b);
  const out = [lo], most = detail > 1 ? 1.2 : 4;
  for (let i = 1; i < rows.length; i++) {
    const l = rows[i] - rows[i - 1], n = Math.min(6, Math.ceil(l / most));
    for (let j = 1; j <= n; j++) out.push(rows[i - 1] + (l * j) / n);
  }
  return out;
}

export function creekPanel(k: Kit, ref: CreekMatRef, w: CreekWeather, x0: number, z0: number, x1: number, z1: number, lo: number, hi: number, o: { detail?: number; step?: number; lo1?: number; hi1?: number; shade?: number } = {}) {
  const m = creekMat(ref), dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), lo1 = o.lo1 ?? lo, hi1 = o.hi1 ?? hi;
  if (L < 1e-4) return;
  const ux = dx / L, uz = dz / L, nx = -uz, nz = ux, d = o.detail ?? 2;
  const cols = d <= 0 ? 1 : Math.max(1, Math.ceil(L / (o.step ?? (d > 1 ? 0.8 : 3))));
  const rows = creekRows(lo, hi, w, (x0 + x1) / 2, (z0 + z1) / 2, d), R = rows.length, u0 = x0 * ux + z0 * uz, i0 = k.n;
  creekPaint(k, m);
  for (let i = 0; i <= cols; i++) {
    const t = i / cols, x = x0 + dx * t, z = z0 + dz * t, a = lerp(lo, lo1, t), b = lerp(hi, hi1, t);
    for (let j = 0; j < R; j++) {
      const y = j === 0 ? a : j === R - 1 ? b : clamp(rows[j], a, b);
      creekVertex(k, w, m.family, x, y, z, nx, 0, nz, -(u0 + L * t), y, o.shade ?? 1);
    }
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < R - 1; j++) {
    const p = i0 + i * R + j, q = p + R;
    k.idx.push(p, q, q + 1, p, q + 1, p + 1);
  }
}

export function creekAsFinish(ref: CreekMatRef, ground?: string, blocks?: [number, number]): Finish {
  const m = creekMat(ref);
  return ground ? { layer: m.layer, ground } : { layer: m.layer, tint: m.tint, k: m.k, wear: m.wear, ...(blocks ? { blocks } : {}) };
}

export function creekShade(c: Creek, dark = 0.6): (x: number, y: number, z: number) => number {
  const decks = c.bridges.map((b) => {
    const A = b.at(0), B = b.at(b.len), l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1;
    return { x: A[0], z: A[2], dx: (B[0] - A[0]) / l, dz: (B[2] - A[2]) / l, l, w0: b.outer[0], w1: b.outer[1], y0: A[1], y1: B[1] };
  });
  const discs = c.bridges.filter((b) => b.disc).map((b) => ({ x: b.disc!.at[0], z: b.disc!.at[1], r: b.disc!.r, y: b.deck(b.len / 2) }));
  return (x, y, z) => {
    let k = 1;
    for (const d of discs) if (d.y - y > 0.1) k = Math.min(k, lerp(dark, 1, smooth(-0.5, 2, Math.hypot(x - d.x, z - d.z) - d.r)));
    for (const d of decks) {
      const px = x - d.x, pz = z - d.z, t = px * d.dx + pz * d.dz, o = -px * d.dz + pz * d.dx;
      if (t < -2 || t > d.l + 2) continue;
      const out = Math.max(-d.w0 - o, o - d.w1, -t, t - d.l);
      if (out > 2) continue;
      const below = lerp(d.y0, d.y1, clamp(t / d.l, 0, 1)) - y;
      if (below < 0.1) continue;
      k = Math.min(k, lerp(dark, 1, smooth(-0.5, 2, out)));
    }
    return k;
  };
}

export function creekWeatherOf(c: Creek, more: CreekWeather = {}): CreekWeather {
  const r = c.run, a = r.water(0), b = r.water(r.len);
  return { water: c.runs.length === 1 && Math.abs(a - b) < 0.05 ? (a + b) / 2 : levelOf(c), light: c.bridges.length ? creekShade(c) : undefined, ...more };
}

function levelOf(c: Creek) {
  const seen = new Map<number, number>();
  return (x: number, z: number) => {
    const i = Math.round(x), j = Math.round(z), k = i * 100003 + j;
    let y = seen.get(k);
    if (y === undefined) seen.set(k, (y = c.water(i, j)));
    return y;
  };
}

export interface CreekLook { stone: CreekMatName; coursed: CreekMatName; coping: CreekMatName; concrete: CreekMatName; steel: CreekMatName; rail: CreekMatName; ground: CreekMatName; age: number }

export function creekLook(key: string): CreekLook {
  const base: CreekLook = { stone: 'limestone', coursed: 'limestoneCoursed', coping: 'coping', concrete: 'concrete', steel: 'sheetPile', rail: 'railSage', ground: 'mulch', age: 0.55 };
  if (/^nc-(goodwin|gregory|lincoln)/.test(key)) return { ...base, stone: 'block', coursed: 'limestoneCoursed', coping: 'concrete', steel: 'sheetPile', rail: 'railBlack', age: 0.6 };
  if (key === 'nc-loomis') return { ...base, coping: 'concrete', rail: 'railBlack', age: 0.65 };
  if (key.startsWith('nc-')) return base;
  if (key === 'ct-sixth') return { ...base, concrete: 'concreteOld', coping: 'concrete', steel: 'sheetPileDark', rail: 'galvanized', age: 0.8 };
  if (key === 'ct-cycle' || key === 'ct-third') return { ...base, stone: 'limestoneBuff', coursed: 'rubble', coping: 'castStone', concrete: 'concreteLight', rail: 'railBlack', ground: 'gravel', age: 0.4 };
  if (key.startsWith('ct-')) return { ...base, stone: 'ashlar', coursed: 'rubble', coping: 'castStone', concrete: 'concreteLight', rail: 'railBlack', ground: 'turf', age: 0.35 };
  if (key.startsWith('nb-')) return { ...base, stone: 'limestoneGrey', concrete: 'concreteOld', coping: 'concreteOld', rail: 'railRed', ground: 'turf', age: 0.7 };
  return { ...base, stone: 'limestoneOld', concrete: 'concreteOld', coping: 'concreteOld', rail: 'railBlack', ground: 'soil', age: 0.75 };
}
