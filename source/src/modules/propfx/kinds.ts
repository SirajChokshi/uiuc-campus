import type { Rgb } from './api.ts';
import type { Material, Profile } from './events.ts';

export type Family = 'bin' | 'bags' | 'cone' | 'box' | 'crate' | 'chair' | 'table' | 'bench' | 'board' | 'newsbox' | 'mailbox'
  | 'sign' | 'meter' | 'post' | 'hydrant' | 'fountain' | 'lamp' | 'grill' | 'rack' | 'planter' | 'fence' | 'barrier' | 'item';
export type Spill = 'none' | 'litter' | 'paper' | 'cardboard' | 'splinters' | 'planks' | 'plastic' | 'metal' | 'shards' | 'chips' | 'soil' | 'cloth' | 'leaves';
export type Voice = 'sheet' | 'pole' | 'iron' | 'can' | 'frame' | 'chain' | 'wood' | 'plastic' | 'rubber' | 'stone' | 'glass' | 'card' | 'soft' | 'leafy';

export interface Kind {
  family: Family; material: Material; voice: Voice;
  spill: Spill;
  amount: number;
  tint?: Rgb;
  water: 'none' | 'gush' | 'spurt';
  glass: boolean;
  live: boolean;
  rolls: boolean;
  mass: number;
  heft: number;
  fixed: boolean;
  papers: boolean;
}

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const ramp = (a: number, b: number, v: number) => clamp((v - a) / (b - a));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function rgb(hex: number): Rgb {
  const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return [lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255)];
}

const FAMILIES = new Set<string>('bin bags cone box crate chair table bench board newsbox mailbox sign meter post hydrant fountain lamp grill rack planter fence barrier item'.split(' '));
const GUESS: [RegExp, Family][] = [
  [/hydrant/, 'hydrant'], [/drinking|fountain|bubbler/, 'fountain'], [/lamp|lantern|light_post|bollard_light|street_light/, 'lamp'],
  [/news/, 'newsbox'], [/mail|letter|book_drop|drop_box|parcel|post_box/, 'mailbox'], [/meter|pay_station/, 'meter'],
  [/bags?\b|bags?_|sack/, 'bags'], [/(^|[_ -])bins?($|[_ -])|trash|waste|rubbish|litter|garbage|recycl/, 'bin'], [/cone/, 'cone'],
  [/crate|pallet/, 'crate'], [/bench/, 'bench'], [/chair|stool|seat/, 'chair'], [/table|picnic/, 'table'],
  [/notice|board|kiosk|easel|sandwich|building_sign|a_frame|library|display/, 'board'], [/sign/, 'sign'],
  [/grill|barbecue|bbq/, 'grill'], [/planter|flower|pot\b/, 'planter'], [/barrier|barricade|sawhorse|drum|barrel/, 'barrier'],
  [/fence|chain|railing|^wood$|picket/, 'fence'], [/rack|repair/, 'rack'], [/box|carton/, 'box'], [/post|pole|stake/, 'post'],
];

const MATS = new Set<string>('metal wood plastic rubber stone glass cardboard cloth foliage'.split(' '));
export function materialOf(s: unknown): Material | undefined {
  if (typeof s !== 'string') return undefined;
  const m = s.toLowerCase();
  if (MATS.has(m)) return m as Material;
  if (/card|carton/.test(m)) return 'cardboard';
  if (/wood|timber|plank/.test(m)) return 'wood';
  if (/concrete|cement|masonry|brick|ceramic|terracotta/.test(m)) return 'stone';
  if (/fabric|canvas|textile/.test(m)) return 'cloth';
  if (/steel|iron|alum|metal/.test(m)) return 'metal';
  if (/plant|leaf|hedge/.test(m)) return 'foliage';
  return undefined;
}
const USUAL: Partial<Record<Family, Material>> = { bin: 'plastic', bags: 'plastic', cone: 'plastic', box: 'cardboard', crate: 'wood', bench: 'wood', table: 'metal', barrier: 'plastic', planter: 'stone' };

const BY_MAT: Record<Material, Spill> = { metal: 'metal', wood: 'splinters', plastic: 'plastic', rubber: 'none', stone: 'chips', glass: 'shards', cardboard: 'cardboard', cloth: 'cloth', foliage: 'leaves' };
const SPILLS = new Set<string>(['none', 'litter', 'paper', 'soil', ...Object.values(BY_MAT), 'planks']);
const BIG_WOOD = new Set<Family>(['fence', 'bench', 'table', 'crate', 'chair', 'barrier', 'board']);

function spillFor(f: Family, m: Material, name: string): Spill {
  if (f === 'bin' || f === 'bags') return 'litter';
  if (f === 'newsbox' || /notice|library|mailbox|letter/.test(name) || f === 'mailbox') return m === 'wood' ? 'planks' : 'paper';
  if (f === 'planter') return 'soil';
  if (f === 'cone') return 'none';
  if (m === 'wood' && BIG_WOOD.has(f)) return 'planks';
  return BY_MAT[m];
}

export function voiceFor(f: Family, m: Material, mass: number): Voice {
  switch (m) {
    case 'wood': return 'wood';
    case 'plastic': return f === 'bags' ? 'soft' : 'plastic';
    case 'rubber': return 'rubber';
    case 'stone': return 'stone';
    case 'glass': return 'glass';
    case 'cardboard': return 'card';
    case 'cloth': return 'soft';
    case 'foliage': return 'leafy';
    case 'metal': break;
    default: { const never: never = m; void never; return 'plastic'; }
  }
  switch (f) {
    case 'sign': case 'board': return 'sheet';
    case 'meter': case 'post': case 'lamp': return 'pole';
    case 'hydrant': case 'fountain': return 'iron';
    case 'bin': case 'mailbox': case 'newsbox': case 'box': case 'barrier': case 'grill': case 'planter': return 'can';
    case 'fence': return 'chain';
    case 'chair': case 'table': case 'bench': case 'rack': case 'crate': case 'cone': case 'bags': return 'frame';
    case 'item': return mass > 100 ? 'iron' : mass < 12 ? 'frame' : 'can';
    default: { const never: never = f; void never; return 'frame'; }
  }
}

export function familyOf(told: unknown, name: string): Family {
  if (typeof told === 'string' && FAMILIES.has(told) && told !== 'item') return told as Family;
  if (typeof told === 'string' && told && told !== 'item') { const g = GUESS.find(([re]) => re.test(told)); if (g) return g[1]; }
  return GUESS.find(([re]) => re.test(name))?.[1] ?? 'item';
}

const colour = (c: unknown): Rgb | undefined => {
  const n = typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c) ? parseInt(c.replace('#', ''), 16) : c;
  return typeof n === 'number' && Number.isFinite(n) ? rgb(n) : undefined;
};

export interface Told { kind?: string; model?: string; material?: string; family?: string; mass?: number; post?: boolean; heft?: number; profile?: Profile }

export function classify(t: Told): Kind {
  const p = t.profile ?? {}, fx = p.fx ?? {};
  const pick = <K extends keyof Profile & string>(k: K): unknown => p[k] ?? fx[k];
  const name = [t.kind, t.model, p.id ?? fx.profile].filter((s) => typeof s === 'string' && s !== 'asset').join(' ').toLowerCase();
  const family = familyOf(t.family ?? p.family, name);
  const material = materialOf(pick('stuff')) ?? materialOf(t.material ?? p.material) ?? (/picnic|chair|library/.test(name) ? 'wood' : USUAL[family]) ?? 'metal';
  const stuff = !t.profile?.fx && p.fractureAt !== undefined && /^(boxes|cartons?)$/.test(t.kind ?? '') ? 'cardboard' : material;
  const plain = p.mass === undefined && t.mass === undefined;
  const heftIn = clamp(num(t.heft, 80), 1, 400);
  const mass = plain ? clamp(heftIn * 0.5, 2, 250) : clamp(num(t.mass ?? p.mass, 30), 0.5, 1000);
  const fixed = p.fixing ? p.fixing !== 'loose' : !!t.post || family === 'hydrant' || family === 'fountain' || family === 'lamp';
  const heft = clamp(num(pick('effective'), plain ? heftIn : mass * (fixed ? 1.8 : 1)), 1, 400);

  const told = p.debris?.style ?? fx.debris;
  let spill = typeof told === 'string' && SPILLS.has(told) ? (told as Spill) : spillFor(family, material, name);
  let amount = clamp(num(p.debris?.amount ?? fx.amount, spill === 'none' ? 0 : 0.6));
  if (spill === 'shards' && material !== 'glass') { spill = BY_MAT[material]; amount = Math.max(0.3, amount); }
  if (spill === 'none' && (fixed || (material === 'wood' && !p.debris) || material === 'foliage')) { spill = BY_MAT[material]; amount = 0.3; }
  const tint = colour(p.debris?.color ?? fx.color);
  const papers = /notice|library/.test(name) || (family === 'board' && fixed);

  const w = pick('water');
  const water = w === 'gush' || w === 'spurt' ? w : p.gush || (!t.profile && family === 'hydrant') ? (family === 'hydrant' ? 'gush' : family === 'fountain' || t.kind === 'drinking' ? 'spurt' : 'gush')
    : !t.profile && family === 'fountain' ? 'spurt' : 'none';
  const profiled = fx.profile !== undefined || p.id !== undefined;
  const glass = profiled ? !!pick('glass') || material === 'glass' || told === 'shards' : pick('glass') === true || family === 'lamp' || material === 'glass' || /display|library/.test(name);
  const live = profiled ? !!pick('sparks') : (pick('sparks') ?? pick('lightsOut') ?? family === 'lamp') === true;
  const rolls = p.anchor === 'wheeled' || family === 'bin' || family === 'cone' || /drum|barrel|keg|wheel|cart|ball|can\b/.test(name);
  if (stuff !== material) { spill = 'cardboard'; amount = 0.6; }
  const voice = stuff !== material ? 'card' : family === 'crate' && material === 'metal' && rolls ? 'can' : voiceFor(family, material, mass);
  return { family, material: stuff, voice, spill, amount, tint: material === 'wood' && tint && tint[2] > tint[0] * 0.8 ? undefined : tint, water, glass, live, rolls, mass, heft, fixed, papers };
}

export const strengthOf = (joules: number, speed: number) => 0.65 * ramp(Math.log(30), Math.log(16000), Math.log(Math.max(1, joules))) + 0.35 * ramp(1, 24, speed);

export const exchanged = (m1: number, m2: number, v: number) => 0.5 * ((m1 * m2) / (m1 + m2)) * v * v;

export const weightOf = (mass: number) => ramp(Math.log(4), Math.log(160), Math.log(Math.max(1, mass)));
