import { dist } from '../../../graph.ts';
import { buzz, draft } from '../../../packs/encounters/common.ts';
import { fwd, right } from '../../../packs/encounters/layout.ts';
import { kit } from '../../../plan.ts';
import { notice } from '../../../play-patience/patience.ts';
import { COOL } from '../ambush.ts';
import { runUp } from '../arrive.ts';
import type { Layout, Spec } from '../contract.ts';
import { launchAhead, type Launch } from '../routes.ts';
import { clamp } from '../rules.ts';
import { Rider } from './rider.ts';
import { fill, RIDES, type Ride } from './rides.ts';
import { detourFrom, tripFrom, type Trip } from './route.ts';
import { Bodywork, Fretting, Header, isClean, PICKUP, Pickup, payout, yieldSpeed, type Way } from './rules.ts';
import { chaseGoal, twistFor } from './twists.ts';
import { rideLook } from '../people.ts';

export interface Joyride extends Layout<Ride> { from: Launch; trip: Trip }
const PAY = kit.wage(50, 1.1);

const joyride: Spec<Ride, Joyride> = {
  id: 'joyride', kind: 'joyride_chase', name: 'Joyrider',
  description: 'A joyrider took a friend’s car. Chase it down at once, or pick your friend up for a gentler way to stop it. Fewer dents pay more.',
  color: '#3dd6c6', icon: 'taxi', reward: PAY, choices: ['solo', 'together'], variants: RIDES,
  layout(e, v) {
    const from = launchAhead(e, 80, 130, true);
    if (!from?.walk) return null;
    const trip = v.twist === 'shortcut' ? detourFrom(e, from, v.likes, v.kinds) : tripFrom(e, from, v.likes, v.kinds, v.style);
    return trip && { v, from, trip };
  },
  draft: (l) => draft(PAY, [chaseGoal(l.v), l.from.at], [`Stop before ${l.trip.place}`, l.trip.to]),
  stage(l, sc) {
    const { v, from, trip } = l, say = (s: string) => fill(s, trip.place);
    const r = sc.car({ kind: v.kind, at: from.park, yaw: from.yaw, name: v.thief, color: v.color, look: rideLook(v.thief, v.thiefLook, 'joyrider', sc.ctx.services.characters) });
    if (!r) return null;
    r.wait(trip.path);
    const friend = sc.person(v.friend, from.walk!, from.yaw + Math.PI / 2, { look: rideLook(v.friend, v.look, 'owner', sc.ctx.services.characters), pose: 'wave', role: 'client', free: true });
    friend.face = () => sc.me;
    const bound = v.twist === 'shortcut';
    let wave = 3, happy = false;

    return {
      at: () => friend.pos, label: `Help ${v.friend} get ${v.car} back`, reach: 70,
      call: [v.friend, say(v.call)], bye: [v.friend, say(v.bye)],
      tick(dt) { if ((wave -= dt) <= 0) { wave = 4; friend.gesture('wave'); } },
      reward: PAY, goal: chaseGoal(v), time: 100, timeout: `${v.thief} got away in ${v.car}`, heir: { car: r, p: friend },
      after() {
        if (sc.st.people.includes(friend) && !friend.actor?.vehicle) friend.play(happy ? 'cheer' : 'idle');
        return 8;
      },
      begin(run) {
        const rider = new Rider(run, friend), body = new Bodywork(v.wear), head = new Header(), fret = new Fretting(run.rng);
        const tw = twistFor(run, r, v, trip);
        const F = fwd(from.yaw);
        const gap = () => Math.min(dist(run.me, friend.pos), dist(run.me, from.at) + 3);
        const speed = () => run.s.car?.speed ?? 0;
        const beyond = () => (run.me[0] - from.at[0]) * F[0] + (run.me[1] - from.at[1]) * F[1];
        const pick = new Pickup(gap() < PICKUP.near, speed());
        let fore = 0, wince = 0, chat = 10, quiet = 9, roamed = false, left = 0;

        const frame = () => {
          const c = r.at, me = run.me, f = fwd(r.v.yaw), s = right(r.v.yaw), dx = me[0] - c[0], dz = me[1] - c[1];
          return { fore: dx * f[0] + dz * f[1], side: dx * s[0] + dz * s[1] };
        };

        const unmark = run.mark(from.at, { label: `Pick up ${v.friend}`, color: COOL, icon: v.icon, ring: 5 });
        const alone = () => {
          if (rider.state !== 'waiting') return;
          rider.state = 'left'; unmark();
          run.choose('solo');
          friend.play('idle');
          run.say(v.friend, say(v.alone));
        };
        const canBoard = () => rider.state === 'waiting' && run.driving && r.chasing && gap() < PICKUP.near + 3 && rider.ready;
        const board = () => {
          if (!canBoard()) return;
          unmark(); run.choose('together'); r.spared = true;
          run.goal(`Wait for ${v.friend}`);
          rider.board(() => {
            r.spared = false;
            if (run.over || !r.chasing) return;
            run.goal(chaseGoal(v), r);
            if (!bound) run.say(v.friend, say(v.aboard));
            tw.join();
          });
        };

        r.chase({
          style: v.style, pace: v.pace, toughness: v.toughness, tricks: v.tricks, to: trip.path, ram: 0.7, ease: 1, holdTime: 2.5,
          leash: bound ? false : { far: 220, seconds: 14 },
          lines: { ouch: v.ouch },
          cruise() {
            if (rider.state === 'boarding') return clamp(12 - (r.gap - 50) * 0.15, 5, 12);
            if (head.on) return yieldSpeed(fore);
            if (r.t < 8 && !r.hits) return 20;
            const want = tw.speed();
            if (want === null && rider.state === 'aboard' && r.gap > 110) return 10;
            return want;
          },
          hit(e) {
            quiet = 0;
            if (e.damage <= 0.005 && e.kind !== 'pit') return;
            if (beyond() > 8) alone();
            const cost = body.knock(e.kind, e.speed);
            if (cost <= 0) return;
            tw.hit?.(e.kind, e.speed);
            const seen = rider.state === 'aboard' ? 1 : 0.5 + 0.5 * notice({ x: friend.pos[0], z: friend.pos[1] }, undefined, r.v.position, 1, 120);
            const f = fret.hit(cost, run.t, seen);
            if (wince <= 0 && run.t > 2) { wince = 9; run.later(0.6, () => { if (r.chasing) run.say(v.friend, fret.g.say(v.wince, f.mood)); }); }
          },
          arrived() {
            if (bound) { r.leave(); run.fail(`${v.thief} made it to ${trip.place}`); return; }
            roamed = true; r.reroute(null);
          },
          escaped() { r.leave(); run.fail(`${v.thief} got away in ${v.car}`); },
          caught(how) {
            const way: Way = run.choice === 'together' ? 'together' : 'solo';
            run.choose(way);
            unmark(); tw.stop();
            const won = payout(how, body.value, run.t, way, PAY, way === 'together' ? 50 : 45, how === 'yield' ? v.talked : undefined);
            happy = isClean(how) || won.body > 0.6;
            const line = how === 'wreck' || won.body < 0.4 ? v.wrecked : isClean(how) && won.body > 0.75 ? v.thanks : v.dented;
            rider.out();
            r.climbOut((p) => { if (!p) return; p.gesture(how === 'yield' ? 'shrug' : 'apologize'); p.say(v.beaten); });
            if (way === 'solo') runUp(run, friend, r);
            run.win({ score: won.score, note: won.note, pay: won.pay, bonus: won.bonus, finale: [v.friend, line], delay: 4 });
          },
        });
        r.shout(v.bolt);
        run.say(v.friend, say(v.ask));
        run.act(`Pick up ${v.friend}`, () => canBoard() && run.t > 0.5, board);
        run.onHonk(() => { if (r.chasing) tw.honk?.(); });

        return {
          tick(dt) {
            if (!r.chasing) return;
            wince -= dt; quiet = r.busy ? 0 : quiet + dt; body.tick(dt);
            rider.tick(dt);
            r.spared = rider.state === 'boarding';
            if (rider.state === 'waiting') {
              const way = r.gap > 150 ? 'solo' : run.driving ? pick.tick(dt, gap(), beyond(), speed(), quiet > 3 && r.gap > 10) : null;
              if (way === 'solo') alone(); else if (way === 'together') board();
            }
            if (!bound && !roamed && r.left < 25 && r.path) { roamed = true; r.reroute(null); }
            if (bound && !r.path && (left += dt) > 3) { left = 0; r.reroute(run.chart.onward(r.at, r.v.yaw, trip.to, 'direct')); }

            const q = frame(); fore = q.fore;
            if (run.driving && !r.busy && r.gap < 8 && Math.abs(q.side) < 2 && fore < 0 && quiet < 6) body.rub(dt);
            if (run.driving && !r.busy && quiet > 5 && r.t > 4 && rider.state !== 'boarding') {
              const was = head.on;
              if (head.tick(dt, q.fore, q.side, Math.abs(speed()), r.v.speed, tw.open(), Math.cos(run.s.car!.yaw - r.v.yaw))) { r.stop('block'); return; }
              if (head.on && !was) buzz(run.s, 0.2, 80);
            } else { head.on = false; head.held = 0; }

            if (rider.state !== 'boarding') tw.tick(dt);
            if (!r.chasing) return;
            if ((chat -= dt) <= 0) {
              const pal = rider.state === 'aboard' && run.rng() < 0.5;
              if (run.chat(pal ? v.friend : v.thief, pal ? v.chat : v.taunts)) chat = 13;
            }
            const extra = tw.gauge?.();
            const gauges = [{ name: v.gauge, value: body.value }, ...(extra ? [extra] : [])];
            const line = rider.state === 'waiting' ? `Chase now, or stop by ${v.friend}, who ${v.perk}. Riding together pays more`
              : rider.state === 'boarding' ? `${v.friend} is climbing in`
              : head.on ? 'Hold them there!' : tw.line();
            run.panel(v.car, gauges, line, `${Math.round(body.value * 100)}%`);
          },
          pilot(c) {
            if (c !== 'together') return null;
            if (rider.state === 'boarding') return { wait: true };
            if (rider.state === 'aboard') return tw.pilot();
            if (rider.state !== 'waiting') return null;
            if (gap() < PICKUP.near - 3) return { wait: true, press: canBoard() && run.t > 1 && Math.abs(speed()) < 4 };
            return { to: from.at, stop: true };
          },
          end(won) {
            tw.stop();
            rider.out(!won);
          },
        };
      },
    };
  },
};

export default joyride;
