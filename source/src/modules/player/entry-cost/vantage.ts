import type { V3 } from '../../../core/physics.ts';

export type Clear = (from: V3, dir: V3, len: number) => number;

const ENOUGH = 2.6, LEN = 3.4;
const GAIN = 1;
const ROOT = 1.2, RISE = 0.22;
const FAR = 2.2;
const EVERY = 0.25, PATIENCE = 0.75, SETTLE = 3;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Vantage {
  crossing = false;
  private angle: number;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private dir: V3 = { x: 0, y: 0, z: 0 };
  private wait = 0;
  private cramped = 0;
  private held = 0;

  constructor(angle: number) { this.angle = angle; }

  reset() { this.crossing = false; this.wait = this.cramped = this.held = 0; }

  private room(clear: Clear, me: V3, yaw: number) {
    const a = this.at, d = this.dir, k = Math.cos(RISE);
    a.x = me.x; a.y = me.y + ROOT; a.z = me.z;
    d.x = Math.sin(yaw) * k; d.y = Math.sin(RISE); d.z = Math.cos(yaw) * k;
    return clear(a, d, LEN);
  }

  choose(clear: Clear | null, me: V3, to: number, yaw: number, hand: number) {
    this.reset();
    if (!clear) return hand;
    const now = this.room(clear, me, to + hand * this.angle);
    return now >= ENOUGH ? hand : this.cross(clear, me, to, yaw, hand, now);
  }

  watch(clear: Clear | null, me: V3, to: number, yaw: number, hand: number, dt: number) {
    if (this.crossing && hand * wrap(to - yaw) < 0.2) this.crossing = false;
    if (!clear) return hand;
    this.held -= dt;
    if ((this.wait -= dt) > 0) return hand;
    this.wait = EVERY;
    const now = this.room(clear, me, to + hand * this.angle);
    this.cramped = now < ENOUGH - 0.4 ? this.cramped + EVERY : 0;
    if (this.cramped < PATIENCE || this.held > 0) return hand;
    this.cramped = 0;
    return this.cross(clear, me, to, yaw, hand, now);
  }

  private cross(clear: Clear, me: V3, to: number, yaw: number, hand: number, now: number) {
    const goal = to - hand * this.angle;
    if (Math.abs(wrap(goal - yaw)) > FAR || this.room(clear, me, goal) < Math.max(ENOUGH, now + GAIN)) return hand;
    this.held = SETTLE;
    this.crossing = -hand * wrap(to - yaw) > 0;
    return -hand;
  }
}
