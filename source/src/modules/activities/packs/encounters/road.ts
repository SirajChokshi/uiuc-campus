import { guardKind, guardVariants } from '../../peaceful-encounters/guard.ts';
import { variantAllowed } from '../../peaceful-encounters/rules.ts';
import { toolbox, trafficCone, triangle } from './props.ts';
import { breakdowns } from '../../play-remix/stranded/index.ts';
import type { XZ } from '../../../../core/data.ts';
import { joinEncounter } from '../../companions/encounters.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import { crashSmoke } from '../../../fx/fire/others/puffs.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { seatHitcher, settleHitcher, stillClimbing } from '../../entry-cast/lift.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { isCarRoad, type Site } from '../../sites.ts';
import { fresh, localLine, Mouth } from './banter.ts';
import { aim, buzz, draft, grade, isCar, leash, look, names, onFoot, one, sayNow, stayAboard, step, type Kind, type Env } from './common.ts';
import { perform, tension } from './extras.ts';
import { GaugeView, Needle } from './gauge.ts';
import { add, beside, between, clamp, destination, footRoute, fwd, kerbAhead, kerbNear, line, reachable, right, runOut, smooth, standable, type Kerb } from './layout.ts';
import { Flair, GRUMBLE, WOW } from './mayhem.ts';
import { Nerves, SETTLED } from './nerves.ts';
import type { Bowling } from './spill.ts';
import { local, xz, type Rover, type Stage } from './stage.ts';
import { bringCar, fixHint, SHOVED } from '../../play-fix/road/fixes.ts';
import { liftDrop } from '../../play-fix/road/liftdrop.ts';
import { match, ride as setRide, waiting } from '../../play-world/road/rides.ts';
import { kerbFor } from '../../play-world/road/early.ts';
import { clearKerb, standing, wreck } from '../../play-world/road/stranded.ts';


interface Stranded { k: Kerb; kit: XZ | null; place: string; who: string; kind: VehicleKind; len: number }

const FIXES = ['Red clamp on red', 'Black clamp on black', 'Plead with the engine'];
const HOSE = ['Jam the hose on', 'Bury it in duct tape', 'Whack with confidence'];
const JUMP_CALLS = ['My battery’s dead and so is my will. Got cables?', 'Psst! Can I borrow some electricity?'];
const FIX_CALLS = ['Come on, Gerald! You promised!', 'My car’s making soup noises! Anybody?'];
const OOPS = ['That noise was new!', 'Is it supposed to hiss?', 'Gentle! It has feelings!', 'Bold strategy.'];
const NICE = ['Ooh, professional!', 'Look at you go!', 'Keep going, I smell victory.'];
const FIXED = ['It lives! I knew duct tape and hope would work!', 'Listen to that purr. That’s a healthy rattle.', 'Worth every cent of my grocery money!'];

function kitSpot(e: Env, k: Kerb) {
  const near = destination(e, k.walk, 30, 75, /./);
  let spot: XZ | null = near && dist(near.at, k.walk) < 90 ? near.at : null;
  const place = spot ? near!.name : '';
  if (!spot) {
    for (let i = 0; i < 12 && !spot; i++) {
      const q = add(add(k.walk, fwd(k.yaw), (i % 2 ? -1 : 1) * between(e.rng, 30, 50)), right(k.yaw), 1);
      if (standable(e, q) && reachable(e.sites, k.walk, q)) spot = q;
    }
  }
  if (!spot) return null;
  const len = footRoute(e.sites, k.walk, spot, e.route && ((a, b) => e.route!(a, b, 'walk'))).length;
  return len > 150 ? null : { at: spot, place, len };
}

export const classicStranded: Kind<Stranded> = {
  id: 'stranded', kind: 'auto_repair', name: 'Stranded driver', description: 'A car has broken down at the curb. Help the driver get it running again.',
  color: '#ffb84d', icon: 'bolt', reward: kit.wage(40),
  weight: ({ mode, hour }) => (mode === 'bike' ? 0.5 : mode === 'car' ? 1.2 : 0.8) * (hour < 5 ? 0.6 : 1),
  layout(e) {
    const had = standing(e);
    if (had) return had;
    const k = clearKerb(e, () => kerbFor(e, () => (e.mode === 'car' ? kerbAhead(e, 70, 130) : kerbNear(e, 20, 70))));
    if (!k) return null;
    const who = names(e.rng, 1)[0], kind = one<VehicleKind>(['hatchback', 'sedan', 'pickup', 'suv'], e.rng);
    if (e.mode === 'car') return { k, kit: null, place: '', who, kind, len: 0 };
    const box = kitSpot(e, k);
    return box && { k, kit: box.at, place: box.place, who, kind, len: box.len };
  },
  draft: (l) => l.kit ? draft(kit.wage(30 + l.len / 2.5), ['Grab the repair kit', l.kit], ['Fix the engine', l.k.park]) : draft(kit.wage(35), ['Park by the stalled car', l.k.park], ['Jump-start it', l.k.park]),

  stage(l, st, e) {
    const { who, k } = l, jump = !l.kit;
    if (!variantAllowed('stranded', jump ? 'classic-jump' : 'classic-kit')) return null;
    const site = wreck(l, st, e, () => look(e.rng, one(['casual', 'student'] as const, e.rng), { backpack: false, role: 'driver' }, who), () => kitSpot(e, k));
    if (!site) return null;
    const { car, driver, steam } = site;
    const L = car.size.z / 2, W = car.size.x / 2;
    const spots = () => [local(car, W + 0.8, L - 0.4), local(car, 0, L + 0.8), local(car, -W - 0.8, L - 0.4)];
    const fixed = () => spots().reduce((a, b) => (dist(a, st.host.here) <= dist(b, st.host.here) ? a : b));
    const hood = st.host.ground(local(car, 0, L - 0.6), Math.min(1.2, car.size.y * 0.7));

    return {
      at: () => driver.pos, label: jump ? `Offer ${who} a jump start` : `Help ${who} with the car`, radius: jump ? 16 : 6, notice: jump ? 110 : 60, life: 45, lift: 2.5,
      call: [who, fresh(jump ? JUMP_CALLS : FIX_CALLS, e.rng)],
      bye: [who, 'Fine. It’s lawn art now.'],
      over: () => !st.alive(car) || dist(xz(car), k.park) > SHOVED,
      tick() { if (dist(st.host.here, driver.pos) < (jump ? 110 : 60)) { driver.play('wave').face = () => st.host.here; } },
      after() { site.fixed(); return 22; },
      plan(): Plan {
        const reward = jump ? kit.wage(35) : kit.wage(30 + l.len / 2.5);
        const steps: Step[] = [];
        if (l.kit) {
          const at = l.kit;
          steps.push(step('Grab the repair kit', at, 2.5, {
            intro: [who, `My engine’s steaming and I left my kit ${l.place ? `by ${l.place}` : 'down the street'}. Long story.`],
            tick(s) { if (dist(s.here, at) < (s.car ? 6 : 2.8)) { st.sound('pickup'); perform(s.ctx, 'pick_up', 1, kit.yawTo(s.here, at), true); site.took(); buzz(s); return true; } if (dist(s.here, xz(car)) > 300) s.fail(`${who} gave up waiting`); },
            draw: (s, fx) => fx.beacon(at[0], at[1], 1.3, s.color, s.icon, false),
          }));
        } else {
          let hold = 0;
          const park = step('Park by the stalled car', xz(car), 10, {
            intro: [who, 'Bless you! Pull in close.'],
            tick(s, dt) {
              park.progress = bringCar(s.car, isCar);
              hold = s.car && isCar(s.car.kind) && dist(s.here, xz(car)) < 10 && Math.abs(s.car.speed) < 1 ? hold + dt : 0;
              if (dist(s.here, xz(car)) > 60) s.fail(`${who} gave up waiting`);
              return hold > 0.3;
            },
            draw: (s, fx) => { const [x, z] = xz(car); fx.beacon(x, z, 5, s.color, s.icon, false); },
          });
          steps.push(park);
        }
        const needle = new Needle(3, e.rng), tasks = jump ? FIXES : HOSE;
        let view: GaugeView | null = null, cheer = 0;
        const inReach = (s: Session) => onFoot(s) && dist(s.here, fixed()) < 2.4;
        const work = step(jump ? 'Jump-start it' : 'Fix the engine', fixed(), 2.5, {
          progress: `0/${needle.need}`,
          enter(s) {
            sayNow(s, who, jump ? 'Red to red, and try not to glow.' : 'You fix. I’ll supervise from a safe distance.');
            s.data.needle = needle;
            view = new GaugeView(s.ctx.ui);
            s.cleanupStep(() => view?.remove());
            s.cleanupStep(s.prompt({ label: 'Stop the needle in the green', at: null, enabled: () => inReach(s) && !needle.done, run: () => {
              const r = needle.press();
              if (!r) return;
              view?.flash(r === 'hit'); buzz(s, r === 'hit' ? 0.25 : 0.5, r === 'hit' ? 80 : 180);
              perform(s.ctx, 'interact', 1.2, kit.yawTo(s.here, xz(car)));
              if (r === 'hit') {
                st.sound(jump ? 'light_switch' : 'impact_metal', xz(car), 0.7, 1 + needle.hits * 0.15); s.eco.cue('checkpoint', 0.5);
                if (!needle.done) { driver.say(fresh(NICE, e.rng)); driver.gesture('nod'); }
                if (!jump && needle.done) { s.ctx.services.fx?.burst('smoke', hood, crashSmoke(12, 0.6)); driver.gesture('startle'); }
              }
              else {
                st.sound(jump ? 'impact_metal' : 'engine_misfire', xz(car), 0.5, 0.8); s.eco.cue('error', 0.5);
                s.ctx.services.fx?.burst(jump ? 'sparks' : 'steam', hood, { count: 10, scale: 0.5 });
                if (cheer++ % 2 === 0) { driver.say(fresh(OOPS, e.rng), 'annoyed'); driver.gesture('flinch'); }
              }
              work.progress = `${needle.hits}/${needle.need}`;
            } }));
            driver.goTo(beside(e, driver.pos, local(car, W + 1.6, L - 2.4)), 1.4);
            driver.play('talk').face = xz(car);
          },
          tick(s, dt) {
            aim(work, fixed());
            work.progress = fixHint(s.car, dist(s.here, xz(car)), `${needle.hits}/${needle.need}`);
            needle.tick(dt);
            view?.show(inReach(s) && !s.ctx.input.blocked ? needle : null, tasks[Math.min(needle.hits, 2)]);
            if (steam) steam.strength = 1 - needle.hits / 3;
            if (needle.done && needle.rest <= 0.05) {
              st.sound('engine_start', xz(car));
              site.fixed();
              buzz(s, 0.5, 300); grade(s, [0.9, 0.7, 0.55][needle.misses] ?? 0.3);
              if (!needle.misses) { s.bonus = 10; s.note = 'Clean fix'; }
              return true;
            }
          },
          draw(s, fx) { const [x, z] = fixed(); if (!inReach(s)) fx.cue(x, z, s.color, s.icon); },
        });
        steps.push(work);
        const guard = leash(() => xz(car), l.kit ? 320 : 60, `${who} gave up waiting`);
        return { reward, steps, script: { police: false, stage: () => site.sc.hold(), tick(s, dt) { guard(s, dt); if (dist(xz(car), k.park) > SHOVED) s.fail(`${who}’s car was knocked away`); } },
          finale: [who, jump ? 'She purrs! Well, she coughs in rhythm. Thanks!' : fresh(FIXED, e.rng)] };
      },
    };
  },
};

guardVariants(classicStranded, (l) => (l.kit ? 'classic-kit' : 'classic-jump'));
export const stranded = breakdowns(guardKind(classicStranded));


const RIDES = [
  { id: 'exam', wild: true, call: 'My Cabby? No? Close enough!', ask: (d: string) => `To ${d}! My exam’s about to start. Floor it!`,
    chat: ['I studied by osmosis. Slept on the textbook.', 'Forgot my pencil. Do exams accept crayons?', 'Don’t mind me, I’m just panicking quietly.', 'Is this car always this fast? Go faster.'],
    end: ['Made the exam! Now to fail it in person. Thanks!', 'If I pass, I’m naming my pencil after you!'] },
  { id: 'group', wild: true, call: 'Hey! Driver! Rescue me!', ask: (d: string) => `Get me to ${d} before my group project finds me!`,
    chat: ['They want me to “just do the slides.” All ninety.', 'Drift a corner for me. I need a distraction.', 'If the speedometer looks bored, fix that!', 'If they wave, pretend we didn’t see.'],
    end: ['Freedom! They’ll never look for me here.', 'Best escape of my life. Keep the change!'] },
  { id: 'souffle', wild: false, call: 'Excuse me! Could I cadge a lift?', ask: (d: string) => `${d}, please. Gently. I’m balancing a soufflé.`,
    chat: ['His name is Reginald. Reginald hates potholes.', 'This is my third soufflé. We don’t discuss the others.', 'Smooth and steady. For Reginald.', 'Do you hear that? That’s him rising.'],
    end: ['Reginald survived! This is a historic day.', 'Not a wobble. Reginald and I thank you.'] },
  { id: 'feet', wild: false, call: 'Yoo-hoo! Any room in there?', ask: (d: string) => `${d}, please? My feet just resigned.`,
    chat: ['I walked here from where I thought the bus stopped.', 'My step counter thinks I’m fleeing the country.', 'Nice car. Does it do naps?', 'My calves are going to need their own major.'],
    end: ['Civilization at last. Have some snack money!', 'I’m never walking again. Thank you!'] },
];

const THRILLS = ['Woo! Ten points for style!', 'That counts as parallel parking!', 'Again! Actually, maybe not.'];
const DARES = ['Cones ahead! Go for a strike!', 'Bowl through those cones! I dare you!'];
const HURRY = ['The clock! The clock!', 'Faster, faster, faster!'];

const rear = (v: Vehicle): XZ | undefined => { const s = v.cabin?.pick('fare'), d = s && v.cabin!.doorAt(s); return d ? [d.x, d.z] : undefined; };

const rideTime = (len: number) => kit.allowance(len, 8.5, 25);

interface Lift { k: Kerb; to: Site; drop: XZ; out: XZ; len: number; who: string; ride: (typeof RIDES)[number] }

export const lift: Kind<Lift> = {
  id: 'lift', kind: 'ride_request', name: 'Need a lift?', description: 'Someone at the curb is waving you down. Give them a lift across town.',
  color: '#4fd1a5', icon: 'taxi', reward: kit.wage(55),
  weight: ({ mode, hour, wet, speed }) => (mode === 'car' && speed > 3 ? (wet || hour > 20 || hour < 4 ? 1.6 : 1) : 0),
  layout(e) {
    const had = waiting<Lift>(e);
    if (had) return had;
    const k = kerbFor(e, () => kerbAhead(e, 75, 140, true) ?? kerbAhead(e, 60, 140));
    if (!k) return null;
    const d = liftDrop(e, k);
    return d && { k, ...d, who: names(e.rng, 1)[0], ride: fresh(RIDES, e.rng) };
  },
  draft: (l) => ({ ...draft(kit.wage(l.len / kit.PACE.drive + 10), [`Drive ${l.who} to ${l.to.name}`, l.drop]), time: rideTime(l.len) }),

  stage(l, st, e) {
    const { who, to, ride } = l;
    if (!variantAllowed('lift', ride.id, ride.call)) return null;
    const trip = setRide(st, e, l, () => st.person(who, l.k.walk, l.k.yaw + Math.PI / 2, ((a) => { const r = st.host.ctx.services.characters?.resolve?.(a, { unpacked: true }); return r ? { ...r, gender: a.gender, role: a.role } : a; })(look(e.rng, 'student', { role: 'passenger' }, who)), 'wave', true));
    const { p } = trip;
    p.face = () => st.host.here;
    return {
      at: () => p.pos, label: `Give ${who} a lift`, radius: 16, notice: 120, life: 30,
      call: [who, ride.call],
      bye: [who, 'Guess I’m walking. Wish my feet luck.'],
      leave: () => 10,
      after: () => 12,
      plan(): Plan {
        const reward = kit.wage(l.len / kit.PACE.drive + 10);
        let car: Vehicle | null = null, hold = 0, chat = 5, said = 0, flair: Flair | null = null, urged = false, lastBump = -9, aboard = false, seated = false, stuck = false;
        const nerves = new Nerves();
        const alley: Bowling[] = [], lines: string[] = [...ride.chat], mouth = new Mouth(st.host, e.rng, 3), limit = ride.wild ? kit.allowance(l.len, 10, 22) : rideTime(l.len);
        const spot = localLine(e.sites, [(l.k.walk[0] + l.drop[0]) / 2, (l.k.walk[1] + l.drop[1]) / 2], 120);
        if (spot) lines.splice(1, 0, spot);
        const guard = stayAboard(() => car, `You left ${who} sitting in the car`);
        const board = step(`Wait for ${who}`, p.pos, 18, {
          intro: [who, ride.ask(to.name)],
          enter(s) {
            car = s.car;
            const c = car!;
            p.play('idle');
            joinEncounter(p, () => s.live, 'hitchhiker');
            if (p.rides) { p.board(c, false, (ok) => { seated = ok; stuck = !ok; }); return; }
            const side = dist(local(c, 1.5, 0), p.pos) < dist(local(c, -1.5, 0), p.pos) ? 1 : -1, door = local(c, side * (c.size.x / 2 + 0.4), 0);
            p.follow(line([[p.pos[0], p.pos[1]], rear(c) ?? door]), clamp(dist(p.pos, door) / 2.5, 2, 6));
          },
          hide: () => true,
          tick(s, dt) {
            if (!car || s.car !== car) { s.fail(`You left ${who} at the curb`); return; }
            s.hold(car);
            hold += dt;
            if (p.rides ? seated || stuck || hold > 6 : !p.moving || hold > 5) {
              if (p.rides) { if (!seated) seatHitcher(st, p, car); } else { p.stop(); p.show(false); }
              aboard = true; hold = 0;
              mouth.hold('Buckle up');
              if (ride.wild) {
                flair = new Flair(s, 25, (f) => mouth.cut(who, WOW[f]));
                flair.speedy = true;
                alley.push(...trip.alley);
                s.data.cones = alley;
              }
              st.sound('car_door', xz(car));
              return true;
            }
          },
        });
        const go = step(`${ride.wild ? 'Floor it' : 'Drive'} to ${to.name}`, l.drop, 11, {
          time: limit, yaw: kit.yawTo(l.k.walk, l.drop),
          tick(s, dt) {
            guard(s, dt);
            if (!car || s.car !== car) return;
            const d = dist(s.here, l.drop);
            hold = d < 13 && Math.abs(car.speed) < 5 ? hold + dt : 0;
            flair?.tick(dt);
            for (const a of alley) {
              if (a.tick(s, dt)) flair?.feat('strike', true);
              if (a.at && a.up && !a.hit && !a.dared && dist(s.here, a.at) < 90) { a.dared = true; mouth.cut(who, DARES); }
            }
            if (!ride.wild && d >= 13 && nerves.settles(s.elapsed)) {
              s.eco.cue('collect', 0.5);
              mouth.cut(who, SETTLED);
              chat = Math.max(chat, 6);
            }
            go.progress = d < 13 ? 'Stop here' : flair ? flair.shown || (flair.count ? `Thrills: ${flair.count}` : 'Thrills: 0 · try a handbrake turn') : nerves.shown(s.elapsed, who);
            if (!urged && (s.time ?? 99) < 15 && d > 150) { urged = true; mouth.cut(who, HURRY); }
            else if ((chat -= dt) < 0 && d > 100 && said < lines.length && mouth.chat(who, lines[said])) { said++; chat = 7; }
            if (hold > 0.25) {
              const side = dist(local(car, 1.5, 0), l.out) < dist(local(car, -1.5, 0), l.out) ? 1 : -1;
              if (p.rides) { settleHitcher(p); p.alight((v) => s.hold(v)); }
              else { p.place(rear(car) ?? local(car, side * (car.size.x / 2 + 0.6), 0), car.yaw); p.show(true); }
              aboard = false;
              p.face = () => st.host.here;
              st.sound('car_door', xz(car));
              if (flair) {
                grade(s, 0.4 + 0.8 * ((s.time ?? 0) / limit) + flair.count * 0.1);
                for (const a of alley) a.clear();
                flair.settle();
              } else {
                grade(s, nerves.score(s.elapsed));
                plan.finale = [who, nerves.parting(s.elapsed) ?? finale];
                if (nerves.calm(s.elapsed)) { s.bonus = kit.five(reward * 0.25); s.note = 'Smooth ride'; }
              }
              return true;
            }
          },
          draw(s, fx) {
            fx.beacon(l.drop[0], l.drop[1], 5, s.color, s.icon);
            for (const a of alley) if (a.at && a.up && !a.hit && dist(s.here, a.at) < 120) fx.icon('bolt', a.at[0], s.ground(a.at, 3).y, a.at[1], 1.4);
          },
        });
        const finale = fresh(ride.end, e.rng);
        const plan: Plan = { reward, steps: [board, go], finale: [who, finale],
          script: { police: false, stage: () => trip.chosen(), timeout: `${who} hopped out early`,
            tick(_s, dt) {
              if (car && car.health < 50) car.health = 50;
              if (aboard && !stillClimbing(p, dt) && car && p.rides && p.actor!.vehicle === null && st.alive(car)) p.board(car, true, () => {});
            },
            begin(s) {
              s.on('vehicle:crash', (ev) => {
                if (!aboard || (ev.vehicle !== car && ev.other !== car) || ev.force < 7 || s.elapsed - lastBump < 5) return;
                lastBump = s.elapsed;
                if (ride.wild) { if (ev.force > 11) mouth.cut(who, variantAllowed('lift', 'cheer-crash') ? THRILLS : nerves.jolt(ev.force, s.elapsed)); return; }
                mouth.cut(who, nerves.jolt(ev.force, s.elapsed, !!ev.other && Math.abs(car!.speed) < 2));
                chat = Math.max(chat, 6);
              });
            } } };
        return plan;
      },
    };
  },
};


const REVS = ['Cute car. My golf cart could take it.', 'Race you! Loser does the dishes.', 'I spent my whole loan refund on this paint. Race?'];
const GRID = ['When that light turns, so does your day.', 'I’ve had four energy drinks. Good luck.', 'Beat me and I’ll pay up. Beat me bad and I’ll cry.'];
const OVERTAKEN = ['Get back! That was my spot!', 'I was adjusting my mirror!', 'No fair, you have momentum!'];
const GLOATS = ['See you at the finish line. Eventually.', 'My mirror loves you!', 'Is your handbrake on?'];
const CONCEDE = ['Fine! Take the pot. And my dignity.', 'My tires were cold. That’s my story.', 'Okay, you can drive. Rematch after finals.'];

interface Duel { from: XZ; yaw: number; side: number; course: Path; approach: Path; who: string; kind: VehicleKind; paint: string; street: string }

const ROUND: Partial<Record<VehicleKind, number>> = { sports: 23, sedan: 19, hatchback: 18.5, suv: 18.5, pickup: 18, taxi: 19, van: 16 };

export const duel: Kind<Duel> = {
  id: 'challenge', kind: 'stoplight_challenge', name: 'Stoplight challenge', description: 'A driver pulls up beside you and revs. First one to the finish takes the pot.',
  color: '#ff3d7f', icon: 'street_race', reward: kit.wage(40, 1.2),
  weight: ({ mode, stopped, light, hour }) => (mode === 'car' && stopped > 0.6 && light !== undefined ? (hour > 19 || hour < 4 ? 4 : 2.5) : 0),
  layout(e) {
    if (e.mode !== 'car' || !variantAllowed('challenge', 'stoplight')) return null;
    const g = e.sites.graph('legal'), dir = fwd(e.yaw);
    const h = e.sites.geo.nearestRoad(e.at[0], e.at[1], 10, (r) => isCarRoad(r) && r.kind !== 'service');
    if (!h || Math.abs(h.dx * dir[0] + h.dz * dir[1]) < 0.93 || h.dist > h.road.width / 2) return null;
    if (h.road.oneway && h.dx * dir[0] + h.dz * dir[1] < 0) return null;
    const raw = runOut(g, e.at, { len: e.big ? 600 : 400, min: e.big ? 380 : 250, dir, rng: e.rng, strict: true, wiggle: 0.1, centre: true });
    if (!raw) return null;
    const course = kit.cutBacktracks(raw);
    if (course.length < (e.big ? 350 : 230)) return null;
    const c0 = course.sample(6), R: XZ = [-c0.dz, c0.dx], q0 = course.sample(0).at;
    if (c0.dx * dir[0] + c0.dz * dir[1] < 0.9) return null;
    const mine = (e.at[0] - q0[0]) * R[0] + (e.at[1] - q0[1]) * R[1], half = h.road.width / 2;
    const side = [mine - 3.2, mine + 3.2].filter((o) => Math.abs(o) + 0.9 < half + 0.3).find((o) => [0, 6, -6].every((f) => !e.taken?.(add(add(q0, R, o), dir, f), 2.2)));
    if (side === undefined) return null;
    const pts: XZ[] = [];
    for (let d = 55; d >= 0; d -= 5) {
      const guess = add(q0, dir, -d), n = e.sites.geo.nearestRoad(guess[0], guess[1], 6, isCarRoad);
      if (!n || Math.abs(n.dx * dir[0] + n.dz * dir[1]) < 0.9) { pts.length = 0; continue; }
      pts.push([n.x, n.z]);
    }
    const approach = pts.length > 6 ? line(pts) : null;
    if (!approach && !e.force) return null;
    const kind: VehicleKind = e.ride === 'sports' || !e.ride ? 'sports' : e.ride === 'van' || e.ride === 'pickup' ? 'suv' : one<VehicleKind>(['sedan', 'hatchback', 'sports'], e.rng);
    return { from: e.at, yaw: yawFromDir(c0.dx, c0.dz), side, course, approach: approach ?? line([add(q0, dir, -12), q0]), who: names(e.rng, 1)[0], kind,
      paint: one(['#19c3ff', '#9be22d', '#b04dff', '#f2f2f2'], e.rng), street: e.sites.streetAt(course.sample(course.length).at) ?? 'the finish' };
  },
  draft: (l) => draft(kit.wage(40, 1.2), [`Beat ${l.who} to ${l.street}`, l.course.sample(l.course.length).at]),

  stage(l, st, e) {
    const { who, course } = l;
    const v = st.car(l.kind, l.approach.points[0].at, l.yaw, { driver: 'ai', color: l.paint });
    if (!v) return null;
    st.driver(v, who, { seed: v.id * 7919, outfit: 'casual', backpack: false, role: 'driver' });
    const r = st.drive(v, smooth(l.approach, 5, 1), 0);
    r.lane = r.laneTo = l.side; r.accel = 5; r.brake = 5; r.speed = 12; r.want = 13; r.put();
    let ready = false, waited = 0;
    const race = match(st, v, r, course, e.rng);
    const track = smooth(course, 5, 2);
    const scale = course.length / (track.length || 1);
    return {
      at: () => xz(v), label: `Accept ${who}’s challenge`, radius: 12, notice: 14, life: 14,
      within: () => ready && !!st.host.car && dist(st.host.here, xz(v)) < 14,
      over: () => dist(st.host.here, l.from) > 25 || (!ready && waited > 14),
      call: [who, fresh(REVS, e.rng)],
      bye: [who, 'Catch you at the next red light!'],
      tick(dt) {
        waited += dt;
        if (!ready && (r.arrived || (r.speed < 0.5 && r.s > r.stopAt - 4))) { ready = true; v.honk?.(); st.sound('backfire', xz(v), 0.6); }
      },
      leave() { r.reroute(track); r.laneTo = keepLane(track, 20); r.want = 12; r.accel = 5; return 6; },
      after: () => 5,
      plan(): Plan {
        const top = ROUND[st.host.car?.kind ?? 'sedan'] ?? 16, pace = kit.paceProfile(course, top, 9);
        const par = pace.reduce((t, sp) => t + 5 / sp, 0), reward = kit.wage(par, 1.2);
        const gates = kit.raceSteps(course, true).filter((g, i, all) => i === all.length - 1 || g.s! < course.length - 60);
        const end = gates[gates.length - 1];
        let car: Vehicle | null = null, mine = 0, theirs = 0, gate = 0, taunted = 0, ahead = false;
        const guard = stayAboard(() => car, 'You walked away from the challenge', 8);
        const mouth = new Mouth(st.host, e.rng, 3);
        let flair: Flair | null = null, said = -9;

        const go = step(`Beat ${who} to ${l.street}`, gates[0].at, 14, {
          time: Math.ceil(par * 1.8 + 15), quiet: true,
          enter(s) {
            st.sound('tire_chirp', xz(v), 0.8); v.honk?.();
            tension(s, 0.9, 'drive');
            flair = new Flair(s, 18, (f) => mouth.cut(who, GRUMBLE[f]), v);
          },
          tick(s, dt) {
            guard(s, dt);
            if (!s.live) return;
            mine = course.project(s.here, Math.max(0, mine - 60), mine + 150).s;
            theirs = r.s * scale;
            const lead = theirs - mine, band = lead > 70 ? 0.78 : lead > 25 ? 0.9 : lead < -50 ? 1.25 : lead < -15 ? 1.12 : 1;
            r.want = Math.max(8, pace[Math.min(pace.length - 1, Math.floor(theirs / 5))] || top) * band;
            if (car) { const q = course.sample(mine); avoid(st, r, car, (s.here[0] - q.at[0]) * -q.dz + (s.here[1] - q.at[1]) * q.dx, (mine - theirs) / scale, track); }
            const g = gates[gate];
            if (gate < gates.length - 1 && (dist(s.here, g.at) < g.radius + 2 || mine > g.s! + 10)) { gate++; s.eco.cue('checkpoint'); buzz(s, 0.2); aim(go, gates[gate].at); }
            const first = lead < 0;
            flair?.tick(dt);
            if (s.stepTime > 5 && first !== ahead && Math.abs(lead) > 8 && taunted < 3 && s.stepTime > said + 5) { ahead = first; taunted++; said = s.stepTime; mouth.cut(who, first ? OVERTAKEN : GLOATS); }
            go.progress = flair?.shown || `${first ? '1st' : '2nd'} of 2`;
            s.data.route = course;
            if (car && s.car === car && (dist(s.here, end.at) < end.radius + 4 || (mine > course.length - 8 && dist(s.here, end.at) < 40))) {
              grade(s, lead < -40 ? 0.9 : 0.65);
              if (lead < -40) flair?.settle(kit.five(reward * 0.25), 'Left them in the dust'); else flair?.settle();
              return true;
            }
            if (r.arrived) s.fail(`${who} got there first`);
          },
          draw(s, fx) {
            const g = gates[gate], n = gates[gate + 1], far = dist(s.here, xz(v));
            if (n) fx.gate(n.at[0], n.at[1], n.yaw!, n.width!, s.color, 'after', 0);
            fx.gate(g.at[0], g.at[1], g.yaw!, g.width!, s.color, g.finish ? 'finish' : 'next', n ? wrapAngle(kit.yawTo(g.at, course.sample(g.s! + 45).at) - g.yaw!) : 0);
            const k0 = Math.ceil((mine + 8) / 2) * 2, pts: XZ[] = [];
            for (let k = k0; k <= Math.min(course.length - 2, mine + 64); k += 2) pts.push(course.sample(k).at);
            fx.guide(pts, s.color, 1.8, k0);
            if (far > 25 && far < 250) fx.icon(s.icon, v.position.x, v.position.y + 2.6, v.position.z, clamp(far * 0.014, 0.5, 2.2));
          },
        });
        return { reward, steps: [go], finale: [who, fresh(CONCEDE, e.rng)],
          script: { police: false, stage: () => race.chosen(), countdown: 3, timeout: `${who} got there first`,
            begin(s) {
              car = s.car;
              s.marker({ id: 'encounters:rival', at: () => xz(v), kind: 'rival', label: who, icon: 'car', color: s.color });
              r.reroute(track); r.laneTo = r.lane;
              r.accel = 6.5; r.brake = 8; r.want = 0; r.speed = 0;
              mouth.cut(who, GRID);
            },
            tick() { if (car && car.health < 50) car.health = 50; if (v.health < 50) v.health = 50; } } };
      },
    };
  },
};

function keepLane(path: Path, s: number) { return clamp(path.sample(s).width / 4, 1.2, 3.5); }

function avoid(st: Stage, r: Rover, me: Vehicle, myLane: number, gap: number, path: Path) {
  const half = Math.max(2.5, path.sample(r.s + 10).width / 2 - 1.1);
  let want = keepLane(path, r.s + 10);
  if (Math.abs(gap) < 30) {
    if (Math.abs(want - myLane) < 2.8 || Math.abs(r.lane - myLane) < 3.5) {
      const opts = [myLane - 3.1, myLane + 3.1].filter((o) => Math.abs(o) <= half + 0.8);
      want = opts.sort((a, b) => Math.abs(a - r.lane) - Math.abs(b - r.lane))[0] ?? r.lane;
    }
    if (gap > 0 && gap < 12 && Math.abs(r.lane - myLane) < 2.3) r.want = gap < 6 ? Math.min(r.want, Math.max(0, me.speed - 2)) : me.speed + 1;
  }
  const F = fwd(r.v.yaw);
  for (const o of st.ctx.services.vehicles.near(r.v.position.x, r.v.position.z, 30)) {
    if (o === r.v || o === me) continue;
    const dx = o.position.x - r.v.position.x, dz = o.position.z - r.v.position.z, f = dx * F[0] + dz * F[1], side = -dx * F[1] + dz * F[0];
    if (f > 0 && Math.abs(side) < 2.4) {
      const their = r.lane + side;
      want = their > 0 ? Math.max(-half, their - 3.2) : Math.min(half, their + 3.2);
      if (f < 9) r.want = Math.min(r.want, Math.max(3, o.speed));
    }
  }
  r.laneTo = want;
}

guardVariants(lift, (l) => l.ride.id, (l) => l.ride.call);
guardKind(stranded);
guardKind(lift);
guardKind(duel);
