
import type { XZ } from '../../../core/data.ts';
import { fitWell } from '../climb/sidegrade-fit.ts';
import { GUARDED, guarded, type Well } from '../climb/sidegrade-well.ts';
import type { Stair } from '../furnish.ts';
import { inRect, inset, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Exit, Plan } from '../plan.ts';
import { aslantWell } from './walkin-rest-shell4-slant.ts';

const UNFIT = new Set(['reserved', 'stairs', 'elevator', 'pool', 'stage']);
const PRIVATE = new Set(['dorm', 'bedroom', 'apartment', 'living', 'storage', 'mechanical', 'kitchen', 'kitchen_pro', 'locker']);

export interface Ask { exit: Exit;   drop: number; width: number }

function joiner(plan: Plan, avoid: readonly XZ[], others: readonly Well[]) {
  const g = plan.grid, cell = g.cell * g.cell;
  const cellsOf = (legs: readonly Rect[]) => {
    const out: number[] = [];
    for (const l of legs) { const r = inset(l, -0.3); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  };
  const fenced = others.filter(guarded), taken = cellsOf(fenced.flatMap((w) => w.legs));
  const start = (p: XZ) => plan.nearest(p[0], p[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]);
  return (legs: Rect[], top: XZ) => {
    const cells = [...taken, ...cellsOf(legs)], was = cells.map((k) => plan.block[k]);
    for (const k of cells) plan.block[k] = 1;
    const from = start(top);
    let ok = from >= 0;
    if (ok) {
      const mine = plan.flood([from]), rest = plan.starts().filter((k) => plan.free(k));
      const all = plan.flood([...rest, from, ...fenced.map((w) => start(w.top)).filter((k) => k >= 0)]);
      const before = new Int32Array(plan.rooms.length), after = new Int32Array(plan.rooms.length);
      let lost = 0, got = 0;
      for (let k = 0; k < g.n; k++) {
        if (!plan.reach[k] || plan.block[k]) continue;
        before[plan.cellRoom[k]]++;
        if (all[k]) after[plan.cellRoom[k]]++; else lost++;
        if (mine[k]) got++;
      }
      ok = lost * cell < 6 && got * cell > 4;
      for (let i = 0; ok && i < before.length; i++) if (before[i] && after[i] < before[i] * 0.8) ok = false;
      const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.0, (q) => !!plan.reach[q]); return k < 0 || !!all[k]; };
      if (ok) ok = plan.links.every((l) => held(l.spot)) && avoid.every(held);
      if (ok) ok = plan.exits.every((e) => {
        const p: XZ = [e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8];
        return others.some((w) => w.exit === e) || legs.some((l) => inRect(l, p[0], p[1])) || held(p);
      });
      if (ok && rest.length && !rest.some((k) => mine[k]) && !plan.wings.length) ok = false;
    }
    for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i];
    return ok;
  };
}

export function* fitAll(plan: Plan, asks: readonly Ask[], stairs: Stair[], avoid: XZ[], had: readonly Well[], left: Map<Exit, string>): Generator<void, Well[]> {
  const wells: Well[] = [];
  const order = [...asks].sort((a, b) => +(Math.abs(b.drop) > GUARDED) - +(Math.abs(a.drop) > GUARDED) || +!!b.exit.out.main - +!!a.exit.out.main || Math.abs(b.drop) - Math.abs(a.drop));
  for (const ask of order) {
    const { exit, drop, width } = ask, room = plan.rooms[exit.door.a];
    if (!room?.reached) { left.set(exit, 'room not reached'); continue; }
    if (UNFIT.has(room.kind) || room.faces || room.src.home) { left.set(exit, `room is ${room.kind}`); continue; }
    const others = [...had, ...wells], joins = joiner(plan, avoid, others);
    let w = fitWell(plan, exit, drop, stairs, avoid, others, joins, width);
    if (w === 'slanted wall') w = aslantWell(plan, exit, drop, width, stairs, others) ?? w;
    if (typeof w === 'string') left.set(exit, w);
    else {
      const on = exit.land && plan.rooms[plan.cellRoom[plan.grid.idx(exit.land[0], exit.land[1])]];
      if (on && on !== room && isCirculation(on.kind) && (PRIVATE.has(room.kind) || room.src.unit)) w.lands = false;
      wells.push(w);
    }
    yield;
  }
  return wells;
}
