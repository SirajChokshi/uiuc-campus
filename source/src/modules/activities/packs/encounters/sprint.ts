import { guardKind } from '../../peaceful-encounters/guard.ts';
import { variantAllowed } from '../../peaceful-encounters/rules.ts';
import type { XZ } from '../../../../core/data.ts';
import { CALLED_OFF, partWith } from '../../play-fix/encounters/fixes.ts';
import { finishName } from '../../play-speed/finishname.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, Path } from '../../graph.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { bystander, fresh, localLine, Mouth, shout } from './banter.ts';
import { aim, buzz, draft, flare, grade, look, names, onFoot, one, personCue, startSpot, step, stroll, toward, type Kind, type Offer } from './common.ts';
import { perform, tension } from './extras.ts';
import { add, clamp, keepOff, runOut, smooth, walkable, yawAt, fwd } from './layout.ts';
import { Flair, GRUMBLE } from './mayhem.ts';
import { xz, type Person, type Rover } from './stage.ts';
import { thin } from '../../play-world/encounters/scene.ts';

const CRUISE: Record<string, number> = { road: 11.5, cruiser: 10.2, fixie: 10.8, ebike: 11.5, veo: 11.5, cargo: 11, kick: 10, moped: 15 };
export const RIVAL_FOOT = 5.1;
const SPRINT: Record<string, number> = { bike: 14, road: 15.5, mountain: 14, cruiser: 14, fixie: 14.5, ebike: 14.8, cargo: 14 };
export const rivalBike = (cls: string | undefined, top = 10, sprint = 0) => {
  if (!cls) return top * 0.95;
  const edge = SPRINT[cls] ? 1 + Math.min(0.3, Math.max(0, sprint / SPRINT[cls] - 1)) * 0.5 : 1;
  return (CRUISE[cls] ?? 10.5) * 0.98 * edge;
};

export function rivalPace(base: number, lead: number, done: number) {
  const shape = done < 0.2 ? 1.04 : done > 0.8 ? 1.05 : 0.97;
  const k = base / RIVAL_FOOT, band = 1 - clamp(lead / (20 * k), -1, 1) * (lead > 0 ? 0.07 : 0.1);
  return base * shape * band;
}

function gentle(p: Path) {
  for (let s = 8; s < p.length - 8; s += 6) if (kit.bendAt(p, s, 10) > 1.25) return false;
  return true;
}

const CALLS = ['Hey! You look fast. Race me?', 'I skipped breakfast. Race me before I regret it!', 'I trained on a flight of stairs. Race me?'];
const BIKE_CALLS = ['Nice wheels! Shame they’re about to come second.', 'Psst! Race you? Loser buys tacos.', 'I oiled my chain and everything. Race?'];
const STARTS = ['Loser writes my lab report. Kidding! Mostly.', 'I’ve been warming up since Tuesday. Ready?', 'Fair warning: I run from my responsibilities.', 'I stretch professionally. Just saying.'];
const PASSED = ['Hey! I peaked too early!', 'Was that a breeze? Was that you?', 'Rude! Impressive, but rude!', 'Wait, those were my warm-up legs!'];
const LEADING = ['Enjoy the view!', 'I had a huge breakfast. Catch up!', 'My grandma jogs faster! Love you, Grandma!', 'Too easy! Did I peak? Don’t care!'];
const PUFFS = ['Is this... where the finish is?', 'I’m running on three hours of sleep!', 'My lungs have filed a complaint.', 'Why did I pick this far?!'];
const PEDALS = ['My legs are noodles now!', 'Feel the wind in your tuition!', 'Last one there sings karaoke!', 'I’m basically a breeze with pedals!'];
const LOSSES = ['Beaten! I’m blaming the wind.', 'Take the prize. I’ll be lying here till Friday.', 'Next time I’m bringing a cheese sandwich.', 'Okay, okay. Who trained you?'];
const BIKE_LOSSES = ['Fine! Tacos are on me. Here’s your share.', 'I’ll have you know my seat was squeaking.', 'Good ride! I’m telling everyone I let you win.'];
const BYES = ['Ha! Tell your friends about my calves!', 'Victory! Now where’s my water?', 'Good race! Come back with faster shoes!'];
const FANS = ['Go, go!', 'Is this a tour group?', 'I bet a dollar on the slow one!', 'Woo! Run!'];

interface Sprint { path: Path; who: string; bike: boolean; place: string }

function overrun(p: Path, side = 0): Path {
  const pts = p.points.map((c, i) => { const q = p.sample(p.s[i]); return { at: add(c.at, [-q.dz, q.dx], side), width: c.width }; });
  const q = p.sample(p.length);
  return new Path([...pts, { at: add(pts[pts.length - 1].at, [q.dx, q.dz], 14), width: q.width }]);
}

export const sprint: Kind<Sprint> = {
  id: 'sprint', kind: 'friendly_sprint', name: 'Friendly sprint', description: 'Someone out training fancies a quick race. Beat them to the finish.',
  color: '#ff6b5a', icon: 'dash', reward: kit.wage(30, 1.1),
  weight: ({ mode, hour, wet }) => (mode === 'car' || wet ? 0 : (hour > 6 && hour < 21 ? 1.1 : 0.3) * (mode === 'bike' ? 1.8 : 1)),
  layout(e) {
    if (e.mode === 'car' || !variantAllowed('sprint', e.mode === 'bike' ? (e.ride === 'scooter' ? 'scooter' : 'bike') : 'foot')) return null;
    const bike = e.mode === 'bike', g = e.sites.graph('bike');
    const at = bike ? startSpot(e, g, 30, 50) : startSpot(e, g, 20, 34);
    if (!at) return null;
    const len = !e.big ? (bike ? 240 : 110) : bike ? 300 : 135, min = bike ? 200 : e.big ? 105 : 65;
    const ahead = kit.yawTo(e.at, at);
    for (const turn of bike ? [0, 1.1, -1.1] : [0, 1.3, -1.3]) {
      const raw = runOut(g, at, { len, min, dir: fwd(ahead + turn), rng: e.rng, wiggle: bike ? 0.08 : 0.15, strict: e.big || turn !== 0, away: e.at });
      if (!raw) continue;
      const cut = walkable(e.sites, raw);
      if (cut.length < min * 0.95) continue;
      const path = smooth(bike ? cut : keepOff(e.sites, cut, at), 3, 1);
      const end = path.sample(path.length).at;
      if (bike && !gentle(path)) continue;
      if (path.length < min * 0.9 || dist(at, end) < path.length * 0.65 || dist(path.sample(25).at, e.at) < 12) continue;
      if ((!bike && e.sites.onRoadway(end)) || e.sites.blocked(end, 0.6) || e.sites.blocked(add(end, toward(path.sample(path.length - 3).at, end), 8), 0.5)) continue;
      return { path, who: names(e.rng, 1)[0], bike, place: finishName(e.sites, at, end) };
    }
    return null;
  },
  world: { spots: (l) => [l.path.points[0].at], route: (l) => l.path, walkIn: (e) => (e.mode === 'bike' ? 6 : 4.4) },
  draft: (l) => draft(kit.wage(30, 1.1), [`Beat ${l.who} to the finish`, l.path.sample(l.path.length).at]),

  stage(l, st, e) {
    if (!variantAllowed('sprint', l.bike ? (e.ride === 'scooter' ? 'scooter' : 'bike') : 'foot')) return null;
    const { who, bike } = l, rng = e.rng, L = l.path.length, track = overrun(l.path), yaw = yawAt(track, 1);
    const start = l.path.points[0].at, finish = l.path.sample(L).at, goal = l.place || 'the finish', mouth = new Mouth(st.host, rng, 3.5);
    let runner: Person | null = null, cycle: Rover | null = null;
    if (bike) {
      const v = st.car(e.ride === 'scooter' ? 'scooter' : 'bike', start, yaw, { driver: 'ai', color: one(['#e8312f', '#ffcf1f', '#8e44ff', '#19b5fe'], rng) });
      if (!v) return null;
      st.driver(v, who, { seed: v.id * 7919, outfit: 'athlete', backpack: false, role: 'rider' });
      cycle = st.drive(v, track, 0);
      cycle.accel = 5; cycle.brake = 7;
    } else {
      runner = st.person(who, start, yaw, look(rng, 'athlete', { backpack: false, role: 'runner' }, who), 'stretch');
      runner.face = () => st.host.here;
    }
    const pos = (): XZ => (cycle ? xz(cycle.v) : runner!.pos), along = () => (cycle ? cycle.s : runner!.s);
    const gates: Step[] = bike ? kit.raceSteps(l.path, false).filter((g) => g.finish || g.s! < L - 50)
      : [kit.bendAt(l.path, L / 2, L / 3) > 0.3 || dist(start, finish) < L * 0.85 ? L / 2 : -1, L].filter((s) => s > 0)
        .map((s) => ({ type: 'gate', text: '', at: l.path.sample(s).at, s, finish: s === L, yaw: yawAt(l.path, s - 2), width: 5, radius: 8 }));
    let rang = false;
    const gloat: [string, string] = [who, fresh(BYES, rng)];

    const offer: Offer = {
      at: pos, label: `Race ${who}`, radius: bike ? 14 : 7, notice: bike ? 65 : 44, life: 30, close: bike ? 16 : 10, lift: bike ? 2.3 : 2.45,
      call: [who, fresh(bike ? BIKE_CALLS : CALLS, rng)],
      bye: gloat,
      tick() {
        const d = dist(st.host.here, pos());
        if (runner && d < 22) runner.play('wave');
        if (cycle && !rang && d < 35) { rang = true; st.sound('bike_bell', pos()); }
      },
      leave() {
        if (cycle) cycle.want = 7; else runner!.play('idle').follow(track, 4.2);
        return 12;
      },
      after() {
        if (cycle) { cycle.want = 4; st.sound('bike_bell', pos()); }
        else {
          const r = runner!;
          r.stop().play('idle').face = () => st.host.here;
          if (dist(r.pos, st.host.here) < 4 && onFoot(st.host)) {
            perform(st.host.ctx, 'high_five', 0.8, kit.yawTo(st.host.here, r.pos));
            r.gesture('high_five');
            st.after(0.35, () => st.sound('clap', r.pos, 0.8));
          }
          st.after(1, () => r.play('catch_breath'));
          stroll(st, r, rng, 6, 3.6);
        }
        return 16;
      },
      plan(): Plan {
        let flair: Flair | null = null, car: Vehicle | null = null, mine = 0, gate = 0, base = RIVAL_FOOT, profile: number[] | null = null;
        const glow = flare();
        let spoke = -9, quips = 0;
        let lane = track, wait = 0, wrong = 0, ahead = false, swaps = 0, going = false, held = false;
        const free = () => { if (held) { held = false; st.ctx.services.player.setLocked(false); } };
        if (bike) {
          const v = st.host.car, ride = st.ctx.services.vehicles?.ride;
          base = rivalBike(ride?.kind, v?.topSpeed || 10, ride?.sprint);
          profile = kit.paceProfile(l.path, base, base * 0.5);
        }
        const par = profile ? profile.reduce((t, v) => t + 5 / v, 0) : L / base, reward = kit.wage(Math.max(28, par), 1.1);
        const first = step(`Beat ${who} to ${goal}`, gates[0].at, 8, {
          refill: true, time: Math.ceil(par * 1.6 + 10), progress: '',
          tick(s, dt) {
            if (cycle && !st.alive(cycle.v)) { s.fail(`${who} called it off`); return; }
            if (!going) {
              going = true; free();
              mine = Math.max(0, l.path.project(s.here, 0, 30).s);
              if (!mine) wait = Math.min(1.2, Math.max(0, dist(s.here, start) - 2) / base);
              st.sound(bike ? 'bike_bell' : 'whistle', pos(), 0.7); buzz(s, 0.4, 150);
              if (!bike) s.ctx.services.fx?.burst('dust', s.ground(pos(), 0.15), { count: 6, scale: 0.5 });
              tension(s, 0.8, 'drive');
              if (wait <= 0) runner?.follow(lane, base, 0);
            }
            if (runner && !runner.moving && wait > 0 && (wait -= dt) <= 0) runner.follow(lane, base, runner.s);
            const right = bike ? !!s.car && s.car === car : !s.car;
            if (!right && wrong === 0) { s.hud.toast(bike ? 'Get back on your ride!' : 'This is a footrace. Get off!', 3); s.eco.cue('error', 0.5); buzz(s, 0.3, 150); }
            wrong = right ? 0 : wrong + dt;
            if (wrong > 6) { s.fail(bike ? 'You got off mid-race' : `${who} won’t race a vehicle`); return; }
            const on = l.path.project(s.here, Math.max(0, mine - 30), Math.min(L, mine + 50));
            mine = on.s;
            const theirs = along(), lead = theirs - mine;
            flair?.tick(dt, l.path, on);
            let v = rivalPace(base, lead, theirs / L);
            if (bike && profile) {
              v *= Math.max(4, profile[Math.min(profile.length - 1, Math.floor(theirs / 5))]) / base;
              wait -= dt;
              cycle!.want = wait > 0 ? 0 : v;
              if (Math.abs(lead) < 15) {
                const q = l.path.sample(mine), side = (s.here[0] - q.at[0]) * -q.dz + (s.here[1] - q.at[1]) * q.dx;
                if (Math.abs(side - cycle!.laneTo) < 1.5) cycle!.laneTo = side > 0 ? Math.max(-1.8, side - 1.6) : Math.min(1.8, side + 1.6);
                if (lead < 0 && lead > -4 && Math.abs(side - cycle!.lane) < 0.9) cycle!.want = Math.min(cycle!.want, Math.max(3, Math.abs(car?.speed ?? 0) - 1));
              }
            } else runner!.cruise = v;
            const g = gates[gate], near = dist(s.here, g.at);
            const passed = right && (near < (g.finish ? 6 : 14) || (mine > g.s! + 4 && on.d < 30) || (g.finish && mine > L - 2 && on.d < 10));
            if (passed && !g.finish) { gate++; s.eco.cue('checkpoint'); buzz(s, 0.2); glow.fire(g.at); aim(first, gates[gate].at); }
            else if (passed) {
              grade(s, lead < (bike ? -10 : -5) ? 0.9 : 0.65); buzz(s, 0.5, 250);
              s.ctx.services.fx?.burst('confetti', s.ground(finish, 3), { count: 40, scale: 0.8 });
              if (lead < (bike ? -20 : -10)) flair?.settle(kit.five(reward * 0.2), 'Clear win'); else flair?.settle();
              return true;
            }
            const front = lead < 0;
            if (s.stepTime > 4 && front !== ahead && Math.abs(lead) > (bike ? 5 : 2.5) && swaps < 3 && s.stepTime > spoke + 4) {
              ahead = front; swaps++; spoke = s.stepTime; if (!front) s.eco.cue('error', 0.35);
              mouth.cut(who, front ? PASSED : LEADING);
              bystander(s.ctx, s.here, FANS, rng);
            } else if (s.stepTime > 7 && quips < 2 && mouth.chat(who, (quips === 0 && localLine(e.sites, s.here)) || (bike ? PEDALS : PUFFS))) quips++;
            first.progress = flair?.shown ? flair.shown : L - theirs < base * 5 && !front ? 'Final stretch! Sprint!' : `${front ? '1st' : '2nd'} of 2`;
            if (theirs >= L) { offer.bye = gloat; s.fail(`${who} got there first`); }
          },
          draw(s, fx) {
            const g = gates[gate], n = gates[gate + 1];
            glow.draw(s, fx);
            if (n) fx.gate(n.at[0], n.at[1], n.yaw!, n.width!, s.color, 'after', 0);
            fx.gate(g.at[0], g.at[1], g.yaw!, g.width!, s.color, g.finish ? 'finish' : 'next', n ? wrapAngle(yawAt(l.path, g.s! + 25) - g.yaw!) : 0);
            const k0 = Math.ceil((mine + 5) / 2) * 2, pts: XZ[] = [];
            for (let k = k0; k <= Math.min(L - 2, mine + 40); k += 2) pts.push(l.path.sample(k).at);
            fx.guide(pts, s.color, 1, k0);
            if (dist(s.here, pos()) > 12) personCue(pos)(s, fx);
          },
        });
        return {
          reward, steps: [first],
          finale: [who, fresh(bike ? BIKE_LOSSES : LOSSES, rng)],
          script: {
            police: !bike, ...thin(st, l.path, 0.3, bike ? 0.5 : undefined), countdown: 3, timeout: `${who} got there first`,
            begin(s) {
              car = s.car; s.data.route = l.path;
              partWith(offer, who, CALLED_OFF, rng);
              s.cleanup(free);
              if (!car) { held = true; s.ctx.services.player.setLocked(true); }
              runner?.play('idle');
              if (runner) {
                const q = l.path.sample(0), mineSide = (s.here[0] - q.at[0]) * -q.dz + (s.here[1] - q.at[1]) * q.dx;
                const off = mineSide > 0 ? -1.1 : 1.1, tryLane = overrun(l.path, off);
                if (Math.abs(mineSide) < 4 && tryLane.points.every((c) => !e.sites.blocked(c.at, 0.2))) lane = tryLane;
                runner.face = l.path.sample(8).at;
              }
              else if (car) { const q = l.path.sample(0); cycle!.laneTo = (s.here[0] - q.at[0]) * -q.dz + (s.here[1] - q.at[1]) * q.dx > 0 ? -1.2 : 1.2; }
              s.ctx.services.player.focusCamera?.(st.host.ground(l.path.sample(Math.min(L, 12)).at), { seconds: 1.5 });
              s.marker({ id: 'encounters:rival', at: pos, kind: 'rival', label: who, icon: bike ? 'bike' : 'person', color: s.color });
              mouth.cut(who, STARTS);
              flair = new Flair(s, bike ? 10 : 7, (f) => { if (cycle && dist(s.here, pos()) < 15) shout(s.ctx, cycle.v, who, fresh(GRUMBLE[f], rng)); else mouth.cut(who, GRUMBLE[f]); });
            },
          },
        };
      },
    };
    return offer;
  },
};

guardKind(sprint);
