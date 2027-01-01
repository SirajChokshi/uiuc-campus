import { peacefulStory } from '../../peaceful-story/gate.ts';
import { headstartText, WAKE_ABOUT, wakeForks } from '../../peaceful-story/wake.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import { enterCar, leader, pause, retire, skippable, stageLeader } from '../../packs/story/beats.ts';
import { type Line } from '../../packs/story/cast.ts';
import { kerbside, type Chapter, type Script, type World } from '../../packs/story/chapter.ts';
import { waitingSpot } from '../../packs/story/framing.ts';
import { checkpoint } from '../../packs/story/resume.ts';
import { lob } from '../../packs/story/spill.ts';
import type { Ride, Stage } from '../../packs/story/stage.ts';
import { disband, lotFor, lotOf, type Lot, type Patch } from '../../play-world/wake/ground.ts';
import { unload } from '../../play-world/wake/spoils.ts';
import { rngFrom } from '../../sites.ts';
import { chase, chaseGround, hushRoads } from './chase.ts';
import { runOf, type Scene } from './contract.ts';
import { COURSE_COUNT, courseFor, knowRoutes } from './course.ts';
import { homeward } from './homeward/index.ts';
import { around } from './kit.ts';
import { ending } from './lore.ts';
import { rouse } from './rouse/index.ts';
import { guardStage } from '../story-cast.ts';
import { MO, ofMo } from './mo.ts';

export function switches(): Record<string, string> {
  const out: Record<string, string> = {};
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('wake');
  for (const pair of q?.split(',') ?? []) { const [k, v] = pair.split(':'); if (k && v) out[k] = v; }
  const w = (globalThis as { wake?: Record<string, unknown> }).wake;
  if (w && typeof w === 'object') for (const [k, v] of Object.entries(w)) out[k] = String(v);
  return out;
}

let last: { seed: number; n: number } | null = null;
function seedFor(retry: boolean) {
  if (retry && last) return last;
  const n = last ? last.n + 1 : 0;
  return (last = { seed: typeof window === 'undefined' ? 1 + n : Math.floor(Math.random() * 1e9), n });
}

export const wake = (told: Chapter): Chapter => ({
  ...told,
  secs: 260,
  get about() { return peacefulStory() ? WAKE_ABOUT : 'Sal founded the club and has been napping ever since. Get him going your way, then chase the club’s boxes behind his roommate’s pickup. Stick with Mo, or break off for treasure and shortcuts.'; },
  script(w, base, next, retry) {
    const { A } = w, old = told.script(w, base, next, retry), sw = switches();
    const run = sw.seed !== undefined ? { seed: Number(sw.seed) || 0, n: Number(sw.seed) || 0 } : seedFor(retry);
    const rng = (part: string) => rngFrom(`wake:${run.seed}:${part}`);
    const cafe = A.shop(base.host, 90, ['coffee']), kerb = kerbside(w, cafe.at, base.stop);
    const pick = sw.course !== undefined ? Number(sw.course) || 0 : run.n % COURSE_COUNT;
    let course = courseFor(w, kerb, next, pick, rngFrom(`course${pick}:${run.seed % 3}`));
    for (let j = 1; A.big && j < COURSE_COUNT && course.forks.length < 2; j++) {
      const other = courseFor(w, kerb, next, (pick + j) % COURSE_COUNT, rngFrom(`course${(pick + j) % COURSE_COUNT}:${run.seed % 3}`));
      if (other.forks.length > course.forks.length) course = other;
    }
    course = { ...course, forks: wakeForks(course.forks) };
    const { leg, home, path } = course, lead = 30;
    const truck: Ride = { owner: { ...MO, look: { ...MO.look } }, name: 'Mo’s pickup', kind: 'pickup', color: '#2f8f5b' };
    const scene: Scene = { w, A, base, cafe, leg, home, forks: course.forks.map((f) => f.way), truck, retry, seed: run.seed, rng, force: (p) => sw[p] };
    const up = rouse(scene), back = homeward(scene);
    let held = 0, ground: Patch | null = null;
    const hold = (lot: Lot) => {
      if (ground?.set.held) { if (lot.st) ground.join(lot.st); return ground; }
      return (ground = chaseGround(lot, course));
    };
    const calls: [number, Line[]][] = [];
    const finale: Line[] = [...(old.finale ?? [])];

    const rush = around(back.step, {
      enter(st) {
        st.load(null, leader(st)?.car); st.load('boxes');
        const mo = leader(st);
        if (mo && st.s.data.wakeLed) { st.s.data.leader = undefined; mo.want = 8; mo.leaving = true; } else retire(st, home.path);
        const extraTime = runOf(st).haul?.headstart ?? 0;
        if (extraTime && st.s.time !== undefined) { st.grant(extraTime); st.s.hud.toast(headstartText(extraTime), 3.5); }
      },
    });

    let undo: (() => void) | null = null, spoke = false;
    const coda = around(old.steps[old.steps.length - 1], {
      enter(st) {
        spoke = false;
        const r = runOf(st), [n, of] = (st.s.data.saved as [number, number] | undefined) ?? [1, 1], e = ending(r, n, of);
        if (st.s.data.saved && r.haul) st.s.note = [`Saved ${n}/${of} boxes`, ...e.tags.slice(0, 2)].join(' · ');
        st.s.data.wakeEnd = e;
        const carry = st.carry, prop = st.prop;
        st.carry = (lines) => {
          if (spoke) return carry.call(st, lines);
          if (!lines?.length) return;
          spoke = true; carry.call(st, e.lines); skippable(st);
        };
        st.prop = (kind, at, yaw, spin) => {
          const p = prop.call(st, kind, at, yaw, spin);
          if (kind === 'boxes') {
            if (n < of * 0.7) p.o.children[0].scale.setScalar(0.7);
            const cam = st.ctx.camera.position, L = Math.hypot(at[0] - cam.x, at[1] - cam.z) || 1, ux = (at[0] - cam.x) / L, uz = (at[1] - cam.z) / L;
            const used: XZ[] = [at], spots: [typeof e.props[number], XZ][] = [];
            for (const k of e.props) {
              const q = [1.9, -1.9, 3.6, -3.6].map((o): XZ => [at[0] - uz * o - ux * 0.4, at[1] + ux * o - uz * 0.4]).find((c) => !st.s.sites.blocked(c, 0.5) && !st.s.sites.onRoadway(c) && used.every((u) => dist(u, c) > 1.2) && [...st.set.people.values()].every((m) => dist(m.at, c) > 1));
              if (!q) continue;
              used.push(q); spots.push([k, q]);
            }
            unload(st, home.to.lane, spots, Math.atan2(ux, uz));
            if (r.haul?.treasures.includes('tuba')) st.sound('bowl_brass', 0.6);
          }
          return p;
        };
        undo = () => { st.carry = carry; st.prop = prop; undo = null; };
      },
      tick(st) { if (spoke && st.busy && st.s.stepTime > 4) st.goal = { mode: 'talk', at: st.here }; },
      exit() { undo?.(); },
    });

    const script: Script = {
      ...old,
      finale,
      setup(st) {
        guardStage(st);
        runOf(st, run.seed);
        const joined = ['Sal: Junie says you’re Vice President of Enthusiasm. Can I borrow some?', 'Sal: Heard you joined for free food. Same, honestly.', 'Sal: Junie says you asked what we do. Still working on that.'][st.recall('joined') - 1];
        calls.splice(0, calls.length, [0.3, [joined ?? ofMo('Sal: Mo calls this {his} secret route. It’s a public road, Mo.')]], [0.55, ['Sal: I started this club to find my keys. Still don’t have them.']],
          [0.75, [st.recall('chip') === 2 ? 'Sal: Heard you made Chip say please. Legendary.' : 'Sal: Remind me to teach Mo what a knot is.']]);
        st.s.data.wakeCourse = { name: course.name, seed: run.seed, forks: course.forks.map((f) => f.kind) };
        st.cast('sal', base.host, 'sit_ground');
        st.get('sal')!.watch = false;
        st.prop('bag', A.beside(base.host, 1.6, 1));
        st.lend(leg.from);
        st.load('boxes', stageLeader(st, path, truck, lead)?.car);
        const to = home.to, spot: XZ = st.s.sites.open(waitingSpot(to, [to.dx, to.dz], 9, 1, 3.4), 14, 1);
        st.cast('junie', spot, 'wave', to.lane);
        st.reactWith({ crash: ['Sal: Whoa. Okay. I’m awake now.', 'Sal: Fine. I needed that second alarm.'], fast: ['Sal: Gerald can do this? Since when?'], horn: ['Sal: Honk again. Mo only responds to vibes.'] });
        if (st.s.plan?.steps?.includes(script.steps[up.steps.length + 1]) ?? true) hold(lotOf(st));
        up.setup?.(st); back.setup?.(st);
      },
      steps: [
        ...up.steps,
        around(enterCar({ at: leg.from.lane, text: 'Get in Gerald with Sal', riders: ['sal'], lines: ['Text from Mo: Can’t stop here. Stay behind me, I’m taking my secret route!'] }), { enter: (st) => { hushRoads(hold(lotOf(st)).w, st.ctx, course); } }),
        checkpoint({ car: leg.from, crew: ['sal'] }, chase({
          course, ground: hold, ride: truck, lead, speed: 15.5, rng: rng('chase'), pilot: sw.forks, text: 'Grab the boxes flying off Mo’s pickup',
          enter: (st) => { st.sound('horn_double', 0.7, path.sample(lead).at); if (!runOf(st).roused?.ride) st.carry(['Sal: Stick close. Mo drives like the pizza is cooling.']); },
          calls,
          then: ['Mo: Why didn’t you call about the tailgate?', 'Sal: I did. Nine times.'],
        })),
        pause({ at: leg.to.lane, text: 'Catch the last box from Mo',
          enter: (st) => {
            held = 0; const d = leader(st);
            if (st.s.data.wakeLed) { st.s.step.text = 'Hear Mo out'; skippable(st); return; }
            st.carry(['Mo: Oops. My phone’s in one of those boxes.']);
            if (d) { st.frame(d.at, 3); st.after(1, () => lob(st, d.car)); }
          },
          tick: (st, dt) => {
            held += dt;
            if (st.s.data.wakeLed) { if (st.s.car) st.brake(st.s.car, dt); st.goal = { mode: 'talk', at: st.here }; return held > 1 && (!st.busy || held > 7); }
            if (st.s.car) st.brake(st.s.car, dt);
            return held > 2.2 && (!st.busy || held > 12);
          } }),
        checkpoint({ car: home.from, crew: ['sal'], setup: (st: Stage) => { const d = leader(st); if (d) st.dismiss(d); } }, rush),
        coda,
      ],
    };
    for (const q of script.steps) around(q, { exit: disband });
    script.stage = (_w, h, _ahead, plan) => {
      const lot = lotFor(h), has = (q: typeof coda) => plan.steps.includes(q);
      if (has(up.steps[0])) up.stage?.(lot);
      if (has(script.steps[up.steps.length + 1])) hold(lot);
      if (has(rush)) back.stage?.(lot);
    };
    return script;
  },
});

export let asTold: Chapter | undefined;

export function rework(list: Chapter[], routes: (w: World) => Path[]) {
  knowRoutes(routes);
  const i = list.findIndex((c) => c.id === 'story-4');
  if (i < 0 || asTold) return;
  asTold = list[i];
  list[i] = wake(asTold);
}
