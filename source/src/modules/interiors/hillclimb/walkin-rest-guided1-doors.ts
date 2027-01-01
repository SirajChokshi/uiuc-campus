import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { sillOf } from '../ewperf/cause-seat.ts';
import { doorway, faceOf, innerHalf, walkable, type Doorway, type Face } from '../ewperf/inwalk-door.ts';
import type { Owner, Ready, Staged } from '../ewperf/inwalk-hold.ts';
import type { Half } from '../ewperf/inwalk-way.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import type { Exit } from '../plan.ts';
import { doorstepFor } from '../threshold.ts';
import { anyHeight, beyond, serves } from './walkin-fit.ts';
import { innerLeg } from './walkin-fit-inside.ts';
import { MOST_TURN, turnOf, type Leg } from './walkin-fit-way.ts';
import { awkward, bare, exitBehind, leadsIn, ordinaryDoor, ordinaryKind, shutOn } from './walkin-kinds-rules.ts';
import type { Staging } from './walkin-rest.ts';

export interface Way {
  e: Entrance; door: Entrance; exit: Exit;
  outY: number;
  width: number;
}

type Planned = { R: Ready; f: Staging['f']; st: Staged; door: Entrance };
interface Walker {
  O: unknown;
  fitter?: { pair?(b: Building, e: Entrance, door: Entrance, at: XZ, exit: Exit, known: Half | null, st: Staged, shell: Shell, low: boolean): Doorway | null };
  kinds?: { face?(b: Building, e: Entrance, at: XZ, face: Face, inn: Half): Face; keeps?(h: Planned, d: Doorway): boolean };
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function waysIn(s: Staging, want: (x: Exit, sill: number) => boolean, pins: [Entrance, Exit][]): Way[] {
  const { ctx, O, R, f, st, plan, y } = s, { b } = R, { ways } = st;
  const I = O as Owner & { doors?: Interiors['doors']; drawn?: Interiors['drawn'] };
  if (!I.doors || !plan.exits.length) return [];
  const W0 = (globalThis as { __inwalk?: Walker }).__inwalk, W = W0 && W0.O === O ? W0 : undefined;
  for (const k of frontsOf(ctx, O, b) ?? []) offerFronts(ctx, O, k.e.at[0], k.e.at[1]);
  const fronts = (ctx.services.buildings?.drawsDoor ? frontsOf(ctx, O, b) : undefined) ?? [];
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box);
  const list = [...new Set(I.doors.query(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 10))].filter((t) => t.b.id === b.id && O.site.offers(t) && !O.walled.closed(b, t.e) && leadsIn(O.site, b.id, t.e));
  I.drawn?.place(list);
  list.sort((p, q) => +!!q.e.main - +!!p.e.main || +ordinaryDoor(q.e) - +ordinaryDoor(p.e));
  if (bare(b, plan)) return [];
  const shut = O.walled.exits(b, plan, (e) => ways.some((w) => w.exit === e)), shell = new Shell(plan), low = !!f.basement || f.level < 0;
  const out: Way[] = [];
  for (const t of list) {
    const e = t.e, door = fronts.find((k) => k.to === e)?.e ?? e;
    if (!anyHeight(door, walkable) || O.passage(b, door) || shutOn(b.id, door) || O.site.closed(b.id, door) || O.floorBehind(R, door) !== f) continue;
    const exit = exitBehind(O.site, O.heroes, b.id, st, door, O.exitFor(plan, door), (x, z) => O.ground(x, z));
    if (!exit) continue;
    pins.push([door, exit]);
    if (shut.has(exit) || ways.some((w) => w.exit === exit) || out.some((w) => w.exit === exit)) continue;
    learnDoorstep(ctx, b, e);
    const step = doorstepFor(e), at: XZ = step && gap(step.at, [t.at.x, t.at.z]) > 0.01 ? [step.at[0], step.at[1]] : [t.at.x, t.at.z];
    const sill = sillOf(ctx, b, door, e);
    if (!want(exit, sill.y)) continue;
    const known = !low && walkable(door) ? innerHalf(plan, exit, y, shell) : null;
    let d: Doorway | null = null;
    if (known) {
      const face = faceOf(ctx, b, e, at);
      d = doorway(b, e, door, exit, W?.kinds?.face?.(b, e, at, face, known) ?? face, known, O.ground(at[0], at[1]));
    }
    let width = d?.width ?? Math.max(0.9, Math.min(faceOf(ctx, b, e, at).width, exit.door.w)), outY = sill.drawn ? sill.y : d?.out.y ?? sill.y;
    if (!d) {
      if (W?.fitter?.pair) {
        d = W.fitter.pair(b, e, door, at, exit, known, st, shell, low);
        if (!d) continue;
        width = d.width;
        if (!sill.drawn) outY = d.out.y;
      } else if (!guided(s, exit, door, sill, known, shell)) continue;
    }
    if (d && W?.kinds?.keeps) { if (!W.kinds.keeps({ R, f, st, door }, d)) continue; }
    else if ((!ordinaryDoor(door) || !ordinaryKind(b)) && (door.main || door === R.ents[0]) && awkward(plan, exit)) continue;
    out.push({ e, door, exit, outY, width });
  }
  return out;
}

function guided({ plan, y, st }: Staging, x: Exit, door: Entrance, s: { x: number; z: number; nx: number; nz: number; y: number }, known: Half | null, shell: Shell) {
  const [ax, az] = x.door.at, [ix, iz] = x.door.n, [wx, wz] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax - ix, az - iz);
  const out: Half = { x: s.x, y: s.y, z: s.z, nx: s.nx, nz: s.nz, reach: 1.2 }, inn: Half = { x: wx, y, z: wz, nx: ox - wx, nz: oz - wz, reach: 1.2 };
  if (beyond(out, inn, serves(x, door), 0, 1)) return false;
  const leg = innerLeg(plan, x, y, shell, st.stairs ?? [], known ?? undefined, undefined, undefined, (nx, nz) => Math.acos(Math.max(-1, Math.min(1, -(s.nx * nx + s.nz * nz)))) <= MOST_TURN);
  return !!leg && Math.abs(turnOf({ ...leg, nx: s.nx, nz: s.nz } as Leg, leg)) <= MOST_TURN + 0.5;
}
