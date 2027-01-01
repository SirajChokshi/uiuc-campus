import { variantAllowed } from '../../../peaceful-friendly/variants.ts';
import type { SurpriseDef } from '../api.ts';
import { variantAllowed as introVariant } from '../../../peaceful-missions/intro-guard.ts';
import { free } from './contest.ts';
import { openCopycat } from './copycat.ts';
import { openRace } from './race.ts';
import { openSeries } from './series.ts';

export const rival: SurpriseDef = {
  kind: 'rival', variants: ['race', 'series', 'copycat'],
  prepare(t, v) {
    if (!introVariant(`scenic:rival:${v}`)) v = 'race';
    const k = t.big ? 1 : 0.6;
    if (v === 'copycat' && variantAllowed('roadtrips-scenic', 'rival:copycat')) return [0, 1, 2, 3].map(() => () => { const p = t.aside(160 * k, 360 * k); if (p) t.route(t.here, p.stop.at); });
    const near = free(t).sort((a, b) => t.way(a.stop.at) - t.way(b.stop.at)).slice(0, 6);
    const jobs = near.map((s) => () => { t.route(t.here, s.stop.at); });
    if (v === 'series') for (const a of near) for (const b of near) if (a !== b) jobs.push(() => { t.route(a.stop.at, b.stop.at); });
    return jobs;
  },
  open(t, v) {
    if (!introVariant(`scenic:rival:${v}`)) v = 'race';
    if (v === 'series') return openSeries(t) ?? openRace(t);
    if (v === 'copycat' && variantAllowed('roadtrips-scenic', 'rival:copycat')) return openCopycat(t) ?? openRace(t);
    return openRace(t);
  },
};
