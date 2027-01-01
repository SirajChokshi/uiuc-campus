import type { Context } from '../../../core/keys/scheme.ts';
import { addSlices, slicesFor, type Slice } from '../../../core/keys/wheel.ts';
import { peaceful } from '../../../core/peaceful.ts';
import type { Ctx } from '../../../core/types.ts';
import { borrowJudge, borrowSlices } from './borrow.ts';
import { filteredRadio, judgeWith, sliceMay } from './filter.ts';
import { settleRing } from './fill.ts';
import { wheelJudge } from './judge.ts';
import { ownSlices } from './own.ts';

let drop: (() => void) | null = null;

export function startPeacefulWheel(ctx: Ctx) {
  if (!peaceful()) return () => {};
  drop?.();
  const judge = wheelJudge(ctx, (list, c, page) => settleRing(ctx, list, c, page));
  judgeWith(borrowJudge(judge, ctx));
  drop = addSlices((c, page) => (page === 'actions' ? [...borrowSlices(ctx, c), ...ownSlices(ctx, c)] : []));
  judge.listen();
  return judge.listen;
}

export const wheelContext = (c: Context): Context => (c === 'fight' && peaceful() ? 'foot' : c);

export function chosenNow(s: Slice, c: Context, read: (c: Context, page: 'actions' | 'radio' | 'pack') => Slice[] = slicesFor): Slice | null {
  if (!peaceful()) return s;
  if (s.id === 'next-station' && s.act === 'radio') {
    const list = read(c, 'radio');
    if (!filteredRadio()) return s;
    const stations = list.filter((q) => q.id.startsWith('station:') && !q.off);
    if (!stations.length) return null;
    return stations[(stations.findIndex((q) => q.on) + 1) % stations.length];
  }
  if (!sliceMay(s)) return null;
  for (const page of ['actions', 'radio', 'pack'] as const) {
    const now = read(c, page).find((q) => q.id === s.id);
    if (now) return now.off || !sliceMay(now) || !sliceMay(s) ? null : s;
  }
  return null;
}
