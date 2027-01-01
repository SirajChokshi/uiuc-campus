import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import type { Appearance } from './api.ts';

export const GARMENTS = ['top', 'bottom', 'outer'] as const;
export type Garment = typeof GARMENTS[number];
export const TINT_ROW: Record<Garment, number> = { top: 7, bottom: 8, outer: 9 };

const NAMES: Record<string, Garment> = { top: 'top', shirt: 'top', upper: 'top', torso: 'top', bottom: 'bottom', bottoms: 'bottom', pants: 'bottom', trousers: 'bottom', legs: 'bottom', lower: 'bottom',
  outer: 'outer', outerwear: 'outer', jacket: 'outer', coat: 'outer', accent: 'outer' };

export interface Channel {
  i: number; garment: Garment; base: string;
  lum: number;
  palette: string[];
}
export interface Tinting {
  material: string; channels: Channel[];
  shirt?: Channel;
  mask(level: number): string | undefined;
}

export const luminance = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const isColor = (c: unknown): c is string => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c);

export function readTint(e: AssetEntry): Tinting | null {
  const t = e.extra?.tint as { material?: unknown; channels?: Record<string, { slot?: unknown; base_color?: unknown }>; palette?: Record<string, unknown> } | undefined;
  if (!t || typeof t !== 'object' || !t.channels || typeof t.channels !== 'object') return null;
  const own = (l: number) => e.lods?.find((q) => q.level === l)?.maps?.tint_mask ?? e.maps?.[`tint_mask_lod${l}`];
  const split = Object.keys(e.maps ?? {}).some((k) => k.startsWith('tint_mask_lod')) || !!e.lods?.some((q) => q.maps?.tint_mask);
  const first = Math.min(...(e.lods?.filter((q) => q.path).map((q) => q.level) ?? [0]), 99);
  const mask = (l: number) => own(l) ?? (!split || l === first ? e.maps?.tint_mask : undefined);
  if (!e.maps?.tint_mask && !split) return null;
  const channels: Channel[] = [], taken = new Set<Garment>();
  for (const [i, k] of ['r', 'g', 'b'].entries()) {
    const c = t.channels[k] ?? t.channels[k.toUpperCase()];
    if (!c || !isColor(c.base_color)) continue;
    const slot = typeof c.slot === 'string' ? c.slot.toLowerCase() : GARMENTS[i], garment = Object.hasOwn(NAMES, slot) ? NAMES[slot] : undefined;
    if (!garment || taken.has(garment)) continue;
    taken.add(garment);
    const pal = t.palette?.[slot] ?? t.palette?.[garment];
    channels.push({ i, garment, base: c.base_color, lum: Math.max(luminance(new THREE.Color(c.base_color)), 0.004), palette: Array.isArray(pal) ? pal.filter(isColor) : [] });
  }
  if (!channels.length) return null;
  return { material: typeof t.material === 'string' ? t.material : 'body', channels, shirt: channels.find((c) => c.garment === 'top') ?? channels.find((c) => c.garment === 'outer'), mask };
}

export const pantsOf = (t: Tinting) => t.channels.find((c) => c.garment === 'bottom');
export const canTint = (t: Tinting | null | undefined, a: Appearance) => (!a.shirt || !!t?.shirt) && (!a.pants || (!!t && !!pantsOf(t)));

export function tintsFor(t: Tinting, a: Appearance, vary?: number): Partial<Record<Garment, string>> {
  const out: Partial<Record<Garment, string>> = {};
  for (const c of t.channels) {
    const asked = c === t.shirt ? a.shirt : c.garment === 'bottom' ? a.pants : undefined;
    if (asked) out[c.garment] = asked;
    else if (vary !== undefined && c.palette.length) {
      const u = (vary * (7.31 + c.i * 13.7)) % 1, k = Math.floor(u * (c.palette.length + 1));
      if (k < c.palette.length) out[c.garment] = c.palette[k];
    }
  }
  return out;
}
