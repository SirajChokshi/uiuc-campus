

export type RGB = [number, number, number];
export interface SlateMaterial {
  family?: string | number; flags?: number; color?: number[]; rough?: number; metal?: number; cutoff?: number;
  emissive?: number[]; uv?: number[]; tex?: { color?: number; normal?: number; orm?: number; emissive?: number };
  param?: number; name?: string; kind?: string; surface?: string; finish?: string;
}
export interface SlateTexture { src?: string; off?: number; len: number; w: number; h: number; kind: string; name?: string; lib?: [string, number] }
export interface SlateLayer {
  name: string; materials: SlateMaterial[]; textures: SlateTexture[];
  bldg?: { styles?: string; styleRow?: number }; ground?: { extra?: string }; [k: string]: unknown;
}

const NAMES: Record<string, number> = { standard: 0, facade: 1, ground: 2, foliage: 3, glass: 4, decal: 5 };
export const familyOf = (m: SlateMaterial): number => (typeof m.family === 'number' ? m.family : NAMES[m.family ?? 'standard'] ?? 0);

export const KIND = {
  plain: 0,
  packed: 1,
  road: 2,
  walk: 3,
  curb: 4,
  paint: 5,
  facade: 6,
  pane: 7,
  clear: 8,
  inside: 9,
  crown: 10,
  plant: 11,
  turf: 12,
  water: 13,
  contact: 14,
  wall: 15,
} as const;

export const BIT = { twoSided: 1, cloth: 2, pull: 4, emisMap: 8, baked: 16, impostor: 32, blade: 64, own: 128, clump: 256, plainTrim: 512 };

export const WET = { none: 0, paving: 1, soft: 2 };

export const TABLE = { none: 0, style: 1, glass: 2, front: 3, room: 4, street: 5 };

export const ROAD = {
  asphalt: [0.112, 0.11, 0.106] as RGB, concrete: [0.19, 0.172, 0.149] as RGB, seal: [0.045, 0.043, 0.041] as RGB,
  walk: [0.305, 0.3, 0.29] as RGB, curb: [0.345, 0.33, 0.305] as RGB, gutter: [0.235, 0.222, 0.204] as RGB, grit: [0.1, 0.09, 0.076] as RGB,
  tact: [0.27, 0.12, 0.105] as RGB, white: [0.57, 0.565, 0.55] as RGB, yellow: [0.52, 0.345, 0.105] as RGB, green: [0.13, 0.22, 0.14] as RGB,
};
const SLABS = [[1.524, 1.524], [2.4, 2.4], [4.4, 3.7]];

const CLASS_ROUGH = [0.6, 0.8, 0.9, 0.8, 0.78, 0.2, 0.82, 0.88, 0.62, 0.38, 0.38, 0.38, 0.4, 0.35, 0.6, 0.68, 0.45, 0.8, 0.88, 0.25, 0.78, 0.75, 0.82, 0.65, 0.85, 0.92, 0.55, 0.42, 0.88, 0.4];
const classMetal = (c: number) => (c === 0 ? -1 : c >= 10 && c <= 13 ? 1 : c === 14 ? 0.6 : 0);
const FURN_ROUGH: Record<number, number> = { 112: 0.45, 113: 0.45, 114: 0.82, 115: 0.7, 116: 0.45, 117: 0.4, 118: 0.12, 119: 0.88 };
const SHOP_ROUGH = [0.78, 0.82, 0.88, 0.6, 0.42, 0.68, 0.88, 0.8];
const WALL_KIND: Record<string, number> = { brick: 0, stone: 1, block: 1, concrete: 2, stucco: 3, siding: 4, panel: 5, trim: 6, wood: 7 };

export interface Tables {
  wall?: { f: Float32Array; u: Uint32Array; row: number } | null;
  hero?: Float32Array | null;
}

export interface Look {
  family: number; kind: number; bits: number; wet: number; table: number;
  color: RGB; alpha: number; rough: number; metal: number; cutoff: number; ao: number;
  emissive: RGB; uv: [number, number];
  tex: { color: number; emissive: number; orm: number };
  k: number[];
  mapped: boolean;
  casts: boolean;
  least: number;
  guess: RGB;
  fit?: (rough: number, metal: number) => [number, number];
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rgb = (c: ArrayLike<number> | undefined, d = 1): RGB => (c ? [c[0], c[1], c[2]] : [d, d, d]);
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const slot = (i: number | undefined | null) => (i === undefined || i === null || i < 0 ? -1 : i);
const ease = (r: number, lo: number, hi: number) => r + (clamp(r, lo, hi) - r) * 0.75;

export function lookOf(m: SlateMaterial, layer?: Pick<SlateLayer, 'name' | 'ground'> & { textures?: SlateTexture[] }, T: Tables = {}): Look {
  const f = familyOf(m), p = (m.param ?? 0) >>> 0, fl = m.flags ?? 0, t = m.tex ?? {};
  const L: Look = {
    family: f, kind: KIND.plain, bits: fl & 1 ? BIT.twoSided : 0, wet: WET.paving, table: TABLE.none,
    color: rgb(m.color), alpha: m.color?.[3] ?? 1, rough: m.rough ?? 0.8, metal: m.metal ?? 0, cutoff: m.cutoff ?? 0.5, ao: 1,
    emissive: rgb(m.emissive, 0), uv: [m.uv?.[0] ?? 1, m.uv?.[1] ?? 1],
    tex: { color: slot(t.color), emissive: slot(t.emissive), orm: slot(t.orm) },
    k: [0, 0, 0, 0, 0, 0], mapped: slot(t.orm) >= 0, casts: !(fl & 2), least: 0, guess: [1, 1, 1],
  };
  const bare = () => { L.tex = { color: -1, emissive: -1, orm: -1 }; L.mapped = false; L.emissive = [0, 0, 0]; L.uv = [1, 1]; L.metal = 0; L.alpha = 1; };
  const matte = (rough: number) => { L.tex.orm = -1; L.mapped = false; L.metal = 0; L.rough = rough; };
  const dark = () => { L.emissive = [0, 0, 0]; L.tex.emissive = -1; };
  const ground = !!layer?.ground;

  if (f === 0 || f === 5 || f === 144 || f === 150) {
    if (f === 5) L.casts = false;
    if (ground && (f === 5 || f === 0)) L.bits |= BIT.pull;
    if (f === 144 || f === 150) {
      const c = p & 255, cm = classMetal(c);
      L.fit = (r, mt) => [ease(r, (CLASS_ROUGH[c] ?? 0.6) - 0.2, Math.min(1, (CLASS_ROUGH[c] ?? 0.6) + 0.2)), cm < 0 ? mt : cm];
      if (f === 150) { L.kind = KIND.wall; L.bits |= BIT.plainTrim; }
    }
    if (f === 0 && m.kind && m.kind in WALL_KIND) { L.kind = KIND.wall; L.k[0] = WALL_KIND[m.kind]; matte(L.k[0] === 4 || L.k[0] === 5 ? 0.55 : 0.8); }
    else if (f === 0 && m.finish) { L.kind = KIND.wall; L.bits |= BIT.plainTrim; }
    if (/bark|wood|mulch/i.test(m.name ?? '') && layer?.name === 'u-trees') L.wet = WET.soft;
  } else if (f === 1) {
    const wall = (m.cutoff ?? 0) >= 100 ? (m.cutoff! - 100) : -1;
    L.cutoff = 0.5;
    let wk = m.kind && m.kind in WALL_KIND ? WALL_KIND[m.kind] : -1;
    if (wall >= 0) { const w = wallRow(T, wall); wk = w.kind; matte(w.rough); }
    if (p) {
      const cx = Math.max(0.5, (p & 255) * 0.1), cy = Math.max(0.5, ((p >>> 8) & 255) * 0.1), tr = p >>> 27;
      const bits = (tr & 3) | ((tr & 28) << 1);
      L.kind = KIND.facade; L.table = TABLE.style;
      L.k = [cx, cy, Math.max(0.2, (((p >>> 16) & 15) / 15) * cx), Math.max(0.2, (((p >>> 20) & 15) / 15) * cy), ((p >>> 24) & 7) + 8 * bits, wk + 1];
    } else if (wk >= 0) { L.kind = KIND.wall; L.k[0] = wk; }
  } else if (f >= 145 && f <= 149) {
    const w = wallRow(T, p, f);
    L.kind = KIND.wall; L.k[0] = w.kind; matte(w.rough); dark();
  } else if (f === 2) {
    const c = p & 255;
    if (ground) L.bits |= BIT.pull;
    if (c === 1) { L.kind = KIND.turf; L.wet = WET.soft; matte(0.9); }
    else if (c === 7) { bare(); L.kind = KIND.water; L.wet = WET.none; L.rough = 0.08; L.k[0] = Math.max(0, ((p >>> 8) & 255) - 1); }
    else if (c === 5 || (c === 0 && p & 0x10000) || /crop|turf|woods|grass/.test(m.name ?? '')) L.wet = WET.soft;
  } else if (f === 3) {
    const own = ((p >>> 20) & 15) === 10, mode = own ? (p >>> 8) & 15 : 0, rad = (p >>> 24) * 0.1;
    let kind = p & 255;
    const r0 = m.rough ?? 0.8;
    if (!kind) kind = r0 > 0.995 ? 3 : Math.abs(r0 - 0.9) < 0.005 ? 4 : Math.abs(r0 - 0.62) < 0.005 ? 1 : 2;
    const trans = own ? (((p >>> 12) & 15) / 10) * clamp(L.metal, 0, 1) : 1;
    matte(0.8); L.wet = WET.soft; L.bits |= BIT.twoSided;
    if (own) L.bits |= BIT.own;
    if (own && mode >= 1 && mode <= 4) {
      L.kind = KIND.crown; L.least = mode === 4 ? 1024 : 512;
      if (p & 16) L.bits |= BIT.baked;
      if (mode === 4) { L.bits |= BIT.impostor; L.casts = false; }
      L.k = [Math.max(rad, 1), trans, mode, ((p >>> 16) & 15) / 15, 0, 0];
    } else if ((own && mode === 6 && rad === 0) || (!own && kind === 3)) {
      L.kind = KIND.turf; L.bits |= BIT.blade; L.casts = false;
      L.k = [0, 0, 0, 0, 0, 0];
      if (!own && m.name === 'detail.blade') L.k = [L.color[0] / 2.6, L.color[1] / 2.6, L.color[2] / 2.6, 1, 0, 0];
    } else if (!own && (kind === 1 || kind === 4)) {
      L.kind = KIND.crown; L.k = [4, 1, kind === 4 ? 4 : 2, 0.5, 0, 0];
    } else {
      L.kind = KIND.plant;
      if (mode === 6) L.bits |= BIT.clump;
      L.k = own ? [clamp(rad, 0.15, 1.2), trans, 0, 1, 0, 0] : (p & 255) === 2 ? [0.35, 1, 0.58, 2.4, 0, 0] : [0.35, 1, 0.2, 1.25, 0, 0];
    }
  } else if (f === 4) {
    L.wet = WET.none;
    if (L.alpha < 0.99) { const a = L.alpha; bare(); L.kind = KIND.clear; L.color = [0, 0, 0]; L.alpha = a; L.rough = 0.06; L.k = [0.08, 0, 0, 0, 0, 0]; }
    else if (L.metal > 0.5 && L.tex.color < 0) { const c = L.color; bare(); L.kind = KIND.pane; L.table = TABLE.style; L.color = c; L.rough = 0.08; L.k = [0, 0, 0, 0, 0, 0]; }
  } else if (f >= 16 && f <= 19) {
    bare(); L.rough = 0.85;
    if (f === 16) { L.kind = KIND.road; L.table = TABLE.street; L.color = p === 1 ? ROAD.concrete : ROAD.asphalt; L.k = [p === 1 ? 1 : 0, p === 2 ? 1 : 0, 0, 0, 0, 0]; }
    else if (f === 17) { const s = SLABS[p] ?? SLABS[0]; L.kind = KIND.walk; L.color = ROAD.walk; L.k = [s[0], s[1], 0, 0, 0, 0]; }
    else if (f === 18) { L.kind = KIND.curb; L.color = p === 1 ? ROAD.gutter : p === 2 ? ROAD.tact : p === 3 ? scale(ROAD.tact, 0.6) : ROAD.curb; L.k = [Math.min(p, 3), 0, 0, 0, 0, 0]; if (p >= 2) L.rough = 0.72; }
    else { L.kind = KIND.paint; L.rough = 0.75; L.k = [p, 0, 0, 0, 0, 0]; }
  } else if (f === 33 || f === 34) {
    bare(); L.kind = KIND.pane; L.wet = WET.none; L.table = f === 33 ? TABLE.glass : TABLE.front; L.color = [0.14, 0.14, 0.14]; L.rough = 0.08;
    L.k = [f === 33 ? 1 : 2, 0, 0, 0, 0, 0];
  } else if (f === 96 || f === 101) {
    const c = p & 7, mid = f === 101 ? 0.88 : SHOP_ROUGH[c];
    L.fit = (r, mt) => [mt > 0.5 ? clamp(r, 0.2, 0.7) : ease(r, mid - 0.22, Math.min(1, mid + 0.18)), mt];
    if (f === 101 || c === 6) { L.bits |= BIT.cloth; L.wet = WET.soft; }
  } else if (f === 97 || f === 98) {
    bare(); L.kind = KIND.pane; L.wet = WET.none; L.table = TABLE.room; L.color = f === 97 ? [0.16, 0.165, 0.17] : [0.16, 0.165, 0.17]; L.rough = 0.08;
    L.k = [f === 97 ? 3 : 4, p & 15, 0, 0, 0, 0];
  } else if (f === 99) {
    bare(); const s = (p & 255) / 255;
    L.kind = KIND.clear; L.wet = WET.none; L.color = [0, 0, 0]; L.alpha = 0.35 + 0.2 * s; L.rough = 0.06; L.k = [0.12, 1, 0, 0, 0, 0];
  } else if (f === 100) {
    L.kind = KIND.inside; L.wet = WET.none; matte(1);
    L.k = [(p & 255) / 64, ((p >>> 8) & 255) / 255, 0, 0, 0, 0];
  } else if ((f >= 112 && f <= 119) || (f >= 168 && f <= 173)) {
    if (p & 1) { L.kind = KIND.packed; L.color = scale(L.emissive, 0.25); L.tex.color = L.tex.emissive; dark(); }
    if (f < 168) {
      const mid = FURN_ROUGH[f], grate = (p & 256) !== 0;
      L.k = [((p >>> 2) & 7) / 7 * (f === 117 ? 0.35 : f === 118 ? 0 : 1) * (p & 128 ? 0.6 : 1), 0, 0, 0, 0, 0];
      if (f === 119) { L.bits |= BIT.cloth; L.wet = WET.soft; }
      L.fit = (r, mt) => [f === 118 ? 0.12 : grate ? Math.max(r, 0.7) : mt > 0.5 ? clamp(r, 0.25, 0.8) : ease(f === 112 ? r * 0.85 : r, mid - 0.2, Math.min(1, mid + 0.25)), mt];
    } else {
      const c = (p >>> 4) & 31, keep = (p & 2) !== 0 || (p & 0x2000000) !== 0 || (c >= 10 && c <= 14), kept = (p & 4) !== 0;
      const fixed = ((p >>> 21) & 15) / 15;
      if (c === 18) { L.bits |= BIT.cloth; L.wet = WET.soft; }
      L.fit = (r, mt) => [Math.max(kept ? fixed + (Math.min(r, 1) - fixed) * 0.25 : r, p & 8 ? 0.55 : 0.1), keep ? mt : 0];
      if (!keep) L.metal = 0;
    }
  } else if (f === 120) {
    L.kind = KIND.contact; L.wet = WET.none; L.casts = false; matte(1); dark(); L.color = [0, 0, 0];
  } else if (f === 121) {
    const a = L.alpha; bare(); L.kind = KIND.clear; L.wet = WET.none; L.color = [0, 0, 0]; L.alpha = a; L.rough = 0.06; L.k = [0.06, 0, 0, 0, 0, 0];
  } else if (f >= 160 && f <= 165) {
    const H = T.hero, o = (p & 0xffff) * 24, has = !!H && o + 24 <= H.length;
    const c = has ? H![o] | 0 : 0, target = has ? H![o + 8] : 0.7, src = has ? H![o + 9] : 0.7, spread = has ? H![o + 10] : 1;
    if (f === 160 || f === 165) {
      dark(); matte(clamp(L.rough * 0.6, 0.1, 1));
      if (has && (H![o + 3] | 0) & 1) L.color = mortar(L.color, H![o + 18]);
    } else if (f === 162) { dark(); L.fit = (r, mt) => [clamp(r, 0.2, 1), mt]; }
    else {
      const cm = f === 164 ? 0 : classMetal(c);
      if (f !== 164) dark();
      if (f === 163) { L.bits |= BIT.cloth; L.wet = WET.soft; }
      L.fit = (r, mt) => [clamp(target + (r - src) * spread, f === 164 ? 0.2 : 0.08, f === 164 ? 0.8 : 1), cm < 0 ? mt : cm];
    }
  }

  if (!L.emissive.some((v) => v > 0)) L.tex.emissive = -1;
  else if (L.tex.emissive >= 0) L.bits |= BIT.emisMap;
  if (L.mapped) L.guess = guessOrm(L, p, `${m.name ?? ''} ${layer?.textures?.[L.tex.orm]?.name ?? ''}`);
  return L;
}

function wallRow(T: Tables, i: number, f = 145) {
  const W = T.wall, o = W ? i * W.row : 0;
  if (W && o + 16 <= W.f.length) return { kind: (W.u[o] >>> 8) & 255, rough: clamp(W.f[o + 5], 0.3, 1) };
  return { kind: [0, 1, 2, 4, 6][f - 145] ?? 0, rough: f === 148 ? 0.55 : 0.8 };
}

function mortar(c: RGB, k: number): RGB {
  const b = scale(c, 0.5), hi = Math.max(...b), lo = Math.min(...b), l = lum(b);
  const ss = (a: number, z: number, x: number) => { const t = clamp((x - a) / (z - a), 0, 1); return t * t * (3 - 2 * t); };
  const own = ss(0.3, 0.55, (hi - lo) / Math.max(hi, 1e-4)) * (1 - ss(0.25, 0.4, l)) * (k > 0.9 ? 0.65 : k);
  const lime = [0.4, 0.35, 0.29].map((v) => v * clamp(0.8 + l * 2, 0.8, 1.3));
  return c.map((v, i) => {
    const dark = b[i] * 0.55, pale = b[i] * 1.5 + (lime[i] - b[i] * 1.5) * 0.6, mc = dark + (pale - dark) * own;
    return v * (0.85 + 0.15 * mc / Math.max(b[i], 1e-4));
  }) as RGB;
}

export const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const BARE = /steel|bronze|brass|chrome|copper|alum|gild|metal|stainless|galvan|nickel|pewter|iron(?!wood)|hardware|hw_orm|curtain/i;
const PAINTED = /paint|coat|powder|enamel|rust/i;

function guessOrm(L: Look, p: number, name: string): RGB {
  const f = L.family, bare = BARE.test(name) && !PAINTED.test(name);
  if (f === 4) return [1, 0.3, 0.9];
  if (f === 113) return [0.8, 0.5, 0.8];
  if (f >= 112 && f <= 119) return [0.82, FURN_ROUGH[f] + 0.05, bare ? 0.7 : 0];
  if (f >= 168 && f <= 173) return [0.85, 0.6, f === 169 || ((p >>> 4) & 31) >= 10 && ((p >>> 4) & 31) <= 14 ? 0.9 : 0];
  if (f === 96) return [0.97, SHOP_ROUGH[p & 7], (p & 7) === 4 && bare ? 0.8 : 0];
  if (f === 101 || f === 163) return [0.95, 0.9, 0];
  if (f === 2) return [0.95, 0.85, 0];
  if (/glass|glaz/i.test(name) && L.metal > 0.3) return [1, 0.15, 0.8];
  return [0.95, bare ? 0.45 : 0.68, bare ? 0.8 : 0];
}

export function settle(L: Look, sampled = false): { rough: number; metal: number; ao: number } {
  const fit = L.fit ?? ((r: number, m: number): [number, number] => [r, m]);
  if (!L.mapped) { const [r, m] = fit(clamp(L.rough, 0.05, 1), clamp(L.metal, 0, 1)); return { rough: r, metal: m, ao: L.ao }; }
  const g = L.guess, [fr, fm] = fit(clamp(L.rough * g[1], 0.05, 1), clamp(L.metal * g[2], 0, 1));
  if (sampled) {
    const [, keep] = fit(0.6, 1), [r6] = fit(0.6, 0);
    return { rough: L.rough * (r6 / 0.6), metal: L.metal * keep, ao: L.ao };
  }
  return { rough: fr, metal: fm, ao: L.ao * (0.5 + 0.5 * g[0]) };
}

export function describe(m: SlateMaterial): string {
  const f = familyOf(m), p = (m.param ?? 0) >>> 0;
  const G = ['plain', 'grass', 'asphalt', 'concrete', 'paving', 'loose', 'paint', 'water', 'curb'];
  if (f === 0) return ((p >>> 20) & 15) === 11 ? 'tree wood' : m.kind && m.kind in WALL_KIND ? 'generated wall' : 'standard';
  if (f === 1) return p ? 'painted facade' : 'facade without windows';
  if (f === 2) return `ground: ${G[p & 255] ?? p & 255}`;
  if (f === 3) {
    if (((p >>> 20) & 15) === 10) return `foliage: ${['?', 'leaves', 'sprays', 'clumps', 'impostor', 'shrub', (p >>> 24) ? 'ornamental grass' : 'mown lawn'][(p >>> 8) & 15] ?? '?'}${p & 16 ? ' (baked light)' : ''}`;
    return `foliage: unmarked ${['', 'crown', 'plant', 'blades', 'impostor'][p & 255] || 'plant'}`;
  }
  if (f === 4) return (m.color?.[3] ?? 1) < 0.99 ? 'glass: clear' : 'glass: pane';
  if (f === 16) return `road: ${['asphalt', 'concrete', 'lot'][p] ?? p}`;
  if (f === 17) return `walk: ${['walk', 'slab', 'apron'][p] ?? p}`;
  if (f === 18) return `curb: ${['curb', 'gutter', 'tactile', 'tactile edge'][p] ?? p}`;
  if (f === 19) return `marking: ${['along', 'across', 'area'][p] ?? p}`;
  if (f === 96) return `shop surface: ${['stone', 'concrete', 'stucco', 'paint', 'metal', 'wood', 'cloth', 'brick'][p & 7]}`;
  const N: Record<number, string> = {
    5: 'decal', 33: 'facade glass', 34: 'infill glass', 97: 'shop glass', 98: 'upper glass', 99: 'clear shop glass', 100: 'modelled interior', 101: 'awning',
    112: 'furniture: painted metal', 113: 'furniture: bare metal', 114: 'furniture: stone', 115: 'furniture: wood', 116: 'furniture: plastic', 117: 'furniture: sign',
    118: 'furniture: lens', 119: 'furniture: cloth', 120: 'contact shadow', 121: 'furniture glass',
    144: 'r-mat tagged', 145: 'r-mat brick', 146: 'r-mat stone', 147: 'r-mat concrete', 148: 'r-mat cladding', 149: 'r-mat trim', 150: 'r-mat plain finish',
    160: 'r-mat scan', 161: 'r-mat kept', 162: 'r-mat atlas', 163: 'r-mat cloth', 164: 'r-mat sign', 165: 'r-mat deep scan',
    168: 'r-mat furn paint', 169: 'r-mat furn metal', 170: 'r-mat furn stone', 171: 'r-mat furn wood', 172: 'r-mat furn plastic', 173: 'r-mat furn mixed',
  };
  const n = N[f] ?? `unknown ${f}`;
  return ((f >= 112 && f <= 119) || (f >= 168 && f <= 173)) && p & 1 ? `${n} (packed)` : n;
}
