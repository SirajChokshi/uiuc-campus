
import { CARPETS, type PlantRun } from './building-runs.ts';
import type { LaidCover } from './building-grounds.ts';
import type { Level, Soil } from './building-beds.ts';
import type { LaidPlant, PlantSite } from './building-plants.ts';
import type { XZ } from './data.ts';
import { boundsOf, ringArea } from './geo.ts';

export type { PlantRun };

interface Finish {
    base: string;
    look: number;
}
export const FINISHES: Record<string, Finish> = {
  pale_gravel: { base: 'gravel', look: 0 },
  river_rock: { base: 'gravel', look: 1 },
  dark_gravel: { base: 'gravel', look: 2 },
  herringbone: { base: 'concrete', look: 3 },
  basketweave: { base: 'concrete', look: 4 },
  grey_pavers: { base: 'concrete', look: 5 },
  flagstone: { base: 'concrete', look: 6 },
  slabs: { base: 'concrete', look: 7 },
  banded: { base: 'concrete', look: 8 },
  broom: { base: 'concrete', look: 9 },
  crushed_stone: { base: 'gravel', look: 10 },
  grey_herringbone: { base: 'concrete', look: 11 },
};
export const STONES = Object.keys(FINISHES).filter((k) => FINISHES[k].base === 'gravel');
export const finishBase = (name: unknown) => (typeof name === 'string' && Object.hasOwn(FINISHES, name) ? FINISHES[name].base : undefined);
export const finishOf = (name: unknown): Pick<LaidCover, 'finish'> => (finishBase(name) ? { finish: name as string } : {});

interface GardenKind { model: string; width: [number, number]; height: [number, number]; size: [number, number];   bloom?: string; tree?: boolean;   soft?: boolean;   low?: [number, string];   keep?: number;   trunk?: number }
export const GARDEN_KINDS: Record<string, GardenKind> = {
  rose: { model: 'leaf_rose', width: [0.5, 1.6], height: [0.5, 1.6], size: [0.9, 0.85], bloom: 'red' },
  arborvitae: { model: 'leaf_column', width: [0.6, 2], height: [1.4, 5.5], size: [1.1, 3] },
  juniper: { model: 'leaf_juniper', width: [0.9, 3], height: [0.35, 1], size: [1.8, 0.6] },
  clipped: { model: 'leaf_cube', width: [0.6, 2.8], height: [0.5, 2.4], size: [1.4, 1.1] },
  sapling: { model: 'leaf_sapling', width: [0.7, 1.8], height: [1.8, 4], size: [1.1, 2.8], tree: true },
  feather_reed: { model: 'leaf_feather', width: [0.45, 1.1], height: [0.9, 2], size: [0.7, 1.5], soft: true },
  daylily: { model: 'leaf_lily', width: [0.45, 1.1], height: [0.4, 0.9], size: [0.7, 0.6], bloom: 'yellow', soft: true },
  airy: { model: 'leaf_airy', width: [0.6, 3.8], height: [0.6, 4.5], size: [2.2, 2.8], low: [1.6, 'leaf_airy_low'], keep: 0.5 },
  legged: { model: 'leaf_legged', width: [0.9, 3.2], height: [1.1, 3.6], size: [1.6, 2], keep: 0.5 },
  azalea: { model: 'leaf_azalea', width: [0.6, 2.4], height: [0.5, 1.8], size: [1.3, 1.0], bloom: 'red' },
  spreading_yew: { model: 'leaf_spread', width: [1.2, 3.4], height: [0.4, 1.1], size: [2.2, 0.7] },
  domed_yew: { model: 'leaf_dome', width: [1.8, 4.2], height: [1.2, 3], size: [3, 2] },
  arching_grass: { model: 'leaf_arch', width: [0.7, 2], height: [0.5, 1.6], size: [1.3, 1], soft: true },
  miscanthus: { model: 'leaf_miscanthus', width: [0.9, 2.2], height: [1.2, 2.6], size: [1.5, 1.9], soft: true },
  dogwood: { model: 'leaf_dogwood', width: [2.4, 5.5], height: [2.2, 5], size: [4, 3.4], tree: true, trunk: 0.25 },
  court_tree: { model: 'leaf_court', width: [3, 7], height: [5.5, 11], size: [5, 8.5], tree: true, trunk: 0.18 },
  spruce: { model: 'leaf_spruce', width: [1.4, 4], height: [2.5, 7.5], size: [2.4, 4.5], tree: true },
};
export const isGarden = (kind: unknown): kind is string => typeof kind === 'string' && Object.hasOwn(GARDEN_KINDS, kind);
export const isGardenModel = (model: string) => model.startsWith('leaf_');
const WOODY = new Set(Object.values(GARDEN_KINDS).filter((k) => !k.tree && !k.soft).flatMap((k) => (k.low ? [k.model, k.low[1]] : [k.model])));
export const CARPETED = ['woodland'];
export const carpetUnder = (v: Record<string, unknown>) => (v.carpet === undefined && typeof v.mix === 'string' && CARPETED.includes(v.mix) ? v.mix : v.carpet);
export function bedCarpet(v: Record<string, unknown>, leaf: GardenKit['leaf'], no: PlantSite['no']): Soil['carpet'] {
  const c = carpetOf(carpetUnder(v), leaf, no);
  return c && v.carpet === undefined && typeof v.tone === 'string' ? { ...c, ...dye(leaf, v.tone) } : c;
}
export const isGardenShrub = (model: string) => WOODY.has(model);
export const isGardenTree = (model: string) => model === 'leaf_spruce' || model === 'leaf_sapling' || trunkFor(model) > 0;
const TRUNKS = new Map(Object.values(GARDEN_KINDS).flatMap((k) => (k.trunk ? [[k.model, k.trunk] as [string, number]] : [])));
export const trunkFor = (model: string) => TRUNKS.get(model) ?? 0;
export const CRIMSON: [number, number] = [0x70171c, 1.25];
export const MAX_CARPET = 200;

export interface GardenKit {
  S: PlantSite; mine: LaidPlant[];
  add: (p: Omit<LaidPlant, 'of'>) => LaidPlant;
  max: number; maxShrubs: number; maxTrees: number;
  leaf: Record<string, [number, number]>; bloom: Record<string, number>;
  isShrub: (m: string) => boolean; isTree: (m: string) => boolean;
  wall: (x: number, z: number) => number;
  ground: (x: number, z: number, r: number, keep: number) => string;
  hash: (s: string) => number; rng: (seed: number) => () => number;
    level: (v: Record<string, unknown>, at: XZ) => Level | undefined;
    raised: (x: number, z: number, r: number) => string;
  same: (a: Level | undefined, b: Level | undefined) => boolean;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const fmt = (x: number, z: number) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;
const num = (no: PlantSite['no'], v: unknown, name: string, [lo, hi]: [number, number]) => (v === undefined ? undefined : typeof v === 'number' && v >= lo && v <= hi ? v : no(`"${name}" is ${lo} to ${hi}`));
const dye = (leaf: GardenKit['leaf'], t: string | undefined) => (t && leaf[t] ? { color: leaf[t][0], dye: leaf[t][1] } : {});

export function layGarden(v: Record<string, unknown>, entry: string, K: GardenKit): string {
  const { S, mine } = K, { G, b, key, no } = S, kind = v.kind as string, k = GARDEN_KINDS[kind], [x, z] = v.at as XZ;
  for (const f of Object.keys(v)) if (!['kind', 'at', 'width', 'height', 'tone', 'raise', 'y'].includes(f)) no(`unknown field "${f}"`);
  const tones = k.bloom ? Object.keys(K.bloom) : ['green', ...Object.keys(K.leaf)];
  const t = v.tone === undefined ? undefined : typeof v.tone === 'string' && tones.includes(v.tone) ? v.tone : no(`"tone" here is one of ${tones.join(', ')}`);
  const l = K.level(v, [x, z]), lo = l ? 0.75 : 1;
  const small = k.low && (typeof v.height === 'number' ? v.height : typeof v.width === 'number' ? (v.width / k.size[0]) * k.size[1] : k.size[1]) < k.low[0];
  const [W, H] = small ? [1.2, 1.1] : k.size, model = small ? k.low![1] : k.model;
  let w = num(no, v.width, 'width', [r2(k.width[0] * lo), k.width[1]]), h = num(no, v.height, 'height', [r2(k.height[0] * lo), k.height[1]]);
  if (w === undefined && h === undefined) [w, h] = k.size;
  else if (w === undefined) w = clamp((h! / H) * W, ...k.width);
  else if (h === undefined) h = clamp((w / W) * H, ...k.height);
  const stretch = (h! / H) / (w / W);
  if (stretch < 0.62 || stretch > 1.6) no(`${w} m wide and ${h} m tall stretches ${kind} too far; near ${w} m wide it stands ${r2((w / W) * H)} m tall`);
  if (mine.length >= K.max) no(`plants around one building are limited to ${K.max}`);
  if (k.soft ? false : k.tree ? mine.filter((p) => K.isTree(p.model) || isGardenTree(p.model)).length >= K.maxTrees : mine.filter((p) => K.isShrub(p.model)).length >= K.maxShrubs)
    no(k.tree ? `small trees around one building are limited to ${K.maxTrees}` : `shrubs around one building are limited to ${K.maxShrubs}`);
  S.spot(x, z);
  const r = w / 2, slim = k.model === 'leaf_sapling' || !!k.trunk, foot = k.trunk ? 0.35 : 0.25;
  const near = k.trunk && K.wall(x, z) < Math.min(1, r * 0.4) && (!l || K.wall(x, z) > 0) ? `is too close to ${b.name || b.id} for a crown ${r2(w)} m wide` : '';
  const bad = (l ? K.raised(x, z, slim ? foot : r) : K.ground(x, z, slim ? r * 0.7 : r, slim ? foot : r * (k.keep ?? 0.7))) || near;
  if (bad) no(`${fmt(x, z)} ${bad}`);
  const twin = G.plants.find((p) => p.model !== 'bed' && K.same(p.level, l) && Math.hypot(p.x - x, p.z - z) < ((K.isTree(p.model) || p.model === 'leaf_sapling' || trunkFor(p.model) ? 0.6 : p.width) + (slim ? 0.6 : w!)) * 0.2 || (k.trunk && (K.isTree(p.model) || trunkFor(p.model)) && Math.hypot(p.x - x, p.z - z) < (p.width + w!) * 0.25));
  if (twin) no(`${fmt(x, z)} stands inside the ${twin.kind} at ${fmt(twin.x, twin.z)}`);
  const R = K.rng(K.hash(`${key}:${x}:${z}`)), seed = R();
  K.add({ entry, kind, model, x, z, width: w, height: h!, yaw: R() * 6.28, seed, ...(l ? { level: l } : {}), ...(k.bloom ? { color: K.bloom[t ?? k.bloom] } : dye(K.leaf, t)) });
  const e = k.trunk ? 1 : r + 0.5, ring = Array.from({ length: 8 }, (_, j): XZ => [x + Math.cos(j * 0.785) * e, z + Math.sin(j * 0.785) * e]);
  G.addClearing({ ring, b: boundsOf(ring) });
  return `plants ${t ? `${t} ` : ''}${kind} ${r2(w)} x ${r2(h!)} m at ${fmt(x, z)}${l ? (l.raise !== undefined ? ` ${l.raise} m up` : ` at y ${l.y}`) : ''}`;
}

export function carpetOf(v: unknown, leaf: GardenKit['leaf'], no: PlantSite['no']): Soil['carpet'] {
  if (v === undefined || v === false) return undefined;
  if (v === true) return {};
  if (typeof v === 'string' && CARPETS.includes(v)) return { kind: v };
  if (typeof v === 'string' && (v === 'green' || Object.hasOwn(leaf, v))) return dye(leaf, v);
  return no(`"carpet" is true or one of ${['green', ...CARPETS, ...Object.keys(leaf)].join(', ')}`);
}

const carpeted = new WeakMap<object, number>();
export function countCarpet(owner: object, ring: XZ[], no: PlantSite['no']) {
  const used = (carpeted.get(owner) ?? 0) + Math.abs(ringArea(ring));
  if (used > MAX_CARPET) no(`carpets around one building are limited to ${MAX_CARPET} m²`);
  carpeted.set(owner, used);
}

export const RUST: [number, number] = [0x663a1a, 1.25];
