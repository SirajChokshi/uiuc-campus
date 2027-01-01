
import { INDOOR_JOG, INDOOR_SPRINT, JOG, SPRINT, WALK } from '../feel/drive.ts';
import { ramp } from './walkin-cam-gate.ts';

export function paces(asked: number, inside: boolean, snug: boolean, sprint: boolean, o: { out: number; in: number }) {
  const here = inside && snug, top = here ? INDOOR_JOG : JOG, run = here ? INDOOR_SPRINT : SPRINT;
  const there = (t: number, r: number) => asked <= WALK ? asked : sprint && asked > top + 0.1 ? Math.min(r, (asked / run) * r) : WALK + ((Math.min(asked, top) - WALK) / (top - WALK)) * (t - WALK);
  o.out = here ? there(JOG, SPRINT) : asked;
  o.in = here || !snug ? asked : there(INDOOR_JOG, INDOOR_SPRINT);
  return o;
}

export class Stride {
  now = 0;
  private key = '';
  private live = false;

  reset() { this.live = false; this.now = 0; }

  step(goal: number, input: string, speed: number, dt: number) {
    if (goal <= 0) { this.live = false; return goal; }
    if (!this.live || input !== this.key) { this.live = true; this.key = input; this.now = goal; return goal; }
    if (goal < this.now) this.now = Math.max(goal, Math.min(this.now, Math.max(speed, goal) + 0.3) - 4.5 * dt);
    else this.now = Math.min(goal, Math.max(this.now, Math.min(speed, goal)) + 3 * dt);
    return this.now;
  }
}

export const shelter = (a: number, speed: number) => 1 - ramp(0.2, 1.6 + speed * 0.45, a);
