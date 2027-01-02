import type { XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { caseyNow, exposeCasey } from '../companions/casey.ts';
import type { Markers } from '../fx.ts';
import { dist } from '../graph.ts';
import { rideOf } from '../missions/opening.ts';
import type { PackHost } from '../packs.ts';
import { holdUnfinished } from '../nsave/unfinished.ts';
import { over } from '../peaceful-missions/over.ts';
import { idAllowed } from '../peaceful-missions/saves.ts';
import type { Activity, Plan } from '../plan.ts';
import { layoutOf } from '../play-world/tours/keep.ts';
import { courseOf } from '../play-world/tours/opening.ts';
import { colorOf, iconOf } from '../session.ts';
import { rngFrom } from '../sites.ts';
import { reuseAnswers } from './answers.ts';
import { opening, RESUME_OPENING, START_OPENING } from './api.ts';
import { beginArrival, endArrival, tendArrival } from './arrival.ts';
import { paceMarks } from './arrival-marks.ts';
import { WaitingCasey, type Post } from './casey.ts';
import { dropWish, holdOpening, spendWish, wished } from './gate.ts';
import { lazySpots } from './prompt-spots.ts';
import { CASEY_SAVE, waitingSpot } from './spot.ts';
import { dropStory, keepStory } from './story.ts';
import { keepWaiting } from './waiting.ts';

export { roamingCasey } from './casey.ts';

interface Inner {
  introAt: number;
  run?: { a: Activity; plan: Plan } | null;
  fx?: Markers;
  range?: number[];
  acts?: Activity[];
  flow?: { plan(a: Activity, here: XZ, n: number, k?: unknown): { plan: Plan | null }; coming?: { a: Activity } };
  offered?(a: Activity): boolean;
  start(id: string, o?: { travel?: boolean }): void;
  launch?(a: Activity, travel: boolean): void;
}
type Fn = (...a: any[]) => any;
const ID = 'intro';
const isStart = (l: string) => l === START_OPENING || l === RESUME_OPENING;
const labelOf = (i: Interaction) => (typeof i.label === 'function' ? i.label() : i.label);

export interface Roam { update(dt: number): void }

export function freeRoam(h: PackHost, saved: (a: Activity) => Plan | null): Roam | null {
  const ctx = h.ctx, A = ctx.services.activities as unknown as Inner | undefined;
  exposeCasey(A);
  if (!A || typeof A.introAt !== 'number') return null;
  holdOpening(A, ctx.config.params);
  if (A.flow && ctx.state?.flags && (A.flow as { d?: unknown }).d) {
    holdUnfinished(A.flow);
    keepStory(ctx.state.flags, () => ctx.state.save?.());
    ctx.events.on('activity:end', ({ activity, success, cause }) => { if (success || cause === 'quit') dropStory(activity.id); });
  }
  const a = (A.acts ?? h.activities)?.find((q) => q.id === ID);
  if (!a || !ctx.interactions?.add) return null;
  const flow = A.flow;
  if (flow?.plan) over<Fn>(flow, 'plan', (f) => (x: Activity, here: XZ, n: number, k?: unknown) =>
    f()?.call(flow, x, x.id === ID && flow.coming?.a !== x && !h.completions(ID) ? [x.at[0], x.at[1]] : here, n, k));
  const forget = () => { if (ctx.state?.flags?.[`activities.${CASEY_SAVE}`] !== undefined) h.eco?.set(CASEY_SAVE, undefined); };
  const casey = new WaitingCasey(ctx, h.sites);
  let post: Post | null = null, beside = false, stale = true, handing = false;

  const find = () => {
    stale = false;
    let plan: Plan | null = null;
    try { plan = saved(a) ?? a.plan(a.at, 0, rngFrom('intro:post')); } catch (e) { console.warn('[activities] free roam', e); }
    const s = plan?.steps[0];
    if (s) post = s.npc ?? { at: s.at, yaw: 0, appearance: { seed: 4127, outfit: 'staff', shirt: '#ff5f05' }, anim: 'wave' };
  };
  const spot = (): XZ => {
    if (stale) find();
    const at = opening.saved() ? waitingSpot(ctx.state.flags[`activities.${CASEY_SAVE}`]) : null;
    return at && h.sites.within(at) ? at : post?.at ?? a.at;
  };
  const offered = () => !A.run && A.introAt < 0 && idAllowed(ID) && !h.completions(ID) && (A.offered ? A.offered(a) : true);
  const where = () => casey.at ?? spot();
  keepWaiting(A, () => {
    if (h.completions(ID)) return null;
    if (A.run?.a.id !== ID) return where();
    const now = caseyNow()?.at;
    return now ? [now.x, now.z] : null;
  });

  const prompt: Interaction = {
    label: () => (opening.saved() ? RESUME_OPENING : START_OPENING),
    at: () => h.ground(where()), radius: 4, reach: { loose: 4 }, priority: 3, mission: ID,
    enabled: () => ctx.services.player.mode === 'foot' && !h.indoors && offered(),
    run: () => {
      if (!offered()) return;
      const I = ctx.interactions, was = I.using;
      beside = true;
      if (!was) I.using = { action: 'interact', label: labelOf(prompt), item: prompt };
      try { A.start(ID); } finally { beside = false; I.using = was; }
    },
  };
  ctx.interactions.add(prompt);

  if (A.launch) over<Fn>(A, 'launch', (f) => (x: Activity, travel: boolean) => {
    endArrival(ctx);
    if (x.id !== ID) return f()?.call(A, x, travel);
    const I = ctx.interactions, was = I.using;
    if (!beside && was && isStart(was.label ?? labelOf(was.item))) I.using = null;
    try { return f()?.call(A, x, beside ? false : travel); } finally {
      I.using = was;
      if (handing) { handing = false; casey.untag(); }
    }
  });
  reuseAnswers(ctx, A);
  lazySpots(A, ctx.interactions);
  let marking = false;
  if (!wished(A)) beginArrival(ctx);
  if (A.fx) paceMarks(ctx, A.fx, () => marking);
  if (A.fx) over<Fn>(A.fx, 'end', (f) => () => {
    const range = A.range?.[0] ?? 150, at = where();
    marking = true;
    try { if (!h.indoors && dist(at, h.here) < range && offered()) A.fx!.marker(at[0], at[1], colorOf(ID), iconOf(ID), false, range); } finally { marking = false; }
    return f()?.call(A.fx);
  });

  ctx.events.on('game:ready', () => {
    if (wished(A) && !h.completions(ID) && idAllowed(ID)) { endArrival(ctx); A.introAt = ctx.time + 1.5; }
    else if (wished(A)) beginArrival(ctx);
    else spendWish(A);
  });
  ctx.events.on('activity:start', ({ activity }) => {
    endArrival(ctx);
    if (wished(A) || ctx.config.params.has(ID)) dropWish();
    spendWish(A);
    if (activity.id !== ID) { stale = true; return; }
    if (!opening.saved()) forget();
    const ride = A.run && rideOf(A.run.plan);
    if (ride) {
      const path = courseOf(ride.leg);
      casey.hand(layoutOf([path[0], path[path.length - 1]]));
      handing = true;
    } else casey.drop();
    if (!A.launch) { handing = false; casey.untag(); }
  });
  ctx.events.on('activity:end', ({ activity }) => {
    stale = true;
    if (activity.id === ID) { handing = false; casey.untag(); if (!opening.saved()) forget(); }
  });

  return {
    update(dt) {
      tendArrival(ctx, dt);
      if (A.run?.a.id === ID) return;
      if (h.completions(ID) || !idAllowed(ID)) { casey.drop(); return; }
      const at = spot();
      if (post) casey.tend(dt, post, at);
    },
  };
}
