
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorsEntrance } from '../api.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import { keepWells, pinExits, wellOf, wellsOf } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import { doorway, faceOf, innerHalf, walkable, type Probe } from '../ewperf/inwalk-door.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import { isCirculation } from '../kinds.ts';
import { exitGap, isBackstage, type Exit } from '../plan.ts';
import { doorY } from '../threshold.ts';
import { innerLeg } from './walkin-fit-inside.ts';
import { admitsDoor, shutOn } from './walkin-kinds-rules.ts';
import { snapshot } from './walkin-rest-room2-doors.ts';
import { findWell } from './walkin-rest-room2-fit.ts';
import { carryOver } from './walkin-rest-room2-way.ts';
import { layWells } from './walkin-rest-run.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

export const SHIFT: Record<string, number> = {
  'osm:way/138183408': -0.27,
  'osm:way/137759344': -0.42,
  'osm:way/137475372': -1.31,
  'osm:way/60961625': -0.74,
  'osm:way/562404765': 0, 'osm:way/645414993': 0, 'osm:way/142439023': 0, 'osm:way/151319697': 0, 'osm:way/402050783': 0, 'osm:way/546353377': 0,
};

interface Entry { e: Entrance; door: Entrance; at: XZ; exit: Exit; outY: number; width: number; plain: boolean }
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const admits = (e: InteriorsEntrance) => walkable(e) || (!!e?.at && Number.isFinite(e.yaw) && admitsDoor(e) && (doorY(e) !== undefined || !!e.level));

function through(s: Staging, q: Pick<Entry, 'e' | 'door' | 'at' | 'exit'>, shell: Shell): 'plain' | 'guided' | null {
  const { ctx, O, R, f, plan, y } = s, b = R.b;
  if (walkable(q.door) && !f.basement && f.level >= 0) {
    const inn = innerHalf(plan, q.exit, y, shell);
    if (inn && doorway(b, q.e, q.door, q.exit, faceOf(ctx, b, q.e, q.at), inn, O.ground(q.at[0], q.at[1]))) return 'plain';
  }
  return exitGap(q.exit, q.door) < 0.5 && innerLeg(plan, q.exit, y, shell, s.st.stairs ?? []) ? 'guided' : null;
}

function entries(s: Staging): { list: Entry[]; pins: [Entrance, Exit][] } {
  const { ctx, O, R, f, plan, st } = s, b = R.b, I = O as unknown as { doors: Interiors['doors']; drawn?: Interiors['drawn'] };
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box), fronts = frontsOf(ctx, O, b) ?? [];
  for (const k of fronts) offerFronts(ctx, O, k.e.at[0], k.e.at[1]);
  const all = [...new Set(I.doors.query(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 10))].filter((t) => t.b.id === b.id && O.site.offers(t) && !O.walled.closed(b, t.e));
  I.drawn?.place(all);
  all.sort((p, q) => +!!q.e.main - +!!p.e.main);
  const shut = O.walled.exits(b, plan, (e) => st.ways.some((w) => w.exit === e)), shell = new Shell(plan), known = sillsOf(R.L);
  const list: Entry[] = [], pins: [Entrance, Exit][] = [];
  for (const t of all) {
    const e = t.e, door = fronts.find((k) => k.to === e)?.e ?? e;
    if (!admits(door) || O.passage(b, door) || shutOn(b.id, door) || O.site.closed(b.id, door) || O.floorBehind(R, door) !== f) continue;
    const exit = O.exitFor(plan, door);
    if (!exit) continue;
    pins.push([door, exit]);
    if (shut.has(exit) || st.ways.some((w) => w.exit === exit)) continue;
    learnDoorstep(ctx, b, e);
    const at: XZ = [t.at.x, t.at.z], how = through(s, { e, door, at, exit }, shell);
    if (!how) continue;
    const had = list.findIndex((q) => q.exit === exit);
    if (had >= 0 && (how !== 'plain' || list[had].plain)) continue;
    const face = faceOf(ctx, b, e, at), given = doorY(e);
    const outY = s.laid.get(exit)?.outY ?? given ?? (known?.find((k) => k.e === door || gap(k.e.at, door.at) < 0.05) ?? sillOf(ctx, b, door, e)).y;
    const q: Entry = { e, door, at, exit, outY, width: Math.max(0.9, Math.min(face.width, exit.door.w)), plain: how === 'plain' };
    if (had >= 0) list[had] = q; else list.push(q);
  }
  for (const e of R.ents) { const x = e?.at && O.exitFor(plan, e); if (x) pins.push([e, x]); }
  return { list, pins };
}

const bodies = new WeakMap<object, Probe>();

function* lay(s: Staging): Generator<void, void> {
  const { ctx, O, R, f, plan, y, st } = s;
  if (ctx.config?.capture || !ctx.services?.buildings?.drawnLeaves || !plan.exits?.length || f.under?.length || R.units.length || st.homes.length) return;
  const { list, pins } = entries(s);
  const todo = list.filter((q) => !wellOf(plan, q.exit) && Math.abs(y - q.outY) > SILL).sort((a, b) => +!!b.door.main - +!!a.door.main || Math.abs(y - b.outY) - Math.abs(y - a.outY));
  if (!todo.length) return;
  pinExits(plan, pins);
  const body = (ctx.services?.player as unknown as { body?: Probe } | undefined)?.body;
  if (body) bodies.set(plan, body);
  const avoid = st.ways.filter((w) => !w.exit).map((w) => w.spot);
  const keeps = () => {
    const now = O.walled.exits(R.b, plan, (e) => st.ways.some((w) => w.exit === e)), shell = new Shell(plan);
    return list.every((q) => O.exitFor(plan, q.door) === q.exit && !now.has(q.exit) && !!through(s, q, shell));
  };
  for (const q of todo) {
    yield;
    const cut = cutOf(q.exit), drop = y - q.outY, was = s.laid.get(q.exit);
    const left = (why: string) => s.laid.set(q.exit, { outY: q.outY, inY: y, steps: { n: 0, riser: 0, tread: 0 }, kind: 'none', why: was?.why ? `${was.why}; ${why}` : why });
    if (!cut) { left('not on an outer wall'); continue; }
    const before = [...wellsOf(plan)], undo = snapshot(plan, st.laid?.npcs);
    try {
      const found = findWell(plan, q.exit, drop, q.width, { stairs: st.stairs ?? [], avoid, others: before }, cut);
      if (typeof found === 'string') { left(found); continue; }
      const land = q.exit.land, on = land && plan.rooms[plan.cellRoom[plan.grid.idx(land[0], land[1])]], R = plan.rooms[q.exit.door.a];
      if (on && on !== R && isCirculation(on.kind) && (isBackstage(R.kind) || R.src.unit)) found.lands = false;
      layWells(s, [found]);
      if (keeps()) continue;
      left('would shut a door');
    } catch (err) { console.warn('[interiors] doorway fix', err); left('failed'); }
    undo(); keepWells(plan, before);
    tellDoorHeight(q.exit, { steps: { n: 0, riser: 0, tread: 0 } });
  }
}

const fix: RestFix = {
  only: Object.keys(SHIFT),
  seat: (c) => { const by = SHIFT[c.b.id]; return by ? c.want + by : undefined; },
  after: lay,
  fitted: (d, st) => carryOver(d, st.plan, st.y, bodies.get(st.plan)),
};
export default fix;
