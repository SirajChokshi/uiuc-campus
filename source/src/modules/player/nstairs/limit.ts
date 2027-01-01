import type { Ctx } from '../../../core/types.ts';
import { Flight, GAP, type Walker } from './flight.ts';

export const UPSTAIRS = 3.7, DOWNSTAIRS = 5;
const CARRY = 2.4;
const EVERY = 0.08;

export class StairLimit {
  cap = Infinity;
  private ctx: Ctx;
  private body: Walker;
  private way: Flight;
  private wait = 0;
  private left = 0;
  private x = 0; private z = 0;

  constructor(ctx: Ctx, body: Walker) { this.ctx = ctx; this.body = body; this.way = new Flight(ctx.physics, body); }

  pace(pace: number, ux: number, uz: number, indoors: boolean, hurry: boolean, dt: number) {
    const b = this.body, f = b.feet;
    if (this.cap < Infinity) {
      const moved = Math.hypot(f.x - this.x, f.z - this.z);
      this.x = f.x; this.z = f.z;
      if (moved > 1 || (this.left -= moved) <= 0) this.cap = Infinity;
    }
    if ((this.wait -= dt) > 0) return Math.min(pace, this.cap);
    if (pace <= UPSTAIRS && this.cap === Infinity) return pace;
    if (pace <= 0 || !b.grounded) return Math.min(pace, this.cap);
    this.wait = EVERY;
    const S = this.ctx.services;
    if (hurry || (S.police?.level ?? 0) > 0 || S.activities?.objective?.timeLeft !== undefined) { this.cap = Infinity; return pace; }
    const lead = Math.round(Math.min(2.4, 0.8 + Math.hypot(b.vel.x, b.vel.z) * 0.22) / GAP);
    if (this.way.follow(f, ux, uz, lead, false, !indoors)) {
      this.cap = this.way.rise > 0 ? UPSTAIRS : DOWNSTAIRS;
      this.left = this.way.first * GAP + CARRY; this.x = f.x; this.z = f.z;
    }
    return Math.min(pace, this.cap);
  }
}
