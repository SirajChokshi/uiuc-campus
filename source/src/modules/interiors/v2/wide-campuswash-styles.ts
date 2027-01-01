import type { BuildingType } from './sense-type.ts';
import type { Skin } from './surfaces-sets.ts';
import { blend, mute } from './surfaces-tone.ts';

export type Style = 'campus' | 'office' | 'fine' | 'dining' | 'bar' | 'shop' | 'care' | 'works' | 'faith' | 'home' | 'sport' | 'civic';

const OF: Partial<Record<BuildingType, Style>> = {};
const put = (s: Style, types: string) => { for (const t of types.split(' ')) OF[t as BuildingType] = s; };
put('campus', 'academic research library union arts school dorm');
put('office', 'office');
put('fine', 'bank hotel event theater museum salon');
put('dining', 'restaurant cafe dining_hall');
put('bar', 'bar');
put('shop', 'shop grocery pharmacy strip laundry');
put('care', 'clinic hospital veterinary');
put('works', 'auto workshop warehouse utility barn greenhouse drill parking');
put('faith', 'worship funeral');
put('home', 'house apartments mixed_use greek shelter');
put('sport', 'gym arena stadium');
put('civic', 'government police fire_station post_office transit community');
export const styleFor = (t: BuildingType): Style => OF[t] ?? 'civic';

export interface Scheme {
  low: Skin;   course: number;
    high?: Skin; top: number;
  stripe?: number; cap: number;
    paint?: number;
}

const tile = (colour: number): Skin => ({ mat: 'wall_tile', colour });
const paper = (colour: number): Skin => ({ mat: 'wallpaper', colour });
const block = (colour: number): Skin => ({ mat: 'painted_block', colour });

export function schemeOf(s: Style, accent: number, c: number, cap: number, n: number): Scheme {
  const deep = mute(accent, 0.22, 0.36), mid = mute(accent, 0.16, 0.55), pale = blend(accent, 0xe8e4dc, 0.75);
  const pick = <T>(l: T[]) => l[n % l.length];
  switch (s) {
    case 'campus': return { low: tile(blend(accent, c, 0.25)), course: 0.95, high: tile(c), top: 2.2, stripe: cap, cap };
    case 'office': return { low: tile(pick([0x7c8288, 0x8a8074, 0x6e7c84])), course: 1.0, high: tile(0xd8d6d0), top: 2.2, stripe: 0x4a4e52, cap: 0x4a4e52 };
    case 'fine': return { low: tile(deep), course: 1.25, high: paper(blend(accent, 0xcfc2ac, 0.55)), top: 9, cap: 0x8a7048 };
    case 'dining': return { low: tile(0xdcd6ca), course: 1.4, high: tile(0xdcd6ca), top: 1.6, stripe: deep, cap: deep, paint: blend(deep, 0x8a7c6c, 0.45) };
    case 'bar': return { low: tile(pick([0x3e5a4e, 0x6a3a34, 0x3a4658])), course: 1.3, high: { mat: 'brick', colour: 0x8a5a48 }, top: 9, cap: 0x2e2a28 };
    case 'shop': return { low: tile(mid), course: 0.9, high: tile(0xdedcd6), top: 1.8, stripe: deep, cap: deep };
    case 'care': return { low: tile(pick([0x8fb0b4, 0x9cb4a4, 0x98a8c0])), course: 1.1, high: tile(0xe2e4e0), top: 2.2, stripe: pick([0x4a7a84, 0x5a8468, 0x5a6c94]), cap: 0xb8bcbc };
    case 'works': return { low: block(pick([0x6a7074, 0x6e6a5e, 0x5e6e6a])), course: 1.2, high: block(0xc4c0b4), top: 9, stripe: pick([0xc89a30, 0x9a4a30, 0x3e5a78]), cap: 0x5a5a58 };
    case 'faith': return { low: tile(pick([0x8a6e58, 0x7e8a78, 0x8a7a6a])), course: 1.3, high: paper(pick([0xc8b898, 0xb8bcac, 0xc8b4a4])), top: 9, cap: 0x5a3e2a };
    case 'home': return { low: tile(0xe0dcd2), course: 1.3, high: tile(blend(mid, pale, 0.4)), top: 1.5, stripe: 0xe8e4dc, cap: 0xe4e0d8, paint: blend(accent, 0xd8ccb8, 0.55) };
    case 'sport': return { low: tile(pick([0x2e4a70, 0x8a3a2a, 0x3a3e44])), course: 1.0, high: tile(0xd6d6d2), top: 2.3, stripe: pick([0xe07a2a, 0x2a2e34, 0x3a8a9a]), cap: 0x3a3e44 };
    case 'civic': return { low: tile(blend(accent, c, 0.3)), course: 1.0, high: tile(c), top: 2.1, stripe: cap, cap };
    default: { const never: never = s; return never; }
  }
}
