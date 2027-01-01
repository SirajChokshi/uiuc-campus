import { storyStepAllowed } from '../../../peaceful-story/gate.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { GOLD } from '../../../missions/career.ts';
import { beat, reached, talkTime } from '../../../packs/story/beats.ts';
import type { Line } from '../../../packs/story/cast.ts';
import { anim } from '../../../packs/story/hooks.ts';
import type { Person } from '../../../packs/story/person.ts';
import type { Stage } from '../../../packs/story/stage.ts';
import { kit, type Step } from '../../../plan.ts';
import { lotOf, Patch, spotKey, type Lot } from '../../../play-world/wake/ground.ts';
import { PERKS, runOf, type MakeRouse } from '../contract.ts';
import { choose, COLORS, Shout, spare } from '../kit.ts';
import { furnish, gameFor, raise, settleOn, type Game, type Post } from './games.ts';
import { Choices } from './hud.ts';
import { gatesFor, groundFor } from './layout.ts';
import { GREET_AGAIN, GREETINGS, offer, PREMISE, PREMISE_AGAIN, roused } from './ways.ts';

type Phase = 'greet' | 'pick' | 'go' | 'play' | 'back' | 'recall';

export const rouse: MakeRouse = (scene) => {
  const { base, retry } = scene, ground = groundFor(scene), meet = ground.meet;
  const rng = scene.rng('rouse');
  const offered = offer(ground.spots, rng, scene.force('rouse'), (a, b) => dist(a.at, b.at) < 20), gates = gatesFor(scene.A, base.host, offered, base.at, ground.ahead);
  const greeting = retry ? GREET_AGAIN : choose(GREETINGS, rng), premise = retry ? PREMISE_AGAIN : PREMISE;

  let posts: Post[] = [], patch: Patch | null = null;
  const reach = Math.max(30, ...offered.map((s) => dist(base.host, s.at) + 10));
  const claim = (lot: Lot) => {
    if (patch?.set.held) { if (lot.st) patch.join(lot.st); return patch; }
    return (patch = new Patch(lot, { key: 'wake:rouse', area: { at: base.host, r: reach }, layout: `${spotKey(base.host)}>${spotKey(meet)}` }));
  };
  const lay = (st: Stage) => { const r = scene.rng('rouse-lay'), q = claim(lotOf(st)); posts = offered.map((s, i) => furnish(st, q, s, settleOn(q.lot, gates[i], base.host), base.host, meet, r)); };

  let phase: Phase = 'greet', sal: Person, shout: Shout, cards: Choices | null = null, game: Game | null = null, post: Post | null = null;
  let t = 0, age = 0, mark = 0, focus = 0, trails: Path[] = [], offs: (() => void)[] = [], buttons: (() => void)[] = [], hold = 0, rated = false;

  const seen = (st: Stage, what: string) => { ((st.s.data.wakeSeen ??= []) as string[]).push(`rouse-${what}`); };
  const go = (p: Phase) => { phase = p; age = 0; };
  const unmark = () => { for (const o of offs) o(); offs = []; cards?.remove(); cards = null; };
  const stop = (st: Stage) => { game?.end?.(); game = null; for (const o of buttons) o(); buttons = []; st.s.gauges = null; };
  const record = (st: Stage) => {
    if (rated) return;
    rated = true;
    const w = (post ?? posts[0])?.way ?? offered[0].way;
    runOf(st).roused = roused(w, mark);
    st.rate(mark, 1);
  };
  const doze = () => { sal.watch = false; sal.stand('sit_ground'); };
  const napFor = (st: Stage): XZ => { if (!ground.ahead) return meet; const w = st.walkRoute(base.host, meet); return w.sample(Math.max(0, w.length - 16)).at; };
  let nap = meet;
  const rest = () => {
    if (dist(sal.at, nap) > 3) sal.walk(nap, dist(sal.at, nap) > 40 ? 6.5 : 2.6, doze); else doze();
  };

  function pick(st: Stage) {
    go('pick'); focus = 0;
    cards = new Choices(st, posts.map((p) => ({ title: p.way.title, place: p.spot.place, perk: PERKS[p.way.perk], color: p.way.color })));
    trails = posts.map((p) => st.walkRoute(st.here, p.gate));
    offs = posts.map((p) => st.s.marker({ id: `wake-rouse-${p.way.id}`, at: p.gate, kind: 'package', label: `${p.way.title}: ${PERKS[p.way.perk]}`, color: p.way.color }));
    st.sound('objective', 0.6);
    seen(st, 'pick');
  }

  const leg = (p: Post) => (p.spot.runner ? `Meet the ${p.spot.place} runner` : `Head to ${p.spot.place}`);

  function take(st: Stage, p: Post) {
    unmark(); post = p;
    st.ctx.state.stamina = 100;
    st.sound('select', 0.8); st.feel(0.25); st.burst(p.gate);
    if (p.way.id === 'jog') { start(st, p); return; }
    go('go'); rest();
    shout.say(p.way.title, leg(p), p.way.color, 2);
    seen(st, 'go');
  }

  function start(st: Stage, p: Post) {
    go('play');
    st.ctx.state.stamina = 100;
    st.say(retry ? p.way.brief : p.way.hello, true);
    const button = (label: string | (() => string), on: () => boolean) => {
      let hit = false;
      buttons.push(st.s.prompt({ label, at: null, priority: 5, enabled: () => st.onFoot && on(), run: () => { hit = true; } }));
      return () => { const h = hit; hit = false; return h; };
    };
    game = gameFor({ st, post: p, sal, shout, rng: scene.rng(`rouse-${p.way.id}`), button, say: (l: Line) => { if (!retry && !st.busy) st.chat([l]); }, seen: (w) => seen(st, w) });
  }

  function recall(st: Stage) {
    go('recall');
    const w = post!.way, good = mark >= GOLD - 0.01;
    sal.watch = true;
    sal.stand('idle', st.here);
    sal.gesture(w.id === 'coffee' ? 'drink' : w.id === 'tuba' ? anim(st.ctx, 'startle', 'cheer') : w.id === 'jog' ? anim(st.ctx, 'catch_breath', 'cheer') : anim(st.ctx, 'cheer_pump', 'cheer'), 2.2);
    st.sound('checkpoint', 0.8); st.feel(0.4); st.burst(sal.at, good ? 40 : 0);
    shout.say(w.tag, PERKS[w.perk], w.color, 3);
    const lines = retry ? premise : [good ? w.great : w.fine, ...premise];
    st.say(lines, true);
    hold = retry ? 1 : Math.min(4.5, talkTime(lines.slice(0, -1)));
    st.frame(() => sal.at, 3, 4);
    record(st);
    seen(st, 'awake');
  }

  function back(st: Stage) {
    go('back');
    sal.watch = true;
    if (dist(sal.at, meet) > 28) { sal.walk(nap, 6.5, () => sal.stand('wave')); return; }
    const way = st.walkRoute(sal.at, st.here);
    let s = Math.min(18, way.length * 0.3);
    while (s > 0 && dist(way.sample(s).at, meet) > 26) s -= 2;
    if (way.length > 30 && s > 4) sal.walk(way.sample(s).at, 6, () => sal.stand('wave'));
    else sal.stand('wave');
  }

  const step = beat({ text: 'Wake Sal', icon: 'intro', done: record }, {
    at: base.host, on: 'foot', radius: 4,
    past: { to: meet, host: 'sal', before: (st) => { st.need('sal', meet); mark = 0.5; } },
    hide: () => phase === 'recall',
    open(st) {
      if (!posts.length) lay(st);
      sal = st.get('sal') ?? st.cast('sal', base.host, 'sit_ground');
      nap = napFor(st);
      phase = 'greet'; t = age = mark = 0; post = null; game = null; rated = false;
      shout = new Shout(st);
      st.s.data.wakeRouse = { offered: posts.map((p) => p.way.id), places: posts.map((p) => p.spot.place), meet };
    },
    start(st) {
      st.unload();
      st.s.cleanupStep(st.s.prompt({ label: 'Next', at: null, enabled: () => phase === 'recall' && st.busy, run: () => st.next() }));
    },
    tick(st, dt, step: Step) {
      t += dt; age += dt; shout.tick(dt);
      spare(st, sal); for (const p of posts) spare(st, p.helper);
      if (phase === 'greet') {
        step.at = sal.at; st.goal = { mode: 'walk', at: sal.at };
        if (st.d(sal.at) > 4.5) return;
        st.emote('wave', 1.2, sal.at); st.say(greeting, true);
        pick(st);
        return;
      }
      if (phase === 'pick') {
        const yaw = st.P.cameraYaw ?? 0;
        let best = 0, low = Infinity;
        posts.forEach((p, i) => {
          const d = yaw - kit.yawTo(st.here, p.gate), turn = Math.atan2(Math.sin(d), Math.cos(d));
          const v = Math.abs(turn) + st.d(p.gate) / 20;
          if (v < low) { low = v; best = i; }
          cards?.set(i, turn, st.d(p.at), i === focus);
        });
        focus = best;
        step.text = 'Choose how to get Sal going'; step.progress = 'Step into a ring';
        step.at = posts[focus].gate; st.goal = { mode: 'walk', at: posts[0].gate };
        const got = posts.find((p) => reached(st, p.gate, 2.4));
        if (got) take(st, got);
        return;
      }
      if (phase === 'go') {
        const p = post!;
        step.text = leg(p); step.progress = PERKS[p.way.perk];
        step.at = p.at; st.goal = { mode: 'walk', at: p.at };
        if (st.d(p.at) < 14 && !p.helper.talking) p.helper.gesture('wave', 2);
        if (reached(st, p.at, 4)) { step.progress = undefined; start(st, p); }
        return;
      }
      if (phase === 'play') {
        const k = game!.tick(dt, step), m = storyStepAllowed(step.text, 'story-4') ? k : 0.5;
        if (m === undefined) return;
        if (m !== k) step.text = 'Wake Sal';
        mark = m; step.progress = undefined;
        const home = game!.back;
        stop(st);
        if ((home && st.d(sal.at) > 5) || st.d(sal.at) > 8 || dist(sal.at, meet) > 30) back(st); else recall(st);
        return;
      }
      if (phase === 'back') {
        const close = dist(sal.at, meet) < 30 || age > 45;
        step.text = 'Meet Sal by Gerald'; step.at = close ? [sal.at[0], sal.at[1]] : meet;
        st.goal = { mode: !close && st.d(meet) < 4 ? 'wait' : 'walk', at: step.at };
        if (close && st.d(sal.at) < 4.5) recall(st);
        return;
      }
      step.text = 'Wait for Sal’s brain to boot'; st.goal = { mode: 'talk', at: st.here };
      return age > hold || (age > 0.8 && !st.busy);
    },
    finish(st) {
      st.frame(null);
      sal.watch = true; sal.stand('idle', st.here);
    },
    close(st) {
      unmark(); stop(st); st.frame(null);
      for (const p of posts) patch?.linger(p.extra);
      posts = [];
    },
    draw(st, fx) {
      if (phase === 'back' && dist(sal.at, meet) >= 30 && age <= 45) { fx.beacon(meet[0], meet[1], 2.5, COLORS.good, 'intro'); return; }
      if (phase === 'greet' || phase === 'back') { fx.cue(sal.at[0], sal.at[1], phase === 'back' ? COLORS.good : st.s.color, 'intro'); return; }
      if (phase === 'play') { game?.draw?.(fx); return; }
      if (phase === 'go') { fx.beacon(post!.at[0], post!.at[1], 3, post!.way.color, post!.way.icon, true); return; }
      if (phase !== 'pick') return;
      posts.forEach((p, i) => {
        fx.beacon(p.gate[0], p.gate[1], 2, p.way.color, p.way.icon, false);
        const way = trails[i], from = way.project(st.here).s, pts: [number, number][] = [];
        for (let s = from + 1.5; s <= way.length; s += 2) { const q = way.sample(s).at; pts.push([q[0], q[1]]); }
        if (pts.length > 1) fx.trail(pts, p.way.color, 1.3, -t * 5, 0.75);
      });
    },
  });

  return {
    stage(lot) { const q = claim(lot); q.near(base.host, 200, () => { for (const s of offered) raise(q, s, base.host, false); }); },
    setup(st) {
      if (st.s.plan?.steps && !st.s.plan.steps.includes(step)) return;
      lay(st);
      st.after(0, () => { if (st.s.data.resumed && !st.s.plan.steps.includes(step)) { for (const p of posts) patch?.sendOff(p.extra, 0); posts = []; } });
    },
    steps: [step],
  };
};
