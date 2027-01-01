
export const CROSS = 1.5;
export const HASTE = 0.5;
export const METER = 1.5;
export const APPEAR = 0.3;
export const HANDOVER = 0.6;

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ease = (t: number) => { const k = clamp01(t); return k * k * (3 - 2 * k); };
export const smooth = (a: number, b: number, x: number) => ease((x - a) / (b - a));
export const toward = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

export class Progress {
  t = 0;
  inside = false;
  get k() { return ease(this.t); }
  get settled() { return this.t === (this.inside ? 1 : 0); }
  jump(inside: boolean) { this.inside = inside; this.t = inside ? 1 : 0; }
  step(dt: number, left = Infinity) {
    const rest = this.inside ? 1 - this.t : this.t;
    this.t = toward(this.t, this.inside ? 1 : 0, Math.max(0, dt) * pace(rest, CROSS, left));
  }
}

export function pace(rest: number, seconds: number, left: number) {
  const usual = 1 / seconds;
  return rest * seconds <= left ? usual : Math.min(1 / HASTE, rest / Math.max(left, 1e-3));
}

export const SHUTS = 6;

export function timeLeft(r: number, away: number, reach: number) {
  const room = SHUTS + reach - r - 0.5;
  if (room <= 0) return 0;
  return away > 0.2 ? room / away : Infinity;
}

export const SEES = [0.08, 0.3];

export const seenShare = (cover: ArrayLike<number> | null | undefined) =>
  cover ? smooth(SEES[0], SEES[1], Math.max(0, cover[2] - cover[0]) * Math.max(0, cover[3] - cover[1]) / 4) : 0;

export class Trust {
  v = 0;
  held = false;
  private been = false;
  get k() { return ease(this.v); }
  jump(inside: boolean) { this.v = inside ? 1 : 0; this.held = false; this.been = inside; }
  step(inside: boolean, dt: number, left = Infinity, seen = 0) {
    if (!inside) {
      this.held = this.v > 0 && (this.been || seen <= 0);
      if (!this.been && seen > this.v) this.v = Math.min(seen, this.v + Math.max(0, dt) / METER);
      return;
    }
    this.held = false; this.been = true;
    this.v = Math.min(1, this.v + Math.max(0, dt) * pace(1 - this.v, METER, left));
  }
}

export const SEEN = { day: -0.9, dull: -0.6, night: -0.25, near: 0.45, from: 3.5, to: 0.3 };

export function dimming(sunY: number, deck: number, k: number, depth: number, t = SEEN) {
  const day = t.day + (t.dull - t.day) * clamp01(deck);
  const off = t.night + (day - t.night) * smooth(-0.1, 0.25, sunY);
  const n = t.near * smooth(t.from, t.to, depth);
  return off * (1 - n) * (1 - clamp01(k)) || 0;
}

export const focusAt = (k: number, eyeIn: boolean) => (eyeIn ? 1 - k : 1);
