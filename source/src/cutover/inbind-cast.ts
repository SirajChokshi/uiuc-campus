

const ROLES: Record<string, number> = { student: 0.45, casual: 0.25, staff: 0.25, athlete: 0.05 };
const FEATURED = 3, SERVING = 4, SERVES = /food|cook|chef|barista|waiter|server/;
const FAMILY = 6;
export const USUAL_SHARE = 0.06;
export const MAKES = 6;

export interface Look<M> { m: M; role: string; featured: boolean; make: string; cost: number; here: boolean; job?: string; family?: boolean }
export interface Make<M> { key: string; share: number; pick: Look<M> }

export function makes<M>(looks: Look<M>[], most = MAKES): Make<M>[] {
  const total = new Map<string, number>();
  const w = (l: Look<M>) => (l.family ? FAMILY * FEATURED : l.featured ? FEATURED : 1) * (l.role === 'staff' && SERVES.test(l.job ?? '') ? SERVING : 1);
  const roles = (l: Look<M>) => (l.family ? ['student', 'casual'] : ROLES[l.role] ? [l.role] : []);
  const worn = looks.filter((l) => roles(l).length);
  for (const l of worn) for (const r of roles(l)) total.set(r, (total.get(r) ?? 0) + w(l));
  let all = 0;
  for (const r of total.keys()) all += ROLES[r];
  const by = new Map<string, Make<M>>();
  for (const l of worn) {
    let share = 0;
    for (const r of roles(l)) share += (ROLES[r] / all) * (w(l) / total.get(r)!);
    const g = by.get(l.make);
    if (!g) { by.set(l.make, { key: l.make, share, pick: l }); continue; }
    g.share += share;
    if (+l.here - +g.pick.here > 0 || (l.here === g.pick.here && l.cost < g.pick.cost)) g.pick = l;
  }
  return [...by.values()].filter((g) => g.share >= USUAL_SHARE).sort((a, b) => b.share - a.share).slice(0, most);
}

export function makeOf(path: string | undefined, draws: unknown, draped: boolean, family = false) {
  if (family) return 'family';
  const from = (path ?? '').split('/').slice(0, -2).join('/');
  return `${from}|${typeof draws === 'number' ? Math.min(draws, 4) : 0}|${+draped}`;
}

export class Shares<K> {
  private of = new Map<K, number>();
  add(keys: Iterable<K>, share: number) { for (const k of new Set(keys)) this.of.set(k, (this.of.get(k) ?? 0) + share); }
  get(k: K) { return this.of.get(k) ?? 0; }
  usual(k: K) { return this.get(k) >= USUAL_SHARE; }
}
