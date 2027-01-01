import { smooth, type WeatherParams } from '../../weather.ts';
import type { Look } from './tuning.ts';

export const DAYCINE = 1;

export function cineStrength(quality: string, fx: string | null): number {
  const spec = (fx ?? '').split(',').map((s) => s.replace(/^ /, '+'));
  if (spec[0]?.startsWith('only:')) return [spec[0].slice(5), ...spec.slice(1)].includes('daycine') ? DAYCINE : 0;
  if (spec.includes('-daycine') || spec.includes('none')) return 0;
  return spec.includes('+daycine') || quality === 'high' || quality === 'ultra' ? DAYCINE : 0;
}

export const daylight = (sunY: number, deck: number, p: WeatherParams) =>
  (1 - smooth(0.16, -0.04, sunY)) * (1 - 0.5 * Math.min(1, Math.max(0, deck))) * (1 - smooth(0.002, 0.012, p.fog));

export const CINE = {
  exposure: -0.05,
  close: 0.3,
  closeFar: 0.15,
  contrast: 0.25,
  lift: 0.4,
  liftFrom: -1.6,
  sat: -0.02,
  vignette: 0.1,
  coloured: [0.04, 0.095] as [number, number],
  neutral: -0.2,
  brick: { hue: 40, from: 0.85, chroma: 0.1, turn: -4 },
  deep: 0.12,
  deepChroma: 0.12,
  deepFrom: [0.5, 0.75] as [number, number],
  leaf: { hue: 128, from: 0.8, chroma: 0, turn: 4 },
  sky: { hue: 258, from: 0.8, chroma: 0.3, turn: -8 },
  skyLight: [0.55, 0.75] as [number, number],
  skyChroma: [0.018, 0.048] as [number, number],
};

export const LOCAL = {
  grid: [160, 90] as [number, number],
  limits: [-6, 4] as [number, number],
  fine: 2,
  reach: 13,
  taps: 24,
  edge: 1.3,
  clarity: 1.5,
  clarityMost: 0.55,
  faint: 0.13,
  calmGreen: 0.75,
  calmGrey: 0.5,
  open: -0.8,
  share: 0.5,
  openMost: 1,
  hold: 0.6,
  holdShare: 0.25,
  holdMost: 0.5,
  spareGreen: 0.4,
  own: 0.4,
};

export function withCine(g: Look, t: number) {
  if (t <= 0) return;
  g.contrast += CINE.contrast * t;
  g.lift += (Math.max(g.lift, CINE.lift) - g.lift) * t;
  g.liftFrom += (CINE.liftFrom - g.liftFrom) * t;
  g.sat += CINE.sat * t;
  g.adapt = [g.adapt[0] + CINE.close * t, g.adapt[1]];
  g.far = [g.far[0] + CINE.closeFar * t, g.far[1]];
  g.vignette += CINE.vignette * t;
}
