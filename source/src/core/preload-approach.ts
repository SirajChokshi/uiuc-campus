
export interface Mover { position: { x: number; z: number }; mode?: string }

const EVERY = 0.25, JUMP = 40;
const STRIDES = 6;
const RECALL = 4;

export class Motion {
  x = 0; z = 0; vx = 0; vz = 0; speed = 0;
  peak = 0;
  still = 0;
  riding = false;
  private slowing = 0;
  private at = -Infinity;
  private sx = 0; private sz = 0;

  sample(m: Mover, t: number) {
    const { x, z } = m.position, dt = t - this.at, dx = x - this.sx, dz = z - this.sz;
    this.x = x; this.z = z;
    const riding = m.mode === 'drive' || m.mode === 'ride';
    if (dt < 0 || Math.hypot(dx, dz) > JUMP + this.speed * Math.max(0, dt) || riding !== this.riding) {
      this.riding = riding; this.vx = this.vz = this.speed = this.peak = this.still = this.slowing = 0;
      this.at = t; this.sx = x; this.sz = z;
      return;
    }
    if (dt < EVERY) return;
    const k = Math.min(1, dt / 0.6), before = this.speed;
    this.vx += (dx / dt - this.vx) * k; this.vz += (dz / dt - this.vz) * k;
    this.speed = Math.hypot(this.vx, this.vz);
    this.peak = Math.max(this.speed, this.peak - (this.peak * dt) / RECALL);
    this.still = this.speed < 1 ? this.still + dt : 0;
    this.slowing = this.speed < before - 0.5 * dt ? this.slowing + dt : 0;
    this.at = t; this.sx = x; this.sz = z;
  }

  closing(x: number, z: number) {
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    return d < 1e-3 ? this.speed : (dx * this.vx + dz * this.vz) / d;
  }

  eta(x: number, z: number) {
    const c = this.closing(x, z);
    return c > 0.5 ? Math.hypot(x - this.x, z - this.z) / c : Infinity;
  }

  get pullingUp() {
    if (!this.riding) return false;
    if (this.still >= 1.5) return true;
    return this.slowing >= 0.5 && this.speed < 7 && this.peak - this.speed > 5;
  }

  get passing() { return this.riding && !this.pullingUp; }
}

const motions = new WeakMap<object, Motion>();
export function motionOf(key: object, m: Mover, t: number) {
  let q = motions.get(key);
  if (!q) motions.set(key, (q = new Motion()));
  q.sample(m, t);
  return q;
}

export interface Reach {
  near: number;
  far: number;
  lead: number;
  park: number;
  slack: number;
}

export function approaching(m: Motion, x: number, z: number, r: Reach, was = false, d = Math.hypot(x - m.x, z - m.z)) {
  const slack = was ? r.slack : 0;
  if (m.riding) return d < r.park + slack && (was || m.pullingUp);
  if (d < r.near + slack) return true;
  if (d >= r.far + slack) return false;
  const c = m.closing(x, z);
  if (was) return c > -1.5 || d < r.near * 2;
  return c > 0.8 && c > m.speed * 0.35 && d - r.near < c * r.lead;
}

export interface Heading {
  far: number;
  hold: number;
  cone: number;
  miss: number;
  gain?: number;
  around?: number;
}

export class Intent {
  on = false;
  private held = 0; private off = 0; private at = -Infinity;
  private trail: [number, number, number][] = [];
  private walked = 0; private px = 0; private pz = 0;

  judge(m: Motion, x: number, z: number, d: number, t: number, h: Heading) {
    const dt = Math.min(1, Math.max(0, t - this.at));
    this.at = t;
    const dx = x - m.x, dz = z - m.z, len = Math.hypot(dx, dz) || 1;
    const cos = m.speed > 0.8 ? (dx * m.vx + dz * m.vz) / (len * m.speed) : 0;
    const toward = !m.riding && d < h.far + h.hold * m.speed && cos > 0 && (cos >= h.cone || len * Math.sqrt(Math.max(0, 1 - cos * cos)) < h.miss);
    const closing = this.closing(m, d, t, h);
    if (toward || closing) { this.held += dt; this.off = 0; } else { this.off += dt; if (this.off > 1) this.held = 0; }
    if (!this.on && (this.held >= h.hold || closing) && d < h.far) this.on = true;
    else if (this.on && (d > h.far + 30 || (this.off > 6 && (cos < -0.3 || m.passing)))) this.drop();
    return this.on;
  }
  private closing(m: Motion, d: number, t: number, h: Heading) {
    if (h.gain === undefined && h.around === undefined) return false;
    const T = this.trail, last = T[T.length - 1], step = last ? Math.hypot(m.x - this.px, m.z - this.pz) : 0;
    if (m.riding || d > h.far + 30) { T.length = 0; return false; }
    if (last && (t < last[0] || step > JUMP + Math.max(0, t - last[0]) * 10)) T.length = 0;
    else if (last && t === last[0] && !step) return false;
    if (T.length) this.walked += step;
    this.px = m.x; this.pz = m.z;
    T.push([t, d, this.walked]);
    while (T.length > 2 && t - T[1][0] >= h.hold && this.walked - T[1][2] >= STRIDES) T.shift();
    const [t0, d0, w0] = T[0], gained = d0 - d, went = this.walked - w0;
    if (h.around !== undefined && d < h.around && gained > -1) return true;
    return h.gain !== undefined && went > 2.5 && (t - t0 >= h.hold * 0.9 || went >= STRIDES) && gained > went * h.gain;
  }
  drop() { this.on = false; this.held = this.off = 0; this.trail.length = 0; }
}
