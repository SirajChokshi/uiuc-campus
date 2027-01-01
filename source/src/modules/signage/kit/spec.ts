import type { AssetEntry } from '../../../core/assets.ts';
import type { Frontage } from '../layout.ts';
import { SURF } from '../mesh.ts';
import { clamp, parseColor, rgb } from '../util.ts';

type V3 = [number, number, number];

export const strs = (v: unknown) => (Array.isArray(v) ? v : [v]).filter((s): s is string => typeof s === 'string' && !!s.trim());
export const vec = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.slice(0, n).every(Number.isFinite);
export const num = (v: unknown) => (Number.isFinite(v) ? (v as number) : undefined);
const words = (v: unknown) => strs(v).map((s) => s.trim().toLowerCase());

export const PARTS = {
  window_bay: { repeat: true, glazed: 0.27, role: 'frame' },
  transom: { repeat: false, glazed: 0.22, role: 'frame' },
  door: { repeat: false, glazed: 0.22, role: 'frame' },
  double_door: { repeat: false, glazed: 0.22, role: 'frame' },
  bulkhead: { repeat: true, glazed: 0, role: 'base' },
  sill: { repeat: true, glazed: 0, role: 'frame' },
  pier: { repeat: false, glazed: 0, role: 'wall' },
  blank_bay: { repeat: true, glazed: 0, role: 'wall' },
  fascia_band: { repeat: true, glazed: 0, role: 'band' },
  cornice: { repeat: true, glazed: 0, role: 'frame' },
  storefront: { repeat: false, glazed: 0, role: 'frame' },
} as const satisfies Record<string, { repeat: boolean; glazed: number; role: Role }>;
export type PartType = keyof typeof PARTS;
export const isPart = (t: string): t is PartType => Object.hasOwn(PARTS, t);

export const PART_ALIAS: Record<string, PartType> = {
  storefront_bay: 'window_bay', bay: 'window_bay', window: 'window_bay', glazing: 'window_bay', storefront_window: 'window_bay',
  storefront_door: 'door', single_door: 'door', door_single: 'door', door_double: 'double_door',
  kick: 'bulkhead', kickplate: 'bulkhead', kick_panel: 'bulkhead', stallriser: 'bulkhead', base_panel: 'bulkhead',
  pilaster: 'pier', column: 'pier', wall_panel: 'blank_bay', blank_wall: 'blank_bay', infill: 'blank_bay',
  sign_band: 'fascia_band', band: 'fascia_band', fascia_board: 'fascia_band', signband: 'fascia_band',
  shopfront: 'storefront', full_storefront: 'storefront', whole_storefront: 'storefront', front: 'storefront',
};

export const ROLES = ['frame', 'wall', 'base', 'band', 'awning', 'sign', 'text', 'accent', 'stripe'] as const;
export type Role = typeof ROLES[number];
export type Colors = Partial<Record<Role, string>>;
const role = (v: unknown) => ROLES.find((r) => r === String(v ?? '').trim().toLowerCase());

export interface Tint { role?: Role; base?: string }
export interface Tints { named: boolean; by: Map<string, Tint>; all?: Tint }

export function parseTints(v: unknown): Tints {
  const one = (q: unknown): Tint | undefined => {
    if (typeof q === 'string') return role(q) ? { role: role(q) } : undefined;
    if (q === true) return {};
    if (!q || typeof q !== 'object') return undefined;
    const o = q as Record<string, unknown>;
    return { role: role(o.slot ?? o.role), base: parseColor(o.base_color) };
  };
  const t: Tints = { named: false, by: new Map() };
  if (!v) return t;
  if (typeof v !== 'object' || Array.isArray(v)) {
    if (Array.isArray(v)) for (const m of strs(v)) t.by.set(m, {});
    else t.all = one(v);
  } else if (typeof (v as Record<string, unknown>).slot === 'string' || typeof (v as Record<string, unknown>).role === 'string' || typeof (v as Record<string, unknown>).material === 'string') {
    const o = v as Record<string, unknown>;
    if (typeof o.material === 'string') t.by.set(o.material, one(o)!); else t.all = one(o);
  } else for (const [m, q] of Object.entries(v)) { const k = one(q); if (k) t.by.set(m, k); }
  t.named = !!t.all || t.by.size > 0;
  return t;
}

export const STRIPE = '#ebe4d4';
export const FAR_STRIPE = '#dbd4c5';
export function ownStripe(hex: string | undefined) {
  if (!hex) return false;
  const c = rgb(hex), lo = Math.min(...c);
  return lo < 170 || Math.max(...c) - lo > 50;
}
export const striped = (t: Tints) => t.all?.role === 'stripe' || [...t.by.values()].some((q) => q.role === 'stripe');

export function tintOf(t: Tints, material: string, oneOff: boolean): Tint | undefined {
  const given = t.by.get(material);
  if (given) return given;
  if (oneOff && !t.all) return undefined;
  const m = /^tint(?:[_. -](.*))?$/i.exec(material);
  if (!m) return undefined;
  return { ...t.all, role: role(/^([a-z]+)/i.exec(m[1] ?? '')?.[1]) ?? t.all?.role };
}

export interface Pane { center: V3; size: [number, number] }
export interface Light { at: V3; color: string; intensity: number; range: number }
export type Look = 'traditional' | 'classic' | 'modern';

export interface Scope { hifi: boolean; businesses: string[]; buildings: string[]; area?: number[]; priority: number; styles: string[]; arch: string[]; signs: string[] }
export function parseScope(e: AssetEntry, x: Record<string, unknown>): Scope {
  const hifi = e.extra?.hifi === true || e.category === 'storefronts', area = vec(x.area, 4) ? x.area : hifi && vec(e.extra?.area, 4) ? e.extra!.area as number[] : undefined;
  return {
    hifi, businesses: strs(x.businesses), buildings: strs(x.buildings ?? (hifi ? e.extra?.buildings : undefined)), area: area?.slice(0, 4),
    priority: clamp(num(x.priority) ?? 0, -9, 9), styles: words(x.styles ?? x.style), arch: words(x.arch), signs: words(x.sign_kinds ?? x.sign_kind),
  };
}
export function scoped(s: Scope, f: Frontage): number {
  if (s.signs.length && !s.signs.includes(f.style.sign)) return 0;
  if (s.businesses.includes(f.id)) return 3;
  if (f.building && s.buildings.includes(f.building.id)) return 2;
  if (s.businesses.length || s.buildings.length) return 0;
  if (s.arch.length && !s.arch.includes(f.arch ?? '')) return 0;
  if (s.area && (f.ox < s.area[0] || f.oz < s.area[1] || f.ox > s.area[2] || f.oz > s.area[3])) return 0;
  return 1;
}

export function lookOf(f: Frontage): Look {
  const st = f.style;
  let perBay = false;
  for (const e of st.extras ?? []) if (/awning_per_bay/.test(e)) perBay = true;
  if ((st.sign === 'painted' && !/metal|glass|panel/.test(st.wall?.material ?? '')) || perBay) return 'traditional';
  return st.sign === 'halo' || f.mode === 'office' || ['tower', 'modern'].includes(f.arch ?? '') ? 'modern' : 'classic';
}

const SURF_NAME: Record<number, string> = { [SURF.plain]: 'paint', [SURF.wood]: 'wood', [SURF.stone]: 'stone', [SURF.metal]: 'metal', [SURF.brick]: 'brick', [SURF.tile]: 'tile', [SURF.slats]: 'slats', [SURF.panel]: 'panel' };
export const surfName = (s = 0) => SURF_NAME[s] ?? 'paint';
export function materialWords(said: string | undefined, surf = 0): string[] {
  const out = [surfName(surf)], s = (said ?? '').toLowerCase();
  if (out[0] === 'panel') out.push('metal');
  if (/concrete_block|cinder/.test(s)) out.push('concrete');
  if (s) {
    out.push(s);
    if (!/paint/.test(s)) out.push(...s.split(/[_\s-]+/).filter((q) => !/^panels?$/.test(q) || !/wood|timber|cedar|stone/.test(s)));
    if (s.includes('stucco') || s.includes('plaster')) out.push('stucco', 'paint');
    if (/lime|granite|marble|sandstone/.test(s)) out.push('stone');
    if (/alum|steel/.test(s)) out.push('metal');
    if (/terra/.test(s)) out.push('terracotta');
    if (/paint|stucco|plaster|render/.test(s)) out.push('paint');
  }
  return out;
}

export interface Kit {
  type: PartType; family: string; materials: string[];
  w: number; h: number; stretch: [number, number];
  border?: V3;
  glass: Pane[]; faceDepth?: number; fit: boolean; doorX?: number; transom?: boolean;
  bar?: number; extras?: boolean;
  slide?: [number, number];
  strict?: boolean;
  doormat?: boolean;
}

export function parseKit(type: PartType, x: Record<string, unknown>, w: number, h: number, pivot: V3, oneOff: boolean): Kit {
  const P = PARTS[type];
  if (num(x.modular_height_m)! >= 0.05) h = num(x.modular_height_m)!;
  const whole = type === 'storefront';
  const stretch: [number, number] = vec(x.stretch, 2) && x.stretch[0] > 0.2 && x.stretch[1] >= x.stretch[0] ? [x.stretch[0], x.stretch[1]] : whole ? [0.85, 1.15] : [0.72, 1.38];
  let border: V3 | undefined;
  if (vec(x.border, 3)) {
    border = [clamp(x.border[0], 0, w * 0.45), clamp(x.border[1], 0, h * 0.45), clamp(x.border[2], 0, h * 0.45)];
    if (border.every((b) => b === 0)) border = undefined;
  }
  const listed = x.glass_faces ?? x.glass_face;
  const glass: Pane[] = listed === undefined ? (P.glazed ? [{ center: [0, h / 2, -(num(x.depth_m) ?? P.glazed)], size: [w, h] }] : [])
    : (Array.isArray(listed) ? listed : [listed]).filter((q: Pane) => q && vec(q.center, 3) && vec(q.size, 2) && q.size[0] > 0.02 && q.size[1] > 0.02)
      .map((q: Pane) => ({ center: shift(q.center, pivot), size: [q.size[0], q.size[1]] as [number, number] }));
  const dx = num(x.door_x), fd = num(x.face_depth_m);
  const slide = type === 'window_bay' && x.transom !== false ? slidingBar(x.transom_y_m, pivot[1], h, border) : undefined;
  if (slide && !border) border = [0, 0, 0];
  const tb = slide ? slide[0] - slide[1] + pivot[1] : vec(x.transom_bar, 2) ? x.transom_bar[0] - x.transom_bar[1] / 2 : num(x.transom_bar);
  const low = Math.min(...glass.map((q) => q.center[1] + q.size[1] / 2)), stacked = glass.some((q) => q.center[1] - q.size[1] / 2 > low - 0.05);
  const bar = type !== 'window_bay' || x.transom === false ? undefined : tb !== undefined ? tb - pivot[1] : stacked ? low : undefined;
  return { type, family: typeof x.kit === 'string' ? x.kit : '', materials: words(x.materials ?? x.material), w, h, stretch, border, glass, faceDepth: fd, fit: whole && (!oneOff || x.fit === true), doorX: dx === undefined ? undefined : dx - pivot[0], transom: flag(x.transom), bar, extras: flag(x.keep_extras), slide, strict: flag(x.strict_materials), doormat: flag(x.doormat) };
}

function slidingBar(v: unknown, o: number, h: number, border?: V3): [number, number] | undefined {
  const c = vec(v, 2) ? v[0] : num(v), r = (vec(v, 2) ? clamp(v[1], 0.02, 0.3) : 0.08) / 2;
  return c !== undefined && c - o - r > (border?.[1] ?? 0) + 0.2 && c - o + r < h - (border?.[2] ?? 0) - 0.1 ? [c - o, r] : undefined;
}
export type Slide = [number, number, number];
function inner(k: Margins, s: number): [number, number] {
  const a = k.border?.[1] ?? 0, b = k.border?.[2] ?? 0, m = a + b > 0 ? Math.min(1, (k.h * s * 0.9) / (a + b)) : 1;
  return [a * m, k.h * s - b * m];
}
export function slideTo(k: Kit, s: number, to: number): Slide | undefined {
  if (!k.slide) return;
  const [lo, hi] = inner(k, s), c = sliceY(k, k.slide[0], s), r = (sliceY(k, k.slide[0] + k.slide[1], s) - sliceY(k, k.slide[0] - k.slide[1], s)) / 2, below = c - r - lo, above = hi - c - r;
  const min0 = Math.max(lo + r + below / 2, hi - r - above * 2), max0 = Math.min(lo + r + below * 2, hi - r - above / 2);
  return [c, clamp(to, min0, max0), r];
}
export function slid(k: Margins, s: number, y: number, m?: Slide) {
  if (!m) return y;
  const [lo, hi] = inner(k, s), [c0, c1, r] = m;
  if (y <= lo || y >= hi) return y;
  if (y < c0 - r) return lo + ((y - lo) * (c1 - r - lo)) / (c0 - r - lo);
  if (y > c0 + r) return hi - ((hi - y) * (hi - c1 - r)) / (hi - c0 - r);
  return y + c1 - c0;
}

const flag = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
export const shift = (p: ArrayLike<number>, o: V3): V3 => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];

export function parseLights(v: unknown, pivot: V3): Light[] {
  return (Array.isArray(v) ? v : []).filter((l) => l && vec(l.at, 3)).slice(0, 8)
    .map((l) => ({ at: shift(l.at, pivot), color: parseColor(l.color) ?? '#ffd9a0', intensity: clamp(num(l.intensity) ?? 1.5, 0, 20), range: clamp(num(l.range) ?? 8, 1, 30) }));
}

export function slice(p: number, lo: number, len: number, k: number, a: number, b: number) {
  const s = len * k, q = p - lo, m = a + b > 0 ? Math.min(1, (s * 0.9) / (a + b)) : 1;
  const mid = (s - (a + b) * m) / Math.max(len - a - b, 1e-4);
  return lo * k + (q < a ? q * m : q > len - b ? s - (len - q) * m : a * m + (q - a) * mid);
}
export interface Margins { w: number; h: number; border?: V3; stretch?: [number, number] }
export const sliceX = (k: Margins | undefined, x: number, s: number) => (k?.border ? slice(x, -k.w / 2, k.w, s, k.border[0], k.border[0]) : x * s);
export const sliceY = (k: Margins | undefined, y: number, s: number) => (k?.border ? slice(y, 0, k.h, s, k.border[1], k.border[2]) : y * s);

export interface Fit { at: number[]; sx: number; sy: number; err: number; slide?: Slide }
export function fitKit(k: Kit, w: number, h: number, force = false): Fit | undefined {
  if (!(w > 0.05 && h > 0.03)) return;
  const n = PARTS[k.type].repeat ? Math.max(1, Math.round(w / k.w)) : 1, each = w / n, sx = each / k.w;
  const keeps = k.type === 'cornice' || k.type === 'sill', sy = keeps ? 1 : h / k.h, [lo, hi] = k.stretch;
  if (!force && (sx < lo || sx > hi || sy < lo || sy > hi)) return;
  return { at: Array.from({ length: n }, (_, i) => (i + 0.5) * each), sx, sy, err: Math.abs(Math.log(sx)) + Math.abs(Math.log(sy)) };
}

export function caps(cls: 'part' | 'fixture' | 'single' | 'whole', low = false) {
  const c = { part: [12000, 600, 2000], fixture: [20000, 1500, 4000], single: [80000, 8000, 20000], whole: [150000, 16000, 40000] }[cls];
  return { near: low ? Math.round(c[0] / 3) : c[0], far: c[1], mid: c[2] };
}

export type Class = 'part' | 'fixture' | 'single' | 'whole';
const REACH: Record<Class, number[]> = { part: [22, 65], fixture: [22, 60], single: [35, 100], whole: [40, 120] };
type Lod = NonNullable<AssetEntry['lods']>[number];
export function levelsOf(e: AssetEntry, cls: Class, low = false, reach = 1): { base: Lod; finer: { lod: Lod; upTo: number }[] } {
  const lods = (Array.isArray(e.lods) ? e.lods : []).filter((q) => q?.path).sort((a, b) => a.level - b.level);
  if (!lods.length) lods.push({ level: 0, path: e.path });
  const cap = caps(cls, low), ok = lods.slice(0, -1).filter((q) => (q.triangles ?? 0) <= cap.near), use = [...new Set([ok[0], ok[ok.length - 1]])].filter(Boolean);
  return {
    base: lods[lods.length - 1],
    finer: use.map((lod, i) => { const guide = REACH[cls][i] * (use.length === 1 ? 1.3 : 1); return { lod, upTo: clamp(lod.max_distance_m! > 0 ? lod.max_distance_m! : guide, guide * 0.6, guide * 1.5) * reach }; }),
  };
}
export function classOf(f: { oneOff: boolean; kit?: Kit }): Class { return f.kit ? (f.kit.type === 'storefront' ? 'whole' : 'part') : f.oneOff ? 'single' : 'fixture'; }
