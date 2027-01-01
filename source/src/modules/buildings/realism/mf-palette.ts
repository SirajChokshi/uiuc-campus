
import type { Building } from '../../../core/data.ts';
import { SURF as S, type Surf } from '../mesh.ts';
import type { Lay } from './mf-palette-lay.ts';

export interface Pin {
  name: string;
  asset: string;
  like: number;
  shade?: number;
  color: number;
  floor: number;
  hue: number;
  lay?: Lay;
  fixed?: boolean;
  mottle?: number;
  fleck?: number;
}

const pin = (name: string, asset: string, like: number, color: number, floor: number, hue: number, more: Partial<Pin> = {}): Pin => ({ name, asset: `mat_${asset}`, like, color, floor, hue, ...more });
const brick = (name: string, asset: string, like: number, color: number, more: Partial<Pin> = {}) => pin(`brick_${name}`, `brick_scan_${asset}`, like, color, 0.75, 0.8, more);

export const PALETTE: readonly Pin[] = [
  brick('wirecut', 'wirecut', S.brick, 0x8a5442),
  brick('flecked', 'wirecut', S.brick, 0xa86c58, { lay: 'fleck', hue: 1 }),
  brick('smooth', 'pressed', S.brick, 0x845847),
  brick('blend', 'orange', S.brick, 0x9a6650, { lay: 'blend', hue: 1 }),
  brick('variegated', 'wirecut', S.brick, 0xb07a5e, { lay: 'variegated', hue: 1 }),
  brick('flemish_bond', 'flemish', S.brick, 0x835b4c),
  brick('flemish_flecked', 'pressed', S.brick, 0x9a6250, { lay: 'flemish', hue: 1 }),
  brick('flemish_pale', 'wirecut', S.brick, 0x9a6458, { lay: 'pale_flemish', hue: 1 }),
  brick('soldier_stack', 'pressed', S.brick, 0x86584a, { lay: 'soldier', hue: 0.8, fixed: true }),
  brick('pavers_basketweave', 'pressed', S.brick3, 0xa89888, { lay: 'weave', hue: 1, fixed: true }),
  brick('common_bond', 'orange', S.brick, 0x8e5440, { lay: 'common_bond' }),
  brick('blend_calm', 'orange', S.brick3, 0x9a6650, { lay: 'calm_blend', hue: 1 }),
  brick('even_matte', 'pressed', S.brick3, 0xb89c7c, { lay: 'even', hue: 0, floor: 0.85 }),
  brick('smooth_dark', 'pressed', S.brick3, 0x34323a, { lay: 'dark', hue: 1 }),
  brick('flecked_crisp', 'wirecut', S.brick3, 0xa87068, { lay: 'crisp_fleck', hue: 1 }),
  brick('cream_runs', 'wirecut', S.brick3, 0xe0b898, { lay: 'runs', hue: 1 }),
  brick('buff_soft', 'pressed', S.brick3, 0xd0ac88, { lay: 'buff', hue: 1 }),
  brick('flecked_sparse', 'wirecut', S.brick3, 0xc08068, { lay: 'sparse', hue: 1 }),
  brick('dark_headers', 'pressed', S.brick3, 0xc06e48, { lay: 'accents', hue: 1 }),
  brick('brown_bright_mortar', 'wirecut', S.brick3, 0x9c8478, { lay: 'brown', hue: 1, floor: 0.6, fixed: true }),
  brick('header_bond', 'pressed', S.brick3, 0x4a4846, { lay: 'headers', hue: 1, floor: 0.6, fixed: true }),
  pin('painted_brick_smooth', 'brick_scan_pressed', S.brick3, 0xd8d2c4, 0.6, 1, { lay: 'coat' }),
  brick('crisp_neutral', 'pressed', S.brick3, 0x4e4c4b, { lay: 'crisp', hue: 0 }),
  brick('roman', 'orange', S.brick3, 0xa88a6c, { lay: 'roman', hue: 0.5 }),
  brick('gloss', 'orange', S.brick3, 0xb8a888, { lay: 'gloss', floor: 0.2, hue: 0.3 }),
  brick('utility', 'smooth_tan', S.brick3, 0xac9376),
  brick('buff_mottled', 'cream', S.brick3, 0xa48c6e, { mottle: 6 }),
  brick('split_face', 'handmade', S.brick3, 0xc4a47e, { lay: 'split_brick', hue: 1 }),
  pin('cast_stone_smooth', 'cast_stone', S.stone, 0xc2b8a4, 0.78, 0.5, { shade: S.dressed }),
  pin('limestone_coursed', 'limestone_scan_coursed', S.stone, 0xc1b6a0, 0.75, 0.5),
  pin('limestone_panel', 'limestone_scan_panels', S.stone, 0xc2b59c, 0.75, 0.5),
  pin('limestone_random_ashlar', 'limestone_trim', S.stone, 0xc8c0b0, 0.75, 0.6, { lay: 'ashlar' }),
  pin('limestone_even_ashlar', 'limestone_trim', S.stone, 0xdcd5c6, 0.6, 1, { lay: 'even_ashlar' }),
  pin('stone_marble_veined', 'cast_stone', S.stone, 0xeeeae2, 0.4, 0.5, { lay: 'marble', fixed: true }),
  pin('stone_ledge', 'stone_scan_ledge', S.stone_rough, 0xb0a48d, 0.75, 0.5),
  pin('stone_rubble_mosaic', 'waterside_stone', S.stone_rough, 0xd6c29a, 0.8, 0.5, { lay: 'rubble' }),
  pin('stone_flagstone', 'waterside_stone', S.stone_rough, 0xd4ccc0, 0.6, 1, { lay: 'flagstone' }),
  pin('split_rib_block', 'block_split_face', S.block_split, 0x8f887e, 0.8, 0.3, { lay: 'ribs', fixed: true }),
  pin('concrete_block_painted', 'wall_painted_block', S.block, 0xb9b4a8, 0.65, 0.3),
  pin('concrete_block_ground_face', 'concrete_plain', S.block, 0x808284, 0.65, 0, { lay: 'ground_face' }),
  pin('concrete_precast_smooth', 'concrete_plain', S.concrete_precast, 0xd2d0ca, 0.75, 0, { lay: 'precast', fixed: true }),
  pin('concrete_aggregate', 'concrete_scan_aggregate', S.concrete, 0xa19889, 0.8, 0.5),
  pin('stucco_eifs', 'stucco_scan_trowel', S.stucco, 0xcbbfa8, 0.8, 0.3, { lay: 'eifs', fixed: true }),
  pin('stucco_troweled', 'stucco_scan_trowel', S.stucco, 0xd8c0a0, 0.85, 0.5, { lay: 'trowel' }),
  pin('siding_fiber_cement_lap', 'siding_fiber_cement', S.siding, 0xb8b2a4, 0.6, 0.5),
  pin('siding_board_batten', 'siding_batten_wall', S.siding, 0xc4bfb2, 0.6, 0.5),
  pin('siding_grooved', 'wood_oak', S.siding, 0xcfc5b3, 0.65, 0, { lay: 'grooved', fixed: true }),
  pin('siding_fine_vinyl', 'wood_oak', S.siding, 0xc4c0b4, 0.75, 0, { lay: 'lap', fixed: true }),
  pin('wood_look_plank', 'wood_oak', S.wood, 0x9a7050, 0.6, 0.6, { lay: 'plank', fixed: true }),
  pin('fiber_cement_panel', 'concrete_plain', S.panel_composite, 0xa9a69e, 0.7, 0.2, { lay: 'panel', fixed: true }),
  pin('fiber_cement_scale', 'concrete_plain', S.panel_composite, 0xe4e3df, 0.6, 0, { lay: 'scales', fixed: true }),
  pin('metal_panel_rainscreen', 'metal_rainscreen', S.panel_composite, 0x8d9094, 0.55, 0.5),
  pin('metal_panel_ribbed_steel', 'metal_rib_panel', S.panel, 0xb0b3b4, 0.55, 0.5),
  pin('metal_panel_plank', 'metal_plank_cladding', S.panel_composite, 0x8d9094, 0.55, 0.5),
  pin('metal_seam_wall', 'roof_standing_seam', S.panel_ribbed, 0x6f7478, 0.5, 0.3, { fixed: true }),
  pin('metal_corrugated_horizontal', 'steel_brushed', S.metal_corrugated, 0x8c8f92, 0.45, 0, { lay: 'corrugated', fixed: true }),
];
const BY_NAME = new Map(PALETTE.map((p) => [p.name, p]));

export function pinOf(key: unknown): Pin | undefined {
  if (typeof key !== 'string' || !key) return undefined;
  return BY_NAME.get(key) ?? (/[A-Z\s-]/.test(key) ? BY_NAME.get(key.toLowerCase().replace(/[\s-]/g, '_')) : undefined);
}

const KIN: number[][] = [
  [S.brick_orange, S.brick_deep_red, S.brick_charcoal, S.brick3, S.brick2, S.brick],
  [S.stone_rough, S.sandstone, S.stone],
  [S.block_split, S.block],
  [S.concrete_precast, S.concrete_board, S.concrete],
  [S.wood_slat, S.siding, S.wood],
  [S.panel_composite, S.panel],
  [S.panel_ribbed, S.metal_corrugated],
];
const INVENTED = new Set<number>([S.brick, S.brick2, S.stone, S.concrete, S.panel, S.stucco, S.siding, S.wood]);

const SKIP = new Set(['polygon', 'provenance', 'signs', 'at', 'points', 'roof']);
export function named(v: unknown, f: (material: string, color: string | undefined) => void) {
  if (Array.isArray(v)) { for (const x of v) named(x, f); return; }
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  if (typeof o.material === 'string' && o.material) f(o.material, typeof o.color === 'string' ? o.color : undefined);
  if (typeof o.trimMaterial === 'string' && o.trimMaterial) f(o.trimMaterial, typeof o.trimColor === 'string' ? o.trimColor : undefined);
  for (const k in o) { const x = o[k]; if (x && typeof x === 'object' && !SKIP.has(k)) named(x, f); }
}

interface Use { pin?: Pin; colors: Set<number> }
interface Carrier { uses: Use[]; whole: boolean; seen: Map<number, number> }
interface Worn { carrier: Map<Pin, number>; on: Map<number, Carrier> }

let worn = new Map<string, Worn>();
let layerOf = new Map<Pin, number>();

function apart(c: number, ref: number) {
  if (c === ref) return 0;
  const r = c >> 16, g = (c >> 8) & 255, b = c & 255, R = ref >> 16, G = (ref >> 8) & 255, B = ref & 255;
  const k = Math.min(1.3, Math.max(0.5, (r * R + g * G + b * B) / Math.max(1, R * R + G * G + B * B)));
  return Math.hypot(r - R * k, g - G * k, b - B * k) + 40 * Math.abs(Math.log(k)) + 0.5;
}

export function dress(buildings: readonly Building[], live: ReadonlySet<Pin>, stock: (m: string, c: string | undefined) => Surf) {
  worn = new Map(); layerOf = new Map();
  if (!live.size) return;
  for (const b of buildings) {
    const pins: Pin[] = [], others: Surf[] = [];
    let any = false;
    named(b, (m) => { const p = any ? undefined : pinOf(m); any ||= !!p && live.has(p); });
    if (!any) continue;
    named(b, (m, c) => { const p = pinOf(m); if (p && live.has(p)) { if (!pins.includes(p)) pins.push(p); } else others.push(stock(m, c)); });
    const taken = new Set(others.map((o) => o.s));
    if (taken.has(S.brick)) taken.add(S.brick3);
    const w: Worn = { carrier: new Map(), on: new Map() };
    const guessed = !b.facade?.material;
    for (const p of pins) {
      const kin = KIN.find((k) => k.includes(p.like)) ?? [p.like];
      const free = [p.like, ...kin].filter((s) => !taken.has(s));
      const own = p === pinOf(b.facade?.material);
      const s = free.find((q) => own || !INVENTED.has(q)) ?? free[0] ?? p.like;
      const whole = free.includes(s) && !(INVENTED.has(s) && (!own || guessed || s === S.concrete));
      taken.add(s);
      w.carrier.set(p, s);
      let c = w.on.get(s);
      if (!c) {
        c = { uses: [], whole, seen: new Map() };
        const rivals = others.filter((o) => o.s === s || (o.s === S.brick && s === S.brick3));
        if (rivals.length) c.uses.push({ colors: new Set(rivals.map((o) => o.c)) });
        w.on.set(s, c);
      }
      c.whole &&= whole;
      c.uses.push({ pin: p, colors: new Set() });
    }
    worn.set(b.id, w);
  }
}

export function carry(id: string, p: Pin, color: number | undefined): Surf {
  const w = id ? worn.get(id) : undefined, s = w?.carrier.get(p);
  let c = color ?? p.color;
  if (s === undefined) return { s: p.like, c };
  const k = w!.on.get(s)!;
  if (!k.whole) {
    const me = k.uses.find((u) => u.pin === p)!;
    for (let i = 0; i < 8 && k.uses.some((u) => u !== me && u.colors.has(c)); i++) c = (c & 0xffff00) | (((c & 255) + 1) & 255);
    if (!me.colors.has(c)) { me.colors.add(c); k.seen.clear(); }
  }
  return { s, c };
}

export const carries = (id: string, s: number) => !!id && !!worn.get(id)?.on.has(s);

export const seat = (layers: Map<Pin, number>) => { layerOf = layers; for (const w of worn.values()) for (const c of w.on.values()) c.seen.clear(); };
export const dressed = () => worn.size > 0;

export function pinned(id: string, s: number, c: number): number {
  const k = worn.get(id)?.on.get(s);
  if (!k) return -1;
  let to = k.seen.get(c);
  if (to !== undefined) return to;
  let best: Use | undefined, low = k.uses.some((u) => !u.pin) || k.uses.length > 1 ? Infinity : 24;
  if (k.whole) best = k.uses[0];
  else for (const u of k.uses) for (const ref of u.colors) { const d = apart(c, ref); if (d < low) { low = d; best = u; } }
  to = best?.pin ? layerOf.get(best.pin) ?? best.pin.like : -1;
  k.seen.set(c, to);
  return to;
}

export function pinAt(to: number): Pin | undefined {
  for (const [p, s] of layerOf) if (s === to) return p;
  return undefined;
}
