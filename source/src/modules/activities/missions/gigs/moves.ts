import type { XZ } from '../../../../core/data.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist } from '../../graph.ts';

export interface Jog { t: number; on: boolean; spent?: boolean; to?: XZ; next?: number }

export const JOG_FOR = 9;

export function keepsJogging(j: Jog, route: readonly XZ[], gap: number, dt: number) {
  if (j.spent || route.length < 2) return false;
  if (!j.on && gap > 45) return false;
  j.on = true;
  if ((j.t += dt) > JOG_FOR || gap < 5.5) { j.on = false; j.spent = true; return false; }
  return true;
}

export function fleeTo(route: readonly XZ[], at: XZ, from: XZ, now?: XZ) {
  let best = route[0], top = -Infinity;
  for (const q of route) {
    const d = dist(q, at);
    if (d < 8) continue;
    const away = ((q[0] - at[0]) * (at[0] - from[0]) + (q[1] - at[1]) * (at[1] - from[1])) / (d * (dist(at, from) || 1));
    const score = away * 30 + dist(q, from) * 0.5 + (q === now ? 12 : 0);
    if (score > top) { top = score; best = q; }
  }
  return best;
}

export function jogOn(j: Jog, a: Actor, at: XZ, from: XZ, route: readonly XZ[], dt: number) {
  const pace = dist(at, from) > 25 ? 2.8 : 3.8;
  if ((j.next = (j.next ?? 0) - dt) > 0) return;
  j.next = 1;
  j.to = fleeTo(route, at, from, j.to);
  void a.walkTo(j.to, { speed: pace, run: true, within: 1 });
}
