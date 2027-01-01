import type { Ctx } from '../../../core/types.ts';
import type { Economy } from '../store.ts';

export const STUDY = { share: 0.25, most: 40 };
const KEY = 'prepared';
const hours = (n: number) => `${n} hour${n === 1 ? '' : 's'}`;
const bonus = `+${STUDY.share * 100}% pay on your next activity`;

export function studyDetail(eco: Economy, studied: number) {
  if (eco.num(KEY)) return `Well prepared · ${bonus}`;
  return studied ? `${bonus} · ${hours(studied)} so far` : bonus;
}

export function study(eco: Economy, studied: number) {
  const total = `You've studied ${hours(studied)} in total.`;
  if (eco.num(KEY)) return `${total} You're still well prepared.`;
  eco.set(KEY, 1);
  return `${total} Well prepared: ${bonus}.`;
}

export function rewardStudy(ctx: Ctx, eco: Economy) {
  ctx.events.on('activity:result', ({ activity, pay }) => {
    if (!eco.num(KEY) || activity.kind === 'intro' || !(pay > 0)) return;
    const extra = Math.max(1, Math.min(STUDY.most, Math.round(pay * STUDY.share)));
    eco.set(KEY, undefined);
    queueMicrotask(() => { eco.earn(extra, 'Well prepared'); eco.hud.toast(`Well prepared! +$${extra} for studying`, 3); });
  });
}
