
import type { Building, Entrance } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { cutOf, fitWell } from '../climb/sidegrade-fit.ts';
import { pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Exit } from '../plan.ts';
import { BUILDINGS } from './walkin-rest-guided3-table.ts';
import { HEADROOM, headOf, joins, squeeze } from './walkin-rest-guided3-fit.ts';
import { lift, rehome, slide } from './walkin-rest-guided3-move.ts';
import { freeLanding, keepOpen } from './walkin-rest-guided3-way.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Floor, RestFix, Staging } from './walkin-rest.ts';

const SILL = 0.1;
const UNFIT = new Set(['reserved', 'elevator', 'pool', 'stage']);
const gap = (a: Entrance, b: Entrance) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);

interface Walker { pair(h: { R: Staging['R']; f: Staging['f']; st: Staging['st']; door: Entrance }): Doorway[] }

function doorways(s: Staging): Doorway[] {
  const list = s.doors().slice(), W = (globalThis as { __inwalk?: Walker }).__inwalk;
  if (!W) return list;
  for (const e of s.R.ents) {
    if (!e?.at || list.some((d) => gap(d.door, e) < 0.05)) continue;
    try {
      if (s.O.floorBehind(s.R, e) !== s.f) continue;
      const d = W.pair({ R: s.R, f: s.f, st: s.st, door: e }).find((q) => gap(q.door, e) < 0.05);
      if (d && !list.some((q) => q.exit === d.exit)) list.push(d);
    } catch {   }
  }
  return list;
}

function fitOne(s: Staging, x: Exit, drop: number, width: number): Well | string {
  const plan = s.plan, r = plan.rooms[x.door.a];
  if (!r || UNFIT.has(r.kind) || r.src.home) return `room is ${r?.kind}`;
  const others = wellsOf(plan), avoid = [...s.st.ways.filter((w) => !w.exit).map((w) => w.spot), ...s.st.keep];
  const w = fitWell(plan, x, drop, s.st.stairs, avoid, others, (legs, top) => joins(plan, x, legs, top, others, avoid), width);
  return typeof w === 'string' ? squeeze(plan, x, drop, { stairs: s.st.stairs, avoid, others, width }) : w;
}

const threshold = (ctx: Ctx, b: Building, L: Floor['R']['L'], e: Entrance) => (sillsOf(L)?.find((k) => gap(k.e, e) < 0.05) ?? sillOf(ctx, b, e)).y;

const fix: RestFix = {
  only: Object.keys(BUILDINGS),
  seat(c) {
    const B = BUILDINGS[c.b.id];
    return B?.seat?.(c);
  },
  layout(l) {
    if (l.skipped || l.generated || !BUILDINGS[l.b.id]?.rehome) return;
    rehome(l.b, l.L, l.ents, (e) => { const k = sillOf(l.ctx, l.b, e); return k.drawn ? k.y - l.base : undefined; });
  },
  plan({ ctx, O, R, f, plan, y }) {
    const B = BUILDINGS[R.b.id];
    if ((!B?.slide && !B?.lift) || f.basement || f.level < 0) return;
    const users = new Map<Exit, Entrance[]>();
    for (const e of R.ents) {
      if (!e?.at || O.floorBehind(R, e) !== f || O.passage(R.b, e)) continue;
      const x = O.exitFor(plan, e);
      if (x) users.set(x, [...(users.get(x) ?? []), e]);
    }
    for (const [x, list] of users) {
      const e = list[0], drop = y - threshold(ctx, R.b, R.L, e), r = plan.rooms[x.door.a], cut = cutOf(x);
      if (Math.abs(drop) <= SILL || !cut || UNFIT.has(r.kind)) continue;
      if (B.lift && drop < 0 && !headOf(cut, drop, r.h)) lift(plan, R.L, r, Math.ceil((-drop + HEADROOM + 0.25) * 10) / 10);
      if (B.slide && list.length === 1) {
        const k = sillOf(ctx, R.b, e), width = Math.min(x.door.w, Math.max(0.9, e.width ?? x.door.w));
        slide(plan, x, plan.frame.toLocal(k.x, k.z), () => typeof fitWell(plan, x, drop, [], [], [], () => true, width) !== 'string');
      }
    }
  },
  fitted: freeLanding,
  *after(s) {
    if (s.f.basement || s.f.level < 0) return;
    const list = doorways(s).filter((d) => !wellOf(s.plan, d.exit) && Math.abs(s.y - d.out.y) > SILL);
    if (!list.length) return;
    const pins: [Entrance, Exit][] = [];
    for (const e of s.R.ents) { const x = e?.at && s.O.exitFor(s.plan, e); if (x) pins.push([e, x]); }
    for (const d of list) pins.push([d.door, d.exit]);
    pinExits(s.plan, pins);
    list.sort((a, b) => Math.abs(s.y - b.out.y) - Math.abs(s.y - a.out.y));
    for (const d of list) {
      yield;
      const w = fitOne(s, d.exit, s.y - d.out.y, d.width);
      if (typeof w === 'string') s.laid.set(d.exit, { outY: d.out.y, inY: s.y, steps: { n: 0, riser: 0, tread: 0 }, kind: 'none', why: w });
      else { layWells(s, [w]); keepOpen(w); }
    }
  },
};
export default fix;
