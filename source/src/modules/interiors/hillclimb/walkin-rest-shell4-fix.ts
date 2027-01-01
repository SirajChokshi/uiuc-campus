
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import { bevelsOf, keepBevels, keepWells, pinExits, wellsOf, type Bevel, type Well } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { moveFloors, seatedOf, type Seated } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Exit } from '../plan.ts';
import { exitBehind } from './walkin-kinds-rules.ts';
import { layWells } from './walkin-rest-run.ts';
import { SHELLS, type Shell, type Sill } from './walkin-rest-shell4-doors.ts';
import { fitAll, type Ask } from './walkin-rest-shell4-steps.ts';
import { followOver } from './walkin-rest-shell4-way.ts';
import type { Layout, RestFix, Staging } from './walkin-rest.ts';

const LEVEL = 0.05, SILL = 0.1;
const FURTHEST = 2;
const NEAR = 0.5;
const NONE = { n: 0, riser: 0, tread: 0 };

const gap = (a: XZ, s: Sill) => Math.hypot(a[0] - s[0], a[1] - s[1]);
const sillFor = (S: Shell, e: Entrance) => S.doors.find((s) => gap(e.at, s) < NEAR);

export function seatAt({ ctx, b, L, generated, base }: Pick<Layout, 'ctx' | 'b' | 'L' | 'generated' | 'base'>, S: Shell) {
  const f = L.floors.find((q) => !q.basement) ?? L.floors[0];
  if (!f || seatedOf(f)) return;
  const by = S.floor - (base + f.y);
  if (Math.abs(by) < 0.005 || Math.abs(by) > FURTHEST) return;
  if (by < 0 || L.floors.every((q) => q.basement || q.stack)) { moveFloors(ctx, b, L, generated, by); return; }
  moveFloors(ctx, b, L, generated, 0);
  for (const q of L.floors as (InteriorFloor & { seated?: Seated })[]) { q.y += by; if (q.seated) q.seated.by = by; }
}

function snapshot(s: Staging) {
  const plan = s.plan, npcs = s.st.laid?.npcs, items = plan.items, block = plan.block.slice(), reach = plan.reach, folk = npcs?.slice() ?? [], had = [...wellsOf(plan)];
  const exits = plan.exits.map((e) => ({ e, spot: e.spot, land: e.land, look: e.look })), spots = plan.rooms.map((r) => r.spot);
  return () => {
    keepWells(plan, had);
    plan.items = items; plan.block.set(block); plan.reach = reach;
    npcs?.splice(0, npcs.length, ...folk);
    for (const { e, spot, land, look } of exits) { e.spot = spot; if (land) e.land = land; if (look) e.look = look; }
    plan.rooms.forEach((r, i) => { r.spot = spots[i]; });
  };
}

export function* layAt(s: Staging, S: Shell): Generator<void, void> {
  const { O, R, f, plan, y, st } = s, id = R.b.id;
  if (f.under?.length || R.units.length || st.homes.length) return;
  const exitOf = (e: Entrance) => exitBehind(O.site, O.heroes, id, st, e, O.exitFor(plan, e), (x, z) => O.ground(x, z));
  const shut = O.walled.exits(R.b, plan, (e) => st.ways.some((w) => w.exit === e));
  const asks: Ask[] = [], bevels: Bevel[] = [...bevelsOf(plan)], pins: [Entrance, Exit][] = [], done = new Set<Exit>(wellsOf(plan).map((w) => w.exit));
  for (const e of R.ents) {
    if (!e?.at || O.floorBehind(R, e) !== f) continue;
    const usual = O.exitFor(plan, e);
    if (usual) pins.push([e, usual]);
    const sill = sillFor(S, e), exit = sill && exitOf(e);
    if (!sill || !exit || done.has(exit) || shut.has(exit) || st.ways.some((w) => w.exit === exit)) continue;
    done.add(exit);
    const outY = sill[2], drop = y - outY, a = Math.abs(drop);
    s.laid.set(exit, { outY, inY: y, steps: NONE, kind: a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none' });
    if (a > SILL) { asks.push({ exit, drop, width: sill[3] }); continue; }
    tellDoorHeight(exit, { outY, inY: y, steps: NONE });
    const cut = drop < -LEVEL ? cutOf(exit) : undefined;
    if (cut) bevels.push({ exit, cut, up: -drop });
  }
  keepBevels(plan, bevels);
  if (!asks.length) return;
  pinExits(plan, pins);
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep], left = new Map<Exit, string>();
  let wells = yield* fitAll(plan, asks, st.stairs, avoid, wellsOf(plan), left);
  if (wells.length) wells = keepDoors(s, wells, left);
  for (const [x, why] of left) s.laid.get(x)!.why = why;
}

function keepDoors(s: Staging, wells: Well[], left: Map<Exit, string>): Well[] {
  const key = (d: Doorway) => `${d.e.at[0]},${d.e.at[1]}`, before = new Map(s.doors().map((d) => [key(d), d.exit]));
  const undo = snapshot(s), was = new Map(s.laid);
  const holds = () => { const now = new Map(s.doors().map((d) => [key(d), d.exit])); return [...before].every(([k, x]) => now.get(k) === x); };
  const back = () => { undo(); s.laid.clear(); for (const [x, l] of was) s.laid.set(x, l); };
  layWells(s, wells);
  if (!before.size || holds()) return wells;
  back();
  const kept: Well[] = [];
  for (const w of wells) {
    layWells(s, [...kept, w]);
    if (holds()) kept.push(w); else left.set(w.exit, 'would shut a door');
    back();
  }
  for (const x of left.keys()) { const l = was.get(x)!; tellDoorHeight(x, { outY: l.outY, inY: l.inY, steps: NONE }); }
  if (kept.length) layWells(s, kept);
  return kept;
}

export function fixFor(table: Record<string, Shell>): RestFix {
  return {
    only: Object.keys(table),
    ready: (l) => seatAt(l, table[l.b.id]),
    after: (s) => layAt(s, table[s.R.b.id]),
    fitted: (d, st) => followOver(d, st.plan, st.y),
  };
}

export default fixFor(SHELLS);
