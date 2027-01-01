import { clamp, wrap, yawOf } from '../melee/rules.ts';

const LEAVE = 1.3;
const CAUGHT = 2;
const CHASE = 4;
const CIRCLE = 0.6;
export const FOLLOW = 1.2;

export class Footwork {
  protected rel = 0;
  private input = 0;
  private held = false;
  private away = 0;
  private idle = 0;
  private out: [number, number] = [0, 0];
  gone = -1;

  read(wx: number, wz: number, ws: number, view: number, to: number) {
    if (ws <= 0) { this.held = false; return; }
    const now = yawOf(wx, wz), input = wrap(now - view);
    if (!this.held || Math.abs(wrap(input - this.input)) > 0.5) {
      this.rel = Math.abs(wrap(to - view)) < 1.3 ? input : wrap(now - to);
      this.held = true;
    } else this.rel = wrap(this.rel + wrap(input - this.input));
    this.input = input;
  }
  get back() { return this.held ? -Math.cos(this.rel) : 0; }

  get circling() { return this.held && Math.abs(this.back) < 0.7; }
  heading(to: number) { return wrap(to + this.rel); }

  move(tx: number, tz: number, d: number, sp: number, solid: boolean): [number, number] {
    let fwd = Math.cos(this.rel) * sp;
    const side = Math.sin(this.rel) * sp * CIRCLE;
    if (solid && fwd > 0) fwd *= clamp((d - 0.9) / 0.3, 0, 1);
    if (solid && Math.abs(side) > Math.abs(fwd) && d < 1.3) fwd = (d - 1.3) * 2;
    this.out[0] = tx * fwd + tz * side; this.out[1] = tz * fwd - tx * side;
    return this.out;
  }

  off(guarding: boolean, k: number, d: number, moving: boolean, sprint: boolean, dt: number, pressed = false): boolean {
    if (guarding) {
      this.gone = -1;
      this.away = moving && k > 0.7 ? this.away + dt : Math.max(0, this.away - dt * 2);
      if (moving && ((sprint && k > -0.2) || (this.away > LEAVE && !pressed))) return this.leave();
      return false;
    }
    this.away = 0; this.held = false;
    if (this.gone < 0) return moving && sprint && k > 0.3 ? this.leave() : false;
    this.gone += dt;
    this.idle = moving && k > 0 ? 0 : this.idle + dt;
    if (this.idle > (this.gone < 1 ? 0.6 : 0.3) || (!sprint && this.gone > 1.5 && d < CAUGHT)) { this.gone = -1; return false; }
    return true;
  }
  private leave() { this.gone = 0; this.away = this.idle = 0; this.held = false; return true; }
  get shaken() { return this.gone > CHASE; }
  reset() { this.gone = -1; this.away = this.idle = 0; }
}
