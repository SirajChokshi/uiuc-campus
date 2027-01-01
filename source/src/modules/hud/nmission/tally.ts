import type { ActivityInfo } from '../../activities/api.ts';

const DONE = 'activities.done.', street = (id: string) => id.startsWith('encounters-');

export function tally(list: readonly ActivityInfo[], flags: Record<string, unknown> | undefined, counted: number): [string, string][] {
  let total = 0, met = 0;
  for (const k in flags) {
    const n = flags[k];
    if (!k.startsWith(DONE) || typeof n !== 'number' || !(n > 0)) continue;
    total += n;
    if (street(k.slice(DONE.length))) met += n;
  }
  total = Math.max(total, counted, list.reduce((t, a) => t + (a.completions ?? 0), 0));
  const fixed = list.filter((a) => !street(a.id));
  if (!fixed.length) return [['Activities completed', String(total)]];
  return [['Activities completed', `${fixed.filter((a) => a.done).length} / ${fixed.length}`], ['Total wins', String(total)], ['Street encounters won', String(met)]];
}
