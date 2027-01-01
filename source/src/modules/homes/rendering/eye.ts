
export const ADAPT = 1;
const DRIFT = 0.05;
const FAINT = 0.002;
const KEPT = 3;

export class Eye {
  private from = 0; private to = 0; private aimed = 0; private lead = 0; private speed = 0;
  private t = 1; private goal = 1;
  kept = 1;

  snap(want: number) { this.goal = this.kept = want; this.t = 1; this.speed = 0; return want; }

  private keep(want: number, dt: number) {
    if (this.kept !== want) { this.kept += (want - this.kept) * (1 - Math.exp(-dt * KEPT)); if (Math.abs(want - this.kept) < 1e-4) this.kept = want; }
  }

  pace(now: number, want: number, dt: number, k: number) {
    this.keep(want, dt);
    const from = Math.log2(now), way = (Math.log2(want) - from) * k;
    this.goal = want; this.t = 1; this.speed = k >= 1 || dt <= 0 ? 0 : way / dt;
    return k >= 1 ? want : 2 ** (from + way);
  }

  step(now: number, want: number, dt: number) {
    this.keep(want, dt);
    if (want !== this.goal) {
      const to = Math.log2(want);
      this.goal = want; this.to = to;
      if (this.t >= 1 || Math.abs(to - this.aimed) > DRIFT) {
        const from = Math.log2(now), way = to - from, far = Math.abs(way);
        if (this.t >= 1 && far < FAINT) return want;
        const m = this.speed * ADAPT, most = m * way > 0 ? 3 * far : far;
        this.lead = Math.sign(m) * Math.min(Math.abs(m), most);
        this.from = from; this.aimed = to; this.t = 0;
      }
    }
    if (this.t >= 1) return want;
    this.t += Math.max(0, dt) / ADAPT;
    if (this.t > 1 - 1e-6) { this.t = 1; this.speed = 0; return want; }
    const u = this.t, d = this.to - this.from, m = this.lead;
    this.speed = ((6 * u * d + (1 - 3 * u) * m) * (1 - u)) / ADAPT;
    return 2 ** (this.from + u * u * (3 - 2 * u) * d + u * (1 - u) * (1 - u) * m);
  }
}
