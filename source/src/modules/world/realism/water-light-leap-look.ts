import type { Kind } from './water-site.ts';

export const DAY: [number, number] = [0.06, 0.22];

export interface DayLook {
  rich: number; gain: number;
  shade: number;
}

export const DAY_LOOK: Record<Kind, DayLook | null> = {
  creek: { rich: 1.2, gain: 1.3, shade: 1 },
  canal: { rich: 1.2, gain: 1.3, shade: 1 },
  ditch: { rich: 1.0, gain: 1.15, shade: 1 },
  pond: { rich: 0.95, gain: 1.12, shade: 0.5 },
  garden: { rich: 0.65, gain: 1.03, shade: 0.5 },
  lake: { rich: 0.5, gain: 1.0, shade: 0.3 },
  pool: null,
};

export function signedMap(d: ArrayLike<number>): boolean {
  for (let i = 1; i < d.length; i += 4) {
    const g = d[i];
    if (g !== 0 && g !== 0x3c00) return true;
  }
  return false;
}
