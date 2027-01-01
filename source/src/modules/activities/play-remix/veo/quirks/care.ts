import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import { bump } from './gear.ts';
import { spilled } from '../../../packs/encounters/props.ts';
import type { Person } from '../../../packs/encounters/stage.ts';
import { Patience, ramp, Voice, type Mood } from '../../../play-patience/patience.ts';
import { AMBER, VIOLET, type BikeCtx, type BikeKind, type Setting } from '../api.ts';
import { riderNamer } from '../board.ts';
import { arriving, arrows, braking, buzz, chatter, glow, grade, GREEN, kick, laneAt, line, live, mph, pick, puff, RED, scenery, side, speed, standingNear, swing, Trail, up, verge, yawOf, type Laid } from './kit.ts';
import { drawNamed, nthNamed } from '../../persona.ts';

interface Quiet { what: string; pose: Anim; cross: string[]; thanks: string }
const QUIET: Record<Setting, Quiet> = {
  library: { what: 'study group', pose: 'phone', cross: ['Some of us have finals!', 'I just lost my page!'], thanks: 'Thanks for keeping it down.' },
  class: { what: 'exam review', pose: 'talk', cross: ['I was mid-equation!', 'That was on the exam!'], thanks: 'Very considerate.' },
  dorm: { what: 'nap spot', pose: 'stretch', cross: ['I was napping!', 'It’s way too early!'], thanks: 'Mm. Thank you.' },
  sport: { what: 'yoga class', pose: 'stretch', cross: ['My inner peace!', 'You rang through my zen!'], thanks: 'Namaste.' },
  arts: { what: 'rehearsal', pose: 'talk', cross: ['I lost my line!', 'We’re rehearsing here!'], thanks: 'Lovely entrance.' },
  other: { what: 'phone interview', pose: 'phone_call', cross: ['I’m in an interview!', 'Sorry, that was a bike!'], thanks: 'Nailed it. Thanks!' },
};
const KINDS = Object.keys(QUIET) as Setting[];

function crowd(b: BikeCtx) {
  const n = Math.floor(b.rng() * 1000);
  let k = 0;
  return {
    stand(at: XZ, pose: Anim): Person { const q = nthNamed(riderNamer, k++, n, { role: 'bystander' }); return b.person(q.name, at, { role: 'extra', pose, look: { gender: q.gender, role: q.role } }); },
    free(l: Person[]) { for (const p of l) b.dismiss(p); },
  };
}

interface Fan extends Laid { folk: Person[]; strip: XZ[]; told: boolean }
const CHEERS = ['Ding ding!', 'That’s the shot!', 'Go go go!', 'Nailed it!'];
const MISSED = ['Where was the bell?', 'Hello? Ring ring?', 'We practised that wave!'];

export const promo: BikeKind = {
  id: 'promo', group: 'quirk', title: 'Promo bike', blurb: 'Ring the bell as you pass each film crew', icon: 'photo', pay: 15, extra: 0,
  weight: (a) => (a.setting === 'arts' || a.setting === 'sport' ? 1.6 : 1),
  start(b) {
    const BEFORE = 16, AFTER = 8;
    let good = 0, bad = 0, burst = 0, early = -9;
    const talk = chatter(b, 10), cast = crowd(b);
    const trail = new Trail<Fan>(b, [80, 3, 6, 45], (k) => ({ k, at: b.route.sample(k).at, done: false, folk: [], strip: [], told: false }), (f) => {
      for (let d = -BEFORE; d <= AFTER; d += 6) f.strip.push(arrows(b, f.k + d));
      const s = b.rng() < 0.5 ? 1 : -1;
      for (let i = 0; i < 2; i++) {
        const at = verge(b, f.k + i * 2.5, s);
        if (at && !f.folk.some((p) => dist(p.pos, at) < 1.2)) f.folk.push(cast.stand(at, i ? 'wave' : 'film'));
      }
    }, (f) => cast.free(f.folk), true);
    const inside = (f: Fan) => !!f.set && f.k - b.along <= BEFORE && b.along - f.k <= AFTER;
    const end = (f: Fan, ok: boolean) => {
      f.done = true;
      const free = f.folk.filter((p) => !b.busy(p));
      for (const p of free) p.play(ok ? 'cheer' : 'idle');
      if (!ok) free[0]?.gesture('shrug');
      free[0]?.say(pick(ok ? CHEERS : MISSED, b.rng), ok ? 'greet' : 'annoyed');
      cast.free(f.folk);
      if (ok) { good++; burst = 1.8; b.flash('Got the shot!'); b.sound('camera', 0.7); b.sound('cheer', 0.3); puff(b, 'confetti', 20, 0.8, free[0]?.pos ?? b.at, 2); buzz(b, 0.25); }
      else { bad++; b.flash('Missed the shot'); b.sound('error', 0.4); talk(bad > 1 ? 'The director wants a word. And a bell.' : `Ring with ${b.key('bell')} when you pass the crew!`); }
    };
    b.on('vehicle:horn', (e) => {
      const f = trail.next;
      if (e.vehicle !== b.bike || !live(b) || !f?.set) return;
      if (inside(f)) end(f, true);
      else if (trail.gap < 45 && b.t - early > 3) { early = b.t; b.flash('Too soon! Wait for the crew'); }
    });
    return {
      get brief() { return `We’re filming a promo! Ring the bell (${b.key('bell')}) past each crew.`; },
      ready: () => trail.lay(),
      mount: () => { if (!trail.laid) trail.lay(); b.flash(`Ring (${b.key('bell')}) past each crew`); },
      reroute: () => trail.lay(),
      tick(dt) {
        if (b.phase !== 'ride') return;
        trail.tick(AFTER, (f) => { if (f.set && dist(b.at, f.at) < 30) end(f, false); else cast.free(f.folk); });
        if (!live(b)) return;
        if ((burst -= dt) > 0) kick(b, dt, 3.5);
        const f = trail.next;
        if (f?.set && !f.told && inside(f)) { f.told = true; b.flash(`Ring now! (${b.key('bell')})`); b.sound('timer_tick', 0.7, 1.2); buzz(b, 0.2, 80); }
      },
      draw(fx) {
        const f = trail.next;
        if (b.phase !== 'ride' || !f?.set) return;
        fx.trail(f.strip, inside(f) ? GREEN : AMBER, 2.4, 0, 0.7);
        for (const p of f.folk) fx.cue(p.pos[0], p.pos[1], AMBER, 'photo');
        if (!f.folk.length) fx.cue(f.strip[2][0], f.strip[2][1], AMBER, 'photo');
      },
      meter() {
        const f = trail.next;
        return {
          name: 'Footage', value: 1 - bad / Math.max(1, trail.items.length), aside: `${good}/${trail.items.length} shots`,
          line: !f ? 'That’s a wrap. Bring it in' : inside(f) ? `Ring the bell now! (${b.key('bell')})` : `Get ready to ring (${b.key('bell')}) at the next crew`,
        };
      },
      score: () => (good + bad ? grade(good / (good + bad), 0.85, 0.1, 0.3) : 1),
      finish: (k) => (k > 0.9 ? 'That’s going on the club page. You’re a natural.' : 'We got lovely footage of a silent bike.'),
      pilot() { const f = trail.next; return f && inside(f) && f.k - b.along < BEFORE - 3 ? { bell: true } : null; },
    };
  },
};

const GRIPES: Record<Mood, string[]> = {
  easy: ['That bell’s got lungs on it.', 'Somebody’s going to mention that bell.'],
  sore: ['My inbox is all bells now.', 'People are starting to recognise that bike.'],
  cross: ['The whole block knows that bell by heart.', 'I’m hiding from the complaints desk.'],
  done: ['I’m hiding from the complaints desk.'],
};
const MOODS: Record<Mood, string> = { easy: 'Mostly calm', sore: 'Grumbling', cross: 'Fed up', done: 'Fed up' };

interface Zone extends Laid { q: Quiet; folk: Person[]; loud: number; noise: number; inside: boolean; told: boolean; strip: XZ[]; yaw: number; end: XZ }

export const stuckbell: BikeKind = {
  id: 'stuckbell', group: 'quirk', title: 'Stuck bell', blurb: 'Rings when fast. Glide quietly past people', icon: 'music', pay: 15, extra: 8,
  weight: (a) => (a.setting === 'library' || a.setting === 'dorm' || a.setting === 'arts' ? 1.8 : 1),
  start(b) {
    const HUSH = 7, HALF = 12;
    let good = 0, bad = 0, ring = 1, burst = 0;
    const talk = chatter(b, 10), cast = crowd(b), temper = new Patience({ settle: 10, recover: 0.8 }), voice = new Voice(b.rng);
    const first = Math.floor(b.rng() * KINDS.length);
    const trail = new Trail<Zone>(b, [110, 2, 4, 70], (k, i) => {
      const kind = i === 0 && b.goal.setting !== 'other' ? b.goal.setting : KINDS[(first + i * 5) % KINDS.length];
      return { k, at: b.route.sample(k).at, done: false, q: QUIET[kind], folk: [], loud: 0, noise: 0, inside: false, told: false, strip: [], yaw: 0, end: [0, 0], lead: HALF };
    }, (z) => {
      const q = line(b, z.k);
      z.at = arrows(b, z.k - HALF); z.end = arrows(b, z.k + HALF); z.yaw = yawOf(q.dx, q.dz);
      for (let d = -HALF; d <= HALF; d += 6) z.strip.push(arrows(b, z.k + d));
      for (let i = 0; i < 2; i++) {
        const at = verge(b, z.k + i * 3 - 1.5, (z.k | 0) % 2 ? 1 : -1);
        if (!at || z.folk.some((f) => dist(f.pos, at) < 1.2)) continue;
        z.folk.push(cast.stand(at, z.q.pose));
      }
    }, (z) => { cast.free(z.folk); }, true);
    const react = (z: Zone, ok: boolean) => {
      z.done = true;
      const f = z.folk.find((p) => !b.busy(p));
      for (const p of z.folk) if (!b.busy(p)) p.play('idle').gesture(ok ? 'wave' : 'startle');
      f?.say(ok ? z.q.thanks : pick(z.q.cross, b.rng), ok ? 'greet' : 'annoyed');
      cast.free(z.folk);
      if (ok) { good++; burst = 2; temper.soothe(10, b.t); b.flash('Nicely hushed'); b.sound('checkpoint', 0.6, 1.1); glow(b, 'pulse', GREEN); buzz(b, 0.2, 80); }
      else {
        const k = ramp(z.noise / Math.max(0.1, z.loud), 0.5, 5, 0.6, 1.15);
        bad += k;
        const felt = temper.note(45 * k, b.t, 1, 90);
        b.flash(k < 0.85 ? 'A few glares' : 'Properly rattled'); b.sound('error', 0.3 + 0.2 * k); buzz(b, 0.4, 200);
        talk(felt.before < 10 ? `You rattled the ${z.q.what}. Ease off near people!` : voice.say(GRIPES[felt.mood]));
      }
    };
    return {
      brief: 'The bell’s stuck and rings when you’re fast. Glide past people!',
      ready: () => trail.lay(),
      mount: () => { if (!trail.laid) trail.lay(); b.flash('Slow down near people'); },
      reroute: () => trail.lay(),
      tick(dt) {
        if (b.phase !== 'ride') return;
        trail.tick(HALF + 15);
        if (!live(b)) return;
        const sp = speed(b), z = trail.next, loud = sp > HUSH;
        if ((burst -= dt) > 0 && trail.gap > 50) kick(b, dt, 3.5);
        if (loud && (ring -= dt) <= 0) {
          const near = trail.gap < 60;
          ring = near ? 0.45 : 3.5 + b.rng() * 3;
          b.sound('bike_bell', near ? 0.7 : 0.3, 0.95 + b.rng() * 0.15);
        }
        if (!z?.set) return;
        const d = z.k - b.along;
        if (!z.told && d < 55) { z.told = true; b.flash(`Quiet zone: ${z.q.what}`); ring = 0; }
        if (Math.abs(d) <= HALF && dist(b.at, b.route.sample(z.k).at) < 22) {
          z.inside = true;
          if (loud) { z.loud += dt; z.noise += (sp - HUSH) * dt; }
          if (z.loud > 0.6) react(z, false);
        } else if (d < -HALF && z.inside) react(z, true);
      },
      draw(fx) {
        const z = trail.next;
        if (b.phase !== 'ride' || !z?.set) return;
        const col = speed(b) > HUSH ? RED : GREEN;
        if (!z.inside) fx.gate(z.at[0], z.at[1], z.yaw, 6, VIOLET, 'after', 0);
        fx.trail(z.strip, col, 2.4, 0, 0.7);
        for (const f of z.folk) fx.cue(f.pos[0], f.pos[1], VIOLET, 'music');
      },
      meter() {
        const z = trail.next, n = good + bad, near = !!z?.set && trail.gap < 60;
        return {
          name: 'Goodwill', value: n ? 1 - bad / Math.max(n, trail.items.length) : 1,
          aside: near ? (speed(b) > HUSH ? `Too loud · under ${mph(HUSH)}` : 'Quiet') : bad ? MOODS[temper.mood(b.t)] : 'All calm',
          line: near ? `Slow under ${mph(HUSH)} past the ${z!.q.what}` : z ? 'Ride on. Slow down for the next quiet zone' : 'All quiet from here',
        };
      },
      score: () => (good + bad ? grade(good / (good + bad), 1, 0.1, 0.3) : 1),
      finish: (k) => (k > 0.9 ? 'Not one complaint. I’ll fix that bell with tape.' : 'Three emails about a bell. One was in all caps.'),
      pilot() {
        const d = trail.gap;
        if (d > 50) return null;
        return { top: Math.max(HUSH - 1.2, HUSH - 1.2 + (d - HALF - 4) * 0.3), boost: false };
      },
    };
  },
};

interface Bump extends Laid { by: XZ | null; yaw: number; dx: number; dz: number; flip: number; wide?: boolean; o?: THREE.Object3D }
interface Spill { o: THREE.Object3D; from: XZ; to: XZ; t: number }

const GOODS = ['an orange', 'the milk', 'a bagel', 'the eggs', 'a very sad lettuce', 'the oat milk'];

export const basket: BikeKind = {
  id: 'groceries', group: 'quirk', title: 'Loose groceries', blurb: 'Dodge bumps and brake softly. Eggs aboard', icon: 'bag', pay: 20, extra: 6,
  weight: (a) => (a.setting === 'dorm' ? 1.8 : 1),
  start(b) {
    const GENTLE = 6.5, W = 3, R = 1.7;
    let lost = 0, all = 4, hard = 0, cool = 0, braked = 0;
    const owner = drawNamed(riderNamer, b.rng(), { role: 'rider' }).name;
    const talk = chatter(b, 10), spills: Spill[] = [];
    const drop = (m: Bump) => { if (m.o) b.scenery.leave(m.o); m.o = undefined; };
    const trail = new Trail<Bump>(b, [65, 3, 6, 50], (k, i) => ({ k, at: b.route.sample(k).at, done: false, by: null, yaw: 0, dx: 0, dz: -1, flip: i % 2 ? -1 : 1 }), (m) => {
      const had = standingNear(b, 'bump', m) ?? standingNear(b, 'widebump', m);
      const q = line(b, m.k), lane = laneAt(b, q);
      m.dx = q.dx; m.dz = q.dz; m.yaw = yawOf(q.dx, q.dz);
      m.at = side(q.at, q.dx, q.dz, lane);
      m.wide = lane > 0;
      if (!lane) for (const f of [m.flip, -m.flip]) {
        const by = side(q.at, q.dx, q.dz, -2.8 * f);
        if (swing(b, m.k, by)) { m.at = side(q.at, q.dx, q.dz, 0.6 * f); m.by = by; break; }
      }
      if (m.wide) m.at = q.at;
      if (had && dist(had, m.at) < 3) { if (m.by) m.by = [m.by[0] + had[0] - m.at[0], m.by[1] + had[1] - m.at[1]]; m.at = had; }
      m.o = scenery(b, m.wide ? 'widebump' : 'bump', m.at, () => { const o = bump(m.wide ? 10 : W); o.scale.y = 1.8; return o; }, m.yaw);
    }, drop, true);
    const lay = () => { trail.lay(); all = Math.max(3, trail.items.length); };
    const spill = (why: string) => {
      lost++;
      const item = GOODS[(lost - 1) % GOODS.length];
      b.flash(`${why}! Lost ${item}`); b.sound('drop', 0.7); b.sound('impact_soft', 0.6); puff(b, 'dust', 8, 0.5); buzz(b, 0.5, 200);
      const yaw = b.bike.yaw, s = lost % 2 ? 1.3 : -1.3;
      const to = side(b.at, -Math.sin(yaw), -Math.cos(yaw), s);
      const o = scenery(b, `spill${lost}`, b.at, () => { const g = spilled(lost % 2 ? 'snack' : 'bottle'); g.name = 'veo.spill'; return g; }, yaw), g = up(b, b.at, 1);
      o.position.set(g.x, g.y, g.z);
      spills.push({ o, from: b.at, to, t: 0 });
      talk(lost > 1 ? `${owner} says the receipt is getting shorter.` : `Careful! ${owner} left their shopping in that basket.`);
    };
    return {
      brief: `${owner}’s groceries are in the basket. Dodge bumps, brake softly!`,
      ready: lay,
      mount: () => { if (!trail.laid) lay(); b.flash('Dodge the bumps!'); }, reroute: lay,
      end: () => { for (const s of spills) if (s.t < 1) { const p = up(b, s.to, 0.3); s.o.position.set(p.x, p.y, p.z); } },
      tick(dt) {
        if (b.phase !== 'ride') return;
        for (const s of spills) {
          if (s.t >= 1) continue;
          s.t = Math.min(1, s.t + dt * 1.8);
          const p = up(b, [s.from[0] + (s.to[0] - s.from[0]) * s.t, s.from[1] + (s.to[1] - s.from[1]) * s.t], 0.3 + (1 - s.t) * 0.8 + Math.sin(s.t * Math.PI) * 0.8);
          s.o.position.set(p.x, p.y, p.z); s.o.rotation.x += dt * 9;
          if (s.t >= 1) b.scenery.leave(s.o);
        }
        if (!live(b)) return;
        const sp = speed(b);
        for (const m of trail.items) if (m.set && !m.done && (m.wide ? b.along >= m.k - 0.5 && dist(b.at, m.at) < 8 : b.passed(m.at, R))) {
          m.done = true; drop(m);
          if (sp > GENTLE && !b.ride?.hopping) { b.sound('bump_bike', 0.8); spill('Bump'); }
          else { b.sound('checkpoint', 0.4, 1.2); b.flash('Gently does it'); }
        }
        trail.tick(0.3, (m) => {
          drop(m);
          if (live(b) && dist(b.at, m.at) < 12) { b.sound('checkpoint', 0.4, 1.2); b.flash('Smooth!'); }
        });
        cool -= dt;
        hard = braking(b) && sp > 8 ? hard + dt : Math.max(0, hard - dt * 2);
        if (hard > 0.45 && cool <= 0 && braked < 2 && !arriving(b, 45)) { hard = 0; cool = 6; braked++; spill('Hard stop'); }
      },
      draw(fx) {
        if (b.phase !== 'ride') return;
        const n = trail.next;
        if (n?.set) fx.beacon(n.at[0], n.at[1], R, speed(b) > GENTLE ? RED : GREEN, 'food', false);
        if (n?.set && n.by && trail.gap < 60) { const at = (d: number): XZ => [n.by![0] + n.dx * d, n.by![1] + n.dz * d]; fx.trail([at(-10), at(-5), at(0), at(5), at(10)], GREEN, 1.6, 0, 0.9); }
      },
      meter() {
        const n = trail.next, near = !!n?.set && trail.gap < 45;
        return {
          name: 'Groceries', value: 1 - lost / all, aside: lost ? `${lost} spilled` : 'All aboard',
          line: near ? (n!.by ? `Swerve round, or roll over under ${mph(GENTLE)}` : `Roll over the bump under ${mph(GENTLE)}`) : 'Brake early and softly. Eggs aboard',
        };
      },
      score: () => grade(1 - lost / all, 1, 0.3, 0.25),
      finish: (k) => (k > 0.9 ? `${owner} counted the eggs twice. All there!` : `${owner} is having whatever survived for dinner.`),
      pilot() {
        const n = trail.next;
        if (!n?.set || trail.gap > 35) return { boost: false };
        return n.by ? { to: n.by, boost: false } : { top: GENTLE - 1.2, boost: false };
      },
    };
  },
};
