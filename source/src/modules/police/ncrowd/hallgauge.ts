import type { ChaseGauge, ChaseStatus } from '../api.ts';

export function hallGauge(g: ChaseGauge, s: ChaseStatus, followed: boolean) {
  g.halls = followed && s.state !== 'searching' && s.shake > 0;
  if (!g.halls) return;
  g.way = 'wear'; g.fill = Math.min(1, s.shake); g.slip = 0;
  g.thrown = s.state === 'losing' && s.shake >= 1;
}
