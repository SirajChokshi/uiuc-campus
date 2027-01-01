import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Path } from '../../graph.ts';
import type { Area, Clearing, QuestSet } from '../api.ts';
import { offered } from '../hooks.ts';

export function corridor(path: Path, r: number, from = 0, to = path.length): Area {
  const pts: XZ[] = [], n = Math.max(1, Math.ceil((to - from) / 20));
  for (let i = 0; i <= n; i++) pts.push(path.sample(from + ((to - from) * i) / n).at);
  return { path: pts, r };
}

export function thinning(ctx: Ctx, traffic: number, people = 1, buses = false): Clearing | null {
  const has = offered(ctx), c: Clearing = {};
  if (traffic < 1) { if (has.traffic) c.traffic = traffic; else if (traffic <= 0.5) c.traffic = 'closed'; }
  if (people < 1 && has.peds) c.people = people;
  if (buses || c.traffic === 'closed') c.buses = buses;
  return c.traffic === undefined && c.people === undefined && !c.buses ? null : c;
}

export function thin(ctx: Ctx, set: QuestSet, path: Path, traffic: number, people = 1, buses = false) {
  const c = thinning(ctx, traffic, people, buses);
  if (c) set.clear(c, corridor(path, 14, 0, path.length));
}
