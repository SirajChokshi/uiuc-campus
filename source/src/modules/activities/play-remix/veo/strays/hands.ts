import { dist } from '../../../graph.ts';
import { AMBER, TEAL, type BikeCtx, type BikeRun } from '../api.ts';
import { brisk, credit, pick, Task } from './task.ts';


const HEAR = 22, SEE = 4;

export function tracker(b: BikeCtx): BikeRun {
  const T = new Task(b), fob = T.spot(12, 16), par = 14;
  const what = b.spot.tag === 'hedge' ? 'the hedge' : b.spot.tag === 'wood' ? 'the trees' : b.spot.tag === 'garden' ? 'the flowerbeds' : 'the grass';
  let clock = 0, beep = 0, pulse = 9, last = 0, trend = 0, sample = 0;
  const gap = () => dist(T.me, fob), warmth = () => Math.max(0, 1 - gap() / HEAR);
  const shown = () => gap() < SEE || clock > par + 6;
  const score = () => brisk(clock, par, par + 16);
  T.act('Pick up the tracker', () => fob, () => { b.act('interact', 0.8, fob); T.hit(fob, 'pickup'); T.release('Tracker back on. The Veo unlocks'); }, 3);
  return T.run({
    offer: `A Veo’s tracker fell off ${b.spot.tag === 'wood' ? 'under' : 'in'} ${what}. Follow its beeping.`,
    seek: () => (T.met && shown() ? { at: fob, own: true, text: 'Pick up the tracker' } : { at: T.home, own: T.met, text: 'Follow the beeping to the tracker' }),
    tick: (dt) => {
      clock += dt; pulse += dt;
      if ((sample -= dt) <= 0) { sample = 0.6; const d = gap(); trend = Math.abs(d - last) < 0.5 ? 0 : d < last ? 1 : -1; last = d; }
      if ((beep -= dt) <= 0 && gap() < 40) { beep = 0.25 + 1.3 * (1 - warmth()); pulse = 0; b.sound('fare_beep', 0.35 + 0.5 * warmth(), 0.9 + 0.6 * warmth(), fob); }
    },
    meter: () => ({ name: 'Signal', value: warmth(), aside: trend > 0 ? 'Warmer' : trend < 0 ? 'Colder' : '', line: shown() ? `Press ${b.key('use')} to grab the tracker` : 'Walk where the beeps speed up' }),
    draw: (fx) => {
      if (!T.met) return;
      if (shown()) { fx.token(fob[0], fob[1], TEAL, 0, -1, 80); return; }
      if (pulse < 0.35) fx.trail([[T.me[0], T.me[1]], [T.me[0] + ((fob[0] - T.me[0]) / gap()) * 4, T.me[1] + ((fob[1] - T.me[1]) / gap()) * 4]], TEAL, 0.9, 0, 0.9);
    },
    pilot: () => ({ to: fob, use: T.ready }),
    score,
    praise: 'Ears like a bat. That tracker never had a chance.',
    tease: 'You toured the whole garden. Lovely, but slow.',
  });
}


const KNOTS = 3, BEAT = 2.6, OPEN = 1.1;

export function tangle(b: BikeCtx): BikeRun {
  const T = new Task(b), tag = b.spot.tag;
  const snag = tag === 'picnic' ? 'a hammock' : tag === 'bench' ? 'a dog leash' : 'somebody’s cable lock';
  let n = 0, beat = 0;
  const slack = () => beat % BEAT >= BEAT - OPEN;
  const safe = () => { const k = beat % BEAT; return k >= BEAT - OPEN + 0.05 && k <= BEAT - 0.4; };
  T.act(() => (slack() ? 'Tug now!' : 'Wait for slack…'), () => T.home, () => {
    b.act('interact', 0.7, T.home);
    if (slack()) { n++; T.hit(T.home, 'impact_metal'); }
    else { T.slip(pick(['Knot pulled tighter', 'Ouch, fingers', 'That made it worse'], b.rng)); b.sound('impact_plastic', 0.6); if (T.slips % 2 === 0) n++; }
    beat = 0;
    if (n >= KNOTS) T.release(`Freed from ${snag}!`);
  }, 3.4, 0.5);
  return T.run({
    offer: `A Veo got tangled in ${snag}. Wiggle it free.`,
    seek: () => ({ at: T.home, text: 'Untangle the Veo' }),
    tick: (dt) => {
      if (!T.near(T.home, 5)) return;
      const was = slack(); beat += dt;
      if (!was && slack()) b.sound('click', 0.7, 1.2, true);
    },
    meter: () => ({ name: slack() ? 'Slack! Tug now' : 'Tension', value: Math.min(1, (beat % BEAT) / (BEAT - OPEN)), aside: `${Math.min(n, KNOTS)}/${KNOTS}`, line: `Press ${b.key('use')} when the frame turns green` }),
    draw: (fx) => { if (T.near(T.home, 8)) { const g = b.s.ground(T.home, 0.7); fx.frame(g.x, g.y, g.z, 1.2, AMBER, slack()); } },
    pilot: () => ({ to: T.home, use: safe() && T.ready }),
    score: () => credit(T.slips),
    praise: 'Patient hands. You should defuse birthday balloons.',
    tease: 'You fought that knot like it owed you money.',
  });
}


const LOW = 0.58, HIGH = 0.92, RISE = 0.3, TIRES = ['front', 'back'];

export function pump(b: BikeCtx): BikeRun {
  const T = new Task(b), stand = b.spot.tag === 'repair';
  let n = 0, air = 0, on = false, hiss = 0;
  const good = () => on && air >= LOW && air <= HIGH;
  T.act(() => (!on ? `Pump the ${TIRES[n]} tire` : good() ? 'Stop now!' : 'Stop pumping'), () => (n < 2 ? T.home : null), () => {
    if (!on) { on = true; air = 0.1; b.act('interact', 1.2, T.home); b.sound('toggle', 0.6); return; }
    on = false;
    if (air < LOW) { T.slip('Still squishy. Again!'); return; }
    if (air > HIGH) T.slip('Rock hard, but it’ll roll');
    n++; T.hit(T.home, 'checkpoint');
    if (n === 2) T.release(stand ? 'Pumped up at the repair stand' : 'Pumped up and ready');
  }, 3.4, 0.5);
  return T.run({
    offer: stand ? 'A Veo with soft tires is waiting at the repair stand.' : 'That Veo has two soft tires. Pump them up.',
    seek: () => ({ at: T.home, text: 'Pump up the tires' }),
    tick: (dt) => {
      if (!on) return;
      if (!T.near(T.home, 6)) { on = false; air = 0; return; }
      const was = good();
      air += RISE * dt;
      if (!was && good()) b.sound('click', 0.7, 1.3, true);
      if ((hiss -= dt) <= 0) { hiss = 0.45; b.sound('gust', 0.25, 1.2 + air, true); }
      if (air >= 1.15) { on = false; air = 0; T.slip('Pssht! The valve popped off. Again'); b.sound('tire_chirp', 0.5); T.wait(0.6); }
    },
    meter: () => ({ name: good() ? 'Just right! Stop' : 'Tire pressure', value: Math.min(1, air), aside: `${Math.min(n, 2)}/2`, line: on ? `Press ${b.key('use')} when the frame turns green` : `Press ${b.key('use')} to start pumping` }),
    draw: (fx) => { if (on) { const g = b.s.ground(T.home, 0.7); fx.frame(g.x, g.y, g.z, 0.8 + air, AMBER, good()); } },
    pilot: () => ({ to: T.home, use: T.ready && (!on || (air >= LOW + 0.02 && air <= HIGH - 0.15)) }),
    score: () => credit(T.slips),
    praise: 'Perfect pressure. That bike is basically floating.',
    tease: 'One tire’s a marshmallow. It got there, though.',
  });
}
