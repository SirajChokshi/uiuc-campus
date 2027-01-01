import type { RGB } from '../effects.ts';
import { rearEnd } from '../fire/vehicles/end.ts';
import { classify, type Surface } from '../ground.ts';

export const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
export const ramp = (a: number, b: number, v: number) => clamp01((v - a) / (b - a));

export function axleSlip(slip: number, rear: boolean, foot: boolean, cross: number) {
  if (foot && cross < 0.15) return rear ? slip * 0.6 : slip;
  return rear ? slip : slip * (0.35 + 0.3 * ramp(0.1, 0.5, cross));
}

export const burntSlip = (spin: number, rear: boolean, driven: 'front' | 'rear' | 'all') => (driven === 'all' || (driven === 'rear') === rear ? spin * (rear ? 0.7 : 1) : 0);

export const skidMark = (slip: number) => (slip < 0.24 ? 0 : 0.3 + 0.7 * ramp(0.24, 0.9, slip));
export const tyreSmoke = (slip: number, wet: number) => ramp(0.26, 0.85, slip) * (1 - ramp(0.2, 0.55, wet));
export const roadSpray = (speed: number, wet: number) => ramp(0.2, 0.9, wet) * ramp(6, 24, speed);

export interface Damage {
  steam: number;
  smoke: number;
  shade: number;
  lick: number;
}
export function damageOf(hp: number, electric = false, out: Damage = { steam: 0, smoke: 0, shade: 0, lick: 0 }): Damage {
  const dmg = ramp(0.5, 0, hp);
  out.steam = electric || hp >= 0.5 ? 0 : (0.5 + 0.5 * ramp(0.5, 0.42, hp)) * (1 - ramp(0.36, 0.2, hp));
  out.smoke = hp >= 0.5 || (!electric && hp > 0.44) ? 0 : 0.3 + 0.7 * ramp(0.45, 0.05, hp);
  out.shade = (electric ? 0.14 : 0.04) + 0.4 * (1 - dmg) ** 2;
  out.lick = hp > 0 ? ramp(0.12, 0.02, hp) : 0;
  return out;
}
export const fireStrength = (t: number) => (0.55 + 0.45 * ramp(0, 3, t)) * (1 - ramp(40, 65, t));

export interface Loose {
  dust: number;
  hang: number;
  falls: boolean;
  bits: number;
  size: number;
  bounce: number;
  blades?: boolean;
  torn?: boolean;
  mark: RGB;
  markAlpha: number;
  muddy?: boolean;
  carry: number;
}

const none: Loose = { dust: 0, hang: 1, falls: false, bits: 0, size: 0.02, bounce: 0.3, mark: [0.05, 0.05, 0.05], markAlpha: 0, carry: 0 };
const LOOSE = new Map<Surface, Loose>([
  [classify('grass'), { dust: 0.75, hang: 0.85, falls: false, bits: 1.3, size: 0.045, bounce: 0.1, blades: true, torn: true, mark: [0.025, 0.04, 0.01], markAlpha: 1, muddy: true, carry: 0.3 }],
  [classify('dirt'), { dust: 0.9, hang: 1.3, falls: false, bits: 0.7, size: 0.028, bounce: 0.15, mark: [0.07, 0.05, 0.03], markAlpha: 1, muddy: true, carry: 1 }],
  [classify('gravel'), { dust: 0.9, hang: 1.2, falls: false, bits: 1.5, size: 0.02, bounce: 0.45, mark: [0.1, 0.09, 0.08], markAlpha: 0.8, carry: 0.4 }],
  [classify('sand'), { dust: 1, hang: 0.7, falls: true, bits: 1.2, size: 0.016, bounce: 0.05, mark: [0.24, 0.18, 0.1], markAlpha: 0.8, carry: 0.6 }],
  [classify('mulch'), { dust: 0.7, hang: 0.8, falls: true, bits: 1.6, size: 0.03, bounce: 0.2, mark: [0.04, 0.025, 0.016], markAlpha: 1, carry: 0.6 }],
  [classify('snow'), { dust: 0.9, hang: 0.8, falls: true, bits: 0.7, size: 0.025, bounce: 0.05, mark: [0.3, 0.33, 0.4], markAlpha: 0.9, carry: 0 }],
]);
export const looseOf = (s: Surface) => LOOSE.get(s) ?? none;

export interface Matter { sparks: number; dust: number; haze: RGB; chips: RGB; leafy?: boolean }
const MASONRY: Matter = { sparks: 0.8, dust: 1, haze: [0.5, 0.48, 0.45], chips: [0.3, 0.28, 0.25] };
export const METAL: Matter = { sparks: 1, dust: 0.6, haze: [0.5, 0.49, 0.48], chips: [0.15, 0.15, 0.16] };
const BRICK: Matter = { sparks: 0.7, dust: 1.2, haze: [0.5, 0.36, 0.28], chips: [0.28, 0.1, 0.06] };
const WOOD: Matter = { sparks: 0.25, dust: 0.6, haze: [0.36, 0.3, 0.23], chips: [0.16, 0.1, 0.055] };
const PLANT: Matter = { sparks: 0, dust: 0.3, haze: [0.36, 0.3, 0.21], chips: [0.1, 0.16, 0.04], leafy: true };

export function matterOf(kind = '', facade = ''): Matter {
  if (/hedge|shrub|bush/.test(kind)) return PLANT;
  if (/tree|trunk|bench|wood/.test(kind) || /wood|siding|clapboard|timber/.test(facade)) return WOOD;
  if (/lamp|light|pole|signal|hydrant|rack|bollard|mailbox|bin|charger|rail|fence|sign|gate|phone|bus_stop|vehicle|meter/.test(kind) || /metal|corrugated|steel/.test(facade)) return METAL;
  if (/brick/.test(facade) && !/painted|buff|tan|yellow/.test(facade)) return BRICK;
  return MASONRY;
}

export function engineBay(kind: string, size: { y: number; z: number }, seat?: { y: number; z: number }, rear = rearEnd(kind, size.z, seat?.z)) {
  if (rear) return { y: size.y * 0.4, z: size.z / 2 - 0.2 };
  const hip = seat?.y || size.y * 0.34, nose = -size.z / 2;
  const y = Math.min(hip + 0.36, size.y * 0.66, 1.5);
  const cowl = (seat?.z ?? 0) - 0.9, z = cowl > nose + 0.5 ? (cowl + nose) / 2 + 0.05 : nose + 0.35;
  return { y, z };
}

export const ruts = (l: Loose, snow: boolean, mud: boolean, rear: boolean, two: boolean, speed: number, slip: number) =>
  l.markAlpha > 0 && (rear || slip > 0.45) && (!two || snow) && (slip > 0.3 || speed > (snow || mud ? 1.5 : l.torn ? 6 : 4));
