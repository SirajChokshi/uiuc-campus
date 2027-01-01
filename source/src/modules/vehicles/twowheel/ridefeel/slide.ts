import { clamp, Follower, smooth } from '../model.ts';

const REACH = 0.56;
const TIGHTER = 0.2;
const CATCH = 0.4;

export class Slide {
  bend = 0; yaw = 0;
  on = false;
  private tail = new Follower();
  private extra = 0;

  reset() { this.on = false; this.tail.set(); this.extra = 0; }

  step(sliding: boolean, off: number, s: number, want: number, most: number, swing: number, speed: number, dt: number) {
    if (!this.on) { this.on = true; this.tail.set(off); this.extra = 0; }
    const reach = (0.3 + swing / 2) * REACH * smooth(1.5, 4.5, speed) * (1 - 0.35 * smooth(9, 18, speed));
    const target = sliding ? -s * reach : 0;
    const was = this.tail.x;
    const closing = Math.abs(target) < Math.abs(was) || target * was < 0;
    this.tail.step(target, closing ? 0.17 : 0.22, dt);
    this.tail.x = clamp(this.tail.x, off - 0.25, off + 0.25);
    this.extra += ((sliding ? TIGHTER * smooth(2, 5, speed) : 0) - this.extra) * (1 - Math.exp(-dt * (sliding ? 8 : 16)));

    const rate = clamp((this.tail.x - was) / dt + (this.tail.x - off) * 6, -1.1, 1.1);
    const base = want + s * most * this.extra;
    const share = closing ? CATCH : 0;
    this.bend = base + rate * share;
    const cap = most * 1.3 + 1.1;
    this.yaw = clamp(base - rate * (1 - share), -cap, cap);
    if (!sliding && Math.abs(off) < 0.02 && Math.abs(this.tail.x) < 0.02) this.reset();
  }
}
