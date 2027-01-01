const LEAD = 1, MOST_LEAD = 16;
const STILL = 1, GOING = 4;
const LEASH = 7;
const KEEP_STILL = 0.55, KEEP_GOING = 0.85;
const FADE = 2.5, DROP = 10;
const RUN = 6, DRIVE = 10;
const WALK_OFF = 30;
const STREET = 24, WEAK = 30;
const SLOW = 1, NEAR = 20;

interface V { x: number; y: number; z: number }
interface Spot extends V { range: number; slot: number }

export class SteadyChoice {
  private x = NaN; private z = NaN;
  private ax = 0; private az = 0; private vx = 0; private vz = 0;
  private lx = 0; private lz = 0; private go = 0; private keep = KEEP_STILL;
  private drive = 0; private speed = 0;
  private ex = 0; private ey = 0; private ez = 0; private fx = 0; private fy = 0; private fz = -1;
  on = false;

  follow(p: V, dt: number, snap: boolean) {
    if (snap || !(Math.hypot(p.x - this.x, p.z - this.z) < 30)) { this.vx = this.vz = this.drive = 0; this.x = this.ax = p.x; this.z = this.az = p.z; return; }
    if (dt <= 0) return;
    const ox = p.x - this.ax, oz = p.z - this.az, o = Math.hypot(ox, oz), m = o > LEASH ? (o - LEASH) / o : 0;
    this.ax += ox * m; this.az += oz * m;
    const k = 1 - Math.exp(-dt * 3);
    this.vx += ((ox * m) / dt - this.vx) * k; this.vz += ((oz * m) / dt - this.vz) * k;
    this.x = p.x; this.z = p.z;
    const v = (this.speed = Math.hypot(this.vx, this.vz)), t = Math.min(1, Math.max(0, (v - RUN) / (DRIVE - RUN)));
    this.drive = Math.max(t * t * (3 - 2 * t), this.drive - (o * m) / WALK_OFF);
  }

  begin(p: V, f: V, snap = false) {
    const v = Math.hypot(this.vx, this.vz), t = Math.min(1, Math.max(0, (v - STILL) / (GOING - STILL)));
    const go = (this.go = t * t * (3 - 2 * t)), s = v > 0 ? Math.min(LEAD, MOST_LEAD / v) * go : 0;
    this.lx = this.vx * s; this.lz = this.vz * s;
    this.keep = snap ? KEEP_GOING : KEEP_STILL + (KEEP_GOING - KEEP_STILL) * go;
    this.ex = p.x; this.ey = p.y; this.ez = p.z; this.fx = f.x; this.fy = f.y; this.fz = f.z;
    this.on = true;
  }

  private ahead(l: V) { return (l.x - this.ex) * this.fx + (l.y - this.ey) * this.fy + (l.z - this.ez) * this.fz; }

  score(l: Spot) {
    const d = Math.hypot(l.x - this.ex - this.lx, l.y - this.ey, l.z - this.ez - this.lz);
    const weak = this.drive > 0 ? WEAK * this.drive * Math.max(0, 1 - l.range / STREET) : 0;
    return (Math.max(0, d - l.range * 0.5) + weak) * (this.ahead(l) < -l.range * 0.6 ? 1.8 : 1) * (l.slot >= 0 ? this.keep : 1);
  }

  rise(l: Spot) {
    if (this.drive <= 0) return FADE;
    const d = Math.hypot(l.x - this.x, l.y - this.ey, l.z - this.z);
    const rate = Math.min(FADE, Math.max(SLOW, Math.max(this.speed, DRIVE) / Math.max(1, d - NEAR)));
    return FADE + (rate - FADE) * this.drive;
  }

  drop(l: Spot) { return this.go > 0.5 && this.ahead(l) < -l.range * 0.8 ? DROP : FADE; }
}
