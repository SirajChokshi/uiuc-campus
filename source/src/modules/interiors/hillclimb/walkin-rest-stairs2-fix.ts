

import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { addWells } from '../climb/sidegrade.ts';
import { fitWell } from '../climb/sidegrade-fit.ts';
import { keepWells, pinExits, pinnedExit, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { seatedOf, sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { headroom, shiftStack } from '../ewperf/cause-seat-stack.ts';
import { inRect, inset, type Rect } from '../geom.ts';
import { clearHeight, groundFloor, type Exit, type Plan } from '../plan.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Choice, Floor, Layout, RestFix, Staging } from './walkin-rest.ts';
import { HEADROOM, layFlight } from './walkin-rest-stairs2-fit.ts';
import { hasLocal, LOCAL, localFlight, makeRoom } from './walkin-rest-stairs2-local.ts';

const MIDWAY = ['osm:way/151319477', 'osm:way/151319468', 'osm:way/275771389'];
const KEPT = ['osm:way/562938691', 'osm:way/245487805', 'osm:way/175621701'];

const SILL = 0.1;
const TALLER = new Set(['osm:way/562938691', ...Object.keys(LOCAL)]);
const OVER = 2.1, SLAB = 0.2;

export function midway(ys: readonly number[], want: number) {
  if (!ys.length || ys.every((y) => Math.abs(y - want) <= SILL)) return undefined;
  const lo = Math.min(...ys), hi = Math.max(...ys);
  return hi - lo <= 2 * SILL ? (lo + hi) / 2 : undefined;
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function liftUpper({ L, generated, base }: Layout) {
  const f = groundFloor(L), i = L.floors.indexOf(f), next = L.floors[i + 1], doors = sillsOf(L);
  if (!next || !doors?.length) return;
  const high = Math.max(...doors.map((d) => d.y)) - (base + f.y);
  if (high <= SILL || clearHeight(L, i, generated) - 0.06 - high >= HEADROOM) return;
  const by = f.y + high + OVER + SLAB - next.y;
  if (by <= 0) return;
  const upper = { ...L, floors: L.floors.slice(i + 1) }, go = Math.min(by, headroom(upper, generated));
  if (go < 0.01) return;
  const took = shiftStack(upper, generated, go);
  for (const q of upper.floors) {
    const was = seatedOf(q), all = (was?.by ?? 0) + (took.get(q.level) ?? 0);
    if (was) (q as InteriorFloor & { seated?: typeof was }).seated = { ...was, by: all, low: was.low && all < 0 };
  }
}

function raiseCeilings({ R, O, f, plan, y }: Floor) {
  if (f !== groundFloor(R.L)) return;
  const next = R.L.floors[plan.index + 1];
  if (!next) return;
  const most = next.y - f.y - SLAB;
  for (const d of sillsOf(R.L) ?? []) {
    const high = d.y - y, x = high > SILL ? O.exitFor(plan, d.e) : undefined, r = x && plan.rooms[x.door.a];
    if (r && r.h - 0.06 - high < HEADROOM) r.h = Math.max(r.h, Math.min(most, high + OVER));
  }
}

function joiner(plan: Plan, avoid: XZ[]) {
  const g = plan.grid, area = g.cell * g.cell;
  const cells = (legs: readonly Rect[]) => {
    const out: number[] = [];
    for (const l of legs) { const r = inset(l, -0.3); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  };
  return (legs: Rect[], top: XZ) => {
    const old = wellsOf(plan), all = cells([...old.flatMap((w) => w.legs), ...legs]), was = all.map((k) => plan.block[k]);
    for (const k of all) plan.block[k] = 1;
    const from = (p: XZ) => plan.nearest(p[0], p[1], 1.2, (k) => plan.free(k) && !!plan.reach[k]);
    const start = from(top);
    let ok = start >= 0;
    if (ok) {
      const rest = plan.starts().filter((k) => plan.free(k)), tops = old.map((w) => from(w.top)).filter((k) => k >= 0);
      const mine = plan.flood([start]), now = plan.flood([...rest, ...tops, start]);
      const before = new Int32Array(plan.rooms.length), after = new Int32Array(plan.rooms.length);
      let lost = 0, got = 0;
      for (let k = 0; k < g.n; k++) {
        if (!plan.reach[k] || plan.block[k]) continue;
        before[plan.cellRoom[k]]++;
        if (now[k]) after[plan.cellRoom[k]]++; else lost++;
        if (mine[k]) got++;
      }
      ok = lost * area < 8 && got * area > 3;
      for (let i = 0; ok && i < before.length; i++) if (before[i] && after[i] < before[i] * 0.75) ok = false;
      const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.0, (q) => !!plan.reach[q]); return k < 0 || !!now[k]; };
      if (ok) ok = plan.links.every((l) => held(l.spot)) && avoid.every(held);
      if (ok && rest.length && !rest.some((k) => mine[k]) && !plan.wings.length) ok = false;
    }
    for (let i = all.length - 1; i >= 0; i--) plan.block[all[i]] = was[i];
    return ok;
  };
}

function snapshot({ plan, st }: Staging) {
  const items = plan.items, block = plan.block.slice(), reach = plan.reach, folk = st.laid?.npcs?.slice() ?? [];
  const exits = plan.exits.map((e) => ({ e, spot: e.spot, land: e.land, look: e.look })), spots = plan.rooms.map((r) => r.spot);
  return () => {
    plan.items = items; plan.block.set(block); plan.reach = reach;
    st.laid?.npcs?.splice(0, st.laid.npcs.length, ...folk);
    for (const { e, spot, land, look } of exits) { e.spot = spot; if (land) e.land = land; if (look) e.look = look; }
    plan.rooms.forEach((r, i) => { r.spot = spots[i]; });
  };
}
const untouched = new WeakMap<Plan, () => void>();

function relay(s: Staging) {
  const undo = untouched.get(s.plan), old = wellsOf(s.plan);
  if (!undo) return;
  untouched.delete(s.plan);
  const mine = new Map<Well, Well>();
  for (const w of old) { const m = localFlight(s.plan, w.exit, w.drop); if (m) mine.set(w, m); }
  if (!mine.size) return;
  undo();
  keepWells(s.plan, []);
  addWells(s.plan, old.filter((w) => !mine.has(w)), { stairs: s.st.stairs, ways: s.st.ways, keep: s.st.keep, npcs: s.st.laid?.npcs });
  layWells(s, [...mine.values()]);
}

function* lay(s: Staging): Generator<void, void> {
  const { plan, y, st, R, O, ctx } = s;
  if (s.f.basement || s.f.level < 0 || !plan.exits.length) return;
  relay(s);
  const known = sillsOf(R.L) ?? [];
  const outOf = (e: Entrance, to: Entrance = e) => (known.find((k) => k.e === e || gap(k.e.at, e.at) < 0.05) ?? sillOf(ctx, R.b, e, to)).y;
  const todo = new Map<Exit, { outY: number; width: number }>();
  for (const [x, L] of s.laid) if (L.kind === 'none') todo.set(x, { outY: L.outY, width: x.door.w });
  const doors = s.doors(), paired = new Set(doors.map((d) => d.exit));
  for (const d of doors) {
    const t = todo.get(d.exit);
    if (t) { t.width = d.width; continue; }
    if (s.laid.has(d.exit) || wellOf(plan, d.exit)) continue;
    const outY = outOf(d.door, d.e), a = Math.abs(y - outY);
    if (a > SILL) todo.set(d.exit, { outY, width: d.width });
  }
  if (!todo.size) return;
  const pins: [Entrance, Exit][] = [];
  for (const e of R.ents) { const x = e?.at && (pinnedExit(plan, e) ?? O.exitFor(plan, e)); if (x) pins.push([e, x]); }
  for (const d of doors) if (!pins.some(([e]) => gap(e.at, d.door.at) < 0.01)) pins.push([d.door, d.exit]);
  pinExits(plan, pins);

  const avoid = st.ways.filter((w) => !w.exit).map((w) => w.spot), joins = joiner(plan, avoid);
  const order = [...todo].sort(([a, m], [b, n]) => +!!b.out.main - +!!a.out.main || Math.abs(y - n.outY) - Math.abs(y - m.outY));
  for (const [x, { outY, width }] of order) {
    yield;
    const drop = y - outY, room = plan.rooms[x.door.a];
    if (!room?.reached || Math.abs(drop) > 1.5) continue;
    const others = wellsOf(plan);
    let w = localFlight(plan, x, drop) ?? layFlight(plan, x, drop, width, { stairs: st.stairs, others, avoid, joins });
    if (!w && !s.laid.has(x)) { const f: Well | string = fitWell(plan, x, drop, st.stairs, avoid, others, joins, width); if (typeof f !== 'string') w = f; }
    if (!w) continue;
    const on = x.land && plan.rooms[plan.cellRoom[plan.grid.idx(x.land[0], x.land[1])]];
    if (on && on !== room && room.src.unit) w.lands = false;
    const undo = snapshot(s);
    layWells(s, [w]);
    const now = new Set(s.doors().map((d) => d.exit));
    if ([...paired].every((e) => now.has(e))) continue;
    keepWells(plan, [...others]);
    undo();
    const none = { outY, inY: y, steps: { n: 0, riser: 0, tread: 0 } };
    s.laid.set(x, { ...none, kind: 'none', why: 'would shut a door' });
    tellDoorHeight(x, none);
  }
}

const fix: RestFix = {
  only: [...MIDWAY, ...KEPT, ...Object.keys(LOCAL)],
  seat(c: Choice) { return MIDWAY.includes(c.b.id) ? midway(c.doors.filter((d) => d.drawn).map((d) => d.y), c.want) : undefined; },
  ready(l) {
    if (!TALLER.has(l.b.id)) return;
    const f = groundFloor(l.L);
    makeRoom(l.b.id, f, l.b.polygon, sillsOf(l.L) ?? [], l.base + f.y);
    liftUpper(l);
  },
  plan(f) { if (TALLER.has(f.R.b.id)) raiseCeilings(f); },
  before(s) { if (hasLocal(s.plan)) untouched.set(s.plan, snapshot(s)); },
  after: lay,
};
export default fix;
