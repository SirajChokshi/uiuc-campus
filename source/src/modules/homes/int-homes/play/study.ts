import type { Ctx } from '../../../../core/types.ts';
import type { MenuItem } from '../../../hud/api.ts';

export const POINTS = 10, SESSIONS = 3;
export const OUTING = 20;

const hours = (n: number) => `${n} ${n === 1 ? 'hour' : 'hours'}`;

export function studyItem(ctx: Ctx, pass: (hours: number, done: () => string) => void): MenuItem {
  const f = ctx.state.flags, num = (k: string) => Number(f[`homes.${k}`]) || 0;
  const standing = () => { const A = ctx.services.activities; return A?.addReputation && A.reputation ? A.reputation.points : null; };
  const left = (rep: number) => (rep - num('studyMark') >= OUTING ? SESSIONS : Math.max(0, SESSIONS - num('studyRun')));
  const rep = standing(), other = ctx.services.activities?.studyDetail?.(num('studied')), so = other ?? `${hours(num('studied'))} so far`;
  const detail = rep === null ? so : left(rep) > 0 ? `+${POINTS} reputation · ${so}` : other ?? `No reputation until you earn some out on campus · ${so}`;
  return {
    label: 'Study for an hour', detail,
    run: () => pass(1, () => {
      const n = (f['homes.studied'] = num('studied') + 1), said = ctx.services.activities?.study?.(n), total = said ?? `You've studied ${hours(n)} in total.`;
      const before = standing();
      if (before === null) return total;
      const k = left(before);
      if (k <= 0) return said ?? `You've crammed enough for now. ${total}`;
      ctx.services.activities.addReputation?.(POINTS, '');
      const after = standing() ?? before;
      f['homes.studyRun'] = SESSIONS - k + 1; f['homes.studyMark'] = after;
      return after > before ? `+${after - before} reputation. ${total}` : total;
    }),
  };
}
