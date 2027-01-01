import type { Roads } from '../../packs/jobs/roads.ts';
import { groundOf } from './backup/plan.ts';
import { warmAtlas } from './chain/places.ts';
import { planner, routesOf } from './drive/routes.ts';
import { streetsOf } from './sting/streets.ts';

const begun = new WeakSet<Roads>();

export function warmUp(roads: Roads) {
  if (begun.has(roads) || typeof requestAnimationFrame !== 'function') return;
  begun.add(roads);
  const steps: (() => boolean)[] = [() => warmAtlas(roads, 1.5), () => !!streetsOf(roads), () => !!groundOf(roads), () => !!planner(routesOf(roads))?.net || true];
  const tick = () => {
    try { if (steps[0]()) steps.shift(); } catch (e) { console.warn('[activities] pursuit warm-up', e); return; }
    if (steps.length) requestAnimationFrame(tick);
  };
  setTimeout(() => requestAnimationFrame(tick), 4000);
}
