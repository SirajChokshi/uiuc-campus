import { variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import { judged } from '../../nplay/goals.ts';
import type { Ground } from '../../packs/errands/places.ts';
import { shuffle } from '../../packs/errands/rules.ts';
import { quipOf, staged } from '../../packs/errands/stage.ts';
import { roverLayout } from '../../play-world/errands/rover.ts';
import { kit, type Plan } from '../../plan.ts';
import { pick, rngFrom } from '../../sites.ts';
import { clock } from '../../store.ts';
import { BOOK_TIP, Chase, CLERK, BOT, MAKER, type Spec } from './chase.ts';
import { ambushable, coursesFor, type Course } from './courses.ts';
import { MOODS, parOf, scoreOf, type Mood } from './moods.ts';
import { castGender, speakOf } from '../persona.ts';

export const ROVER_ABOUT = 'Biscuit the book rover has bolted with overdue library books. Read his mood, then wear him out, head him off, lure him in or save his spilled books. For gold: catch him quickly, play to his mood and save spilled books.';

const SIGNED = ['One overdue robot, returned. No fines this time.', speakOf('Tell Ines next time {she} can use the book drop.', castGender({ role: 'inventor', name: MAKER })), 'All accounted for. Even “Advanced Snacks.”'];
const SAVED = ['And you rescued the strays! Honorary librarian status granted.', 'Not a page bent. I’m putting you on the staff picks shelf.'];

export const debug = { force: '', moods: MOODS.map((m) => m.id), courses: [] as string[] };
if (typeof window !== 'undefined') (window as unknown as { rover: typeof debug }).rover = debug;

const forced = () => (debug.force || (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('rover') : '') || '').split(',');

export function choose(courses: Course[], n: number, rng: () => number, force: string[] = [], bends: (c: Course) => number = () => 1): { mood: Mood; course: Course } {
  const k = Math.max(0, n), lap = Math.floor(k / MOODS.length);
  const order = lap ? shuffle(MOODS, rngFrom(`rover-moods-${lap}`)) : MOODS;
  let mood = MOODS.find((m) => force.includes(m.id)) ?? order[k % MOODS.length];
  if (!variantAllowed('errands-rover', mood.id)) mood = MOODS.find((m) => variantAllowed('errands-rover', m.id)) ?? mood;
  const i = k < courses.length ? k : Math.floor(rng() * courses.length);
  let course = courses[i];
  if (mood.weak === 'cutoff' && bends(course) < 0.4) course = [...courses].sort((a, b) => bends(b) - bends(a))[0];
  return { mood, course: courses.find((c) => force.includes(c.id)) ?? course };
}

export const PAR = 40, NEED = 5;

export function planRover(g: Ground, c: { path: Path; at: XZ }, n: number, rng: () => number): Plan | null {
  if (n <= 0) rng = rngFrom('errands-rover-first');
  const libs = g.sites.landmarks.filter((l) => l.buildingId && g.sites.geo.buildings.get(l.buildingId)?.kind === 'library' && dist(l.at, c.at) > 30 && dist(l.at, c.at) < 450)
    .concat(g.sites.buildingsAround(c.at, 30, 450, /^library$/, 4));
  const near = kit.nearest(libs, c.at);
  const home = (near.length ? (n <= 0 ? near[0] : pick(near.filter((l) => dist(l.at, c.at) < dist(near[0].at, c.at) + 120), rng)) : null) ?? g.sight(c.at, g.m(80), g.m(160), rng, n < 0);
  if (!home) return null;
  const courses = n < 0 ? [{ id: 'home', name: '', path: c.path, sight: null }] : coursesFor(g, c);
  if (n >= 0) debug.courses = courses.map((q) => q.id);
  const { mood, course } = choose(courses, n, rng, n < 0 ? [] : forced(), (q) => ambushable(q, (p, r) => g.sites.clearLine(p, r) && !g.sites.fenced(p, r) && !g.sites.onRoadway(r)));
  const time = 150, reward = kit.wage(36 + 35, 0.85);
  const par = parOf(mood, PAR);
  const spec: Spec = { at: c.at, course, mood, home, time, par, reward, n, need: NEED };

  const finish = (r: Chase) => {
    const score = scoreOf(r.t, r.credit, par), books = r.saved;
    judged(r.s, [
      { label: 'Chase', v: r.t, best: 20, step: 5, show: (v) => clock(Math.floor(v)), aim: (v) => `<${clock(v)}` },
      { label: 'Time credit', v: r.credit, best: 40, step: 5, show: (v) => `${Math.round(v)} s`, aim: (v) => `${Math.round(v)} s+` },
    ], ([t, k]) => scoreOf(t, k, par), score);
    r.settle(score, reward, `${BOT} caught in ${Math.round(r.t)} s${books ? `, ${books} ${books === 1 ? 'pile' : 'piles'} of books saved` : ''}`, reward * 0.4 * score + books * BOOK_TIP + r.perk);
    r.s.plan.finale = [CLERK, quipOf(books >= 2 ? SAVED : SIGNED)];
  };

  return roverLayout(staged((s) => new Chase(s, spec), [
    { text: `See what ${MAKER} built`, at: c.at, tick: (r) => { r.phase = 'meet'; r.s.step.at = r.maker.at; r.go(r.maker.at, false, false, 3.5); r.s.step.progress = r.blocked() || undefined; return r.loose; } },
    {
      text: `Catch ${BOT} the rover`, at: course.path.points[0].at, time, quiet: true,
      enter: (r) => {
        r.phase = 'chase'; r.s.ctx.state.stamina = 100; r.panel = r.gauges(`${BOT} · ${mood.name}`, 'Boost charge');
        r.unmark = r.s.marker({ id: 'errands-rover', at: () => r.pos, kind: 'goal', icon: 'target', label: BOT, color: '#ff6a4d' });
      },
      hide: (r) => dist(r.pos, r.here) < 30, tick: (r, dt) => r.chase(dt),
    },
    {
      text: `Walk ${BOT} to ${CLERK}`, at: home.at,
      enter: (r) => {
        finish(r); r.goHome();
        r.offer('Return the books', r.clerk, 4, () => { r.clerk.idle('idle'); r.pass(r.props.book(1), r.clerk); r.phase = 'handed'; r.s.hush(); r.after(0.9, () => { r.phase = 'done'; }); }, () => r.phase === 'home');
      },
      tick: (r, dt) => {
        r.trot(dt); r.s.step.at = r.clerk.at;
        if (r.phase !== 'home') { r.hold(); return r.phase === 'done'; }
        r.s.step.progress = r.blocked() || undefined;
        r.go(r.clerk.at, true, false, 2.8);
      },
    },
  ], { reward, script: { timeout: `${BOT} ran off to start his own book club`, crowd: 0.5, traffic: 0.5 } }), c.at, course, home.at);
}
