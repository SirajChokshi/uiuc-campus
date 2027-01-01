import type { Weather } from '../../render/api.ts';

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);

export const WARMUP = 90;

export function chill(w: Weather, snow: number, night: number, hour: number) {
  const air = w === 'snow' ? 1 : w === 'fog' ? 0.8 : w === 'rain' || w === 'storm' ? 0.6 : 0;
  const dawn = hour > 4 && hour < 9 ? 0.5 * (1 - Math.abs(hour - 6.5) / 2.5) : 0;
  return clamp01(Math.max(air, clamp01(snow) * 0.8, clamp01(night) * 0.4, dawn));
}

export interface Plume {   rate: number; alpha: number;   size: number; life: number; soot: boolean }

export function plume(out: Plume, cold: number, push: number, start: number, warm: number, hp: number, heavy: boolean) {
  const worn = clamp01((0.5 - hp) / 0.3), fresh = 1 - clamp01(warm) * 0.4;
  const vapour = cold * fresh * (0.6 + 0.4 * push + 0.4 * start);
  const soot = heavy ? clamp01(push - 0.35) * 1.2 : worn * (0.4 + 0.6 * push);
  const kick = start * 0.35;
  out.soot = soot > vapour;
  const k = out.soot ? soot : Math.max(vapour, kick);
  if (k < 0.04) { out.rate = out.alpha = out.size = out.life = 0; return out; }
  const big = heavy ? 1.6 : 1;
  out.rate = 3 + 8 * Math.min(1, k);
  out.alpha = Math.min(0.3, (out.soot ? 0.16 : 0.2) * k);
  out.size = (0.35 + 0.45 * Math.min(1, k)) * big;
  out.life = 0.6 + 0.7 * Math.min(1, k);
  return out;
}
