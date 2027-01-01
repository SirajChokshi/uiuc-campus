import type { XZ } from '../../../../core/data.ts';
import type { Rng, Roads } from '../../packs/jobs/roads.ts';

type Planner<C> = (roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean) => C | null;

export function steady<C extends { rng: Rng }>(plan: Planner<C>, asked: () => string = () => ''): Planner<C> {
  const laid = new WeakMap<Roads, Map<string, C>>();
  return (roads, from, level, rng, rough) => {
    if (rough) return plan(roads, from, level, rng, rough);
    const start = roads.origin(from);
    if (!start) return plan(roads, from, level, rng, rough);
    const key = [rng(), rng(), level, ...from.map(Math.round), ...start.lane.map(Math.round), asked()].join();
    let mine = laid.get(roads);
    if (!mine) laid.set(roads, (mine = new Map()));
    const was = mine.get(key);
    if (was) return { ...was, rng };
    const c = plan(roads, from, level, rng, rough);
    if (c) {
      mine.set(key, c);
      if (mine.size > 6) mine.delete(mine.keys().next().value!);
    }
    return c;
  };
}
