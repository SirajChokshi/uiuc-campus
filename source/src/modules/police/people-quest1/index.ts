import { refused } from '../peaceful-cops/seal.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import { Rulings } from './ruling.ts';

interface Desk {
  onPedHit(e: GameEvents['ped:hit']): void;
  canReport(): boolean;
  callers: { hit: { ped: GameEvents['ped:hit']['ped']; t: number } | null };
}

const desks = new WeakMap<object, Rulings>();

export function watchQuests(ctx: Ctx, force: object) {
  if (refused('watchQuests')) return;
  const d = force as Desk;
  desks.set(force, new Rulings(ctx, (e) => { d.callers.hit = { ped: e.ped, t: ctx.time }; d.onPedHit(e); }));
}

export function awaitsRuling(force: object, e: GameEvents['ped:hit']) {
  const r = desks.get(force);
  return !!r && (force as Desk).canReport() && r.hold(e);
}

export function settleQuests(force: object) { desks.get(force)?.update(); }
