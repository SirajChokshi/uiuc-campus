import { allowedVariants, variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { ORIENT_REWARD, orientPlan as classic } from '../../packs/explore/compass.ts';
import type { Gazetteer } from '../../packs/explore/gazetteer.ts';
import { outingPlan, type Beat } from '../../packs/explore/outing.ts';
import type { PackHost, Session } from '../../packs.ts';
import type { Plan } from '../../plan.ts';
import { troupeOf } from '../../play-world/orient/cast.ts';
import { castOutings, courseGrounds } from '../../play-world/orient/course.ts';
import { sameLayout, staged } from '../../play-world/orient/grounds.ts';
import { rngFrom } from '../../sites.ts';
import { layOut, type Course } from './course.ts';
import { HOST, INTRO } from './lines.ts';
import { coursePlan } from '../../ndoor1/courserun.ts';
import { courseFor, MODES, ROTATION, type Mode } from './rules.ts';
import { variantAllowed as introVariant } from '../../peaceful-missions/intro-guard.ts';
import { calmOrientPlan, orientWords } from '../../peaceful-missions/intro-words.ts';
import { DriftRun, RivalRun, ScoreRun, ShadowRun, type AnyRun } from './run.ts';

export { canOrient, ORIENT_REWARD, orientHome } from '../../packs/explore/compass.ts';

const ORIENT_ABOUT = 'A new kind of course each run: grab the flags worth the most, outwit a rival, shake off a copycat, tame a drifting compass or beat Mikko’s pace.';
export const describe = (id: string, about: string) => (id === 'explore-compass' ? orientWords(ORIENT_ABOUT) : about);

const debug = { force: '', modes: allowedVariants('explore-compass', ROTATION) };
if (typeof window !== 'undefined') (window as unknown as { orientDebug: typeof debug }).orientDebug = debug;
const forced = () => debug.force || (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('orient') : null);

export const cast = (h: PackHost) => castOutings(h, forced);

const RUNS: Record<Mode, new (s: Session, G: Gazetteer, c: Course, again: boolean, rng: () => number, grounds?: ReturnType<typeof courseGrounds>) => AnyRun> = { score: ScoreRun, rival: RivalRun, drift: DriftRun, shadow: ShadowRun };

export const orientPlan = (G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null => calmOrientPlan(course(G, start, n, rng));

function course(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const asked = courseFor(n, forced()), mode = introVariant(`orient:${asked}`) ? asked : ROTATION.find((m) => introVariant(`orient:${m}`)) ?? 'pace', seed = Math.floor(rng() * 1e9);
  if (mode === 'pace') return coursePlan(G, start, n, rng, ORIENT_REWARD) ?? classic(G, start, n, rng);
  const c = sameLayout(G, `${mode}${seed}`, () => layOut(G, start, mode, rngFrom(`orient${seed}`)) ?? MODES.filter((m) => introVariant(`orient:${m}`) && variantAllowed('explore-compass', m) && m !== mode).map((m) => layOut(G, start, m, rngFrom(`orient${seed}`))).find(Boolean));
  if (!c) return classic(G, start, n, rng);
  const beats: Beat<AnyRun>[] = Array.from({ length: Math.max(1, c.legs.length) }, (_, i) => ({ text: INTRO[c.mode].goal, enter: (o) => o.open(i) }));
  const Make = RUNS[c.mode];
  const grounds = courseGrounds(c);
  const plan = outingPlan(start, ORIENT_REWARD, beats, (s) => new Make(s, G, c, n >= ROTATION.length, rngFrom(`orient.run${seed}`), grounds), { timeout: 'The course closed before you finished' });
  staged(plan, grounds, (_w, h) => troupeOf(h.ctx, 'explore-compass')?.take());
  plan.time = c.clock;
  plan.finale = [HOST, INTRO[c.mode].won];
  return plan;
}
