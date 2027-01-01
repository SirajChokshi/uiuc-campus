import { smooth } from '../../weather.ts';

export const DAYFOLIAGE = 1;

export interface Tone {
  warm: number;
  keep: number;
  gain: number;
}
export interface Greens {
  sun: Tone;
  shade: Tone;
  calm: number;
  vary: number;
  mottle: number;
  rich: number;
  clump: number;
  conifer: number;
  far: number;
  knee: number;
  ease: number;
  low: number;
  lift: number;
}
export type Kind = 'lawn' | 'crown' | 'plant';

export const LOOK: Record<Kind, Greens> = {
  lawn: { sun: { warm: 0.3, keep: 1.0, gain: 0.76 }, shade: { warm: 0.27, keep: 1, gain: 1 }, calm: 0.04, vary: 0.26, mottle: 0.14, rich: 0.06, clump: 0, conifer: 0, far: 0.2, knee: 0.14, ease: 0.3, low: 0.02, lift: 0 },
  crown: { sun: { warm: 0.26, keep: 1.0, gain: 0.86 }, shade: { warm: 0.18, keep: 1, gain: 1.05 }, calm: 0.04, vary: 0.32, mottle: 0.14, rich: 0.08, clump: 0.2, conifer: 0.6, far: 0.15, knee: 0.1, ease: 0.2, low: 0.24, lift: 0.3 },
  plant: { sun: { warm: 0.28, keep: 1, gain: 0.84 }, shade: { warm: 0.25, keep: 1, gain: 1.04 }, calm: 0.04, vary: 0.25, mottle: 0.1, rich: 0.08, clump: 0, conifer: 0.3, far: 0.15, knee: 0.14, ease: 0.3, low: 0.1, lift: 0.25 },
};

export const daylight = (sunY: number, strength = DAYFOLIAGE, deck = 0) =>
  Math.min(1, Math.max(0, strength)) * smooth(0, 0.2, sunY) * (1 - 0.5 * Math.min(1, Math.max(0, deck)));

export const warmth = (sunY: number) => 0.5 + 0.5 * smooth(0.1, 0.35, sunY);
