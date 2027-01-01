import { cruise, holdFor, type Pace } from './trip.ts';

export const MOST = 0.95;
const CREEP = 0.04;
const EASE = 0.25, TOP = 0.8;
const LONG = 3;

export const even: Pace = { length: 1, at: (t) => Math.min(1, Math.max(0, t)), when: (f) => Math.min(1, Math.max(0, f)) };

export class Marker {
  at = 0;
  private idle = 0;
  private last = 0;
  private waited = 0;

  step(f: number | null, dt: number) {
    if (!(dt > 0)) return this.at;
    this.waited += dt;
    const v = f === null ? 0 : Math.min(1, Math.max(0, f));
    if (v > this.last + 0.002) { this.last = v; this.idle = 0; } else this.idle += dt;
    const creep = f === null ? 0.6 * (1 - Math.exp(-this.waited / 8)) : CREEP * (1 - Math.exp(-this.idle / 3));
    const to = Math.min(MOST, v * MOST + creep);
    if (to > this.at) this.at += Math.min(TOP * dt, (to - this.at) * (1 - Math.exp(-dt / EASE)));
    return this.at;
  }
}

export function arrival(shown: number, at: number) {
  if (shown < LONG) {
    return holdFor(shown, Math.max(at, cruise(0.2, 1.7).at(shown)));
  }
  const move = Math.min(0.25, 0.12 + (1 - at) * 0.3);
  return { hold: move * 0.5, move };
}

export const liftFor = (shown: number, sec: number) => (shown < LONG ? sec : Math.min(sec, 0.25));
