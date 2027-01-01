const FOLLOW = 1.5;
const PACE = 30, LONGEST = 0.4;
const GAP = 0.25, JUMP = 8;

interface Glide { to: number; t: number; x: number; z: number; left: number }

export class ReachGlide {
  private kept = new WeakMap<object, Glide>();
  private clock: () => number;
  private eye: { x: number; z: number } = { x: NaN, z: NaN };
  private cut = true;

  constructor(clock: () => number) { this.clock = clock; }

  begin(eye: { x: number; z: number }) {
    this.cut = !(Math.hypot(eye.x - this.eye.x, eye.z - this.eye.z) < 30);
    this.eye.x = eye.x; this.eye.z = eye.z;
  }

  of(car: object, x: number, z: number, to: number, length: number) {
    const want = to < length ? to : length + FOLLOW, t = this.clock();
    let g = this.kept.get(car);
    if (!g) this.kept.set(car, (g = { to: want, t, x, z, left: 0 }));
    const dt = t - g.t, d = want - g.to;
    if (this.cut || dt > GAP || dt < 0 || Math.hypot(x - g.x, z - g.z) > JUMP) g.left = 0;
    else {
      if (Math.abs(d) > FOLLOW) g.left -= d;
      const step = Math.max(PACE, Math.abs(g.left) / LONGEST) * dt;
      g.left = Math.abs(g.left) <= step ? 0 : g.left - Math.sign(g.left) * step;
    }
    g.to = want; g.t = t; g.x = x; g.z = z;
    return g.left ? Math.max(1, want + g.left) : to;
  }
}
