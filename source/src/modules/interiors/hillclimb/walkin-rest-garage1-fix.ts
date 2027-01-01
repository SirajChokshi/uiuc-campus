
import type { Entrance, XZ } from '../../../core/data.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import { pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import { doorway, faceOf, innerHalf, walkable, type Doorway } from '../ewperf/inwalk-door.ts';
import { depth } from '../ewperf/inwalk-way.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import type { Exit } from '../plan.ts';
import { ordinaryDoor, shutOn } from './walkin-kinds-rules.ts';
import { fitGarageWell, sharedWell, twins } from './walkin-rest-garage1-well.ts';
import { ramped } from './walkin-rest-garages-seat.ts';
import { layWells } from './walkin-rest-run.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

const GARAGES = ['osm:way/142439015', 'osm:way/643246831', 'osm:way/1168776675', 'osm:way/713544481'];
const OTHERS = ['osm:way/1357930473', 'osm:way/849292769', 'osm:way/911416469', 'osm:way/1172331580', 'osm:way/1373411256', 'osm:way/144003022',
  'osm:relation/12338878', 'osm:way/245487853', 'osm:relation/20677226', 'osm:way/613881399', 'osm:way/634046409'];

const NONE = { n: 0, riser: 0, tread: 0 };
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
interface Kinds { face(b: Doorway['b'], e: Entrance, at: XZ, face: ReturnType<typeof faceOf>, inn: Doorway['in']): ReturnType<typeof faceOf> }
interface Need { d: Doorway; outY: number }

function doorways(s: Staging, pins: [Entrance, Exit][]): Need[] {
  const { ctx, O, R, f, plan, y, st } = s, { b } = R, I = O as unknown as { doors: Interiors['doors']; drawn?: Interiors['drawn'] };
  const kinds = (globalThis as { __inwalk?: { kinds?: Kinds } }).__inwalk?.kinds;
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box);
  const fronts = frontsOf(ctx, O, b) ?? [];
  for (const k of fronts) offerFronts(ctx, O, k.e.at[0], k.e.at[1]);
  const list = [...new Set(I.doors.query(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 10))].filter((t) => t.b.id === b.id && O.site.offers(t) && !O.walled.closed(b, t.e));
  I.drawn?.place(list);
  const shut = O.walled.exits(b, plan, (e) => st.ways.some((w) => w.exit === e)), shell = new Shell(plan), known = sillsOf(R.L);
  const cands: { e: Entrance; door: Entrance; at: XZ; x: Exit; cost: number }[] = [];
  for (const t of list) {
    const door = fronts.find((k) => k.to === t.e)?.e ?? t.e, was = door?.at && O.exitFor(plan, door);
    if (was) pins.push([door, was]);
    if (!walkable(door) || O.passage(b, door) || shutOn(b.id, door) || O.site.closed(b.id, door) || O.floorBehind(R, door) !== f) continue;
    const x = O.exitFor(plan, door);
    if (!x || shut.has(x) || st.ways.some((w) => w.exit === x)) continue;
    const at: XZ = [t.at.x, t.at.z];
    cands.push({ e: t.e, door, at, x, cost: (t.e.main ? -1000 : 0) + (ordinaryDoor(t.e) ? 0 : 1 + gap(at, plan.frame.toWorld(x.door.at[0], x.door.at[1]))) });
  }
  cands.sort((p, q) => p.cost - q.cost);
  const out: Need[] = [];
  for (const { e, door, at, x } of cands) {
    if (out.some((q) => q.d.exit === x)) continue;
    learnDoorstep(ctx, b, e);
    const inn = innerHalf(plan, x, y, shell);
    if (!inn) continue;
    const plain = faceOf(ctx, b, e, at), face = kinds ? kinds.face(b, e, at, plain, inn) : plain;
    const d = doorway(b, e, door, x, face, inn, O.ground(at[0], at[1]));
    if (!d) continue;
    const outY = Number.isFinite(face.y) ? face.y! : (known?.find((k) => k.e === door || gap(k.e.at, door.at) < 0.05) ?? sillOf(ctx, b, door, e)).y;
    out.push({ d, outY });
  }
  return out;
}

function* lay(s: Staging): Generator<void, void> {
  const { O, R, f, plan, y, st } = s;
  if (f.basement || f.level < 0 || f.under?.length || st.homes.length || !plan.exits?.length) return;
  const pins: [Entrance, Exit][] = [], all = doorways(s, pins);
  const todo = all.filter(({ d, outY }) => Math.abs(y - outY) > SILL && !wellOf(plan, d.exit) && !ramped(s.R.b.id, d.door));
  if (!todo.length) return;
  for (const e of R.ents) {
    const x = e?.at && O.exitFor(plan, e);
    if (x) pins.push([e, x]);
  }
  pinExits(plan, pins);
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  const wells: Well[] = [];
  todo.sort((p, q) => Math.abs(y - q.outY) - Math.abs(y - p.outY));
  const used = all.map((q) => q.d.exit);
  for (const { d, outY } of todo) {
    if (wells.some((w) => w.exit === d.exit)) continue;
    yield;
    const others = [...wellsOf(plan), ...wells], twin = todo.find((q) => !wells.some((w) => w.exit === q.d.exit) && twins(d.exit, y - outY, q.d.exit, y - q.outY));
    const both = twin && sharedWell(plan, d.exit, twin.d.exit, y - (outY + twin.outY) / 2, st.stairs, others, used);
    if (both) { wells.push(...both); continue; }
    const w = cutOf(d.exit) ? fitGarageWell(plan, d.exit, y - outY, d.width, st.stairs, avoid, others, used, -depth(d.in, d.out.x, d.out.z)) : 'not on an outer wall';
    if (typeof w === 'string') s.laid.set(d.exit, { outY, inY: y, steps: NONE, kind: 'none', why: w });
    else wells.push(w);
  }
  if (wells.length) layWells(s, wells);
}

const fix: RestFix = {
  only: [...GARAGES, ...OTHERS],
  admit: (l) => GARAGES.includes(l.b.id),
  after: lay,
};
export default fix;
