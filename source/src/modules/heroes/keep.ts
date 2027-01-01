
import { inShowcase } from '../../core/showcase-areas.ts';
import { evict, type Candidate, type Idle } from './budget.ts';

export const KEEP_SHARE = 0.05;

export function fallback(want: number, coarsest: number, broken: ReadonlySet<number>) {
  if (want < 0) return -1;
  for (let k = want + 1; k < coarsest; k++) if (!broken.has(k)) return k;
  return -1;
}

type Hero = Pick<Candidate, 'x' | 'z' | 'radius' | 'want' | 'broken' | 'levels'>;
export interface IdleLevel<H extends Hero = Hero> extends Idle { key: readonly [H, number] }

export function evictKeeping<T extends IdleLevel>(idle: T[], used: number, cap: number, now: number, all = false): T[] {
  if (all) return evict(idle, used, cap, now, true);
  const spare: { i: T; mb: number; rank: number }[] = [], rest: T[] = [];
  let held = 0;
  for (const i of idle) {
    const [h, k] = i.key;
    let end = h.levels.length - 1;
    while (end >= 0 && h.broken.has(end)) end--;
    if (k === fallback(h.want, end, h.broken) && !evict([i], 0, cap, i.since).length) {
      const mb = i.mb;
      spare.push({ i, mb, rank: inShowcase(h.x, h.z, h.radius) ? 0 : 1 });
      held += mb;
    } else rest.push(i);
  }
  if (!spare.length) return evict(idle, used, cap, now);
  const out = evict(rest, used - held, cap, now);
  let left = used - held;
  for (const i of out) left -= i.mb;
  let room = Math.min(cap * KEEP_SHARE, cap - left), over = 0;
  const later: T[] = [];
  for (const { i, mb } of spare.sort((a, b) => a.rank - b.rank || a.mb - b.mb || b.i.d - a.i.d)) {
    if (mb <= room) { room -= mb; left += mb; } else { later.push(i); over += mb; }
  }
  return later.length ? out.concat(evict(later, left + over, cap, now)) : out;
}
