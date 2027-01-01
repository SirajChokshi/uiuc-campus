import { clamp, type Slab } from '../impact/boxes.ts';
import { CORNER, corner, type Probe } from '../impact/corner.ts';
import type { Brush } from '../impact/glance.ts';

export const FADE = 0.4;
const MOST = 0.6;

export type Clip = Brush & { deep?: number };

export function deepCorner(a: Slab, ux: number, uz: number, probe: Probe): Clip | null {
  const wide = a.hl * Math.abs(a.fx * uz - a.fz * ux) + a.hw * Math.abs(a.fx * ux + a.fz * uz);
  const span = clamp(wide - 0.1 - CORNER, 0, FADE);
  const G: Clip | null = corner(a, ux, uz, probe, CORNER + span);
  if (G && G.gap > CORNER) G.deep = (G.gap - CORNER) / span;
  return G;
}

export const toll = (G: Clip) => (G.deep ? MOST * G.deep : 0);

export const hurts = (G: Clip, run: number) => !!G.deep && run * (0.15 + toll(G)) >= 2.5 && run * toll(G) > 0.8;

export const stride = (G: Clip) => (G.deep ? 0.1 + 0.05 * G.deep : 0.1);

export const creep = (G: Clip) => (G.deep ? 0.6 - 0.45 * G.deep : 0.6);
