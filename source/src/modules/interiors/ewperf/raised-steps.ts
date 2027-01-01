
import type { Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { bevelEntries, sinking } from '../climb/sidegrade.ts';
import { pinExits } from '../climb/sidegrade-well.ts';
import { isShut, mayBeShut } from '../fix/access-garagedoors.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import type { Exit, Plan } from '../plan.ts';
import { tellDoorHeight, type DoorHeight } from './cause-seat-heights.ts';
import { doorsHere, sillOf, sillsOf } from './cause-seat.ts';
import { doorsKnown, doorway, faceOf, innerHalf, walkable, walkableKind, type Doorway } from './inwalk-door.ts';
import type { Owner, Ready, Staged } from './inwalk-hold.ts';

export interface Laid extends DoorHeight { steps: DoorHeight['steps'] & { width?: number }; kind: 'level' | 'sill' | 'steps' | 'none'; why?: string }

const laid = new WeakMap<Plan, Map<Exit, Laid>>();
export const stepStats = { floors: 0, doors: 0, level: 0, sill: 0, steps: 0, ms: 0, worst: 0, left: {} as Record<string, number> };
export const laidAt = (plan: Plan): ReadonlyMap<Exit, Laid> | undefined => laid.get(plan);
export const laidOn = (plan: Plan): Map<Exit, Laid> => { let m = laid.get(plan); if (!m) laid.set(plan, (m = new Map())); return m; };

const NONE = { n: 0, riser: 0, tread: 0 };
export const LEVEL = 0.05, SILL = 0.1;

export function* laySteps(ctx: Ctx, owner: object, R: Ready, f: Ready['L']['floors'][number], st: Staged): Generator<void, void> {
  const O = owner as Owner, I = owner as { doors: Interiors['doors']; drawn?: Interiors['drawn'] }, { b } = R, { plan, y, ways } = st;
  if (ctx.config?.capture || !ctx.services?.buildings?.drawnLeaves || laid.has(plan) || !plan.exits?.length) return;
  if (f.under?.length || f.basement || f.level < 0 || R.units.length || st.homes.length || O.homesIn.has(b.id) || O.heroes.has(b.id) || O.editors.has(b.id) || !walkableKind(b)) return;
  if (ctx.services.heroes?.get?.(b.id) || ctx.services.landmarks?.get?.(b.id)) return;
  const first = b.entrances?.[0] ?? R.ents[0];
  if (!first) return;
  const known = sillsOf(R.L);
  if (!known && ctx.services.buildings.doorSill && !doorsHere(ctx, b, first)) return;
  if (!doorsKnown(ctx, b, first)) { try { ctx.services.buildings.movedDoorstep?.(b.id, first, true); } catch {   } if (!doorsKnown(ctx, b, first)) return; }
  const t0 = performance.now(), out = new Map<Exit, Laid>(), drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), left = new Map<Exit, string>(), T = stepStats;
  const pins: [Entrance, Exit][] = [], paired: Doorway[] = [], widths = new Map<Exit, number>();
  let spent = 0;
  try {
    const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box), reach = Math.hypot(rw(box), rd(box)) / 2 + 10;
    const fronts = frontsOf(ctx, owner, b) ?? [];
    for (const k of fronts) offerFronts(ctx, owner, k.e.at[0], k.e.at[1]);
    const list = [...new Set(I.doors.query(cx, cz, reach))].filter((t) => t.b.id === b.id && O.site.offers(t) && !O.walled.closed(b, t.e));
    I.drawn?.place(list);
    list.sort((p, q) => +!!q.e.main - +!!p.e.main);
    const shut = O.walled.exits(b, plan, (e) => ways.some((w) => w.exit === e)), shell = new Shell(plan);
    spent += performance.now() - t0;
    for (const q of list) {
      const t = performance.now(), e = q.e, door = fronts.find((k) => k.to === e)?.e ?? e;
      if (!walkable(door) || isShut(b.id, door) || O.passage(b, door) || mayBeShut(R.L, door) || O.site.closed(b.id, door) || O.floorBehind(R, door) !== f) continue;
      const x = O.exitFor(plan, door);
      if (x) pins.push([door, x]);
      if (!x || out.has(x) || shut.has(x) || ways.some((w) => w.exit === x)) continue;
      learnDoorstep(ctx, b, e);
      const at: XZ = [q.at.x, q.at.z], face = faceOf(ctx, b, e, at), inn = innerHalf(plan, x, y, shell);
      const d = inn && doorway(b, e, door, x, face, inn, O.ground(at[0], at[1]));
      if (d) {
        paired.push(d); widths.set(x, d.width);
        const outY = (known?.find((k) => k.e === door || Math.hypot(k.e.at[0] - door.at[0], k.e.at[1] - door.at[1]) < 0.05) ?? sillOf(ctx, b, door, e)).y, rise = y - outY, a = Math.abs(rise);
        const kind = a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none';
        out.set(x, { outY, inY: y, steps: NONE, kind });
        T.doors++;
        if (kind !== 'none') T[kind]++;
        if (kind === 'sill') ups.set(x, -rise);
        else if (kind === 'none') drops.set(x, rise);
      }
      const ms = performance.now() - t;
      spent += ms; stepStats.worst = Math.max(stepStats.worst, ms);
      yield;
    }
    bevelEntries(plan, ups);
    if (drops.size) {
      for (const e of R.ents) { const x = e?.at && O.exitFor(plan, e); if (x) pins.push([e, x]); }
      pinExits(plan, pins);
      const keeps = () => {
        const now = O.walled.exits(b, plan, (e) => ways.some((w) => w.exit === e)), S = new Shell(plan);
        return paired.every((d) => O.exitFor(plan, d.door) === d.exit && !now.has(d.exit) && !!innerHalf(plan, d.exit, y, S));
      };
      const steps = sinking(plan, drops, { stairs: st.stairs, ways, keep: st.keep, npcs: st.laid?.npcs, widths, keeps }, left);
      for (;;) {
        const t = performance.now(), s = steps.next(), ms = performance.now() - t;
        spent += ms; T.worst = Math.max(T.worst, ms);
        if (s.done) {
          for (const w of s.value) {
            const L = out.get(w.exit)!;
            L.kind = 'steps'; L.steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
            tellDoorHeight(w.exit, { outY: L.outY, inY: L.inY, steps: L.steps });
            T.steps++;
          }
          break;
        }
        yield;
      }
      for (const [x, why] of left) { out.get(x)!.why = why; T.left[why] = (T.left[why] ?? 0) + 1; }
    }
  } catch (err) { console.warn('[interiors] steps', err); }
  laid.set(plan, out);
  stepStats.floors++; stepStats.ms += spent;
}
