import type { WorldService } from '../../world/api.ts';

type ChannelWater = NonNullable<ReturnType<NonNullable<WorldService['channelAt']>>>;

const FORD = 0.6;
const POOL = 1.6;
const pond = (d: number) => { const t = Math.min(1, Math.max(0, (d - 0.5) / 0.5)); return d + 0.6 * t * t * (3 - 2 * t); };
const OVER = 0.1;

export function channelDepth(c: ChannelWater, y: number) {
  const over = c.level - y;
  if (over < -OVER) return 0;
  const d = c.pool ? Math.max(POOL, c.depth) : c.still ? pond(c.depth) : Math.min(FORD, c.depth);
  return Math.max(d, over, 0.01);
}

const EDGE = 0.12;
const PLUNGE = 18;

export class Shallows {
  private off = 0;
  private air = 0;
  private plunge = false;

  reset() { this.off = this.air = 0; this.plunge = false; }

  sense(y: number, line: number, depth: number, grounded: boolean, dt: number) {
    if (!grounded) { this.air += dt; return; }
    if (this.air > 0.15) this.plunge = depth > 0;
    this.air = 0;
    if (depth > 0) this.off = Math.max(-1, Math.min(0.4, y - line));
    else this.plunge = false;
  }

  goal(depth: number) {
    if (depth <= 0) return 0;
    const k = Math.min(1, depth / EDGE);
    return this.off * k + depth * k * k * (3 - 2 * k);
  }

  rate(sink: number, goal: number, usual: number) {
    if (goal - sink < 0.03) this.plunge = false;
    return this.plunge ? PLUNGE : usual;
  }
}
