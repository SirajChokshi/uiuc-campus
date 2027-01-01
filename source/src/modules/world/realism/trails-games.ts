
import type { Area, XZ } from '../../../core/data.ts';
import type { ActivitiesService } from '../../activities/api.ts';
import { dist, obb, type OBB } from '../util.ts';
import { GAME_SPOTS } from './trails-known.ts';

export const RIM_IN = 1.6, POLE_BACK = 2.4, POST_BACK = 1.8;

export interface GameLayout {
  o: OBB;
  hl: number; hw: number; k: number;
  arc: number;
}

export function gameLayout(a: Area): GameLayout | null {
  const sport = (a.sport ?? a.tags?.sport ?? '').split(';')[0];
  const court = sport === 'basketball';
  if (a.kind !== 'pitch' || a.tags?.indoor === 'yes' || (!court && sport !== 'american_football' && sport !== 'canadian_football')) return null;
  const r: XZ[] = [];
  for (const q of a.polygon[0] ?? []) if (Number.isFinite(q[0]) && Number.isFinite(q[1]) && (!r.length || dist(r[r.length - 1], q) > 0.05)) r.push(q);
  while (r.length > 1 && dist(r[0], r[r.length - 1]) <= 0.05) r.pop();
  if (r.length < 3) return null;
  const o = obb(r);
  if (court) {
    const k = Math.min(1, (o.hl - 0.5) / 14, (o.hw - 0.5) / 7.5);
    return k < 0.8 ? null : { o, hl: 14 * k, hw: 7.5 * k, k, arc: Math.min(6.75, 7.5 * k - 0.5) };
  }
  let A = 0;
  r.forEach((p, i) => { const q = r[(i + 1) % r.length]; A += p[0] * q[1] - q[0] * p[1]; });
  const k = Math.min(1, (o.hl - 1) / 54.86, (o.hw - 1) / 24.4);
  return k < 0.6 || Math.abs(A / 2) < o.hl * o.hw * 3.4 ? null : { o, hl: 54.86 * k, hw: 24.4 * k, k, arc: 0 };
}

export const lentTo = (p: XZ) => GAME_SPOTS.findIndex((q) => dist(p, q.at) < 1) + 1;

export function gameWatch(change: (tag: number) => void) {
  let tag = 0;
  return (games: Pick<ActivitiesService, 'active' | 'objective'> | undefined) => {
    const a = games?.active;
    let now = a ? GAME_SPOTS.findIndex((q) => q.kind === a.kind && dist(q.at, a.at) < 60) + 1 : 0;
    const o = games?.objective, to = o?.target;
    if (now && now !== tag && (!o || (to && dist(to, a!.at) < 0.01))) now = 0;
    if (now !== tag) change((tag = now));
  };
}
