
export const ZOOM_MIN = 0.5, ZOOM_MAX = 5;
export const REAR_FOV = 54;
const WIDEST = 100, NARROWEST = 8;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const DEG = Math.PI / 180;

export const clampZoom = (z: number, was = 1) => (Number.isFinite(z) ? clamp(z, ZOOM_MIN, ZOOM_MAX) : was);

export function fovAt(base: number, zoom: number, free = false) {
  const z = free && zoom > 0 ? zoom : clampZoom(zoom);
  return clamp((2 * Math.atan(Math.tan((base * DEG) / 2) / z)) / DEG, NARROWEST, WIDEST);
}

export const selfieZoom = (z: number) => (z > 1 ? Math.pow(z, 0.55) : Math.pow(z, 0.8));

export const aimGain = (zoom: number) => 1 / clampZoom(zoom);

export class Zoom {
  want = 1;
  now = 1;
  set(z: number) { this.want = clampZoom(z, this.want); }
  snap() { this.now = this.want; }
  step(dt: number) {
    if (this.now === this.want || !(dt > 0)) return this.now;
    const a = Math.log(this.now), b = Math.log(this.want);
    this.now = Math.abs(b - a) < 0.002 ? this.want : Math.exp(a + (b - a) * damp(11, dt));
    return this.now;
  }
}

export interface Range { yaw: number; low: number; high: number }
export const FOOT: Range = { yaw: Infinity, low: -1.3, high: 1.3 };
export const CABIN: Range = { yaw: 2.3, low: -0.75, high: 0.6 };
export const BARS: Range = { yaw: 2.0, low: -0.8, high: 1.0 };
export const SELFIE: Range = { yaw: 0.6, low: -0.25, high: 0.35 };

const MOST = 1.5;

export class Aim {
  yaw = 0; pitch = 0;
  toYaw = 0; toPitch = 0;
  range: Range = FOOT;

  reset(range: Range, yaw = 0, pitch = 0) {
    this.range = range;
    this.yaw = this.toYaw = this.fit(yaw);
    this.pitch = this.toPitch = clamp(pitch, range.low, range.high);
  }
  private fit(y: number) { return Number.isFinite(this.range.yaw) ? clamp(y, -this.range.yaw, this.range.yaw) : wrap(y); }

  turn(yaw: number, pitch: number, gain = 1) {
    if (Number.isFinite(yaw)) this.toYaw = this.fit(this.toYaw + clamp(yaw * gain, -MOST, MOST));
    if (Number.isFinite(pitch)) this.toPitch = clamp(this.toPitch + clamp(pitch * gain, -MOST, MOST), this.range.low, this.range.high);
  }

  step(dt: number, rate = 16) {
    if (!(dt > 0)) return;
    const k = damp(rate, dt), free = !Number.isFinite(this.range.yaw);
    const d = free ? wrap(this.toYaw - this.yaw) : this.toYaw - this.yaw, p = this.toPitch - this.pitch;
    this.yaw = Math.abs(d) < 1e-5 ? this.toYaw : this.fit(this.yaw + d * k);
    this.pitch = Math.abs(p) < 1e-5 ? this.toPitch : this.pitch + p * k;
  }
}

export class Glide {
  y = 0;
  private live = false;
  reset() { this.live = false; }
  step(y: number, dt: number, rate = 12) {
    if (!this.live || Math.abs(y - this.y) > 1.5) { this.live = true; this.y = y; }
    else if (dt > 0) this.y = clamp(this.y + (y - this.y) * damp(rate, dt), y - 0.35, y + 0.35);
    return this.y;
  }
}

export class Arm {
  now = 0;
  private live = false;
  reset() { this.live = false; }
  step(room: number, dt: number) {
    if (!this.live || room < this.now) { this.live = true; this.now = room; }
    else if (dt > 0) this.now += (room - this.now) * damp(5, dt);
    return this.now;
  }
}

export interface Spread { left: number; right: number; up: number; down: number; fore: number }
export interface Fit { span: number; at: number;   across: number }

const TALLEST = 1.55;

export function selfieFit(aspect: number, spread?: Spread | null, zoom = 1, arm = 1): Fit {
  const a = clamp(aspect || 4 / 3, 0.5, 2.4);
  let span = a >= 1 ? 0.47 - 0.02 * clamp((a - 1) / 0.8, 0, 1) : 0.47 + 0.09 * clamp((1 - a) / 0.3, 0, 1);
  let at = a >= 1 ? 0.36 + 0.05 * clamp((a - 1) / 0.8, 0, 1) : 0.36 - 0.02 * clamp((1 - a) / 0.3, 0, 1);
  let across = 0.5;
  if (spread) {
    const near = arm / Math.max(arm - spread.fore, arm * 0.7);
    const top = Math.max(span * at, spread.up * near), low = Math.max(span * (1 - at), spread.down);
    const l = spread.left * near, r = spread.right * near;
    span = Math.max(top + low, Math.min((l + r) / a, TALLEST));
    at = (top + (span - top - low) * 0.3) / span;
    const half = (span * a) / 2;
    const off = l + r >= 2 * half ? (r - l) / 2 : clamp(0, r - half, half - l);
    across = clamp(0.5 - off / (2 * half), 0.28, 0.72);
  }
  const z = selfieZoom(zoom);
  const mid = clamp((z - 1) / 1.4, 0, 1) * 0.7;
  return { span: span / z, at: at + (0.5 - at) * mid, across: across + (0.5 - across) * mid };
}

export const selfieArm = (arm: number, aspect: number, spread?: Spread | null) =>
  spread ? clamp(arm + (selfieFit(aspect, spread, 1, arm + 0.5).span - 0.5) * 0.9, arm, 1.6) : arm;
