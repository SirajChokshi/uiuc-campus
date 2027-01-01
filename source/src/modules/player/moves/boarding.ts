const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Bailout {
  t = 0;
  readonly vx: number;
  readonly vz: number;
  readonly speed: number;
  readonly damage: number;
  readonly total: number;
  readonly hard: boolean;
  touched = false;
  private lap = 0;
  laps = 0;

  constructor(vx: number, vz: number, ox: number, oz: number, damage: number) {
    this.speed = Math.hypot(vx, vz);
    const k = Math.min(this.speed * 0.8, 18) / (this.speed || 1);
    this.vx = vx * k + ox * 2.5; this.vz = vz * k + oz * 2.5;
    this.damage = Math.max(0, damage || 0);
    this.hard = this.speed > 20;
    this.total = clamp(0.7 + this.speed * 0.04, 0.9, 1.7);
  }

  rolling = false;

  keep(t = this.t) { return Math.pow(clamp(1 - t / this.total, 0, 1), 1.3); }
  get done() { return this.t >= this.total; }
  lapTime = 0.55;

  blocked(moved: number, next: number) { return this.t > 0.15 && moved < next - 4; }
  lands(grounded: boolean, moved: number) { return !this.touched && (grounded || this.t > 0.6 || this.blocked(moved, Math.hypot(this.vx, this.vz) * this.keep())); }

  step(dt: number) {
    this.t += dt;
    if ((this.lap -= dt) > 0 || this.total - this.t < 0.3) return false;
    this.lap = this.lapTime = clamp(this.total - this.t, 0.5, 0.65);
    this.laps++;
    return true;
  }
}
