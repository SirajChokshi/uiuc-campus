import type { Gender } from '../../../../characters/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { draft } from '../../../packs/encounters/common.ts';
import { kit } from '../../../plan.ts';
import { toGo } from '../../../play-fix/garage/roadside.ts';
import { COOL } from '../ambush.ts';
import type { Hint, Layout, Spec } from '../contract.ts';
import { escapeFrom, goalFrom, launchAhead, type Goal, type Launch } from '../routes.ts';
import { clamp, Nerve } from '../rules.ts';
import { blow, ramp } from '../temper.ts';
import { boundTime, cargoLeft, Duet, fill, FRET, judge, PRANKS, Wobble, type Prank } from './rules.ts';
import { roadsideCast, roadsideLook } from '../people.ts';

interface L extends Layout<Prank> { from: Launch; path: Path; goal: Goal | null; who: string; gender?: Gender }
const PAY = kit.wage(45, 1.1);

const prankster: Spec<Prank, L> = {
  id: 'prankster', kind: 'chase', name: 'Prankster on the loose', description: 'A prankster is tearing through campus. Take their car down or outwit them without a scratch.',
  color: '#ff6b3d', icon: 'dash', reward: PAY, choices: ['takedown', 'outwit'], variants: PRANKS,
  layout(e, v) {
    const from = launchAhead(e, 100, 160, true) ?? launchAhead(e, 100, 160);
    if (!from) return null;
    const goal = v.bound ? goalFrom(e, from, 650, 1000, { kinds: v.bound, style: v.style }) : null;
    const path = v.bound ? goal?.path : escapeFrom(e, from, v.style);
    if (!path) return null;
    const [who] = roadsideCast(e.rng, ['witness']);
    return { v, from, path, goal, who: who.name, gender: who.gender };
  },
  draft: (l) => draft(PAY, [`Stop the ${l.v.title}`, l.goal?.at ?? l.from.at]),

  stage(l, sc) {
    const { v, who, goal, from } = l, place = goal?.name ?? '';
    const r = sc.car({ kind: v.car, at: from.walk ? from.park : from.at, yaw: from.yaw, name: v.title, color: v.color, look: roadsideLook(v.title, 'driver', Math.floor(sc.rng() * 1e6)) });
    if (!r) return null;
    const witness = from.walk ? sc.person(who, from.walk, from.yaw + Math.PI / 2, { look: roadsideLook(who, 'witness', Math.floor(sc.rng() * 1e6), l.gender), pose: 'wave', role: 'client' }) : null;
    if (witness) { witness.face = () => sc.me; r.wait(l.path); }
    else r.loiter(goal ? null : l.path, 45);
    let puff = 0.5;
    const show = (n: number) => { r.puff(v.fx, n, v.tint); sc.sound(v.noise, r.at, 0.6); };
    const race = v.twist === 'showoff' && !!goal;

    return {
      at: () => (witness ? witness.pos : r.at), label: `Stop the ${v.title}`, reach: witness ? 70 : 90,
      call: witness ? [who, fill(v.call, place)] : [v.title, fill(v.taunt, place)], bye: [v.title, v.bye],
      tick(dt) {
        if ((puff -= dt) > 0 || r.gap > 150) return;
        puff = 3; show(10);
        if (witness && r.gap < 100) r.v.honk?.();
      },
      reward: PAY, goal: goal ? (race ? `Beat or stop the ${v.title}` : `Stop the ${v.title} before ${place}`) : `Stop the ${v.title}`,
      ...(goal ? {} : { time: 85 }), timeout: `The ${v.title} got away`,
      after() { witness?.play('cheer'); return 8; },

      begin(run) {
        const nerve = new Nerve({ seconds: v.nerve, reach: 28 });
        const duet = v.twist === 'duet' ? new Duet() : null;
        const wobble = new Wobble(run.rng);
        let chat = 9, burst = 4, told = false, fretAt = -9, lastBlow = -9, won = false, lead = false;
        witness?.gesture('point');

        const route = goal && (dist(r.at, from.center) < 15 || goal.path.project(r.at).d < 10 ? goal.path : run.chart.way(r.at, goal.at, v.style, r.v.yaw) ?? goal.path);
        const limit = route ? boundTime(route.length - route.project(r.at).s, v) : 0;
        const cruise = () => {
          if (!route) return null;
          const need = r.left / Math.max(4, limit - r.t);
          if (race) {
            const on = r.path ? r.path.project(run.me).s - r.s : 0;
            return clamp(Math.max(need, 16) + clamp(-on * 0.12, -3, 5), 11, 24);
          }
          return clamp(need * 1.15, 8, r.gap > 70 ? 11 : 17);
        };

        r.chase({
          style: v.style, pace: v.pace, toughness: v.toughness, tricks: route ? 0 : v.tricks,
          ...(route ? { to: route, cruise, leash: false as const } : {}),
          lines: { bolt: v.bolt, ouch: v.ouch },
          hit(e) {
            if (e.damage < 0.01) return;
            const k = blow(e.kind, e.speed);
            nerve.hit(ramp(k, 0.2, 1, 0.6, 1)); run.choose('takedown');
            if (r.t - lastBlow > 1.5) {
              lastBlow = r.t;
              if (v.twist !== 'fragile') return;
              const f = wobble.hit(e.kind, e.speed, r.t);
              show(Math.round(ramp(k, 0.2, 1, 8, 24)));
              if (witness && r.t - fretAt > 10) { fretAt = r.t; run.later(1, () => { if (r.chasing) run.say(who, wobble.g.say(FRET, f.mood)); }); }
            }
          },
          arrived() {
            show(40);
            r.leave();
            run.fail(race ? `The ${v.title} won the race` : `The ${v.title} reached ${place}`);
          },
          caught(how) {
            const j = judge(v, how, r.t, wobble.spilled);
            run.choose(j.way);
            show(30);
            r.climbOut((p) => p?.gesture(j.way === 'outwit' ? 'shrug' : 'apologize'));
            const left = v.twist === 'fragile' ? cargoLeft(wobble.spilled, how) : 1;
            if (witness) run.say(who, left >= 1 ? v.thanks : left > 0.5 ? 'Mostly saved! We’ll call it deconstructed.' : left > 0 ? 'Well… smaller portions for everyone.' : 'Well… at least it’s over.');
            run.winFor(r, how, { score: j.score, bonus: j.bonus, note: j.note, finale: [v.title, j.way === 'outwit' ? v.talked : v.beaten], delay: 3.5 });
          },
        });
        if (goal) {
          run.mark(goal.at, race ? { label: `Finish at ${place}`, color: COOL, icon: 'street_race', ring: 6 } : { label: place, mapOnly: true });
          run.clock(Math.ceil(limit * 1.5 + 15));
        }
        run.later(3.5, () => run.toast(v.tip, 4.5));
        run.onHonk(() => {
          if (!r.chasing || race) return;
          if (duet) {
            if (r.gap < 45 && duet.answer()) { nerve.value = clamp(nerve.value + 0.2); r.shout(['Hey! That’s my solo!', 'Stop harmonizing!', 'Rude! In tune, but rude!']); run.s.eco.cue('collect', 0.5); }
          } else if (nerve.honk(r.gap)) r.shout('Stop honking! It’s working!');
        });

        return {
          tick(dt) {
            if (!r.chasing) return;
            if ((burst -= dt) <= 0) { burst = 6; if (r.gap < 80) r.puff(v.fx, 10, v.tint); }
            if ((chat -= dt) <= 0 && run.chat(v.title, v.taunts)) chat = 13;

            if (race && goal && r.path) {
              const on = r.path.project(run.me), ahead = on.d < 25 && on.s > r.s + 3;
              if (ahead && !lead && !told) { told = true; run.say(v.title, v.fret); }
              lead = ahead;
              if (ahead && r.hits === 0) run.choose('outwit');
              run.progress(toGo(r.left, place, ahead));
              if (!won && run.driving && dist(run.me, goal.at) < 16) { won = true; r.stop('yield'); }
              return;
            }

            nerve.tick(dt, r.gap);
            if (duet?.tick(dt, r.gap < 40 && nerve.since > 2)) { r.v.honk?.(); sc.sound(v.noise, r.at, 0.8); r.shout(['Honk honk! Your turn!', 'Answer that!', 'Duet with me, coward!']); }
            if (nerve.value > 0.3 && nerve.since > 6) run.choose('outwit');
            if (!told && nerve.value > 0.6) { told = true; run.say(v.title, v.fret); }
            const gauges = [{ name: v.gauge, value: 1 - nerve.value }];
            if (v.twist === 'fragile') gauges.push({ name: 'Jell-O', value: cargoLeft(wobble.spilled) });
            const line = duet?.calling ? 'Honk back now!' : nerve.pressing(r.gap) && !duet ? 'Stay close without touching. Honk to rattle them' : v.tip;
            run.panel(v.title, gauges, line);
            if (goal) run.progress(toGo(r.left, place));
            if (nerve.broken) r.stop('yield');
          },
          pilot(c): Hint | null {
            if (c !== 'outwit') return null;
            if (race && goal) return { to: goal.at, stop: false };
            return { chase: r, keep: 14, honk: !!duet?.calling };
          },
        };
      },
    };
  },
};
export default prankster;
