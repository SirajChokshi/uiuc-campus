
import type { Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import { bevelsOf, keepBevels, pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { panelExit } from '../ewperf/cause-seat-door.ts';
import { sillOf, sillsOf, type Sill } from '../ewperf/cause-seat.ts';
import { walkable, type Doorway, type Probe } from '../ewperf/inwalk-door.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import { isShut } from '../fix/access-garagedoors.ts';
import { withShopDoors } from '../climb/shopdoors.ts';
import { frontsOf } from '../gameplay/front-doors.ts';
import { exitGap, type Exit } from '../plan.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Choice, Floor, RestFix, Staging } from './walkin-rest.ts';
import { doorNear, slide } from './walkin-rest-slant1-doors.ts';
import { follow } from './walkin-rest-slant1-way.ts';
import { clearAround, layWell, type Ask } from './walkin-rest-slant1-well.ts';

export const KIRBY = 'osm:way/275614095', STEPHENS = 'osm:way/402050786', DIGS = 'osm:way/617012503', BUSEY = 'osm:way/642760859', AFRICAN = 'osm:way/175621691', POLYVINYL = 'osm:way/546424239';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ground = (ctx: Ctx, x: number, z: number) => { const g = ctx.services.world?.groundY?.(x, z); return typeof g === 'number' && Number.isFinite(g) ? g : ctx.geo.height(x, z); };
const bay = (e: Entrance) => e.door === 'overhead' || e.kind === 'garage';

export function walked(threshold: number, g: number, hangs: boolean) { return hangs && threshold - g > SILL && threshold - g < 0.6 ? g : threshold; }
function before(ctx: Ctx, s: Sill, toward?: XZ) {
  if (!s.drawn || !bay(s.e)) return s.y;
  let x = s.x, z = s.z;
  if (toward) { const o = Math.max(-1, Math.min(1, -(toward[0] - x) * s.nz + (toward[1] - z) * s.nx)); x -= s.nz * o; z += s.nx * o; }
  return walked(s.y, ground(ctx, x + s.nx * 0.3, z + s.nz * 0.3), true);
}

export function kirbyFloor(want: number, low: number[], high: number[]) {
  if (!low.length || !high.length) return want;
  const y = Math.max(want, Math.max(...low) + 0.16);
  return Math.max(...high) - y <= 1.45 && y - Math.min(...low) <= 1.4 ? y : want;
}

const mine = new WeakMap<Well, Probe | undefined>();

interface Site { moves?: [from: XZ, to: XZ, width?: number][];   narrow?: [at: XZ, width: number][]; ask?: Partial<Ask> }
const SITES: Record<string, Site> = {
  [STEPHENS]: { narrow: [[[-2.48, 13.71], 1.4]], ask: { most: 0.9, turn: false, shift: 0.2 } },
  [BUSEY]: { moves: [[[-2.61, 5.35], [-2.61, 1.0], 1.3]] },
  [AFRICAN]: { moves: [[[3.2, 5.5], [4.1, 5.5], 1.3]] },
};

function arrange({ R, f, plan }: Floor) {
  if (f.level !== 0) return;
  const S = SITES[R.b.id];
  if (!S) return;
  for (const [from, to, w] of S.moves ?? []) { const d = doorNear(plan, from); if (d) slide(plan, d, to, w); }
  for (const [at, w] of S.narrow ?? []) { const e = plan.exits.find((x) => gap(x.door.at, at) < 0.5); if (e && e.door.w > w) slide(plan, e.door, e.door.at, w); }
}

interface Served { exit: Exit; e: Entrance; outY: number; width: number }

function served(s: Staging): Served[] {
  const { ctx, O, R, plan } = s, b = R.b, known = sillsOf(R.L) ?? [], fronts = (ctx.services.buildings?.drawsDoor ? frontsOf(ctx, O, b) : undefined) ?? [];
  const paired = s.doors(), out = new Map<Exit, Served & { off: number }>();
  const shut = O.walled.exits(b, plan, (e) => s.st.ways.some((w) => w.exit === e));
  const pins: [Entrance, Exit][] = [];
  const all: Entrance[] = [...withShopDoors(b.id, R.ents)];
  for (const d of paired) if (!all.some((e) => e?.at && gap(e.at, d.door.at) < 0.05)) all.push(d.door);
  for (const e of all) {
    if (!e?.at || !walkable(e) || isShut(b.id, e) || O.passage(b, e) || O.site.closed(b.id, e) || O.floorBehind(R, e) !== s.f) continue;
    const x = O.exitFor(plan, e);
    if (!x) continue;
    pins.push([e, x]);
    if (shut.has(x) || s.st.ways.some((w) => w.exit === x)) continue;
    const d = paired.find((q) => q.exit === x && gap(q.door.at, e.at) < 0.05);
    if (!d && exitGap(x, e) >= 0.5) continue;
    const to = d?.e ?? fronts.find((q) => !q.both && gap(q.e.at, e.at) < 0.05)?.to ?? e;
    const sill = known.find((k) => k.e === e || gap(k.e.at, e.at) < 0.05) ?? sillOf(ctx, b, e, to);
    const at = plan.frame.toWorld(x.door.at[0], x.door.at[1]), off = gap(e.at, at) - (e.main ? 100 : 0);
    const had = out.get(x);
    if (had && had.off <= off) continue;
    out.set(x, { exit: x, e, outY: before(ctx, sill, at), width: d?.width ?? Math.max(0.9, Math.min(e.width ?? 1.4, x.door.w)), off });
  }
  pinExits(plan, pins);
  return [...out.values()];
}

function lay(s: Staging) {
  const { plan, y, st } = s;
  if (s.f.level !== 0 || s.f.basement || st.homes.length) return;
  const list = served(s).filter((q) => !wellOf(plan, q.exit) && Math.abs(y - q.outY) > SILL && cutOf(q.exit)).sort((a, b) => Math.abs(y - b.outY) - Math.abs(y - a.outY));
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  for (const q of list) {
    const w = layWell(plan, q.exit, { drop: y - q.outY, width: q.width, stairs: st.stairs, others: wellsOf(plan), avoid, ...SITES[s.R.b.id]?.ask });
    if (!w) continue;
    if (Math.abs(w.drop) > 0.45) clearAround(plan, w.legs, 0.9);
    if (w.drop < 0) panelExit(w.cut, 0);
    keepBevels(plan, bevelsOf(plan).filter((v) => v.exit !== q.exit));
    mine.set(w, (s.ctx.services.player as unknown as { body?: Probe } | undefined)?.body);
    layWells(s, [w]);
  }
}

const fix: RestFix = {
  only: [KIRBY, STEPHENS, DIGS, BUSEY, AFRICAN, POLYVINYL],
  seat(c: Choice) {
    if (c.b.id !== KIRBY) return undefined;
    const ys = c.doors.map((d) => before(c.ctx, d)), cut = (Math.min(...ys) + Math.max(...ys)) / 2;
    return kirbyFloor(c.want, ys.filter((v) => v < cut), ys.filter((v) => v >= cut));
  },
  plan: arrange,
  after: lay,
  fitted(d: Doorway, st) {
    const w = wellOf(st.plan, d.exit);
    if (w && mine.has(w)) follow(d, st.plan, w, st.y, mine.get(w));
  },
};
export default fix;
