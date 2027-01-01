import type { InteriorFloor } from '../api.ts';
import { gap, levelOf, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { floorLabel } from '../plan.ts';

export function wayLabel(s: HeroSpec, h: HeroHop) {
  if (!h.label || h.to.level === h.at.level) return h.label;
  const twin = s.hops.some((o) => o !== h && o.label === h.label && o.at.level === h.at.level && o.to.level !== h.to.level && gap(o.at.at, h.at.at) < 4);
  if (!twin) return h.label;
  const to = floorLabel(levelOf(s, h.to.level)?.floor ?? ({ level: h.to.level } as InteriorFloor)).replace(/^(lower|upper|main)$/i, '$1 level');
  return `${h.label} ${h.to.level > h.at.level ? 'up' : 'down'} to ${to}`;
}
