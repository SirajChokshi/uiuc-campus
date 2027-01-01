import { guardKind } from '../../peaceful-encounters/guard.ts';
import { encounterAllowed, unseatAllowed } from '../../peaceful-encounters/rules.ts';
import { named } from '../../keys-story/words.ts';
import { held } from '../../play-real/sweep/encounters.ts';
import { KEPT, Left, partWith } from '../../play-fix/encounters/fixes.ts';
import type { XZ } from '../../../../core/data.ts';
import { closeIn, footway, haltAt } from '../../play-speed/roadside.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, Path, type RoadGraph } from '../../graph.ts';
import { Pursuit, unseat, type Catch } from '../../ncarin2/unseat.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { bystander, fresh, localLine, Mouth, shout } from './banter.ts';
import { aim, arrows, buzz, draft, flare, grade, handoff, isBike, look, names, onFoot, one, personCue, startSpot, step, stroll, toward as away, type Env, type Kind } from './common.ts';
import { perform, tension } from './extras.ts';
import { add, beside, between, clamp, footRoute, fwd, keepOff, line, reachable, right, smooth, walkable, wander, yawAt } from './layout.ts';
import { Flair, WOW } from './mayhem.ts';
import { may, spares } from '../../peaceful-people/rules.ts';
import { mayCatch, mayScuffle } from '../../peaceful-people/staged.ts';
import { brawl, canBrawl, type FightEnd } from './scuffle.ts';
import { Spill } from './spill.ts';
import { inSight, local, xz, type Person } from './stage.ts';
import { thin } from '../../play-world/encounters/scene.ts';

const endDir = (p: Path): XZ => { const q = p.sample(p.length); return [q.dx, q.dz]; };

export interface Legs { base: number; burst: number;   chase: number; lost: number }
export function fleePace(l: Legs, gap: number, t: number, span: number, chaser: number) {
  const tire = clamp((t - span) / (span * 0.8), 0, 1);
  let v = l.base * (1 - 0.3 * tire);
  if (t < span * 0.35 && gap < 14) v = Math.max(v, l.burst);
  else if (gap < 10 && tire < 0.5) v = Math.max(v, Math.min(l.burst, chaser + 0.3));
  if (gap > l.lost * 0.35) v = Math.min(v, l.chase * (gap > l.lost * 0.6 ? 0.75 : 0.95));
  return v;
}


interface FootChase { owner: XZ; path: Path; who: string; loot: (typeof LOOT)[number] }

const LOOT = [
  { thing: 'backpack', plea: 'My whole semester’s in there! And a very old sandwich!', thanks: 'My backpack! Even the cursed sandwich survived!' },
  { thing: 'backpack', plea: 'My laptop’s in there, and I’ve never backed it up!', thanks: 'I’m backing this up tonight. Probably. Thanks!' },
  { thing: 'gym bag', plea: 'My lucky gym socks are in there! Unwashed!', thanks: 'The lucky socks live on. Smell that victory!' },
  { thing: 'messenger bag', plea: 'Stop them! That’s my thesis and my emotional-support stapler!', thanks: 'Stapler! I thought I’d lost you! Oh, and thank you.' },
];
const ALARMS = ['Thief! Somebody with cardio, help me!', 'Hey! My whole life is in that bag!', 'Stop! My entire academic career is running away!'];
const TAUNTS = ['Too slow, freshman!', 'I’ve been doing stairs all week!', 'Is this a chase or a campus tour?', 'Catch me if you can! Please don’t!'];
const TRIPS = ['Oof, leg day!', 'Not the cramp again!', 'Who put the ground there?', 'I meant to slow down!'];
const PLEAS = ['I was just borrowing it! Forever!', 'Okay! This was my first day thieving!', 'Fine! It was too heavy anyway.'];
const KAYOS = ['Ugh... five more minutes.', 'I see stars. And a C minus.', 'Tell my professor... I tried.'];
const MEETUPS = ['You legend! On my way!', 'No way! Wait up!', 'Incredible! Meet me halfway!'];
const CLOSE = ['Run like the dining hall’s closing!', 'Go, go, go!', 'You’ve got them! I believe in your calves!'];
const SCATTER = ['Oops. Zipper!', 'Whoa, it’s leaking!', 'That’s... confetti. Ignore it.'];
const SAVED = ['My snacks! You’re an angel!', 'Ooh, you grabbed it!', 'Save everything! Especially the snacks!'];
const ONLOOK = ['Whoa, what’s the rush?', 'Somebody’s late for an exam!', 'Go get ’em!', 'Best thing I’ve seen all week!'];
const FAREWELLS = ['Guess my bag lives a new life now.', 'I should really start buying locks.', 'Well. Back to one pencil.'];

function escape(e: Env, g: RoadGraph, from: XZ, dir: XZ, legs: number, leg: number, least: number): Path | null {
  const turn = kit.yawTo(e.at, from);
  for (const d of [dir, fwd(turn + 1.4), fwd(turn - 1.4)]) {
    const raw = wander(g, from, d, legs, leg, e.rng), p = raw && walkable(e.sites, raw);
    if (p && p.length >= least && dist(p.sample(30).at, e.at) >= 12) return p;
  }
  return null;
}

export const chase: Kind<FootChase> = {
  id: 'chase', kind: 'sprint_chase', name: 'Stop that thief!', description: 'Someone grabbed a student’s bag. Run them down and bring it back.',
  color: '#ff5a4f', icon: 'dash', reward: kit.wage(45, 1.1),
  weight: ({ mode, hour, wet }) => (mode === 'foot' ? (hour > 19 || hour < 3 ? 1.4 : 1) * (wet ? 0.6 : 1) : 0),
  layout(e) {
    const g = e.sites.graph('bike'), owner = startSpot(e, g, 26, 40);
    if (!owner) return null;
    const side = right(e.yaw), d = away(e.at, owner), k = e.rng() < 0.5 ? 1 : -1;
    const raw = escape(e, g, owner, [d[0] + side[0] * k * 0.8, d[1] + side[1] * k * 0.8], 3, e.big ? 120 : 110, e.big ? 110 : 60);
    if (!raw) return null;
    const path = keepOff(e.sites, raw, owner);
    return { owner, path, who: names(e.rng, 1)[0], loot: fresh(LOOT, e.rng) };
  },
  world: { spots: (l) => [l.owner], route: (l) => l.path, walkIn: () => 4.5 },
  draft: (l) => draft(kit.wage(45, 1.1), ['Catch the thief', l.path.points[0].at], [`Return the ${l.loot.thing}`, l.owner]),

  stage(l, st, e) {
    const { who } = l, { thing } = l.loot, rng = e.rng, mouth = new Mouth(st.host, rng, 4);
    const spill = new Spill(st, 4, 2.2, 2.5), glow = flare();
    let flair: Flair | null = null, nextDrop = 3.5, egged = false, clapped = false, cheer = false;
    const owner = st.person(who, l.owner, kit.yawTo(l.owner, e.at), look(rng, 'student', { backpack: false }), 'wave');
    const thief = st.person('Thief', l.owner, kit.yawTo(l.owner, l.path.sample(3).at), look(rng, 'casual', { backpack: true }), 'cower');
    const fights = canBrawl(st.ctx);
    thief.follow(l.path, 5.5, 0, haltAt(e.sites, l.path, 20));
    thief.face = () => st.host.here;
    owner.face = () => thief.pos;
    let caught = false, stumble = 0, nextStumble = between(rng, 7, 10), taunt = 3, extended = 0, lostFor = 0, route = l.path;
    const legs: Legs = { base: 5.6, burst: 6.8, chase: 4.3, lost: 80 };
    const span = 20;

    let behind: Path | null = null;
    const catchUp = () => {
      if (!behind || owner.actor) return;
      const sees = (p: { x: number; y: number; z: number }) => inSight(st.host, p, 300);
      const left = behind.length - 50;
      if (behind.length - owner.s < 70) { behind = null; return; }
      if (sees(owner.position)) return;
      const to = behind.sample(left).at;
      if (e.sites.blocked(to, 0.4) || sees(st.host.ground(to, 0))) return;
      owner.place(to, yawAt(behind, left));
      owner.follow(behind, 4.2, left);
      behind = null;
    };

    const grab = (s: Session, how?: FightEnd, reply?: string) => {
      if (caught || !encounterAllowed('chase')) return;
      caught = true;
      const at = thief.pos.slice() as XZ;
      if (!how && spares('grab')) thief.stop().play('idle').face = () => st.host.here;
      else if (!how) {
        thief.stop().play('hit');
        thief.jolt(s.here);
        st.after(1, () => thief.play('cower'));
        st.sound('impact_soft', at, 0.7);
        s.ctx.services.player.shake(0.15); buzz(s, 0.5, 180);
        s.ctx.services.fx?.burst('dust', st.host.ground(at, 0.2), { count: 10, scale: 0.7 });
        thief.face = () => st.host.here;
      } else {
        s.ctx.services.audio?.setIntensity?.(null);
        s.eco.cue('pickup', 0.7); buzz(s, 0.4, 150);
        if (how !== 'ko') thief.stop().play('cower').face = () => st.host.here;
      }
      perform(s.ctx, 'receive', 0.8, kit.yawTo(s.here, thief.pos));
      thief.ch?.setAppearance({ backpack: false });
      mouth.cut('Thief', reply ?? (how === 'ko' ? KAYOS : PLEAS));
      if (how === 'gave_up') thief.gesture('apologize');
      st.after(how === 'ko' ? 0 : 2.5, () => thief.whenFree(() => {
        if (!st.people.includes(thief)) return;
        const from = thief.pos.slice() as XZ, on = fleeOn(e, from, away(st.host.here, from));
        if (on) thief.follow(keepOff(e.sites, on, from), 4.5); else thief.play('catch_breath');
      }));
      const back = footway(e.sites, footRoute(e.sites, owner.pos, at, e.route && ((a, b) => e.route!(a, b, 'walk'))));
      if (back.length > 70) { owner.follow(back, 4.2, 0, haltAt(e.sites, back, back.length, 0, false)); behind = back; catchUp(); }
      else if (back.length > 15) owner.follow(back, 4.2, 0, haltAt(e.sites, back, back.length * 0.55, 0, false));
      owner.play('idle').face = () => st.host.here;
      if (back.length > 40) s.say(who, fresh(MEETUPS, rng));
    };

    return {
      at: () => owner.pos, label: 'Chase down the thief', radius: 18, notice: 48, life: 22,
      within: () => onFoot(st.host) && (dist(st.host.here, owner.pos) < 18 || dist(st.host.here, thief.pos) < 14),
      call: [who, fresh(ALARMS, rng)],
      tick() { if (dist(st.host.here, owner.pos) < 12) owner.face = () => st.host.here; if (!thief.moving) { thief.play('idle'); if (dist(st.host.here, thief.pos) < 10 && thief.s < 45) thief.follow(l.path, 5, thief.s, haltAt(e.sites, l.path, thief.s + 15, thief.s)); } },
      leave() { thief.follow(l.path, 6, l.path.project(thief.pos).s); owner.play('idle'); return 6; },
      bye: [who, fresh(FAREWELLS, rng)],
      after() { owner.play('cheer_jump'); stroll(st, owner, rng, 4); return 12; },
      plan(): Plan {
        const reward = kit.wage(fights ? 55 : 45, 1.1);
        const run = step('Catch the thief', thief.pos, 3, {
          refill: true, intro: [who, l.loot.plea],
          enter(s) {
            const v0 = thief.speed; thief.follow(route, 6, thief.s); thief.speed = v0;
            tension(s, 0.8, 'chase');
            mouth.hold(l.loot.plea);
            flair = new Flair(s, 8, (f) => mouth.cut(who, WOW[f]));
            s.ctx.services.player.focusCamera?.(() => thief.position, { seconds: 1.5 });
            owner.follow(route, 3.4, 0, haltAt(e.sites, route, 25)).play('idle');
          },
          tick(s, dt) {
            if (caught) return true;
            const t = s.stepTime, gap = dist(s.here, thief.pos), pv = s.ctx.services.player.velocity, mine = Math.hypot(pv.x, pv.z);
            if (!s.indoors && (gap < (s.car ? 4 : fights ? 2.6 : 2) || (gap < 15 && held(thief)))) {
              rate(s, span); spill.clear(); settle(spill, flair);
              if (fights && mayScuffle()) thief.stop(); else grab(s);
              return true;
            }
            stumble -= dt;
            if (t > nextStumble && gap > 5 && may('grab')) {
              stumble = 1.3; nextStumble = t + between(rng, 9, 13);
              thief.gesture('stumble');
              thief.say(fresh(TRIPS, rng), 'annoyed'); spill.drop(route, thief.s, rng);
              s.ctx.services.fx?.burst('dust', st.host.ground(thief.pos, 0.2), { count: 8, scale: 0.6 });
            } else if (t > taunt && gap < 19) { taunt = t + 6; thief.say(fresh(TAUNTS, rng), 'annoyed');
              if (!clapped) clapped = bystander(s.ctx, s.here, ONLOOK, rng);
            }
            thief.cruise = stumble > 0 ? 1.6 : fleePace(legs, gap, t, span, mine);
            if (t > nextDrop && gap > 7 && thief.moving) { nextDrop = t + 4; if (spill.drop(route, thief.s, rng) && spill.dropped === 1) thief.say(fresh(SCATTER, rng)); }
            spill.tick(s, dt, (at) => { glow.fire(at); if (spill.got === 2) cheer = true; });
            if (cheer && mouth.chat(who, SAVED)) cheer = false;
            flair?.tick(dt, route);
            if (!egged && t > 6 && mouth.idle) egged = mouth.chat(who, localLine(e.sites, s.here) ?? CLOSE);
            if ((thief.s > route.length - 15 || !thief.moving) && extended <= 3) {
              const on = extended++ < 3 ? onward(e, route) : null;
              if (on) { const [np, ns] = extend(route, thief.s, on); const v = thief.speed; route = np; thief.follow(route, thief.cruise, ns); thief.speed = v; }
              else { extended = 4; thief.play('catch_breath'); }
            }
            const state = s.ctx.state;
            if (state.stamina < 40) state.stamina = Math.min(100, state.stamina + 6 * dt);
            aim(run, thief.pos);
            if (gap > legs.lost && !lostFor) { s.eco.cue('error', 0.5); buzz(s, 0.35, 180); }
            lostFor = gap > legs.lost ? lostFor + dt : 0;
            run.progress = gap > legs.lost * 0.6 ? 'Losing them!' : spill.shown ? spill.shown : flair?.shown ? flair.shown : t > span + 6 ? 'They’re getting tired' : stumble > 0 ? 'They stumbled!' : '';
            if (lostFor > 4 || t > 100) { s.fail('The thief got away'); return; }
            s.data.route = route;
          },
          draw(s, fx) { glow.draw(s, fx); personCue(() => thief.pos)(s, fx); },
        });
        const give = handoff(`Return the ${thing}`, owner, `Return ${who}’s ${thing}`, {
          enter(s) { s.data.route = undefined; partWith(s.data.offer, who, KEPT, rng); },
          move(s) {
            if (behind) catchUp();
            const gap = dist(s.here, owner.pos);
            if (!owner.moving && gap < 20 && gap > 8 && reachable(e.sites, owner.pos, s.here)) owner.goTo(closeIn(e.sites, owner.pos, s.here, 5, 7.5), 3.6);
            else if (owner.moving && gap < 3) owner.stop();
            if (gap > 220) s.fail(`${who} gave up waiting`);
          },
        });
        return {
          reward, steps: fights && mayScuffle() ? [run, brawl(`Get the ${thing} back`, st, () => thief, rng, mouth, grab), give] : [run, give], script: { police: false, ...thin(st, l.path, 0.7) },
          finale: [who, l.loot.thanks],
        };
      },
    };
  },
};

function rate(s: Session, span: number) {
  grade(s, s.stepTime < span * 1.3 ? 0.9 : s.stepTime < span * 2.5 ? 0.65 : 0.35);
  s.ctx.services.audio?.setIntensity?.(null);
}
function settle(spill: Spill, flair: Flair | null) { const note = spill.got >= 3 ? 'Nothing left behind' : ''; if (flair) { flair.over = true; flair.settle(0, note); } }
function fleeOn(e: Env, from: XZ, dir: XZ) {
  const raw = wander(e.sites.graph('bike'), from, dir, 1, 120, e.rng), p = raw && walkable(e.sites, raw);
  return p && p.length > 30 ? p : null;
}
function onward(e: Env, route: Path) {
  const end = route.sample(route.length).at, p = fleeOn(e, end, endDir(route));
  return p && keepOff(e.sites, p, end);
}
function extend(route: Path, s: number, on: Path): [Path, number] {
  const from = Math.max(0, s - 5), head = kit.trim(route, from, route.length);
  return [new Path([...head.points, ...on.points.slice(1)]), s - from];
}


const BIKE_ALARMS = ['Stop! I just pumped those tires!', 'Hey! That’s my getaway vehicle! Wait, I’m the victim!', 'My bike! We had a name for it and everything!'];
const BIKE_PLEAS = ['That bike’s worth more than my GPA! Go!', 'They rode off with my ride! And my water bottle!', 'Get after them! I named that bike!'];
const RIDER_TAUNTS = ['Born to pedal!', 'Pedal faster, snail!', 'Finders keepers!', 'Enjoy eating my dust!'];
const BIKE_THANKS = ['My bike! Not a scratch. Well, no new ones.', 'Wheels! I missed you! And thanks, stranger.', 'You just saved me a semester of walking. Take this!'];
const BIKE_BYES = ['Guess I’m a pedestrian now.', 'Farewell, sweet two-wheeler.'];

interface BikeChase { owner: XZ; spare: XZ; path: Path; who: string; paint: string; loan: boolean }

export const bike: Kind<BikeChase> = {
  id: 'bike', kind: 'bike_chase', name: 'Stolen wheels', description: 'A thief pedalled off on someone’s bike. Catch them and ride it back.',
  color: '#ff9f1c', icon: 'bike_race', reward: kit.wage(60, 1.1),
  weight: ({ mode, hour, wet }) => (mode === 'car' || wet ? 0 : (hour > 7 && hour < 23 ? 1 : 0.3) * (mode === 'bike' ? 2 : 1)),
  layout(e) {
    const g = e.sites.graph('bike'), owner = e.mode === 'bike' ? startSpot(e, g, 35, 60) : startSpot(e, g, 26, 40);
    if (!owner) return null;
    const raw = escape(e, g, owner, away(e.at, owner), 3, e.big ? 200 : 150, e.big ? 220 : 90);
    if (!raw) return null;
    const path = smooth(raw, 3, 1);
    const spare = beside(e, owner, add(owner, fwd(kit.yawTo(owner, e.at) + 1.2), 3), 1);
    return { owner, spare, path, who: names(e.rng, 1)[0], paint: one(['#e8312f', '#ffcf1f', '#8e44ff', '#19b5fe'], e.rng), loan: e.mode === 'foot' };
  },
  world: { spots: (l) => (l.loan ? [l.owner, l.spare, l.path.sample(2).at] : [l.owner, l.path.sample(2).at]), route: (l) => l.path, walkIn: (e) => (e.mode === 'bike' ? 4.5 : 0) },
  draft: (l) => draft(kit.wage(60, 1.1), ['Catch the bike thief', l.path.points[0].at], [`Bring the bike back to ${l.who}`, l.owner]),

  stage(l, st, e) {
    const yaw = kit.yawTo(l.owner, l.path.sample(3).at), rng = e.rng, who = l.who;
    const ride = st.car('bike', l.path.sample(2).at, yaw, { driver: 'ai', color: l.paint });
    if (!ride) return null;
    let stolen: Vehicle = ride;
    const spare = l.loan ? st.world?.reclaim('bike', l.spare) ?? st.car('bike', l.spare, yaw, { enterable: true, kinematic: false, color: '#3a4150' }) : null;
    st.world?.lend(spare);
    const owner = st.person(who, l.owner, yaw, look(rng, one(['athlete', 'student'] as const, rng), { role: 'owner' }, who), 'wave');
    const rider = st.driver(ride, 'Thief', { outfit: 'student', seed: ride.id * 7919, backpack: true, role: 'thief' });
    const r = st.drive(ride, l.path, 2);
    r.accel = 3.5; r.brake = 7; r.want = 6; r.stopAt = 28;
    owner.face = () => xz(stolen);
    let thief: Person | null = null, caught = false, lostFor = 0, extended = 0, bell = 4, weary = false;
    const trail: XZ[] = [l.owner];
    const legs: Legs = { base: 7.6, burst: 8.6, chase: 6.5, lost: 130 }, span = 20;

    const fights = mayScuffle() && canBrawl(st.ctx);
    let ahead: XZ = [0, 1], flair: Flair | null = null, nextDrop = 4;
    const mouth = new Mouth(st.host, rng, 4), spill = new Spill(st, 4, 3.5, 3), glow = flare();
    const pursuit = new Pursuit();
    const grab = (s: Session, how: Catch = 'throw') => {
      if (caught || !mayCatch() || !encounterAllowed('bike') || !unseatAllowed()) return;
      caught = true;
      const at = xz(stolen), onward = endDir(r.path), speed = r.speed;
      st.rovers = st.rovers.filter((q) => q !== r); r.speed = 0;
      rate(s, span); buzz(s, 0.5, 200); spill.clear(); settle(spill, flair);
      const off = may('unseat') ? unseat(st, stolen, speed, how, s.here, fights ? 'idle' : 'cower') : null;
      thief = off?.thief ?? st.person('Thief', e.sites.open(local(stolen, 1, 0), 4, 0.4), stolen.yaw, rider, fights ? 'idle' : 'cower');
      thief.face = () => st.host.here;
      if (!off && may('unseat')) {
        st.sound('crash_bike', at, 0.7); st.sound('impact_soft', at, 0.6);
        s.ctx.services.fx?.burst('dust', st.host.ground(at, 0.2), { count: 12, scale: 0.8 });
      }
      ahead = onward;
      if (!fights) yieldIt(s);
      const yawNow = stolen.yaw, y = stolen.position.y, modelId = stolen.modelId;
      st.removeCar(stolen);
      stolen = st.car('bike', at, yawNow, { color: l.paint, enterable: true, kinematic: false, y, ...(modelId ? { modelId } : {}) }) ?? stolen;
      off?.leave(stolen);
      if (fights) st.ctx.services.vehicles.setLocked?.(stolen, true, { hidden: true });
      owner.play('idle').face = () => st.host.here;
    };

    const yieldIt = (s: Session, how?: FightEnd, reply?: string) => {
      const t = thief;
      if (!t) return;
      if (how) { s.ctx.services.vehicles.setLocked?.(stolen, false); s.ctx.services.audio?.setIntensity?.(null); s.eco.cue('pickup', 0.6); }
      if (how && how !== 'ko') t.play('cower').face = () => st.host.here;
      mouth.cut('Thief', reply ?? (how === 'ko' ? KAYOS : 'Whoa! The brakes were terrible anyway.'));
      st.after(how === 'ko' ? 0 : 2, () => t.whenFree(() => {
        if (!st.people.includes(t)) return;
        const on = fleeOn(e, t.pos, ahead);
        if (on) t.follow(on, 5); else t.play('catch_breath');
      }));
    };

    return {
      at: () => owner.pos, label: `Get ${who}’s bike back`, radius: e.mode === 'bike' ? 18 : 14, notice: e.mode === 'bike' ? 65 : 48, life: 25,
      call: [who, fresh(BIKE_ALARMS, rng)],
      bye: [who, fresh(BIKE_BYES, rng)],
      tick() { if (dist(st.host.here, owner.pos) < 14) owner.face = () => st.host.here; },
      leave() { r.stopAt = r.path.length; r.want = 7; return 6; },
      after() {
        st.world?.stays.add(owner);
        owner.face = xz(stolen); owner.goTo(local(stolen, 0.8, 0), 2.5, () => { owner.play('cheer'); if (st.world) st.after(5, () => owner.play('hands_on_hips')); });
        return 8;
      },
      plan(): Plan {
        const reward = kit.wage(fights ? 70 : 60, 1.1);
        const chaseStep = step('Catch the bike thief', xz(stolen), 4, {
          hide: () => true,
          enter(s) {
            const riding = s.ctx.services.vehicles.ride;
            if (riding) { const k = riding.kind === 'moped' ? 1.35 : riding.kind === 'kick' ? 0.92 : 1; Object.assign(legs, { base: 9.6 * k, burst: 11.6 * k, chase: 8.5 * k }); }
            r.stopAt = r.path.length; r.want = legs.burst; r.accel = 4.5;
            tension(s, 0.8, 'chase');
            flair = new Flair(s, 10, (f) => mouth.chat(who, WOW[f]));
            s.ctx.services.player.focusCamera?.(() => stolen.position, { seconds: 1.5 });
            s.cleanupStep(s.marker({ id: 'encounters:thief', at: () => xz(stolen), kind: 'thief', icon: 'bike', label: 'Bike thief' }));
          },
          tick(s, dt) {
            if (caught) return true;
            if (!mayCatch()) { s.fail('The chase was called off'); return; }
            if (!st.alive(stolen)) { s.fail('The bike is gone'); return; }
            if (!stolen.kinematic) { grab(s); return true; }
            const here = s.here, at = xz(stolen), gap = dist(here, at), mine = Math.abs(s.car?.speed ?? 0), t = s.stepTime;
            const c = r.path.sample(r.s), ahead = r.path.sample(r.s + 10), bend = 1 - (c.dx * ahead.dx + c.dz * ahead.dz);
            r.want = weary ? 5 : fleePace(legs, gap, t, span, mine) * (1 - Math.min(0.35, bend * 0.6));
            const how = pursuit.check(r, here, s.car, s.car ? 4.2 : 2.6, dt);
            if (how) { grab(s, how); return true; }
            if (t > bell - 2) {
              bell = t + 8; st.sound('bike_bell', at, 1);
              if (gap < 18) shout(s.ctx, stolen, 'Thief', fresh(RIDER_TAUNTS, rng)); else mouth.chat('Thief', RIDER_TAUNTS);
            }
            if (t > nextDrop && gap > 12) { nextDrop = t + 4.5; spill.drop(r.path, r.s, rng); }
            spill.tick(s, dt, (p) => glow.fire(p));
            flair?.tick(dt, r.path);
            if (r.path.length - r.s < 30 && !weary) {
              const on = extended++ < 3 ? fleeOn(e, r.path.sample(r.path.length).at, endDir(r.path)) : null;
              if (on && !doublesBack(r.path, on)) { const [np, ns] = extend(r.path, r.s, smooth(on, 3, 1)); r.path = np; r.s = ns; r.stopAt = np.length; }
              else weary = true;
            }
            if (r.arrived && t > 5) r.want = 0;
            aim(chaseStep, at);
            if (dist(trail[trail.length - 1], at) > 4) trail.push(at);
            if (gap > legs.lost && !lostFor) { s.eco.cue('error', 0.5); buzz(s, 0.35, 180); }
            lostFor = gap > legs.lost ? lostFor + dt : 0;
            chaseStep.progress = !s.car && gap > 8 ? 'Get on a bike' : gap > legs.lost * 0.6 ? 'Losing them!' : spill.shown ? spill.shown : flair?.shown ? flair.shown : t > span + 6 ? 'They’re running out of steam' : '';
            if (lostFor > 4 || t > 120) s.fail('The bike thief got away');
            s.data.route = r.path;
          },
          draw(s, fx) { glow.draw(s, fx); personCue(() => xz(stolen))(s, fx); arrows(s, fx, r.path, r.s); },
        });
        const mount = spare && step('Grab the spare bike', l.spare, 3, {
          intro: [who, 'Take my roommate’s bike! They’re asleep till noon.'],
          enter() { r.stopAt = Math.min(r.path.length, r.s + 25); r.want = 4; },
          tick(s) {
            if (s.car) { hint(s); return true; }
            if (spare) { aim(mount!, xz(spare)); if (!st.alive(spare)) return true; }
            if (s.stepTime > 30) s.fail('The bike thief got away');
          },
          draw: (s, fx) => { const [x, z] = xz(spare); fx.cue(x, z, s.color, 'bike_race'); },
        });
        if (!mount) chaseStep.intro = [who, fresh(BIKE_PLEAS, rng)];
        let home = l.path;
        const left = new Left(90);
        const back = step('Ride the bike back', owner.pos, 5, {
          hide: () => true,
          enter(s) {
            trail.push(xz(stolen));
            home = line([...trail].reverse());
            s.data.route = home;
            s.cleanupStep(s.marker({ id: 'encounters:owner', at: () => back.at, kind: 'owner', icon: 'person', label: who }));
            const out = footway(e.sites, line(trail));
            owner.follow(out, 4.2, 0, haltAt(e.sites, out, Math.min(90, home.length * 0.4), 0, false));
            s.say(who, fresh(MEETUPS, rng));
            partWith(s.data.offer, who, KEPT, rng);
            s.data.swap = 'Ride the recovered bike';
            s.cleanupStep(() => { s.data.swap = undefined; });
            s.cleanupStep(s.prompt({ label: s.data.swap, at: null, enabled: () => s.car !== stolen && st.alive(stolen) && dist(s.here, xz(stolen)) < 6 && Math.abs(s.car?.speed ?? 0) < 6, run: () => {
              const V = s.ctx.services.vehicles;
              if (s.car) V.exit();
              V.enter(stolen);
              st.sound('bike_bell', xz(stolen), 0.6); buzz(s, 0.3);
            } }));
          },
          tick(s, dt) {
            if (!st.alive(stolen)) { s.fail('The bike was lost'); return; }
            const at = xz(stolen), d = dist(at, owner.pos);
            if (d < 10 && Math.abs(stolen.speed) < 7) { owner.stop(); return true; }
            const riding = s.car === stolen;
            aim(back, riding ? owner.pos : at);
            back.progress = riding ? '' : 'Get on the recovered bike';
            s.data.route = riding ? home : undefined;
            if (dist(s.here, at) > 150 || left.over(riding, dt)) s.fail('You left the bike behind');
          },
          draw(s, fx) {
            if (s.car === stolen) { personCue(() => owner.pos)(s, fx); arrows(s, fx, home, home.project(owner.pos).s); }
            else personCue(() => xz(stolen))(s, fx);
          },
        });
        const steps = [...(mount ? [mount] : []), chaseStep, ...(fights ? [brawl('Get the bike back', st, () => thief, rng, mouth, yieldIt)] : []), back];
        return {
          reward, steps, finale: [who, fresh(BIKE_THANKS, rng)],
          script: {
            police: false, ...thin(st, l.path, 0.6),
            end(s, ok) {
              const S = s.ctx.services, mine = S.player.vehicle;
              if (ok && mine && st.cars.includes(mine)) S.vehicles.exit();
              owner.stop();
            },
          },
        };
      },
    };
  },
};

const hint = (s: Session) => { if (s.car && isBike(s.car.kind) && !s.ctx.services.vehicles.ride && !s.completions(s.activity.id)) s.hud.toast(`Hold ${named(s.ctx.input, 'sprint', 'Shift', 'drive')} to pedal harder`, 3); };
function doublesBack(a: Path, b: Path) { return a.project(b.sample(Math.min(30, b.length)).at, 0, Math.max(0, a.length - 15)).d < 8; }

guardKind(chase);
guardKind(bike);
