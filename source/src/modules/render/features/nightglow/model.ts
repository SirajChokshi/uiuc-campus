import { smooth } from '../../weather.ts';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const GLOW = {
  octaves: [2.6, 1.3, 0.6, 0.18, 0.06],
  radius: 0.45,
  strength: 0.4,
  least: 1.4,
  angle: 0.02,
};

export const nightShare = (sunY: number) => smooth(0.05, -0.06, sunY);

export function hazeOf(w: { fog: number; rain: number; snow: number }) {
  return Math.max(smooth(0.001, 0.006, w.fog), smooth(0.05, 0.5, w.rain), smooth(0.05, 0.6, w.snow));
}

export const clearShare = (sunY: number, w: { fog: number; rain: number; snow: number }) => nightShare(sunY) * (1 - hazeOf(w));

export const octaveGain = (i: number, share: number) => lerp(1, GLOW.octaves[i], share);

export const haloStrength = (share: number) => lerp(1, GLOW.strength, share);

export function haloRadius(radius: number, share: number, away: number) {
  if (share <= 0) return radius;
  const tight = Math.min(radius, Math.max(radius * GLOW.radius, GLOW.least, away * GLOW.angle));
  return lerp(radius, tight, share);
}
