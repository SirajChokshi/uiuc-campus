import { named } from '../keys-offers/words.ts';
import type { Objective } from '../api.ts';
import { dist } from '../graph.ts';
import type { Step } from '../plan.ts';
import type { Director } from '../session.ts';

export function dismountHint(d: Director, s: Step, o: Objective) {
  if (s.type !== 'photo' || !s.site || !o.target) return;
  const car = d.car();
  if (!car) return;
  const p = d.here();
  if (dist(p, s.at) >= 20 && dist(p, s.site.center) > s.radius + s.site.size) return;
  const key = named('vehicle', d.ctx.input.usingPad ? 'Y' : 'F', 'drive');
  o.progress = car.kind === 'bike' || car.kind === 'scooter' ? `Hop off (${key})` : `Get out (${key})`;
}
