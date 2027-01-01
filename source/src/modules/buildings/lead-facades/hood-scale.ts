
import type { Door, Model } from '../model.ts';

const SMALL = 2.5, SLIM = 0.16;

const hung = (m: Model, o: Door) => o.main && Array.isArray(m.b.signs) && m.b.signs.some((g) => g?.mount === 'canopy' || g?.mount === 'canopy_top');
const colonnade = (m: Model, o: Door) => {
  const f = o.wall.style.feat;
  return o.main && o.depth > 1.8 && !(Array.isArray(m.b.columns) && m.b.columns.length) && (f.has('colonnade') || f.has('columns') || f.has('pilotis'));
};

export function scaleHoods(m: Model) {
  for (const o of m.doors ?? []) {
    if (o.w > SMALL || o.seat || hung(m, o)) continue;
    const k = o.shade;
    if (k) {
      if (k.kind !== 'canopy' || !o.hood || k.posts.length || k.s1 - k.s0 > 4) continue;
      const L = k.s1 - k.s0;
      if (o.hood.depth === undefined) o.depth = k.depth = Math.min(k.depth, k.curved ? Math.max(1, L / 2) : Math.max(1.2, L * 0.5));
      if (o.hood.fascia === undefined && !k.curved) k.fascia = Math.min(k.fascia, SLIM);
    } else if (o.kind === 'canopy' && !colonnade(m, o)) o.depth = Math.min(o.depth, Math.max(1.2, (o.w + 1.2) * 0.45));
  }
}

export const hoodSlab = (m: Model, o: Door, th: number, colonnade: boolean) => (th < 0.5 && !colonnade && o.w <= SMALL && !o.shade && !hung(m, o) ? SLIM : th);
