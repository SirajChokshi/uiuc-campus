import type { Controls } from '../chassis.ts';
import type { Car } from '../vehicle.ts';
import { BAIL } from './rules.ts';
import { upness } from './state.ts';
import { HALT_PATIENCE, harmAllowed } from '../../player/peaceful-harm/block.ts';

export const ROLLING = 3;
const CRAWL = 1;
const PATIENCE = 1.5;

const pace = (v: Car) => { const l = v.body?.isValid() ? v.body.linvel() : null; return l ? Math.hypot(l.x, l.z) : 0; };

export class Halting {
  private v: Car | null = null;
  private t = 0;
  side = 0;

  ask(v: Car, side: number) {
    if (this.v === v) return true;
    const s = pace(v);
    if (s < ROLLING || (s >= BAIL && harmAllowed()) || v.disabled || v.depth || upness(v) < 0.8 || (v.chassis?.grounded ?? 0) < 2) return false;
    this.v = v; this.t = 0; this.side = side;
    return true;
  }
  drop() { this.v = null; }

  brake(v: Car, k: Controls) {
    if (this.v !== v) return;
    k.throttle = k.steer = 0; k.brake = 1; k.boost = k.handbrake = false;
  }

  due(dt: number, current: Car | null) {
    const v = this.v;
    if (!v) return false;
    if (v !== current) { this.v = null; return false; }
    this.t += dt;
    if (pace(v) > CRAWL && this.t < (harmAllowed() ? PATIENCE : HALT_PATIENCE)) return false;
    this.v = null;
    return true;
  }
}
