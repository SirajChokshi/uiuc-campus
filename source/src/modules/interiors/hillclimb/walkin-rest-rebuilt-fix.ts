
import type { Entrance } from '../../../core/data.ts';
import { wellOf } from '../climb/sidegrade-well.ts';
import { doorHeight } from '../ewperf/cause-seat-heights.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { isShut } from '../fix/access-garagedoors.ts';
import { isRebuilt } from '../gen/rebuilt.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import { isCirculation } from '../kinds.ts';
import { MOST_TURN, turnOf } from './walkin-fit-way.ts';
import { joiner, search } from './walkin-rest-guided4-fit.ts';
import { carryOver } from './walkin-rest-guided4-way.ts';
import { followRest, layRest, type Wider } from './walkin-rest-room1-lay.ts';
import { endFor } from './walkin-rest-room1-well.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

const DEEPEST = 2, MORE = 6;
const UNFIT = new Set(['reserved', 'stairs', 'elevator', 'pool', 'garage', 'stage']);
const PRIVATE = new Set(['dorm', 'bedroom', 'apartment', 'living', 'storage', 'mechanical', 'kitchen', 'kitchen_pro', 'locker']);
interface Walker { O: unknown; pair(h: { R: Ready; f: Staging['f']; st: Staged; door: Entrance }): Doorway[] }

const mine = new WeakSet<object>();
const same = (a: Entrance, b: Entrance) => a === b || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 0.05;

const order = (a: Entrance, b: Entrance) => +!!b.main - +!!a.main || a.at[0] - b.at[0] || a.at[1] - b.at[1];
const walker = (s: Staging) => { const W = (globalThis as { __inwalk?: Walker }).__inwalk; return W && W.O === s.O ? W : null; };

export const forVehicles = (e: Entrance) => e.door === 'overhead' || /garage|loading/.test(e.kind ?? '');
function vehicleDoor(s: Staging, d: Doorway) {
  if (forVehicles(d.door) || forVehicles(d.e)) return true;
  try { return s.ctx.services.buildings?.drawnLeaves?.(s.R.b.id, d.e.at, [d.out.x, d.out.z])?.leaf === 'overhead'; } catch { return false; }
}

function everywhere<T>(s: Staging, f: (lead: Entrance) => T, none: T): T {
  const { O, R } = s, b = R.b, I = O as unknown as { doors?: Interiors['doors']; drawn?: Interiors['drawn'] };
  const ents = R.ents.filter((e) => e?.at && O.floorBehind(R, e) === s.f).sort(order);
  if (!ents.length) return none;
  if (!I.doors?.query || !O.shown) return f(ents[0]);
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box);
  const list = [...new Set(I.doors.query(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 10))].filter((t) => t.b.id === b.id && !O.passage(b, t.e) && O.site.offers(t) && !O.walled.closed(b, t.e) && !isShut(b.id, t.e));
  if (!list.length) return f(ents[0]);
  I.drawn?.place(list);
  list.sort((p, q) => order(p.e, q.e));
  const host = O as { shown: unknown }, was = host.shown;
  host.shown = new Map(list.map((t) => [t, () => {}]));
  try { return f(ents[0]); } finally { host.shown = was; }
}

export const wider: Wider = {
  pair(s) {
    const W = walker(s);
    return W ? everywhere(s, (door) => W.pair({ R: s.R, f: s.f, st: s.st, door }), []) : s.doors();
  },
  doors(s, first) {
    const W = walker(s), list = first.slice();
    if (W) everywhere(s, () => {
      let n = 0;
      for (const e of s.R.ents.filter((q) => q?.at).sort(order)) {
        if (n >= MORE) break;
        if (forVehicles(e) || list.some((d) => same(d.door, e) || same(d.e, e)) || s.O.floorBehind(s.R, e) !== s.f) continue;
        const x = s.O.exitFor(s.plan, e);
        if (!x || list.some((d) => d.exit === x)) continue;
        n++;
        for (const d of W.pair({ R: s.R, f: s.f, st: s.st, door: e })) if (!list.some((q) => same(q.door, d.door) || same(q.e, d.e))) list.push(d);
      }
    }, undefined);
    return [...list.filter((d) => !d.way.guide), ...list.filter((d) => d.way.guide)];
  },
  leave({ laid, y }, d) {
    const had = laid.get(d.exit) as (ReturnType<typeof doorHeight> & { kind: string }) | undefined;
    if (had && (had.kind !== 'none' || had.ramp || Math.abs(had.inY - y) > 0.005)) return true;
    const told = doorHeight({ exit: d.exit, out: { ...d.out, y: NaN }, in: { ...d.in, y: NaN } });
    return !!told.ramp || told.steps?.n > 0 || Math.abs(told.inY - y) > 0.005 || (!had && Number.isFinite(told.outY));
  },
  refuse(s, { exit, drop, way }) {
    const { plan } = s;
    if (way && vehicleDoor(s, way)) return 'vehicle door';
    const r = plan.rooms[exit.door.a];
    if (!r?.reached) return 'room not reached';
    if (UNFIT.has(r.kind) || r.faces || r.src.home) return `room is ${r.kind}`;
    if (Math.abs(drop) > DEEPEST) return 'too deep for steps';
    const g = way?.way.guide;
    if (g) {
      const [ax, az] = exit.door.at, [ix, iz] = exit.door.n, [x, z] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax + ix, az + iz);
      if (Math.abs(turnOf(g.out, { ...g.in, nx: ox - x, nz: oz - z })) > MOST_TURN) return 'way in turns too far';
    }
    return undefined;
  },
  last({ plan }, { exit, drop, width }, A) {
    const w = search(plan, exit, drop, width, A, joiner(plan, A.others, A.avoid));
    return typeof w === 'string' ? null : w;
  },
  laying({ plan }, w) {
    const x = w.exit, r = plan.rooms[x.door.a], on = x.land && plan.rooms[plan.cellRoom[plan.grid.idx(x.land[0], x.land[1])]];
    mine.add(w);
    if (on && on !== r && isCirculation(on.kind) && (PRIVATE.has(r.kind) || r.src.unit)) w.lands = false;
  },
};

const fix: RestFix = {
  serves: isRebuilt,
  order: 100,
  after: (s) => layRest(s, undefined, wider),
  fitted(d, st) {
    const w = wellOf(st.plan, d.exit);
    if (!w || !mine.has(w)) return;
    if (endFor(w)) followRest(d, st); else carryOver(d, st);
  },
};
export default fix;
