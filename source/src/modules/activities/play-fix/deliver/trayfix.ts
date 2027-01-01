import type { Ctx } from '../../../../core/types.ts';
import type { ClockWatch } from '../../nhome/talents.ts';

interface Run { i: number; time?: number; given: number }
interface Perks { r: object; given: number; clock: ClockWatch }

export function ownClock(ctx: Ctx, run: Run, planned: number, limit: number) {
  if (run.time === undefined) return;
  const perks = (ctx.services?.activities as { flow?: { talents?: { run?: Perks } } } | undefined)?.flow?.talents?.run;
  const mine = perks?.r === run ? perks : undefined;
  const kept = mine && run.i <= 1 ? Math.min(mine.given, Math.max(0, run.time - planned)) : 0;
  const cut = planned - limit + Math.max(0, run.time - planned) - kept;
  run.time -= cut; run.given -= cut;
  if (mine && run.i > 1) mine.clock.note(0);
}

interface Flying { m: { removeFromParent(): void }; t: number; lie: number }

export function clearLater(list: Flying[]) {
  for (const f of list) setTimeout(() => f.m.removeFromParent(), Math.max(0, 0.45 + f.lie - f.t) * 1000);
}
