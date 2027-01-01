import { Patience, Voice } from '../../play-patience/patience.ts';
import type { BikeKind } from './api.ts';
import { jolt } from './temper.ts';

export const paceCredit = (t: number, par: number, knocks = 0) => Math.max(0.1, 1 - 0.8 * Math.max(0, Math.min(1, (t - par) / (par * 0.6))) - 0.1 * Math.min(3, knocks));

export const PLAIN: BikeKind = {
  id: 'plain', group: 'plain', title: 'Ready to roll', blurb: 'No surprises. Just ride briskly', icon: 'bike_race', pay: 5, extra: 0,
  start(b) {
    const wear = new Patience({ settle: 8, recover: 0.6 }), voice = new Voice(b.rng);
    let last = -9;
    const knock = (k: number) => {
      if (b.phase !== 'ride' || b.t - last <= 2) return;
      last = b.t;
      wear.note(k * 10, b.t, 1, 30);
      b.flash(voice.say(wear.strain(b.t) > 18 ? ['Rattled frame', 'This bike’s had a day'] : ['Scuffed paint', 'Wobbly moment']));
    };
    b.on('vehicle:crash', (e) => { if (e.vehicle === b.bike && e.force > 5) knock(jolt(e.force)); });
    b.on('vehicle:fall', (e) => { if (e.vehicle === b.bike && !e.up) knock(jolt(e.force, true)); });
    const score = () => paceCredit(b.t, b.par + 5, wear.strain(b.t) / 10);
    return {
      score,
      meter: () => ({ name: 'Pace', value: score(), line: wear.strain(b.t) > 3 ? 'Smooth riding settles it down' : 'Ride briskly, no knocks' }),
    };
  },
};
