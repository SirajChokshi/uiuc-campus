import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { angleDiff, clamp } from '../util.ts';

export interface Threshold { fx: number; fz: number; depth: number; sound: string }

export type Cue = 'open' | 'reach' | null;

const REACH = 0.65, CLOSE = 0.3;
const TREAD = 0.4;

export class Passage {
  readonly out: boolean;
  readonly door: Threshold;
  readonly spot: V3;
  done = false;
  wait = 0;
  whole = false;
  private phase: 'near' | 'reach' | 'through';
  private t = 0;
  private opened = false;
  private u: number; private lead: number; private span: number;
  private pace: number;
  private brisk: boolean;
  private steps: number[] = [];

  constructor(a: Agent, out: boolean, door: Threshold, speed: number, floor: (x: number, z: number) => number) {
    const p = a.position;
    this.out = out; this.door = door; this.spot = { x: p.x, y: p.y, z: p.z };
    this.brisk = speed > 2.6;
    this.pace = this.brisk ? 2.8 : clamp(speed, 1.2, 1.7);
    this.span = clamp(door.depth - CLOSE, 0, 3);
    this.lead = this.opensItself ? this.span : Math.min(this.span, Math.max(0, door.depth - REACH));
    let top = p.y;
    for (let u = 0; u < this.span + TREAD; u += TREAD) {
      const k = Math.min(u, this.span);
      if (u > 0) top = Math.max(top, Math.min(p.y + 1.4, floor(p.x - door.fx * k, p.z - door.fz * k)));
      this.steps.push(top);
    }
    const sign = out ? 1 : -1;
    a.face = yawFromDir(door.fx * sign, door.fz * sign);
    if (out) {
      this.phase = 'through'; this.u = this.span;
      a.yaw = a.face;
      this.place(a, this.u, 0, 1);
      a.anim = this.gait; a.speed = this.pace;
    } else { this.phase = 'near'; this.u = 0; }
  }

  private get gait(): Anim { return this.brisk ? 'run' : 'walk'; }
  private get opensItself() { return this.brisk || this.door.sound === 'door_auto'; }

  private place(a: Agent, u: number, dt: number, ease = Math.min(1, dt * 12)) {
    const p = a.position, d = this.door, x = this.spot.x - d.fx * u, z = this.spot.z - d.fz * u;
    if (dt > 0 && u !== this.u) {
      a.velocity.x = (x - p.x) / dt; a.velocity.z = (z - p.z) / dt;
      a.speed = Math.max(0.8, Math.hypot(a.velocity.x, a.velocity.z)); a.anim = this.gait;
    } else { a.velocity.x = a.velocity.z = a.speed = 0; a.anim = this.whole && this.phase === 'reach' ? 'interact' : 'idle'; }
    this.u = u; p.x = x; p.z = z;
    const s = u / TREAD, i = Math.min(this.steps.length - 2, Math.floor(s));
    p.y += (this.steps[i] + (this.steps[i + 1] - this.steps[i]) * (s - i) - p.y) * ease;
  }

  step(a: Agent, dt: number): Cue {
    this.t += dt;
    switch (this.phase) {
      case 'near': {
        const walking = this.lead > 0.1 && this.u < this.lead;
        this.place(a, walking ? Math.min(this.lead, this.u + this.pace * dt) : this.u, dt);
        if (this.opensItself) {
          if (this.u >= this.lead) this.done = true;
          if (!this.opened && this.lead - this.u < 1) { this.opened = true; return 'open'; }
          return null;
        }
        if (walking || (Math.abs(angleDiff(a.yaw, a.face)) > 0.45 && this.t < this.lead / this.pace + 0.8)) return null;
        this.phase = 'reach'; this.t = 0;
        return 'reach';
      }
      case 'reach':
        this.place(a, this.u, dt);
        if (!this.opened && this.t > 0.15) { this.opened = true; return 'open'; }
        if (this.t > 0.55) { this.phase = 'through'; this.t = 0; }
        return null;
      case 'through': {
        if (this.out) {
          this.place(a, Math.max(0, this.u - this.pace * dt), dt);
          if (this.u <= 0) { this.done = true; a.position.y = this.spot.y; }
          if (!this.opened) { this.opened = true; return 'open'; }
          return null;
        }
        this.place(a, Math.min(this.span, this.u + this.pace * dt), dt);
        if (this.u >= this.span) this.done = true;
        return null;
      }
      default: { const never: never = this.phase; void never; return null; }
    }
  }
}
