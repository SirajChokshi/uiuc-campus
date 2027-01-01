import type { Icon } from '../../../icons.ts';
import { hardness, mix } from '../../../packs/jobs/rules.ts';
import type { Recipe, SpotSpec, StakesSpec, Threat, VictimSpec } from '../api.ts';
import { FREE_AT, type Sim } from '../sim/sim.ts';

export interface Note {
  bar: string;
  goal: string;
  why: string;
  icon?: Icon;
  over?: number;
  won?: string; lost?: string;
  cheer?: string; groan?: string;
}

export const noteOf = (s: { extra?: Record<string, any> } | undefined): Note | undefined => s?.extra?.triage;

export const SWITCH = 1;
const FAR = 1.12;
const HELD = 0.5;

export const margin = (level: number) => mix(5.2, 3.8, hardness(level));

export function sized(s: SpotSpec, cost: number, lit: number, rescue = false): SpotSpec {
  return { ...s, lit, tough: cost / (lit - (rescue ? FREE_AT : 0.06)) };
}

export function planned(r: Recipe, t: StakesSpec | VictimSpec) {
  if ('blockers' in t) return t.blockers.reduce((n, b) => n + Math.max(0, (r.spots[b].lit ?? 0) - FREE_AT) * r.spots[b].tough, 0);
  const s = r.spots[t.at];
  return Math.max(0, (s.lit ?? 0) - 0.06) * s.tough;
}

export function schedule(r: Recipe, order: (StakesSpec | VictimSpec)[], spare: number) {
  let t = 0, last = 0;
  for (const o of order) {
    const cost = planned(r, o) * FAR;
    t += SWITCH;
    o.fuse = Math.round(Math.max(last + 1, t + cost * HELD + spare * (last ? 0.8 : 1)) * 10) / 10;
    last = o.fuse;
    t += cost;
  }
  r.victims = order.filter((o): o is VictimSpec => 'blockers' in o);
  r.stakes = order.filter((o): o is StakesSpec => !('blockers' in o));
  return r;
}

export interface Ranked extends Threat { note?: Note; hopeless: boolean }

export function rank(sim: Sim, on = -1): Ranked[] {
  const list: Ranked[] = sim.threats().filter((t) => t.what === 'victim' || t.what === 'stakes').map((t) => {
    const spec = t.what === 'victim' ? sim.victims[t.who!] : sim.stakes.find((s) => s.at === t.at && s.state === 'live');
    return { ...t, note: noteOf(spec), hopeless: false };
  });
  if (list.length > 4) return list;
  let best: Ranked[] = [], score = -1;
  const walk = (done: Ranked[], spent: number) => {
    const worth = done.reduce((n, t) => n + (t.what === 'victim' ? 1.01 : 1), 0);
    if (worth > score) { score = worth; best = done; }
    for (const t of list) {
      if (done.includes(t)) continue;
      const start = spent + (t.at === on && !done.length ? 0 : 0.3);
      if (start + t.cost * HELD * 0.85 > t.left) continue;
      walk([...done, t], start + t.cost);
    }
  };
  walk([], 0);
  return [...best, ...list.filter((t) => !best.includes(t)).map((t) => ({ ...t, hopeless: true }))];
}

export function next(sim: Sim, on = -1) {
  const top = rank(sim, on)[0];
  if (top && !top.hopeless) return top.at;
  if (on >= 0 && sim.cells[on]?.lit) return on;
  return sim.cells.filter((c) => c.lit).sort((a, b) => sim.cost(a.i) - sim.cost(b.i))[0]?.i ?? -1;
}
