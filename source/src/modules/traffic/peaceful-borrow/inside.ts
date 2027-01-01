import type { Borrowable } from '../../../core/peaceful-borrow/borrow.ts';
import { ridersWatchShown } from '../../vehicles/peaceful-riders/shown.ts';
import type { Vehicle } from '../../vehicles/api.ts';

interface Call { v: Vehicle; phase: string; crew: readonly { a: { state?: string; vehicle?: unknown } }[] }
interface Traffic { seated(v: Vehicle): boolean; call(): Call | null }

const STRANGERS = new Set(['vehicles', 'traffic', 'police', 'transit', 'responders', 'cabby']);
let traffic: Traffic | null = null;

export function ridersWatchTraffic(t: Traffic) { traffic = t; }

export function ridersRespondersAboard(c: Call) {
  if (c.phase === 'coming' || c.phase === 'boarding') return true;
  return c.crew.some((h) => h.a.state !== 'removed' && (h.a.state === 'ride' || !!h.a.vehicle));
}

ridersWatchShown((b: Borrowable) => {
  if (!traffic || b.driver === 'player') return false;
  const v = b as Vehicle;
  if (STRANGERS.has(v.owner) && traffic.seated(v)) return true;
  const c = traffic.call();
  return c?.v === v && ridersRespondersAboard(c);
});
