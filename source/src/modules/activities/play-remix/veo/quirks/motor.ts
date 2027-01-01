import type * as THREE from 'three/webgpu';
import type { FxEmitter } from '../../../../fx/api.ts';
import { coin, sprinkler } from './gear.ts';
import type { BikeKind } from '../api.ts';
import { arriving, aside, boosting, buzz, chatter, clamp, gas, glow, grade, ICE, GREEN, kick, left, live, mph, pick, Props, puff, RED, scenery, slow, speed, standingNear, Trail, up, type Laid } from './kit.ts';

interface Spray extends Laid { off: number; wet?: THREE.Object3D; jets?: THREE.Object3D; mist?: FxEmitter }

export const hotmotor: BikeKind = {
  id: 'hotmotor', group: 'quirk', title: 'Toasty motor', blurb: 'Runs hot. Ease off or hit a sprinkler', icon: 'flame', pay: 15, extra: 6,
  weight: (a) => (a.setting === 'sport' ? 1.6 : 1),
  start(b) {
    const WET = 2.6, GENTLE = 8;
    let heat = 0.45, blown = 0, blows = 0, steam = 0, warned = false, resting = false, lift = 0, ridden = 0, budget = 2;
    const talk = chatter(b);
    const stop = (m: Spray) => { m.mist?.stop(); m.mist = undefined; if (m.wet) b.scenery.leave(m.wet); m.wet = m.jets = undefined; };
    const trail = new Trail<Spray>(b, [120, 1, 4, 75], (k, i) => ({ k, at: b.route.sample(k).at, done: false, off: i % 2 ? -3.5 : 3.5 }), (m) => {
      const had = standingNear(b, 'spray', m);
      if (had) m.at = had; else aside(b, m, m.off);
      m.wet = scenery(b, 'spray', m.at, () => sprinkler(WET), 0, 2.5); m.jets = m.wet.children[1];
    }, stop, true);
    b.own(() => { for (const m of trail.items) m.mist?.stop(); });
    return {
      brief: 'That motor runs hot at speed. Ease off or hit a sprinkler!',
      ready: () => trail.lay(),
      mount: () => { if (!trail.laid) trail.lay(); b.flash('Hot motor! Ease off often'); budget = clamp(b.route.length / 140, 2, 3); },
      reroute: () => trail.lay(),
      tick(dt) {
        if (b.phase !== 'ride') return;
        trail.tick(12, stop);
        for (const m of trail.items) {
          if (!m.jets) continue;
          m.jets.rotation.y += dt * 2.5;
          if (!m.mist && m.k - b.along < 100) m.mist = b.s.ctx.services.fx?.emit('splash', up(b, m.at, 0.3), { rate: 30, scale: 1.5, radius: 1.2, dir: { x: 0, y: 1, z: 0 } });
        }
        const sp = speed(b);
        if (live(b) && sp > 2) ridden += dt;
        lift = gas(b) ? 0 : lift + dt;
        if (blown > 0) {
          blown -= dt; heat = Math.max(0.35, heat - dt * 0.2);
          slow(b, 6, dt);
          if (blown <= 0) { warned = false; b.flash('Cooled off'); b.sound('scooter_on', 0.5); }
        } else if (boosting(b) && sp > 3) { heat += dt * 0.24; kick(b, dt, 5); }
        else if (sp > GENTLE) heat += dt * (lift > 0.5 ? -0.06 : 0.13);
        else heat -= dt * 0.2;
        heat = clamp(heat);
        if (live(b)) for (const m of trail.items) if (m.set && !m.done && b.passed(m.at, WET)) {
          m.done = true; stop(m); heat = Math.max(0, heat - 0.5); warned = false;
          if (blown > 0) blown = 0.01;
          b.flash('Ssss! Motor cooled'); b.sound('splash', 0.6); b.sound('bus_brake', 0.3, 1.4); puff(b, 'splash', 24, 1.6, b.at, 0.3); puff(b, 'steam', 10, 0.6); buzz(b, 0.2);
        }
        if (heat > 0.75 && !warned && blown <= 0) { warned = true; b.flash('Motor’s hot! Ease off'); b.sound('timer_tick', 0.8, 0.8); buzz(b); }
        if (heat < 0.6) warned = false;
        if (heat >= 1 && blown <= 0) {
          blown = 3; blows++;
          b.flash('Overheated!'); b.sound('bus_brake', 0.5, 1.3); puff(b, 'steam', 18, 0.8); buzz(b, 0.5, 250);
          talk(blows > 1 ? 'Again? I can smell warm bicycle from here.' : 'It’s venting. Let it breathe between bursts.');
        }
        if ((heat > 0.75 || blown > 0) && (steam -= dt) <= 0) { steam = blown > 0 ? 0.3 : 0.7; puff(b, 'steam', 4, 0.35); }
      },
      draw(fx) {
        if (b.phase !== 'ride') return;
        const n = trail.next;
        if (n?.set) fx.beacon(n.at[0], n.at[1], WET, ICE, 'flame', false);
      },
      meter: () => ({
        name: 'Motor cool', value: 1 - heat, aside: blows ? `Overheated ${blows}×` : `${Math.round(heat * 100)}% hot`,
        line: blown > 0 ? 'Overheated. Limping while it cools' : heat > 0.7 ? `Too hot! Drop under ${mph(GENTLE)} or hit a sprinkler` : `Short bursts of ${b.key('boost')}. Ease off or splash to cool`,
      }),
      score: () => (ridden < 3 ? 1 : grade(1 - blows / budget, 1, 0, 0.3)),
      finish: (k) => (k > 0.9 ? 'Barely warm. You’ve got a gentle touch.' : 'I’ll let that one cool down till Thursday.'),
      pilot() {
        if (heat > 0.7) resting = true; else if (heat < 0.4) resting = false;
        const n = trail.next, to = n?.set && trail.gap < 35 ? n.at : undefined;
        if (blown > 0) return { to, boost: false };
        if (resting && (trail.gap > 20 || heat > 0.8)) return { to, top: GENTLE - 1.2, boost: false };
        return { to, boost: heat < 0.45 };
      },
    };
  },
};

interface Cell extends Laid { off: number; age: number; o?: THREE.Object3D; y: number }

export const battery: BikeKind = {
  id: 'battery', group: 'quirk', title: 'Leaky battery', blurb: 'Weave through charge tokens to fill it up', icon: 'bolt', pay: 15, extra: 4,
  weight: (a) => (a.setting === 'class' ? 1.5 : 1),
  start(b) {
    let charge = 0.4, drain = 0, gain = 0, burst = 0, got = 0, flat = false, laid = false;
    const talk = chatter(b), props = new Props(b);
    const drop = (m: Cell) => { if (m.o) props.drop(m.o); m.o = undefined; };
    const trail = new Trail<Cell>(b, [50, 4, 10, 40], (k, i) => ({ k, at: b.route.sample(k).at, done: false, age: -1, y: 0, off: i % 2 ? -4 : 4 }), (m) => {
      aside(b, m, m.off);
      m.o = props.put(coin(), m.at, 0, 1.3); m.y = m.o.position.y;
    }, drop);
    const lay = () => {
      trail.lay();
      const n = trail.items.filter((m) => !m.done).length;
      if (!n) { drain = 0; if (!laid) charge = 0.8; laid = true; return; }
      laid = true;
      const used = Math.max(0.3, charge - 0.1);
      drain = used / Math.max(60, left(b) - 10);
      gain = Math.min(0.6, (used + Math.max(0.1, 0.95 - charge)) / (n * 0.75));
    };
    return {
      brief: 'Leaky battery. Weave through the charge tokens!',
      mount: () => { lay(); b.flash('Grab the charge tokens'); }, reroute: lay,
      tick(dt) {
        if (b.phase !== 'ride') return;
        for (const m of trail.items) {
          if (m.age >= 0) m.age += dt;
          if (!m.o) continue;
          const k = m.age >= 0 ? 1 - m.age / 0.3 : 1;
          if (k <= 0.05) { drop(m); continue; }
          m.o.scale.setScalar(k); m.o.rotation.y = b.t * 3 + m.k; m.o.position.y = m.y + Math.sin(b.t * 3 + m.k) * 0.12 + (1 - k);
        }
        trail.tick(10, drop);
        if (!live(b)) return;
        charge = clamp(charge - drain * speed(b) * dt);
        for (const m of trail.items) if (m.set && !m.done && b.passed(m.at, 2.1)) {
          m.done = true; m.age = 0; got++; burst = 1.5; flat = false;
          charge = clamp(charge + gain);
          b.sound('collect', 0.55, 0.9 + Math.min(got, 8) * 0.06); puff(b, 'sparks', 8, 0.5, m.at, 1); glow(b, 'pulse', GREEN); buzz(b, 0.2, 80);
          b.flash(`Charged · ${Math.round(charge * 100)}%`);
        }
        if ((burst -= dt) > 0) kick(b, dt, 3.5);
        if (charge < 0.15 && !arriving(b, 30)) {
          slow(b, 8, dt, 7);
          if (!flat) { flat = true; b.flash('Battery low'); b.sound('error', 0.4); talk('It’s running on fumes. Swing out for a token!'); }
        }
      },
      draw(fx) {
        if (b.phase !== 'ride') return;
        const n = trail.next;
        for (const m of trail.items) {
          if (m.set && !m.done) { if (m === n) fx.beacon(m.at[0], m.at[1], 1.8, GREEN, 'bolt', false); }
          else if (m.age >= 0 && m.age < 0.3) fx.token(m.at[0], m.at[1], GREEN, 0, m.age, 95);
        }
      },
      meter: () => ({ name: 'Battery', value: charge, aside: `${Math.round(charge * 100)}% charged`, line: !trail.next ? 'Bring it in' : flat ? 'Low power. Grab the next charge token' : 'Ride through the tokens to charge' }),
      score: () => grade(charge, 0.8, 0.1, 0.25),
      finish: (k) => (k > 0.9 ? 'Full bars! Somebody’s going to have a great morning.' : 'One blinking bar. Very atmospheric.'),
      pilot() { const n = trail.next; return n?.set && trail.gap < 40 ? { to: n.at } : null; },
    };
  },
};

const LURCH = ['Whoa, easy tiger!', 'It does that. Steady it when it beeps.', 'That throttle has opinions.'];

export const surge: BikeKind = {
  id: 'twitchy', group: 'quirk', title: 'Twitchy throttle', blurb: 'When it beeps, steady it for a clean burst', icon: 'wrench', pay: 15, extra: 2,
  start(b) {
    const WINDOW = 1.8;
    let wait = 2, warn = 0, burst = 0, lurch = 0, good = 0, bad = 0, beep = 0;
    const talk = chatter(b, 10);
    const next = () => { wait = 3 + b.rng() * 2; };
    const steady = () => {
      if (warn <= 0) return;
      warn = 0; good++; burst = 1.6; next();
      b.flash('Clean burst!'); b.sound('boost_surge', 0.45, 1.2); b.sound('collect', 0.4, 1.2); glow(b, 'pulse', GREEN); buzz(b, 0.25);
    };
    b.prompt('Steady the throttle', () => warn > 0 && live(b), steady);
    return {
      get brief() { return `Twitchy throttle. When it beeps, press ${b.key('use')} to steady it.`; },
      mount: () => b.flash(`On a beep, press ${b.key('use')}`),
      tick(dt) {
        if (b.phase !== 'ride') return;
        if (!live(b)) { if (warn > 0) { warn = 0; next(); } return; }
        if ((burst -= dt) > 0) kick(b, dt, 4.5);
        if ((lurch -= dt) > 0) slow(b, 6.5, dt, 10);
        if (warn > 0) {
          warn -= dt;
          if ((beep -= dt) <= 0) { beep = 0.4; b.sound('fare_beep', 0.6, 1 + (1 - warn / WINDOW) * 0.5); }
          if (warn <= 0) {
            bad++; lurch = 1.6; next();
            b.flash('Lurch! Motor hiccuped'); b.sound('engine_misfire', 0.6); puff(b, 'sparks', 10, 0.5); buzz(b, 0.6, 250);
            talk(LURCH[Math.min(bad - 1, 2)]);
          }
          return;
        }
        if (speed(b) > 4 && !arriving(b, 40) && (wait -= dt) <= 0) {
          warn = WINDOW; beep = 0;
          b.flash(`Surge! Press ${b.key('use')}`); glow(b, 'pulse', RED); buzz(b, 0.35, 150);
        }
      },
      draw(fx) {
        if (warn > 0) { const p = b.bike.position; fx.frame(p.x, p.y + 1.2, p.z, 0.8 + warn * 0.6, RED, false); }
      },
      meter: () => ({
        name: warn > 0 ? 'Surge!' : 'Throttle', value: warn > 0 ? warn / WINDOW : good + bad ? good / (good + bad) : 1,
        aside: good + bad ? `${good}/${good + bad} steadied` : 'Listen for beeps',
        line: warn > 0 ? `Press ${b.key('use')} to steady it!` : lurch > 0 ? 'Hiccup. It’ll pick up again' : burst > 0 ? 'Clean burst!' : 'Watch for the surge warning',
      }),
      score: () => (good + bad ? grade(good / (good + bad), 0.85, 0.1, 0.3) : 1),
      finish: (k) => (k > 0.9 ? 'You tamed it. I usually just apologise to it.' : pick(['That throttle won on points.', 'Bumpy ride? The bike looks pleased with itself.'], b.rng)),
      pilot: () => (warn > 0 && warn < WINDOW - 0.4 ? { use: true } : null),
    };
  },
};
