import { guardIncident } from '../../../peaceful-missions/jobs/parade.ts';
import type { FinaleKind, Slice } from '../api.ts';
import { layout } from './layout.ts';
import { pickVariant, VARIANTS, type Variant } from './rules.ts';
import { Show } from './show.ts';
import { LOOKS } from './stage.ts';
import { PLANS } from './variants.ts';

let last: Variant | undefined;

const showdown: FinaleKind = {
  id: 'showdown', variants: VARIANTS,
  plan(p) {
    const place = p.place(p.on(p.to).at), variant = pickVariant(place.kind, p.rng, p.variant, last), v = PLANS[variant];
    const L = layout(p.roads.sites, p.path, p.from, p.rng, v);
    return { s: L.start, at: L.at, place, variant, seconds: 38, data: L };
  },
  make(h, spot) {
    last = spot.variant as Variant;
    return new Show(h, spot, PLANS[last].make());
  },
};
export const slice: Slice = { looks: LOOKS, finales: [guardIncident(showdown)] };
