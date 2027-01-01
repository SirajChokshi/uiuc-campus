import type { Model } from '../model.ts';

interface P3 { x: number; y: number; z: number }
export interface Passing { position: P3; yaw: number; speed: number; spec: { two?: unknown; l: number }; model: Model }
export interface Eye { position: P3; fov: number; aspect: number; matrixWorld: { elements: ArrayLike<number> } }

const MOVING = 5;
const SPAN = 6, STEP = 0.5;
const STANDING = 0.9, DRIVING = 1.1;
const CLOSE = 0.5;
const SLACK = 0.25;
const AHEAD = 0.8;
const TURNING = 0.35;
const SETTLE = 1.5;

export class DetailGate {
  private on = false;
  private reach: number;
  private x = 0; private z = 0; private at = NaN;
  private vx = 0; private vz = 0;
  private hx = 0; private hz = 0; private calm = 0;
  private due = new Set<Model>();
  private exempt: (m: Model) => boolean;

  constructor(reach: number, exempt: (m: Model) => boolean = () => false) { this.reach = reach; this.exempt = exempt; }

  follow(riding: { model?: Model } | null | undefined, cars: readonly Passing[], eye: Eye, now: number) {
    this.due.clear(); this.on = false;
    const p = eye.position, dt = now - this.at;
    if (!riding || !(dt > 0 && dt < 2)) { this.vx = this.vz = this.hx = this.hz = 0; this.calm = now + SETTLE; }
    else {
      const vx = (p.x - this.x) / dt, vz = (p.z - this.z) / dt;
      if (vx * vx + vz * vz > 80 * 80) { this.vx = this.vz = 0; this.calm = now + SETTLE; }
      else {
        const k = 1 - Math.exp(-dt * 3);
        this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
      }
    }
    this.x = p.x; this.z = p.z; this.at = now;
    if (!riding) return;
    const sp = Math.hypot(this.vx, this.vz);
    if (sp < MOVING) { this.hx = this.hz = 0; return; }
    const hx = this.vx / sp, hz = this.vz / sp;
    if ((this.hx || this.hz) && Math.abs(this.hx * hz - this.hz * hx) / dt > TURNING) this.calm = now + SETTLE;
    this.hx = hx; this.hz = hz;
    const E = eye.matrixWorld.elements, n = Math.hypot(E[8], E[10]);
    if (now < this.calm || n < 0.3) return;
    const fx = -E[8] / n, fz = -E[10] / n;
    if (fx * hx + fz * hz < AHEAD) return;
    const half = Math.atan(Math.tan((eye.fov * Math.PI) / 360) * eye.aspect);
    const edge = Math.cos(Math.min(Math.PI / 2, half + SLACK));
    this.on = true;
    if (riding.model) this.due.add(riding.model);
    for (const v of cars) {
      const m = v.model;
      if (!m.stream || m.stream.state !== 'idle' || this.due.has(m)) continue;
      const q = v.position, rx = q.x - p.x, ry = q.y - p.y, rz = q.z - p.z;
      if (rx * rx + rz * rz > 400 * 400) continue;
      const s = v.spec, fine = this.reach * (s.two ? 0.45 : s.l > 7 ? 1.5 : 1) * m.detail * (m.dense?.near ?? 1);
      const own = v.speed || 0, moves = Math.abs(own) > 0.5;
      const ux = (moves ? -Math.sin(v.yaw) * own : 0) - this.vx, uz = (moves ? -Math.cos(v.yaw) * own : 0) - this.vz;
      if (shows(rx, ry, rz, ux, uz, fine * (moves ? DRIVING : STANDING), fine * CLOSE, fx, fz, edge)) this.due.add(m);
    }
  }

  admits(m: Model) { return !this.on || m.stream?.state !== 'idle' || this.due.has(m) || this.exempt(m); }
}

export function shows(rx: number, ry: number, rz: number, ux: number, uz: number, reach: number, close: number, fx: number, fz: number, edge: number) {
  const uu = ux * ux + uz * uz, b = rx * ux + rz * uz, c = rx * rx + ry * ry + rz * rz - reach * reach;
  let t0 = 0, t1 = SPAN;
  if (uu < 1e-6) { if (c > 0) return false; t1 = 0; }
  else {
    const disc = b * b - uu * c;
    if (disc < 0) return false;
    const w = Math.sqrt(disc);
    t0 = Math.max(0, (-b - w) / uu); t1 = Math.min(SPAN, (-b + w) / uu);
    if (t0 > t1) return false;
  }
  const steps = Math.ceil((t1 - t0) / STEP);
  for (let i = 0; i <= steps; i++) {
    const t = steps ? t0 + ((t1 - t0) * i) / steps : t0, x = rx + ux * t, z = rz + uz * t, h = Math.hypot(x, z);
    if (h * h + ry * ry < close * close || x * fx + z * fz > edge * h) return true;
  }
  return false;
}
