
import type { Ctx } from '../../../core/types.ts';

export const TIPPED = 1;
export const STUCK = 4;
export const BEACHED = 3;
export const GRACE = 3;
export const CLEAR = 2.5;

export interface Plight {
  speed: number;
  health: number;
  flooded: boolean;
  flipped: number;
  depth: number;
  creep?: number | null;
  spec: { two?: unknown };
  cur: { x: number; z: number };
  curQ: { x: number; z: number };
  chassis: { grounded: number; ask?: { down: boolean; skid: boolean } } | null;
  ctl: { throttle: number; brake: number; handbrake: boolean };
}

const tipped = (v: Plight) => 1 - 2 * (v.curQ.x * v.curQ.x + v.curQ.z * v.curQ.z) < 0.5;

export class Rescue {
  private v: Plight | null = null;
  private over = false;
  private tried = 0;
  private hung = 0;
  private idle = 0;
  private stuck = false;
  private x = 0; private z = 0;

  clear() { this.over = this.stuck = false; this.tried = this.hung = this.idle = 0; }

  step(v: Plight | null, free: boolean, dt: number) {
    if (v !== this.v) { this.v = v; this.clear(); }
    if (!v || !free || v.health <= 0) { this.clear(); return; }
    this.over = tipped(v) && (this.over || v.flipped > TIPPED);
    const c = v.chassis;
    if (!c || v.flooded || c.ask?.down) { this.stuck = false; this.tried = this.hung = this.idle = 0; return; }
    if (!(dt > 0)) return;
    const sp = Math.abs(v.speed), k = v.ctl, two = !!v.spec.two;
    const held = two ? !!c.ask?.skid || k.brake > 0 : k.handbrake;
    const trying = !held && v.creep == null && Math.abs(k.throttle) > 0.5 && sp < 0.8 && !v.depth;
    this.hung = !two && c.grounded < 2 && sp < 1 ? this.hung + dt : 0;
    if (this.stuck) {
      this.idle = trying ? 0 : this.idle + dt;
      if (this.idle > GRACE || Math.hypot(v.cur.x - this.x, v.cur.z - this.z) > CLEAR) { this.stuck = false; this.tried = this.idle = 0; }
      return;
    }
    this.tried = trying ? this.tried + dt : Math.max(0, this.tried - dt * (sp > 2 ? 4 : 0.6));
    if (this.tried > STUCK) { this.stuck = true; this.idle = 0; this.x = v.cur.x; this.z = v.cur.z; }
  }

  wedged(v: Plight) { return v === this.v && this.stuck && !tipped(v); }

  label(v: Plight | null | undefined): string {
    if (!v || v.health <= 0) return '';
    const two = !!v.spec.two;
    if (v.flooded) return two ? 'Back to shore' : 'Tow out';
    const mine = v === this.v;
    if (tipped(v) && ((mine && this.over) || v.flipped > TIPPED)) return two ? 'Set upright' : 'Flip vehicle over';
    return mine && (this.stuck || this.hung > BEACHED) ? (two ? 'Reset ride' : 'Reset vehicle') : '';
  }
}

const rescues = new WeakMap<object, Rescue>();

export function rescueOf(host: object): Rescue {
  let r = rescues.get(host);
  if (!r) rescues.set(host, (r = new Rescue()));
  return r;
}

export function rescueOffered(ctx: Ctx): boolean {
  const { player: P, vehicles: V } = ctx.services;
  if (!P || P.mode !== 'drive') return false;
  const v = P.vehicle, r = V && rescues.get(V);
  if (r) return !!v && v === V!.current && !!r.label(v as unknown as Plight);
  const s = v && V?.status?.(v);
  return !!s && (s.condition === 'flooded' || (s.flipped && Math.abs(v!.speed) < 4));
}
