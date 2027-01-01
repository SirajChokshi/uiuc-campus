import { wrapAngle } from '../../../core/geo.ts';

const BACK = 1.95;
const PATIENCE = 0.8;
const PACE = 2.8;
const MOST = 2.7, GATHER = 6;
const BAND = 0.3;
const FLICK = 14;

export interface Followed { drift: boolean; speed: number; indoors: boolean; dead: boolean; vehicle: unknown; mode: string }

export class ComeAround {
  private held = 0;
  private thumb = 0;
  private anchor = 0;
  private catching = 0;
  private course = 0;
  private pushed = false;
  private gap = 0;
  private waited = 0;
  private rate = 0;
  private side = 0;
  private refused = false;
  swinging = false;

  get holding() { return this.swinging || this.held !== 0; }
  get owns() { return this.holding || this.waited > 0; }

  reset() { this.held = this.waited = this.rate = this.catching = 0; this.swinging = this.refused = this.pushed = false; }

  frame(view: number, right: number, ahead: number, dt: number) {
    const a = Math.atan2(-right, ahead);
    if (this.held !== 0 || this.swinging) {
      const d = wrapAngle(a - this.thumb);
      if (dt > 0 && Math.abs(d) > 0.5 && Math.abs(d) / dt > FLICK) this.drop();
      else if (this.held !== 0) this.follow(a, d);
    }
    if (this.refused && Math.abs(wrapAngle(a - this.anchor)) > 0.9) this.refused = false;
    this.thumb = a; this.pushed = true;
    const yaw = view + this.held;
    this.course = wrapAngle(yaw + a);
    return yaw;
  }

  private drop() { this.held = this.catching = this.rate = this.waited = 0; this.swinging = false; }

  private follow(a: number, d: number) {
    const off = wrapAngle(a - this.anchor);
    if (!this.catching) {
      if (Math.abs(off) <= BAND) return;
      const way = Math.abs(this.held) > 2.4 ? Math.sign(off) : Math.sign(this.held);
      if (Math.sign(off) !== way) { this.drop(); return; }
      this.catching = way;
      if (Math.sign(this.held) !== way) this.held += way * 2 * Math.PI;
    }
    const left = this.held * this.catching, moved = d * this.catching;
    if (moved > 0) {
      const take = Math.min(left, moved * (1 + BAND / Math.max(0.3, left)));
      this.held -= take * this.catching;
      if (Math.abs(this.held) < 1e-3) { this.held = this.catching = 0; this.anchor = a; }
    } else if (Math.abs(wrapAngle(a - this.anchor)) < BAND * 0.5) this.catching = 0;
  }

  turn(dt: number, view: number, s: Followed, idle: number, looking: boolean, free: boolean, down = true) {
    if (!s.drift) { this.reset(); return 0; }
    if (dt <= 0) return 0;
    this.gap = this.pushed ? 0 : this.gap + dt;
    const pushed = this.pushed;
    this.pushed = false;
    if (!pushed) { if (!down || this.gap > 1.5) this.reset(); return 0; }
    if (looking && this.swinging) { this.swinging = false; this.rate = 0; this.refused = true; this.anchor = this.thumb; this.catching = 0; }
    const able = free && !s.indoors && !s.dead && !s.vehicle && s.mode === 'foot';
    const off = wrapAngle(this.course - view);
    if (!this.swinging) {
      this.waited = able && !this.refused && idle > 1.2 && s.speed > PACE && Math.abs(off) > BACK ? this.waited + dt : 0;
      if (this.waited < PATIENCE) return 0;
      this.swinging = true; this.side = Math.sign(off) || 1; this.rate = 0; this.anchor = this.thumb; this.catching = 0;
    }
    if (!able || s.speed < 1.5 || Math.abs(off) < 0.04) { this.swinging = false; this.rate = this.waited = 0; return 0; }
    const left = Math.sign(off) !== this.side && Math.abs(off) > 2.6 ? Math.abs(off) : off * this.side;
    if (left <= 0) { this.swinging = false; this.rate = this.waited = 0; return 0; }
    const want = Math.min(MOST, 0.25 + left * 2.6);
    this.rate = Math.min(want, this.rate + GATHER * dt);
    const t = this.side * Math.min(left, this.rate * dt);
    this.held -= t;
    return t;
  }
}

interface World {
  input: { blocked: boolean; axis(a: 'left' | 'back', b: 'right' | 'forward'): number };
  services: object;
}

export function around(c: ComeAround, w: World, dt: number, view: number, s: Followed, idle: number, looking: boolean, free: boolean) {
  const S = w.services as { skate?: { riding?: boolean }; player?: { melee?: { target?: unknown } } }, i = w.input;
  const down = i.blocked || !!(i.axis('left', 'right') || i.axis('back', 'forward'));
  return wrapAngle(view + c.turn(dt, view, s, idle, looking, free && !S.skate?.riding && !S.player?.melee?.target, down));
}
