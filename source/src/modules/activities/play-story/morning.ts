import type { Ctx } from '../../../core/types.ts';
import type { HudService } from '../../hud/api.ts';
import '../../render/api.ts';
import type { Plan } from '../plan.ts';

export const DAWN = 9.5;
const EARLY = 8, LATE = 11;
const NIGHT = 'story.night';

interface Store { num(k: string): number; set(k: string, v: number | undefined): void }

export const oweNight = (eco: Store, hour: number) => eco.set(NIGHT, Math.max(0, Math.min(23.9, hour)) + 1);
export const nightOwed = (eco: Store) => eco.num(NIGHT) > 0;

export function morningCame(since: number, now: number) {
  if (now < EARLY || now >= LATE) return false;
  return !(since >= 5 && since < LATE && now >= since);
}

export function watchNight(eco: Store, hour: number) { if (nightOwed(eco) && morningCame(eco.num(NIGHT) - 1, hour)) eco.set(NIGHT, undefined); }

export const EVE_INVITE = 'Get some rest! Come find me in the morning. It’s the big one!';

const covered = new WeakMap<object, () => void>();
export const behindCover = (p: Plan, fn: () => void) => { covered.set(p.steps, fn); return p; };
export function passNight(p: Plan) { const fn = covered.get(p.steps); covered.delete(p.steps); fn?.(); }

export function wake(ctx: Ctx, eco: Store) {
  if (!nightOwed(eco)) return false;
  eco.set(NIGHT, undefined);
  const env = ctx.services.env;
  if (!env?.setTime || env.timeScale <= 0) return false;
  if (env.time < EARLY || env.time > LATE) env.setTime(DAWN);
  return true;
}

export function wakeHere(ctx: Ctx, eco: Store, hud: HudService, live: () => boolean) {
  if (!nightOwed(eco)) return false;
  if ((ctx.services.env?.timeScale ?? 0) <= 0) return wake(ctx, eco);
  void Promise.resolve(hud.fade(1, 0.4)).then(() => { if (live()) wake(ctx, eco); void hud.fade(0, 0.8); });
  return true;
}
