import { addWells } from '../climb/sidegrade.ts';
import type { Well } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import type { Entrance } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor } from '../api.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Owner, Ready, Staged } from '../ewperf/inwalk-hold.ts';
import type { Plan } from '../plan.ts';
import { laidAt, laidOn } from '../ewperf/raised-steps.ts';
import { carrySteps } from './walkin-fit-steps.ts';
import { fixesFor, noteFixes, safely, type Staging } from './walkin-rest.ts';

type Lay = () => Generator<void, void>;
interface Walker { O: unknown; kinds?: { missed?: Set<string>; shared?: Set<string> }; pair(h: { R: Ready; f: InteriorFloor; st: Staged; door: Entrance }): Doorway[] }

export function restPlan(ctx: Ctx, owner: object, R: Ready, f: InteriorFloor, plan: Plan, y: number) {
  if (ctx.config?.capture) return;
  const more = fixesFor(R.b.id);
  if (!more.length) return;
  noteFixes(plan, more);
  for (const x of more) safely(() => x.plan?.({ ctx, O: owner as Owner, R, f, plan, y }));
}

function unnoted<T>(f: () => T): T | undefined {
  const K = (globalThis as { __inwalk?: Walker }).__inwalk?.kinds, missed = K?.missed, shared = K?.shared;
  if (!missed || !shared) return safely(f);
  const m = [...missed], s = [...shared];
  try { return safely(f); } finally {
    missed.clear(); for (const k of m) missed.add(k);
    shared.clear(); for (const k of s) shared.add(k);
  }
}

export function* restSteps(ctx: Ctx, owner: object, R: Ready, f: InteriorFloor, st: Staged, lay: Lay): Generator<void, void> {
  const more = ctx.config?.capture ? [] : fixesFor(R.b.id);
  if (!more.length) { yield* lay(); return; }
  const doors = () => {
    const W = (globalThis as { __inwalk?: Walker }).__inwalk, door = R.ents.find((e) => safely(() => (owner as Owner).floorBehind(R, e)) === f) ?? R.ents[0];
    return W && W.O === owner && door ? safely(() => W.pair({ R, f, st, door })) ?? [] : [];
  };
  const s: Staging = { ctx, O: owner as Owner, R, f, plan: st.plan, y: st.y, st, laid: new Map(), doors };
  for (const x of more) unnoted(() => x.before?.(s));
  yield* lay();
  if (!laidAt(st.plan) && more.every((x) => x.serves)) return;
  const laid = laidOn(st.plan);
  for (const [e, l] of s.laid) laid.set(e, l);
  s.laid = laid;
  for (const x of more) {
    const g = unnoted(() => x.after?.(s));
    if (g) for (;;) { const r = unnoted(() => g.next()); if (!r || r.done) break; yield; }
  }
}

export function restFitted(d: Doorway, st: Staged) {
  for (const f of fixesFor(d.b.id)) if (f.fitted) safely(() => f.fitted!(d, st));
  if (d.way.across) safely(() => carrySteps(d, st.plan, st.y));
}

export function layWells(s: Staging, wells: Well[]) {
  addWells(s.plan, wells, { stairs: s.st.stairs, ways: s.st.ways, keep: s.st.keep, npcs: s.st.laid?.npcs });
  for (const w of wells) {
    const h = { outY: s.y - w.drop, inY: s.y, steps: { n: w.n, riser: w.rise, tread: w.tread, width: w.width } };
    s.laid.set(w.exit, { ...h, kind: 'steps' });
    tellDoorHeight(w.exit, h);
  }
}
