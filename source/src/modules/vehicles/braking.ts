import type { HandlingState } from './api.ts';

export const EMERGENCY = 25;
const DWELL = 0.25;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class BrakeLock {
  private panic = 0;
  private from = 0; private held = 0; private last = 0;

  step(dt: number, H: HandlingState, speed: number, braking: boolean, flat: boolean): number {
    const sp = Math.abs(speed);
    if (sp > this.last + 4) this.panic = this.held = 0;
    this.last = sp;
    if (!braking) this.panic = this.held = 0;
    else if (!this.panic) {
      if (!flat || H.drift > 0.3) this.held = 0;
      else {
        if (!this.held) this.from = sp;
        if ((this.held += dt) >= DWELL && this.from >= EMERGENCY) this.panic = 0.5 + smooth(EMERGENCY, 45, this.from) * 0.5;
      }
    }
    H.emergency = this.panic;
    return this.panic ? (0.3 + this.panic * 0.4) * smooth(5, 14, sp) : 0;
  }
}

const locks = new WeakMap<HandlingState, BrakeLock>();

export function brakeLock(H: HandlingState, handbrake: boolean, dt: number, speed: number, braking: boolean, flat: boolean, lock: number): number {
  let b = locks.get(H);
  if (!b) locks.set(H, (b = new BrakeLock()));
  const slip = b.step(dt, H, speed, braking && !handbrake, flat);
  return handbrake ? lock : slip;
}
