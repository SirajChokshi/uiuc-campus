import { peaceful } from '../../../core/peaceful.ts';
import type { Ctx } from '../../../core/types.ts';
import { actShown, goalHidden } from './block.ts';
import { borrowWords } from './borrow.ts';

interface Host { toast(t: string, sec?: number, over?: boolean): void; banner(title: string, sub?: string, tone?: string): unknown }

const RUN = /\b(mission|activity|job|objective|checkpoint|failed|passed|complete|completed|abandoned|try again|retry|round|time.s up|you lost|you won|victory|defeat|bonus|reward|level \d|next)\b/i;
const AFTER = 2;

export const runNotice = (t: string) => RUN.test(t);

export function calmNotices(host: object, ctx: Ctx) {
  if (!peaceful()) return;
  const o = host as Host, toast = o.toast.bind(o), banner = o.banner.bind(o);
  let ended = -Infinity;
  const hidden = () => goalHidden(ctx.services.activities);
  const hush = () => hidden() || (ctx.time - ended < AFTER && ctx.time >= ended && !ctx.services.activities?.active);
  ctx.events.on('activity:end', ({ activity }) => {
    if (activity && !actShown(ctx.services.activities, activity)) ended = ctx.time;
  });
  o.toast = (t, sec, over) => { if (!over && t && runNotice(t) && hush()) return; toast(borrowWords(t), sec, over); };
  o.banner = (t, sub, tone) => (t && runNotice(`${t} ${sub ?? ''}`) && hush() ? undefined : banner(borrowWords(t), sub && borrowWords(sub), tone));
}
