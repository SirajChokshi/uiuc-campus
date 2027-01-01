import { guardIncident } from '../../../peaceful-missions/jobs/parade.ts';
import type { FinaleKind, Slice } from '../api.ts';
import { makeCourse } from './course.ts';
import { fork } from './fork.ts';
import { lap } from './lap.ts';
import { pickVariant, VARIANTS } from './legacy.ts';
import { memory } from './offers.ts';
import { stand } from './stand.ts';
import { volley } from './volley.ts';

const finale: FinaleKind = {
  id: 'finale', variants: VARIANTS,
  plan(p) {
    const place = p.place(p.on(p.to).at);
    const used = [...p.used, memory.finale];
    let variant = pickVariant(place.kind, p.rng, { forced: p.variant, used });
    const course = variant === 'lap' ? makeCourse(p.roads.sites, p.path, p.from) : null;
    if (course && course.path.length < 195 && p.variant !== 'lap') variant = pickVariant(place.kind, p.rng, { used: ['lap'] });
    const s = p.from + (variant === 'lap' ? 0 : 20);
    return { s, at: p.on(p.to - 20).at, place, variant, seconds: 30, data: variant === 'lap' ? course : null };
  },
  make: (h, spot) => (spot.variant === 'lap' ? lap(h, spot) : spot.variant === 'stand' ? stand(h, spot) : volley(h, spot)),
};

export const slice: Slice = { fork, finales: [guardIncident(finale)] };
