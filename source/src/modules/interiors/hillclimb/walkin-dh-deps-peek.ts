
import type { P3, PeekSite } from '../glass/peek-api.ts';
import type { HeroSpec } from '../hero-spec.ts';

const APART = 0.1;

const apart = new WeakMap<PeekSite, number>();

export function unmoved(spec: HeroSpec, shift: number): HeroSpec {
  if (!shift) return spec;
  const [x, y, z] = spec.origin;
  return {
    ...spec, origin: [x, y - shift, z], lift: spec.lift - shift,
    levels: (spec.levels ?? []).map((l) => ({ ...l, y: l.y - shift, low: l.low - shift })),
    windows: (spec.windows ?? []).map((w) => ({ ...w, y: w.y - shift })),
  };
}

export function reseated(s: PeekSite, shift: number): PeekSite {
  const [x, y, z] = s.shift ?? [0, 0, 0];
  const out: PeekSite = { ...s, origin: [s.origin[0], s.origin[1] + shift, s.origin[2]], shift: [x, y - shift, z] as P3 };
  apart.set(out, shift);
  return out;
}

export const standsApart = (s: object) => Math.abs(apart.get(s as PeekSite) ?? 0) > APART;
