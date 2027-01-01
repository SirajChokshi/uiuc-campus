
import type { Road } from '../core/data.ts';
import type { Edge, GNode } from '../modules/world/graph.ts';
import * as Game from '../modules/world/signals.ts';
import type { Controller, Signals } from '../modules/world/signals.ts';

export type Coordinate = (list: Controller[], byNode: Map<GNode, Controller>, gap: number) => void;

const offered = (Game as unknown as { coordinate?: Coordinate }).coordinate;

function alone(c: Controller) {
  const top: number[] = [];
  for (const [e, k] of c.phase) top[k] = Math.max(top[k] ?? 0, e.rank);
  const own: number[] = top.map((r) => (r >= 6 ? 24 : r >= 5 ? 20 : r >= 4 ? 16 : 12));
  if (own.length === 1) own.push(8);
  return own.length === c.green.length && own.every((g, k) => g === c.green[k]);
}

export function retime(sig: Signals, roads: readonly Road[], coordinate: Coordinate | undefined = offered): number {
  if (typeof coordinate !== 'function' || !sig.list.length || !sig.list.every(alone)) return 0;
  const tags = new Map<string, Record<string, string>>();
  for (const r of roads) if (r?.tags) tags.set(r.id, r.tags);
  const lent: [Edge, Edge['tags']][] = [];
  for (const c of sig.list) for (const e of c.phase.keys()) {
    const t = tags.get(e.road.id);
    if (t) { lent.push([e, e.tags]); e.tags = { ...t, ...e.tags }; }
  }
  const was = sig.list.map(({ green, cycle, offset }) => ({ green, cycle, offset }));
  try { coordinate(sig.list, sig.byNode, Game.YELLOW + Game.ALL_RED); } catch (e) {
    console.warn('[signals] kept the baked timing;', e);
    sig.list.forEach((c, i) => Object.assign(c, was[i]));
    return 0;
  } finally { for (let i = lent.length - 1; i >= 0; i--) lent[i][0].tags = lent[i][1]; }
  return sig.list.filter((c, i) => c.green !== was[i].green || c.offset !== was[i].offset).length;
}
