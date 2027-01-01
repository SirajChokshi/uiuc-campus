import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { EngageOptions, Fighter } from '../../player/api.ts';
import type { Beat } from '../carin/api.ts';
import { heed } from '../njack/heed.ts';

const broken = new WeakSet<object>();

export function brokenOff(a: { state?: string } | null | undefined) {
  if (!a) return false;
  if (a.state === 'hurt' || a.state === 'down') broken.add(a);
  return broken.has(a);
}

export const breakOff = (a: Actor) => { broken.add(a); };

export function* answerPunch(ctx: Ctx, a: Actor, run: Generator<Beat>, terms: EngageOptions, willing: () => boolean, began: (f: Fighter) => void, answer: (f: Fighter) => Generator<Beat>): Generator<Beat> {
  let f: Fighter | null = null;
  const off = ctx.events?.on?.('player:attack', (e) => {
    if (f || !peacefulStarts() || !e.resolved || !a.ped || e.target !== a.ped || !willing()) return;
    heed(a, undefined, false);
    a.stop(); a.play('idle');
    f = ctx.services.player.melee?.engage(a, { ...terms, passive: false }) ?? null;
    if (f) { breakOff(a); began(f); }
  });
  try {
    for (let b = run.next(); !b.done; b = run.next()) {
      const beat = b.value;
      yield { dur: beat.dur, until: () => !!f || !!beat.until?.() };
      if (f) break;
    }
  } finally { off?.(); }
  if (f) yield* answer(f);
}
