import type { Breakable } from './api.ts';
import type { Barrier, Item } from './props.ts';
import { adoptedGive } from './nport1/adopted.ts';
import type { AssetEntry } from '../../core/assets.ts';
import { lampGive } from './lamp-release.ts';
import { STUFF_TAGS, stuffOf, type Stuff } from './traits.ts';

export interface Give { mass: number; material: Breakable['material']; post: boolean;   speed?: number }

const g = (mass: number, material: Give['material'], post = false): Give => ({ mass, material, post });
const SIGN = g(60, 'metal', true);
const KINDS: Record<string, Give> = {
  stop_sign: SIGN, yield_sign: SIGN, street_sign: SIGN, speed_sign: SIGN, oneway_sign: SIGN, ped_sign: SIGN,
  bike_sign: SIGN, no_entry_sign: SIGN, no_parking_sign: SIGN, access_sign: SIGN,
  meter: g(50, 'metal', true),
  guide_sign: g(90, 'metal', true), building_sign: g(90, 'metal', true), notice_board: g(110, 'metal', true),
  bin: g(50, 'plastic'), mailbox: g(110, 'metal'), bench: g(120, 'metal'), picnic: g(120, 'wood'),
  cafe_table: g(50, 'metal'), lawn_chair: g(25, 'wood'), hydrant: g(170, 'metal'), drinking: g(130, 'metal'), bike_repair: g(110, 'metal'),
};
const ASSETS: [RegExp, Give][] = [
  [/little_free_library/, g(50, 'wood', true)], [/give_box/, g(70, 'wood')], [/pay_station/, g(110, 'metal', true)],
  [/book_drop/, g(120, 'metal')], [/grill/, g(50, 'metal')],
];

const SOLID = /concrete|cement|stone|granite|marble|precast|masonry|brick/;
const stuffIn = (v: string) => (SOLID.test(v) ? 'stone' : stuffOf({ material: v }));

export function describeModel(e: Pick<AssetEntry, 'id' | 'tags'>) {
  const tags = e.tags ?? [], has = (k: Stuff) => STUFF_TAGS[k].some((t) => tags.includes(t)) || (k === 'stone' && tags.includes('precast'));
  const named = e.id.toLowerCase().split(/[_-]/).map((w) => (/^(wood|wooden|timber)$/.test(w) || (SOLID.test(w) && w !== 'brick') ? stuffIn(w) : undefined)).find(Boolean);
  const made = named ?? (['wood', 'metal', 'stone'] as Stuff[]).find(has);
  return made ? `${e.id}#${made}` : e.id;
}

export function giveOf(it: Item, model?: string): Give | undefined {
  if (it.fixed || it.off || it.beacon) return undefined;
  if (it.kind === 'post_lamp') return lampGive(it, model?.split('#')[1]);
  const given = adoptedGive(it);
  if (given) return given;
  const base = it.kind === 'asset' ? ASSETS.find(([re]) => re.test(model ?? it.asset ?? ''))?.[1] : KINDS[it.kind];
  if (!base) return undefined;
  const seats = it.kind === 'bench' || it.kind === 'picnic', told = it.src?.tags?.material?.toLowerCase().split(';')[0] ?? '';
  const stuff = (model?.split('#')[1] as Stuff | undefined) ?? (seats ? stuffIn(told) : undefined) ?? stuffOf(it.src?.tags);
  if (stuff === 'stone' && seats) return undefined;
  if (!stuff || stuff === base.material) return base;
  return { ...base, material: stuff, mass: stuff === 'stone' ? Math.min(190, base.mass * 1.6) : base.mass };
}

export function fenceGive(b: Barrier, model?: string): Give | undefined {
  if (b.off || b.h > 2.4) return undefined;
  if (b.kind === 'wood') return g(80, 'wood', true);
  if (b.kind === 'chain') return g(90, 'metal', true);
  if (b.kind === 'fence' && (b.tags?.barrier === 'chain' || /post_and_chain/.test(model ?? ''))) return g(60, 'metal', true);
  return undefined;
}

export const mayGive = (kind: string) => kind === 'asset' || kind === 'post_lamp' || Object.hasOwn(KINDS, kind);

export const breakingSpeed = (q: Give) => q.speed ?? 2 + q.mass / 80;
