import type { Profile } from '../brawl/api.ts';

export interface Gait {
  range: number; drift: number;
  step: number;
  beat: [number, number];
  arc: number; bob: number; hold: number;
  urge: number; wary: number; guile: number;
  rest: number;
}

const G = (range: number, drift: number, step: number, beat: [number, number], w: [number, number, number], k: [number, number, number], rest: number): Gait =>
  ({ range, drift, step, beat, arc: w[0], bob: w[1], hold: w[2], urge: k[0], wary: k[1], guile: k[2], rest });

const GAITS: Record<string, Gait> = {
  brawler: G(-0.1, 0, 0.3, [0.6, 1.1], [0.45, 0.35, 0.2], [1.1, 0.8, 0.8], 1),
  scrapper: G(-0.2, 0.25, 0.32, [0.45, 0.8], [0.4, 0.5, 0.1], [1.25, 0.7, 1], 0.92),
  bruiser: G(-0.15, -0.3, 0.22, [0.8, 1.4], [0.3, 0.3, 0.4], [1.3, 0.5, 0.5], 1.05),
  shell: G(0, -0.2, 0.2, [0.8, 1.4], [0.35, 0.2, 0.45], [0.8, 1, 0.9], 1.05),
  slick: G(0.3, 0.35, 0.45, [0.5, 0.95], [0.5, 0.4, 0.1], [0.85, 1.3, 1.5], 1),
  thief: G(0.4, 0.4, 0.5, [0.45, 0.85], [0.4, 0.5, 0.1], [0.75, 1.5, 1.6], 1.05),
};

export const gaitOf = (style: string): Gait => (Object.hasOwn(GAITS, style) ? GAITS[style] : GAITS.brawler);

function lean(given: number, usual: number, by: number) {
  const had = given - usual;
  if (had * by <= 0) return given + by;
  return given + Math.sign(by) * Math.max(0, Math.abs(by) - Math.abs(had));
}
export const rangeOf = (p: Profile, g: Gait) => lean(p.keep, 1.5, g.range);
export const driftOf = (p: Profile, g: Gait) => lean(p.drift, 0.8, g.drift);
