import { borrowed, borrowing } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import { borrows } from '../peaceful-entry/keys.ts';
import type { Car } from '../vehicle.ts';
import { isVeo } from '../veo/index.ts';
import './inside.ts';
import { ridersOpenWhen, ridersShow } from './shown.ts';

const FREE = new Set(['vehicles', 'traffic', 'police', 'responders', 'transit']);
const KEPT = new Set(['veo', 'activities', 'garage', 'own', 'player', 'rental', 'cabby']);

export const ridersKept = (v: Car) => borrowed(v) && !KEPT.has(v.owner);

export const ridersBorrowable = (v: Car) => !!v.spec?.two && FREE.has(v.owner) && !(v.owner === 'vehicles' && isVeo(v)) && borrows(v);

let scan = 0;
export function ridersUnlock(ctx: Ctx, all: readonly Car[]) {
  if (!borrowing() || --scan > 0) return;
  scan = 5;
  const V = ctx.services.vehicles, p = ctx.services.player.position;
  for (const v of all) {
    if (!v.spec?.two) continue;
    ridersShow(v);
    if (Math.abs(v.position.x - p.x) > 12 || Math.abs(v.position.z - p.z) > 12 || !ridersBorrowable(v) || V.share?.is(v)) continue;
    if (!v.enterable) ridersOpenWhen(v, () => (v.driver === 'player' && borrowed(v)) || ridersBorrowable(v));
    if (V.status?.(v)?.locked) V.setLocked?.(v, false);
  }
}
