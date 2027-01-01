
import type { Entrance, XZ } from '../../../core/data.ts';
import { fitWell } from '../climb/sidegrade-fit.ts';
import { keepWells, pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import type { Exit } from '../plan.ts';
import { joiner, search } from './walkin-rest-guided4-fit.ts';
import { makeRoom } from './walkin-rest-guided4-make.ts';
import { carryOver } from './walkin-rest-guided4-way.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Choice, RestFix, Staging } from './walkin-rest.ts';

const ONLY = ['osm:way/142439012', 'osm:way/142439010', 'osm:way/138183446', 'osm:way/137475359', 'osm:way/175628223', 'osm:way/151319472',
  'osm:way/142439019', 'osm:way/151319706', 'osm:way/138484236', 'osm:way/899088879', 'osm:way/546416066', 'osm:way/545306669',
  'osm:way/151319702', 'osm:way/512612026', 'osm:way/144003024', 'osm:way/613802804', 'osm:way/1553404880'];

const SEAT: Record<string, 'lead' | number> = {
  'osm:way/151319472': 'lead',
  'osm:way/151319702': 'lead',
  'osm:way/613802804': 0.05,
  'osm:way/1553404880': -0.05,
  'osm:way/142439010': -0.22,
  'osm:way/142439019': -0.06,
};

const NONE = { n: 0, riser: 0, tread: 0 };
const UNFIT = new Set(['reserved', 'elevator', 'pool', 'stage']);
interface Walker { O: unknown; held?: { door?: Entrance } | null; pair(h: { R: Ready; f: Staging['f']; st: Staged; door: Entrance }): Doorway[] }

const same = (a: Entrance, b: Entrance) => a === b || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 0.05;
const MORE = 6;

function doorways(s: Staging, first: Doorway[]): Doorway[] {
  const W = (globalThis as { __inwalk?: Walker }).__inwalk, list = first.slice();
  if (!W || W.O !== s.O) return list;
  const has = (e: Entrance) => list.some((d) => same(d.door, e) || same(d.e, e));
  const add = (e: Entrance) => { for (const d of W.pair({ R: s.R, f: s.f, st: s.st, door: e })) if (!has(d.door)) list.push(d); };
  const held = W.held?.door;
  if (held?.at && !has(held) && s.O.floorBehind(s.R, held) === s.f) add(held);
  let n = 0;
  for (const e of s.R.ents) {
    if (n >= MORE) break;
    if (!e?.at || has(e) || s.O.floorBehind(s.R, e) !== s.f) continue;
    const x = s.O.exitFor(s.plan, e);
    if (!x || list.some((d) => d.exit === x)) continue;
    n++; add(e);
  }
  return list;
}

function sillFor(s: Staging, d: Doorway) {
  const known = sillsOf(s.R.L)?.find((k) => same(k.e, d.door));
  if (known) return known.y;
  const k = sillOf(s.ctx, s.R.b, d.door, d.e);
  return !k.drawn && d.way.guide ? d.out.y : k.y;
}

function snapshot(s: Staging) {
  const { plan } = s, npcs = s.st.laid?.npcs;
  const wells = [...wellsOf(plan)], items = plan.items, block = plan.block.slice(), reach = plan.reach, folk = npcs?.slice() ?? [];
  const exits = plan.exits.map((e) => ({ e, spot: e.spot, land: e.land, look: e.look })), spots = plan.rooms.map((r) => r.spot);
  return () => {
    keepWells(plan, wells);
    plan.items = items; plan.block.set(block); plan.reach = reach;
    npcs?.splice(0, npcs.length, ...folk);
    for (const { e, spot, land, look } of exits) { e.spot = spot; if (land) e.land = land; else delete e.land; if (look) e.look = look; else delete e.look; }
    plan.rooms.forEach((r, i) => { r.spot = spots[i]; });
  };
}

function* after(s: Staging): Generator<void, void> {
  const { plan, st, O } = s;
  if (!plan.exits.length || st.homes.length) return;
  const first = s.doors(), all = doorways(s, first);
  yield;
  const todo: { d: Doorway; drop: number; outY: number }[] = [], seen = new Set<Exit>();
  for (const d of [...all.filter((d) => !d.way.guide), ...all.filter((d) => d.way.guide)]) {
    if (seen.has(d.exit)) continue;
    seen.add(d.exit);
    if (wellOf(plan, d.exit)) continue;
    const outY = sillFor(s, d), drop = s.y - outY;
    if (Math.abs(drop) > SILL) todo.push({ d, drop, outY });
  }
  if (!todo.length) return;
  const pins: [Entrance, Exit][] = all.map((d) => [d.door, d.exit]);
  for (const e of s.R.ents) { const x = e?.at && O.exitFor(plan, e); if (x) pins.push([e, x]); }
  pinExits(plan, pins);
  const avoid: XZ[] = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  const kept = () => { const now = s.doors(); return first.every((d) => now.some((q) => q.e === d.e && q.exit === d.exit)); };
  todo.sort((a, b) => +!!b.d.door.main - +!!a.d.door.main || Math.abs(b.drop) - Math.abs(a.drop));
  for (const { d, drop, outY } of todo) {
    const x = d.exit, r = plan.rooms[x.door.a], others = wellsOf(plan), joins = joiner(plan, others, avoid);
    let why = '';
    if (!r?.reached) why = 'room not reached';
    else if (UNFIT.has(r.kind) || r.faces || r.src.home) why = `room is ${r.kind}`;
    else {
      let w: Well | string = fitWell(plan, x, drop, st.stairs, avoid, others, (legs, top) => joins(x, legs, top), d.width);
      if (typeof w === 'string') w = search(plan, x, drop, d.width, { stairs: st.stairs, avoid, others, used: seen }, joins);
      if (typeof w === 'string') why = w;
      else {
        const undo = snapshot(s), had = s.laid.get(x), spot = x.spot, land = x.land, look = x.look;
        layWells(s, [w]);
        if (!kept()) {
          w.lands = false; x.spot = spot; if (land) x.land = land; if (look) x.look = look;
          if (!kept()) { undo(); tellDoorHeight(x, { outY: undefined, inY: undefined, steps: undefined }); if (had) s.laid.set(x, had); else s.laid.delete(x); why = 'would shut a door'; }
        }
      }
    }
    if (why) s.laid.set(x, { outY, inY: s.y, steps: NONE, kind: 'none', why });
    yield;
  }
}

const fix: RestFix = {
  only: ONLY,
  seat(c: Choice) {
    const how = SEAT[c.b.id];
    return how === undefined ? undefined : how === 'lead' ? c.lead.y : c.want + how;
  },
  plan: (f) => makeRoom(f.R.b.id, f.plan),
  after,
  fitted: carryOver,
};
export default fix;
