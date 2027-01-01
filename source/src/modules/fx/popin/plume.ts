import type { V3 } from '../../../core/physics.ts';

interface View {
  time: number;
  camera: { position: V3; quaternion: { x: number; y: number; z: number; w: number } };
}

const END = 0.5, SPAN = 2.5;
const LEAD = 0.15, LASTS = 0.65;
const LANE = 5, CLEAR = 11;
const TOP = 30;
const EASE = 0.5;
const CUT = 120;

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class PlumeFade {
  speed = 0;
  private view: View;
  private cx = 0; private cy = 0; private cz = 0;
  private x = 0; private y = 0; private z = 0; private t = -1;
  private fx = 0; private fy = 0; private fz = -1;
  private rx = 1; private ry = 0; private rz = 0;
  private end = END; private rate = 1 / SPAN;

  constructor(view: View) { this.view = view; }

  track() {
    const { time, camera: { position: p, quaternion: q } } = this.view;
    const dt = time - this.t;
    if (this.t < 0 || dt < 0) this.speed = 0;
    else if (dt > 0) {
      const v = Math.hypot(p.x - this.x, p.y - this.y, p.z - this.z) / dt;
      this.speed = v > CUT ? 0 : this.speed + (Math.min(v, TOP) - this.speed) * (1 - Math.exp(-dt / EASE));
    }
    if (dt !== 0 || this.t < 0) { this.x = p.x; this.y = p.y; this.z = p.z; this.t = time; }
    this.cx = p.x; this.cy = p.y; this.cz = p.z;
    this.fx = -2 * (q.x * q.z + q.w * q.y); this.fy = -2 * (q.y * q.z - q.w * q.x); this.fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    this.rx = 1 - 2 * (q.y * q.y + q.z * q.z); this.ry = 2 * (q.x * q.y + q.w * q.z); this.rz = 2 * (q.x * q.z - q.w * q.y);
    this.end = END + LEAD * this.speed;
    this.rate = 1 / (SPAN + LASTS * this.speed);
  }

  at(x: number, y: number, z: number) {
    const dx = x - this.cx, dy = y - this.cy, dz = z - this.cz;
    const t = (dx * this.fx + dy * this.fy + dz * this.fz - this.end) * this.rate;
    if (t >= 1) return 1;
    const side = Math.abs(dx * this.rx + dy * this.ry + dz * this.rz);
    if (side >= CLEAR) return 1;
    const keep = smooth(t);
    return side <= LANE ? keep : keep + (1 - keep) * smooth((side - LANE) / (CLEAR - LANE));
  }
}
