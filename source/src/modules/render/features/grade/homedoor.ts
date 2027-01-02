
import { smooth } from '../../weather.ts';
import { ADAPT, PHASE } from './tuning.ts';

const LAPSE = 0.5;

export const ease = (t: number) => t * t * (3 - 2 * t);

export class HomeDoor {
  readonly span = ADAPT.door;
  t = 1;
  ahead = 0;
  n = 0;
  settled: () => number = () => 0;
  private heard = -9;
  private owner: object | null = null;

  begin(owner: object, now: number) { this.owner = owner; this.t = 0; this.ahead = 0; this.n++; this.heard = now; }
  holds(owner: object) { return this.owner === owner && this.t < 1; }

  step(dt: number, now: number) {
    const was = ease(this.t);
    this.t = Math.min(1, this.t + Math.max(0, dt) / this.span);
    if (this.t > 1 - 1e-6) this.t = 1;
    this.heard = now;
    return share(was, ease(this.t));
  }
  end(owner: object) { if (this.owner === owner) { this.owner = null; this.t = 1; this.ahead = 0; } }

  live(now: number) { return this.owner !== null && now - this.heard < LAPSE; }
  get eased() { return ease(this.t); }
}

export const share = (a: number, b: number) => (b >= 1 || a >= 1 ? 1 : Math.max(0, (b - a) / (1 - a)));

const CLOSE = 2;

export function closing(through: number, dt: number, sunY: number) {
  const dark = smooth(PHASE.dusk[0], PHASE.night[1], sunY);
  return Math.max(through, dark * (1 - Math.exp(-Math.max(0, dt) * ADAPT.toLight * CLOSE)));
}

export class DoorPace {
  private n = -1; private at = 0; private done = true;
  next(d: HomeDoor | undefined, now: number, on: boolean, own?: number) {
    if (!d || !d.live(now)) { this.done = true; return -1; }
    if (d.n !== this.n) { if (!on) return -1; this.n = d.n; this.at = 0; this.done = false; }
    if (!on) this.done = true;
    if (this.done) return -1;
    const e = own ?? d.eased, k = share(this.at, e);
    this.at = e; this.done = e >= 1;
    return k;
  }
}
