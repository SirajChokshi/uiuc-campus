import type { Borrowable } from '../../../core/peaceful-borrow/borrow.ts';
import { isDown, ownerOf } from '../riders-shared/punch.ts';
import type { Car } from '../vehicle.ts';
import { ridersWatchShown } from './shown.ts';

const watchers = new Set<(v: Car) => boolean>();

export function ridersWatch(f: (v: Car) => boolean) { watchers.add(f); }

export function ridersAstride(v: Car) {
  if (!v.spec?.two || v.driver === 'player') return false;
  if (v.rider && !v.riderMine && v.rider.object?.visible !== false) return true;
  if (v.riderMine && v.rider) return false;
  const o = ownerOf(v);
  if (o && !isDown(v) && v.owner !== 'own' && v.owner !== 'garage' && v.owner !== 'player') {
    const b = o.body?.(v);
    if (b ? b.object.visible !== false : !!o.actor?.(v) || !!o.officer?.(v) || v.driver === 'ai') return true;
  }
  for (const f of watchers) if (f(v)) return true;
  return false;
}

ridersWatchShown((v: Borrowable) => ridersAstride(v as Car));
