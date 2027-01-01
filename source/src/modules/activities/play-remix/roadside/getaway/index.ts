import type { Gender } from '../../../../characters/api.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Gauge } from '../../../packs.ts';
import { draft } from '../../../packs/encounters/common.ts';
import { local, type Person } from '../../../packs/encounters/stage.ts';
import { kit } from '../../../plan.ts';
import { Ambush, COOL } from '../ambush.ts';
import { runUp } from '../arrive.ts';
import type { ChaseOpts, Hint, Layout, Play, Run, Runner, Spec } from '../contract.ts';
import { roomOn } from '../queue.ts';
import type { Cutoff, Launch } from '../routes.ts';
import { clamp, HOW_NOTE, Nerve, type How } from '../rules.ts';
import { blow, ramp } from '../temper.ts';
import { BAKER, Cake, CHAPTERS, comeOn, hacking, judge, leadPace, LOOT, racePace, spillAt, type Loot, type Way } from './loot.ts';
import { forkOf, moreRoad, onShortcut, onTail, planGetaway, suits } from './plan.ts';
import { roadsideCast, roadsideLook } from '../people.ts';

interface L extends Layout<Loot> { from: Launch; cut: Cutoff; fork: number; who: string; thief: string; genders?: [Gender, Gender] }
const PAY = kit.wage(50, 1.1);
const GOLD = '#ffc23d';

interface Page { at: XZ; age: number }

function play(l: L, run: Run, r: Runner, owner: Person): Play {
  const { v, cut, who, thief } = l, dest = cut.goal.name;
  let way: Way | null = null, missed = false, amb: Ambush | null = null;
  const cake = new Cake(run.rng);
  let saved = 0, dropped = 0, pages: Page[] = [];
  let shift = 0, fumble = 0, hacked = false, chat = 9, check = 0, draw = 0, close = 0, fretted = false, bumped = -9, left = cut.mine.length;
  const nerve = new Nerve({ seconds: 12, reach: 28, knock: 0.3 });
  const leash = { far: 260, seconds: 14 };
  const hunt = `Stop ${thief} before ${dest}`;
  const unmark = run.mark(cut.goal.at, { label: dest, mapOnly: true });

  const pick = (w: Way) => {
    if (way) return;
    way = w; run.choose(w);
    run.chat(who, w === 'chase' ? v.onChase : v.onCut);
    if (w === 'cutoff') run.goal(`Cut ${thief} off at the blue marker`, cut.at);
    else {
      amb?.close(); o.leash = leash; run.goal(hunt, r);
      if (r.chasing && r.gap > 60) stretch(300 + r.gap);
    }
  };
  const stretch = (room?: number) => {
    const more = r.path && moreRoad(run.chart, run.e, r.path, r.s, run.me, run.rng, room);
    if (more) { shift += r.s; r.reroute(more); unmark(); }
  };

  const caught = (how: How) => {
    amb?.close(how === 'block' ? 'done' : 'missed');
    if (how === 'block') { way = 'cutoff'; run.choose('cutoff'); } else pick('chase');
    if (v.twist === 'spill') saved += CHAPTERS - dropped;
    pages = [];
    const j = judge(v, { how, seconds: run.t, missed, cake: cake.left, saved });
    const note = v.twist === 'spill' ? `${HOW_NOTE[how]} · ${saved}/${CHAPTERS} chapters` : v.twist === 'fragile' ? `${HOW_NOTE[how]} · cake ${Math.round(cake.left * 100)}% intact` : HOW_NOTE[how];
    r.puff(v.fx, 24, v.tint);
    r.climbOut((p) => p?.gesture(how === 'block' || how === 'yield' ? 'shrug' : 'apologize'));
    run.say(thief, how === 'block' || how === 'yield' ? v.blocked : v.beaten);
    runUp(run, owner, r);
    run.win({ score: j.score, note, bonus: j.bonus, finale: [who, `You got it back! ${j.good ? v.thanks : v.meh}`], delay: 4.5 });
  };

  const cruise = () => {
    if (!amb) return null;
    if (amb.state === 'waiting') return comeOn(amb.togo);
    if (fumble > 0) return r.gap > 40 ? 7 : 11;
    if (amb.live && way === 'cutoff') return racePace(v, amb.togo, left);
    if (amb.state === 'open' && !way) return leadPace(v, r.gap, run.s.car?.speed ?? 0);
    return null;
  };

  const o: ChaseOpts = {
    to: cut.theirs, style: v.style, pace: v.pace, toughness: v.toughness, ease: v.ease, ram: v.ram, tricks: 0, leash: false, cruise,
    lines: { ouch: v.ouch },
    hit(e) {
      if (amb?.state === 'waiting' || e.damage <= 0.01) return;
      if (!way && (cut.mine.project(run.me).d > 15 || r.s - head > 80)) pick('chase');
      if (v.twist !== 'fragile' || run.t - bumped < 1) return;
      bumped = run.t;
      const f = cake.hit(e.kind, e.damage, e.speed, run.t);
      nerve.hit(ramp(blow(e.kind, e.speed), 0.2, 1, 0.5, 1));
      r.puff(v.fx, 18, v.tint);
      run.sound('impact_soft', r.at, 0.8);
      run.chat(who, cake.g.say(BAKER, f.mood));
    },
    caught,
    arrived() { r.leave(); run.fail(missed ? `${thief} slipped away with the ${v.thing}` : `${thief} reached ${dest} with the ${v.thing}`); },
    escaped() { r.leave(); run.fail(`${thief} got away with the ${v.thing}`); },
  };
  r.chase(o);
  const head = r.s;
  owner.play('idle'); owner.gesture('startle');

  amb = new Ambush(run, r, cut.at, {
    via: cut.mine, label: `Cut ${thief} off`,
    committed() { pick('cutoff'); },
    waiting() { run.goal(`Hold your ground until ${thief} stops`); run.toast('Here they come. Stay put!', 3); },
    missed() {
      if (!way) pick(dist(run.me, cut.at) < 150 ? 'cutoff' : 'chase');
      if (way !== 'cutoff') return;
      missed = true; fumble = 20;
      stretch();
      r.hurt(0.45);
      o.pace = 0.8; o.ram = 1.8; o.leash = leash;
      r.puff('smoke', 16);
      run.sound('backfire', r.at, 0.8);
      run.s.eco.cue('error', 0.5);
      run.toast(`Too late! ${thief} panicked and stalled. Go after them!`, 4);
      r.shout('Was that a trap?! Wrong gear! Wrong gear!');
      run.goal(`${thief} got past. Run them down!`, r);
    },
  });
  const A = amb, turn = cut.mine.sample(Math.min(cut.mine.length, l.fork + 15)).at;
  run.goal(`Chase ${thief} or take the blue shortcut`, r);
  run.say(who, `They’re headed for ${dest}! ${v.plan}`);
  run.later(4.5, () => r.shout(v.bolt));
  if (v.twist === 'fragile') run.onHonk(() => { if (nerve.honk(r.gap)) r.shout('Quit honking! You’ll curdle it!'); });

  const spill = (dt: number) => {
    if (dropped < CHAPTERS && r.s + shift - head > spillAt(dropped, cut.s - head)) {
      const side = dropped % 2 ? 1.5 : -1.5, p = local(r.v, side, -(r.v.size.z / 2 + 1.5));
      pages.push({ at: run.e.sites.onRoadway(p) ? p : local(r.v, 0, -(r.v.size.z / 2 + 1.5)), age: -1 });
      dropped++;
      r.puff(v.fx, 12, v.tint);
      if (dropped === 1 && way !== 'cutoff') run.toast('Chapters are flying out! Drive through them', 3);
    }
    for (const p of pages) {
      if (p.age >= 0) { p.age += dt; continue; }
      if (run.driving && dist(p.at, run.me) < 5.5) {
        p.age = 0; saved++;
        run.s.eco.cue('collect', 0.6);
        if (!way && cut.mine.project(p.at).d > 15) pick('chase');
      }
    }
    if (pages.some((p) => p.age > 0.6)) pages = pages.filter((p) => p.age <= 0.6);
  };

  const show = () => {
    const g: Gauge[] = [{ name: 'Road left', value: clamp(r.left / Math.max(1, r.path?.length ?? 0)) }];
    let aside: string | undefined;
    if (v.twist === 'spill') aside = `${saved + CHAPTERS - dropped}/${CHAPTERS} chapters`;
    if (v.twist === 'fragile') {
      g.push({ name: 'Cake', value: cake.left });
      if (way !== 'cutoff' || missed) g.push({ name: 'Their nerve', value: 1 - nerve.value });
    }
    if (v.twist === 'fast') aside = hacked ? 'Robot hacking!' : undefined;
    if (v.twist === 'wary') aside = A.live ? 'Cutoff +$25' : undefined;
    const line = A.state === 'waiting' ? 'Stay in their way' : A.live && way === 'cutoff' ? (v.twist === 'wary' ? 'Their lookout warned them. Hurry!' : 'Beat them to the blue marker')
      : A.state === 'open' ? `${v.chaseTip} · ${v.cutTip}`
      : fumble > 0 ? 'They’re rattled. Catch up!'
      : v.twist === 'spill' ? 'Grab the chapters, then stop them' : v.twist === 'fragile' ? (nerve.pressing(r.gap) ? 'Stay close. Honk to rattle them' : 'Tail them closely without bumping')
      : v.twist === 'fast' ? (hacked ? 'Brakes hacked! Strike now' : 'Hang on until the robot hacks them') : 'Ram that van off the road';
    run.panel(v.title, g, line, aside);
  };

  return {
    tick(dt) {
      if (!r.chasing) return;
      if ((check -= dt) <= 0) {
        check = 0.25;
        left = cut.mine.length - cut.mine.project(run.me).s;
        if (A.state === 'open' && !way) {
          close = onTail(cut, run.me, r.gap) ? close + 0.25 : 0;
          if (close > 2) pick('chase');
          else if (onShortcut(cut, run.me, l.fork)) A.commit();
        }
      }
      A.tick(dt);
      if (!r.chasing) return;
      if (!A.live && o.leash === false) o.leash = leash;
      if (v.twist === 'spill') spill(dt);
      const chasing = !A.live || (A.state === 'open' && r.gap < 30);
      if (v.twist === 'fragile' && chasing) {
        nerve.tick(dt, r.gap);
        if (!fretted && nerve.value > 0.6) { fretted = true; run.say(thief, 'Why are you still back there? It’s stressing the cake!'); }
        if (nerve.broken) { r.stop('yield'); return; }
      }
      if (v.twist === 'fast') {
        const on = !A.live && !missed && hacking(r.t);
        if (on && !hacked) { r.puff('sparks', 20); run.sound('impact_plastic', r.at, 0.8); r.shout(['The robot grabbed the handbrake!', 'Bad robot! Let go of the wheel!']); }
        hacked = on;
      }
      if (fumble > 0) fumble = (r.gap < 25 ? Math.min(fumble, 1.5) : fumble) - dt;
      r.boost = hacked ? 0.6 : 1;
      if ((chat -= dt) <= 0) { chat = 11; if (r.gap < 60) r.shout(v.taunts); }
      if ((draw -= dt) <= 0) { draw = 0.2; show(); }
    },
    draw(fx) {
      for (const p of pages) fx.token(p.at[0], p.at[1], GOLD, p.at[0], p.age >= 0 ? p.age : -1, 180);
      if (A.state === 'open' && !way) fx.cue(turn[0], turn[1], COOL, 'dash');
    },
    pilot(c): Hint | null {
      if (c === 'cutoff') return A.hint() ?? { chase: r };
      if (v.twist === 'fragile') return { chase: r, keep: 13 };
      if (v.twist === 'spill') {
        const next = pages.find((p) => p.age < 0 && dist(p.at, run.me) < 45 && dist(p.at, run.me) < r.gap);
        if (dropped < 4 && r.t < 30) return next && dist(next.at, run.me) > 12 ? { to: next.at, stop: false } : { chase: r, keep: 16 };
      }
      return null;
    },
    end() { A.close(); pages = []; },
  };
}

const getaway: Spec<Loot, L> = {
  id: 'getaway', kind: 'getaway', name: 'Getaway car', description: 'Someone drove off with a student’s things. Run them down or cut them off.',
  color: GOLD, icon: 'bag', reward: PAY, choices: ['chase', 'cutoff'], variants: LOOT.map((v) => ({ ...v, fits: (e) => suits(e, v) })),
  layout(e, v) {
    const p = planGetaway(e, v);
    if (!p) return null;
    const [who, thief] = roadsideCast(e.rng, ['owner', 'driver']);
    return { v, ...p, fork: forkOf(p.cut), who: who.name, thief: thief.name, genders: [who.gender, thief.gender] };
  },
  draft: (l) => draft(PAY, [`Stop ${l.thief} before ${l.cut.goal.name}`, l.cut.goal.at]),
  stage(l, sc) {
    const { from, who, v } = l;
    const r = sc.car({ kind: v.car, at: from.park, yaw: from.yaw, name: l.thief, color: v.color, look: roadsideLook(l.thief, 'driver', Math.floor(sc.rng() * 1e6), l.genders?.[1]) });
    if (!r) return null;
    r.wait(l.cut.theirs, roomOn(l.cut.s));
    const owner = sc.person(who, from.walk!, from.yaw + Math.PI / 2, { look: roadsideLook(who, 'owner', Math.floor(sc.rng() * 1e6), l.genders?.[0]), pose: 'wave', role: 'client' });
    owner.face = () => sc.me;
    return {
      at: () => owner.pos, label: `Help ${who} get the ${v.thing} back`, reach: 65,
      call: [who, v.call], bye: [who, v.bye],
      reward: PAY, goal: `Chase ${l.thief} or take the blue shortcut`,
      begin: (run) => play(l, run, r, owner),
    };
  },
};
export default getaway;
