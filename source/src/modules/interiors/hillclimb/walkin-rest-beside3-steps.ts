
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { addWells, bevelEntries, sinking } from '../climb/sidegrade.ts';
import { pinExits, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { dropUnfit } from '../climb/shopdoors.ts';
import { doorsHere, sillOf } from '../ewperf/cause-seat.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { doorsKnown, faceOf, type Doorway } from '../ewperf/inwalk-door.ts';
import type { Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { LEVEL, SILL } from '../ewperf/raised-steps.ts';
import { isShut } from '../fix/access-garagedoors.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import type { Exit } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';
import { doorstepFor } from '../threshold.ts';
import { intrudes, takenOn, turnedWell } from './walkin-rest-beside3-clear.ts';
import { hostsIn } from './walkin-kinds-rules.ts';
import type { Staging } from './walkin-rest.ts';

type Planned = { R: Ready; f: InteriorFloor; st: Staged; door: Entrance };
interface Walker { O: unknown; pair(h: Planned): Doorway[]; kinds?: { missed?: Set<string>; shared?: Set<string> } }

const NONE = { n: 0, riser: 0, tread: 0 };
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function thresholdOf({ ctx, O }: Pick<Staging, 'ctx' | 'O'>, d: Doorway, at: XZ): number {
  const face = faceOf(ctx, d.b, d.e, at);
  if (Number.isFinite(face.y)) return face.y!;
  if (d.way.guide && !doorstepFor(d.e)) try {
    const l = ctx.services.buildings?.drawnLeaves?.(d.b.id, d.e.at, at);
    if (l && l.leaf !== 'overhead' && Number.isFinite(l.y) && gap(l.at, at) < 3) return l.y;
  } catch {   }
  const k = sillOf(ctx, d.b, d.door, d.e);
  return k.drawn ? k.y : O.ground(d.out.x + d.out.nx * 0.3, d.out.z + d.out.nz * 0.3);
}

function doorways(s: Staging, W: Walker): { d: Doorway; at: XZ }[] {
  const { ctx, O, R, f, st } = s, b = R.b, I = O as unknown as { doors: Interiors['doors']; drawn?: Interiors['drawn'] };
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box);
  for (const k of frontsOf(ctx, O, b) ?? []) offerFronts(ctx, O, k.e.at[0], k.e.at[1]);
  const near = new Set([...I.doors.query(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 10)].filter((t) => t.b.id === b.id && !O.passage(b, t.e) && O.site.offers(t) && !O.walled.closed(b, t.e) && !isShut(b.id, t.e)));
  dropUnfit(near);
  I.drawn?.place(near);
  const list = [...near].sort((p, q) => +!!q.e.main - +!!p.e.main);
  if (!list.length) return [];
  const shown = O.shown as Map<(typeof list)[number], () => void>, was = [...shown];
  const pair = (door: Entrance) => W.pair({ R, f, st, door });
  const found = new Map<Exit, Doorway>(), notes = [W.kinds?.missed, W.kinds?.shared].filter((q): q is Set<string> => !!q).map((q) => [q, [...q]] as const);
  shown.clear();
  for (const t of list) shown.set(t, () => {});
  try {
    for (const d of pair(list[0].e)) found.set(d.exit, d);
    const done = new Set([...found.values()].map((d) => d.e));
    let tries = 0;
    for (const t of list.slice(1)) {
      if (done.has(t.e) || tries >= 6) continue;
      if ([...found.values()].some((d) => gap([d.out.x, d.out.z], [t.at.x, t.at.z]) < 3)) continue;
      tries++;
      for (const d of pair(t.e)) if (!found.has(d.exit)) { found.set(d.exit, d); done.add(d.e); }
    }
  } finally {
    shown.clear();
    for (const [t, off] of was) shown.set(t, off);
    for (const [q, l] of notes) { q.clear(); for (const k of l) q.add(k); }
  }
  return [...found.values()].map((d) => {
    const t = list.filter((q) => q.e === d.e).sort((p, q) => gap([p.at.x, p.at.z], [d.out.x, d.out.z]) - gap([q.at.x, q.at.z], [d.out.x, d.out.z]))[0];
    return { d, at: t ? [t.at.x, t.at.z] : d.e.at };
  });
}

export function* layBeside(s: Staging): Generator<void, void> {
  const { ctx, O, R, f, st, plan, y } = s, b = R.b, W = (globalThis as { __inwalk?: Walker }).__inwalk;
  if (!W || W.O !== O || f.basement || f.level < 0 || f.under?.length || R.units.length || st.homes.length || s.laid.size || !plan.exits.length) return;
  const first = b.entrances?.[0] ?? R.ents[0];
  if (!first || !ctx.services.buildings?.drawnLeaves || !doorsHere(ctx, b, first)) return;
  if (!doorsKnown(ctx, b, first)) { try { ctx.services.buildings.movedDoorstep?.(b.id, first, true); } catch {   } if (!doorsKnown(ctx, b, first)) return; }

  const all = doorways(s, W), drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), widths = new Map<Exit, number>();
  for (const { d, at } of all) {
    learnDoorstep(ctx, b, d.e);
    const outY = thresholdOf(s, d, at), rise = y - outY, a = Math.abs(rise);
    const kind = a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none';
    s.laid.set(d.exit, { outY, inY: y, steps: NONE, kind });
    widths.set(d.exit, d.width);
    if (kind === 'sill') ups.set(d.exit, -rise);
    else if (kind === 'none') drops.set(d.exit, rise);
  }
  bevelEntries(plan, ups);
  if (!drops.size) return;
  yield;

  const pins: [Entrance, Exit][] = [];
  for (const e of [...R.ents, ...all.map(({ d }) => d.door)]) { const x = e?.at && O.exitFor(plan, e); if (x) pins.push([e, x]); }
  pinExits(plan, pins);
  const keep = [...st.keep], hosts = hostsIn(O.heroes, b.id), taken = takenOn(plan, hosts, y), astray = new Set<Exit>();
  for (const h of hosts) for (const k of h.hops) if (k.leave && nearestFloor(R.L, k.to.level) === f) keep.push(plan.frame.toLocal(k.to.at[0], k.to.at[1]));
  const keeps = () => {
    const off = taken ? wellsOf(plan).filter((w) => intrudes(w, taken)) : [];
    for (const w of off) astray.add(w.exit);
    if (off.length) return false;
    const now = new Set(doorways(s, W).map(({ d }) => d.exit));
    return all.every(({ d }) => now.has(d.exit));
  };
  const left = new Map<Exit, string>(), o = { stairs: st.stairs, ways: st.ways, keep, npcs: st.laid?.npcs, widths, keeps };
  const wells: Well[] = [...(yield* sinking(plan, drops, o, left))];
  if (taken) for (const x of astray) {
    if (wells.some((w) => w.exit === x)) continue;
    yield;
    const w = turnedWell(plan, x, drops.get(x)!, widths.get(x)!, taken, st.stairs, wells);
    if (!w || intrudes(w, taken)) { left.set(x, 'would end in an authored room'); continue; }
    addWells(plan, [w], o);
    wells.push(w); left.delete(x);
  }
  for (const w of wells) {
    const L = s.laid.get(w.exit)!;
    L.kind = 'steps'; L.steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
    tellDoorHeight(w.exit, { outY: L.outY, inY: L.inY, steps: L.steps });
  }
  for (const [x, why] of left) s.laid.get(x)!.why = why;
}
