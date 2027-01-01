import { allowedVariants } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist, Path } from '../../graph.ts';
import { EXAM, rateExam } from '../../packs/roadtrips/exam.ts';
import { chooseRoutes, findControls, streets, verge, type Route } from '../../packs/roadtrips/routes.ts';
import { PASS } from '../../packs/roadtrips/rules.ts';
import { tripPlan, variants } from '../../packs/roadtrips/trip.ts';
import type { PackActivity, PackWorld } from '../../packs.ts';
import { kit } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { reserveStart, staged } from '../../play-world/trips/cast.ts';
import { examWorld } from '../../play-world/trips/exam.ts';
import { DILEMMA_IDS, fill, MOODS, ofExaminer } from './cast.ts';
import { Exam, type Setup } from './exam.ts';
import { layOut, moreRoutes, placeFor } from './layout.ts';
import { dayFor, parseForced, type Forced } from './rules.ts';
import { examWorldOf } from './people.ts';

export { EXAM };

const debug = { force: '', moods: MOODS.map((m) => m.id), dilemmas: allowedVariants('roadtrips-exam', DILEMMA_IDS), routes: 0 };
if (typeof window !== 'undefined') (window as unknown as { examDebug: typeof debug }).examDebug = debug;

export interface Course { first: Route; routes(): Route[]; setup(r: Route, n: number, seed: number, forced?: Forced): Setup; pick(n: number, forced?: Forced): Route }

export function examCourse(w: PackWorld, avoid: XZ[]): Course | null {
  const { sites } = w, world = w.ctx?.services.world;
  const g = streets(sites, (r) => ({ residential: 1, tertiary: 1.05, secondary: 1.6, primary: 4 } as Record<string, number>)[r.kind] ?? 3);
  const rate = (r: Route) => {
    if (world?.control) r.controls = findControls(sites, r, world);
    return rateExam(r) - (avoid.some((a) => dist(a, r.inLane(0)) < 120) ? 3 : 0);
  };
  const want = { from: sites.spawn, near: 350, far: w.big ? 1000 : 900, key: 'roadtrips.exam', count: 3, lead: 70, tail: 45 };
  let base = chooseRoutes(sites, g, { ...want, near: w.big ? 550 : 350, tries: 10, wrapUp: 75 }, rate);
  if (!base.length) base = chooseRoutes(sites, g, { ...want, tries: 20 }, rate);
  if (!base.length) return null;
  let all: Route[] | null = null;
  const places = new Map<string, string>();
  const routes = () => {
    if (!all) { all = [...base, ...moreRoutes(sites, g, base[0], 4, w.big, world)]; debug.routes = all.length; }
    return all;
  };
  return {
    first: base[0], routes,
    pick(n, f = {}) {
      const list = routes();
      if (f.route !== undefined) return list[f.route % list.length];
      const first = list[Math.max(0, n) % list.length], want = f.dilemmas;
      if (!want?.length) return first;
      return [first, ...list].find((r) => layOut(sites, r, want, want.length).length === want.length) ?? first;
    },
    setup(r, n, seed, f = {}) {
      const day = dayFor(n, rngFrom(`exam${seed}`), f, r.length), k = MOODS.indexOf(day.mood) * 2 + day.mood.errands.indexOf(day.errand), key = `${routes().indexOf(r)}:${k}`;
      let place = places.get(key);
      if (!place) places.set(key, (place = placeFor(sites, r, day.errand, k)));
      return { day, place, spots: layOut(sites, r, day.order.map((o) => o.id), day.count), rng: rngFrom(`exam.run${seed}`) };
    },
  };
}

export function examTrip(w: PackWorld, avoid: XZ[]): PackActivity | null {
  const course = examCourse(w, avoid);
  if (!course) return null;
  const variant = variants(), lanes = new Map<Route, Path>(), first = course.first;
  reserveStart(w.ctx, EXAM, first.inLane(0));
  const pay = (r: Route) => kit.wage(r.length / 8 + 10 + r.controls.reduce((t, c) => t + (c.kind === 'signal' ? 10 : 4), 0));
  return {
    id: EXAM, kind: 'driving_school', name: 'Driving test', meet: true, suggest: 6, at: verge(w.sites, first, 0) ?? first.inLane(0), reward: pay(first),
    description: ofExaminer(`Impress a fussy examiner who has an errand of {his} own. Bend a rule to help someone, or keep your sheet clean. ${PASS} points passes.`),
    plan(_f, n, rng) {
      const i = n < 0 ? 0 : variant(n, rng), seed = Math.floor(rng() * 1e9);
      const forced = n < 0 ? { dilemmas: [] } : parseForced(debug.force || w.ctx?.config.params.get('exam'));
      const r = n < 0 ? first : course.pick(i, forced);
      const o = n < 0 ? null : course.setup(r, i, seed, forced);
      let lane = lanes.get(r);
      if (!lane) { const k = Math.ceil(r.length / 4); lanes.set(r, (lane = new Path(Array.from({ length: k + 1 }, (_q, j) => ({ at: r.inLane((r.length * j) / k), width: 3 }))))); }
      const world = o && staged(w.ctx, (ctx, h, ahead) => examWorldOf(() => examWorld(ctx, h, r, o.spots, ahead), r, o.spots, o.day.order));
      return tripPlan({ reward: pay(r), course: lane, text: o ? fill(o.day.errand.goal, o.place) : `Pass with ${PASS} or more`, vehicle: { kind: 'sedan', at: r.inLane(0), yaw: r.yawAt(0), seat: true, color: '#e8edf2' },
        script: { traffic: 0.4, crowd: 0.5, ...(world ? { stage: world.stage } : {}) }, make: (s, car) => { world?.open(s); return new Exam(s, car, r, o ?? course.setup(r, 0, seed)); } });
    },
  };
}
