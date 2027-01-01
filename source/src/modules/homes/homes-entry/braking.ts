
export const BRAKE = 2;
export const HELD = 0.7, SHED = 2.5;
export const WITHIN = 25, FASTEST = 12;
const SPAN = 1, GAP = 2;

export class Braking {
  private trail: [t: number, v: number][] = [];
  private since = -Infinity; private from = 0;
  decel = 0;

  note(t: number, v: number) {
    const T = this.trail, last = T[T.length - 1];
    if (last && (t < last[0] || t - last[0] > GAP)) this.drop();
    else if (last && t === last[0]) return;
    T.push([t, v]);
    while (T.length > 2 && t - T[1][0] >= SPAN) T.shift();
    const [t0, v0] = T[0];
    this.decel = t - t0 >= 0.4 ? (v0 - v) / (t - t0) : 0;
    const easing = last && v <= last[1] + 0.1;
    if (this.decel >= BRAKE && easing) { if (this.since === -Infinity) { this.since = t0; this.from = v0; } }
    else if (!easing || this.decel < BRAKE * 0.6) this.since = -Infinity;
  }

  stop() {
    const last = this.trail[this.trail.length - 1];
    if (!last || this.since === -Infinity) return Infinity;
    const [t, v] = last;
    if (v <= 0 || v > FASTEST || t - this.since < HELD || this.from - v < SHED) return Infinity;
    const ahead = (v * v) / (2 * this.decel);
    return ahead <= WITHIN ? ahead : Infinity;
  }

  drop() { this.trail.length = 0; this.since = -Infinity; this.decel = 0; }
}
