import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Lore } from '../../lore.ts';
import type { PackActivity, Session } from '../../packs.ts';
import { onStart } from '../../play-world/veo/keep.ts';
import { calmAll, calmCourse, openCourse, startBike, startFixture, takeStart } from '../../play-world/veo/cross.ts';
import type { Network } from '../../packs/veo/hubs.ts';
import { CROSS, crossJob as original, findCourse } from '../../packs/veo/jobs.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { Rival } from './cast.ts';
import { KINDS } from './errands.ts';
import { Atlas, parse, setupFor } from './plan.ts';
import { LEAD, Ride, rivalLook } from './ride.ts';
import { errandAt } from './rules.ts';

let forced: string | null = null, once = false;
let last: Ride['result'] = null;
const page = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);

export const BLURB = `${LEAD} forgot something vital. Again. Rush it across campus on a Veo: thread the busy shortcut or take the quiet way, grab extras on a detour and outrun rivals.`;

function expose() {
  if (typeof window === 'undefined') return;
  (window as unknown as { crossDebug: unknown }).crossDebug = {
    kinds: KINDS,
    force(q: string | null) { forced = q; once = false; },
    get run() { return (page()?.services.activities as unknown as { run?: { session?: Session } } | undefined)?.run?.session?.data.cross ?? null; },
    get last() { return last; },
    start(q: string) {
      if (!parse(q)) throw new Error(`Unknown errand ${q}. Try ${KINDS.join(', ')}`);
      const A = page()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      forced = q; once = true;
      A.start(CROSS, { travel: true });
    },
  };
}

export function crossJob(net: Network, big: boolean, get: () => Rides | undefined, taken: readonly XZ[] = [], lore?: Lore): PackActivity | null {
  const base = original(net, big, get, taken, lore);
  if (!base) return null;
  let atlas: Atlas | null = null, played = 0;
  const drawn = new Map<number, { n: number; q: string | null }>();
  expose();

  onStart(net, CROSS, (h, rides) => {
    const c = findCourse(net, big, taken);
    if (!c) return;
    startFixture(h, rides, c.path, CROSS, (_set, q) => {
      const n = Math.max(played, q.completions?.(CROSS) ?? 0), ask = parse(forced ?? q.ctx.config?.params?.get('cross'));
      if ((ask?.kind ?? errandAt(n).kind) !== 'rival') return;
      const S = setupFor((atlas ??= new Atlas(net, big, c)), n, ask), foe = S.errand.rival;
      if (!foe) return;
      const course = openCourse(q.ctx, S.branches.map((b) => b.way.path));
      if (!course) return;
      Rival.make(q, S.branches[S.rival].way, foe.shirt, rivalLook(S, q.ctx.services.characters), course, true);
      course.done(false);
    });
  });
  return {
    ...base, description: BLURB,
    plan(from, n, rng) {
      if (n < 0) return base.plan(from, n, rng);
      const key = rng(), ask = drawn.get(key) ?? { n, q: forced ?? page()?.config?.params?.get('cross') ?? null };
      drawn.set(key, ask);
      if (once) { forced = null; once = false; }
      if (drawn.size > 8) drawn.delete(drawn.keys().next().value!);
      if (!atlas) { const c = findCourse(net, big, taken); if (!c) return base.plan(from, n, rng); atlas = new Atlas(net, big, c); }
      let S;
      try { S = setupFor(atlas, ask.n, parse(ask.q)); } catch (e) { console.warn('[activities] cross', e); return base.plan(from, n, rng); }
      const setup = S, reward = kit.wage(S.par), finale: [string, string] = [LEAD, S.errand.late];
      const path = S.branches[0].way.path;
      let ride: Ride | null = null;
      const step: Step = {
        type: 'custom', at: path.sample(path.length).at, radius: 8, text: `Rush ${S.errand.what} to ${S.course.to.name}`, refill: true, done: finale,
        ...(lore ? { lore: [lore.id] } : {}),
        script: {
          tick: (_s, dt) => ride?.tick(dt) ?? false,
          draw: (_s, fx) => ride?.draw(fx),
          hide: () => !ride?.off,
        },
      };
      const plan: Plan = {
        reward, bonus: kit.five(reward * 0.4), time: Math.ceil(Math.max(S.par, ...S.branches.map((b) => b.par ?? 0)) * 1.7 + 20), steps: [step],
        script: {
          police: false, ...calmAll(get()?.h?.ctx), countdown: 3, timeout: 'Out of time', fastTravel: false,
          stage(_w, h) {
            const rides = get();
            if (!rides) return;
            calmCourse(h, setup.branches.map((b) => b.way.path));
            startBike(h.ctx, rides, takeStart(h.ctx, path), path, true);
          },
          begin(s) {
            const rides = get();
            if (!rides) { s.fail('No bikes available'); return; }
            ride = new Ride(setup, rides, step, finale, ask.n);
            finale[1] = setup.errand.late;
            ride.begin(s);
          },
          tick(_s, dt) { ride?.idle(dt); },
          end(_s, won) { ride?.over(won); last = won ? ride?.result ?? null : null; played = Math.max(played, ask.n + 1); },
        },
      };
      return plan;
    },
  };
}
