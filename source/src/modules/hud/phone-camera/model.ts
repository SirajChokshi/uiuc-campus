import { frameRect } from './types.ts';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const wrap = (i: number, n: number) => (n > 0 ? ((i % n) + n) % n : 0);

export interface Aspect { id: string; ratio: number }
export const ASPECTS: readonly Aspect[] = [
  { id: '4:3', ratio: 4 / 3 },
  { id: '1:1', ratio: 1 },
  { id: '16:9', ratio: 16 / 9 },
  { id: '3:4', ratio: 3 / 4 },
];

export interface Filter { id: string; name: string; css: string }
export const FILTERS: readonly Filter[] = [
  { id: 'original', name: 'Original', css: '' },
  { id: 'vivid', name: 'Vivid', css: 'saturate(1.22) contrast(1.07)' },
  { id: 'warm', name: 'Warm', css: 'sepia(0.16) saturate(1.12) contrast(1.03)' },
  { id: 'cool', name: 'Cool', css: 'invert(1) sepia(0.14) invert(1) brightness(1.05) saturate(1.08) contrast(1.03)' },
  { id: 'dramatic', name: 'Dramatic', css: 'contrast(1.16) saturate(0.88) brightness(0.96)' },
  { id: 'faded', name: 'Faded', css: 'sepia(0.1) contrast(0.9) saturate(0.9) brightness(1.05)' },
  { id: 'mono', name: 'Mono', css: 'grayscale(1) contrast(1.08)' },
  { id: 'noir', name: 'Noir', css: 'grayscale(1) contrast(1.35) brightness(0.94)' },
];

export const FILL = 0.82;

export interface Rect { x: number; y: number; w: number; h: number }

export function shotRect(w: number, h: number, aspect: number, center?: readonly [number, number], fill = FILL): Rect {
  const r = frameRect(w, h, aspect, fill);
  const cx = Number(center?.[0]), cy = Number(center?.[1]);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return r;
  return { x: clamp(cx * w - r.w / 2, 0, Math.max(0, w - r.w)), y: clamp(cy * h - r.h / 2, 0, Math.max(0, h - r.h)), w: r.w, h: r.h };
}

export interface Box { left: number; top: number; width: number; height: number }

export function viewIn(canvas: Box, outer: Box, width: number): Rect {
  const k = width > 0 && outer.width > 0 ? outer.width / width : 1;
  return { x: (canvas.left - outer.left) / k, y: (canvas.top - outer.top) / k, w: canvas.width / k, h: canvas.height / k };
}


export const ZOOM_MIN = 0.5, ZOOM_MAX = 5;
export const ZOOMS: readonly number[] = [0.5, 1, 2, 5];
export const clampZoom = (z: number) => (Number.isFinite(z) ? clamp(z, ZOOM_MIN, ZOOM_MAX) : 1);

export function zoomStop(z: number) {
  let i = 0;
  for (let k = 1; k < ZOOMS.length; k++) if (z >= ZOOMS[k] - 0.05) i = k;
  return i;
}

export function zoomLabel(i: number, z: number) {
  const on = zoomStop(z) === i, v = Math.round((on ? z : ZOOMS[i]) * 10) / 10;
  const s = String(v);
  return on ? `${s.replace(/^0/, '')}×` : s.replace(/^0/, '');
}

const ZOOM_RATE = 1.5;
const ZOOM_TAP = 0.16;

export class Zoom {
  value = 1;
  target = 1;
  private held = 0;

  reset(z = 1) { this.value = this.target = clampZoom(z); this.held = 0; }
  to(z: number) { this.target = clampZoom(z); }
  by(log: number) { this.to(this.target * Math.exp(log)); }
  tap(dir: number) { this.by(dir * ZOOM_TAP); this.held = 0; }
  wheel(dy: number, pinch = false) { if (Number.isFinite(dy)) this.by(-clamp(dy, -240, 240) * (pinch ? 0.01 : 0.0022)); }

  step(dt: number, push: number, instant = false, analog = false) {
    if (!(dt > 0)) return false;
    if (push) {
      this.held += dt;
      if (analog || this.held > 0.12) this.by(push * ZOOM_RATE * dt);
    } else this.held = 0;
    if (this.value === this.target) return false;
    const a = Math.log(this.value), b = Math.log(this.target);
    this.value = instant || Math.abs(b - a) < 0.004 ? this.target : Math.exp(a + (b - a) * (1 - Math.exp(-dt * 14)));
    return true;
  }
}


export interface Feel { gain: number; flip: boolean; stickX: number; stickY: number }
export const FEEL: Feel = { gain: 1, flip: false, stickX: 1, stickY: 1 };

const KEY_X = 1.5, KEY_Y = 1.0, STICK_X = 2.2, STICK_Y = 1.5;
const DRAG = 0.0022;
const SELFIE_GAIN = 0.6;

export function deadZone(x = 0, y = 0, dead = 0.15): [number, number] {
  const m = Math.hypot(x, y);
  if (!(m > dead)) return [0, 0];
  const k = Math.min(1, (m - dead) / Math.max(0.1, 0.95 - dead)) / m;
  return [x * k, y * k];
}

export class Aim {
  yaw = 0;
  pitch = 0;
  selfie = false;
  private ramp = 0;

  reset() { this.ramp = 0; this.yaw = this.pitch = 0; }

  drag(dx: number, dy: number, f: Feel = FEEL) {
    const k = DRAG * f.gain * (this.selfie ? SELFIE_GAIN : 1);
    this.yaw = -clamp(dx, -400, 400) * k;
    this.pitch = -clamp(dy, -400, 400) * k * (f.flip ? -1 : 1) * (this.selfie ? -1 : 1);
    return this;
  }

  step(dt: number, kx: number, ky: number, sx: number, sy: number, f: Feel = FEEL) {
    this.yaw = this.pitch = 0;
    if (!(dt > 0)) return this;
    const z = this.selfie ? SELFIE_GAIN : 1;
    if (kx || ky) {
      this.ramp = Math.min(1, this.ramp + dt / 0.45);
      const e = (0.3 + 0.7 * this.ramp * this.ramp * (3 - 2 * this.ramp)) * (kx && ky ? Math.SQRT1_2 : 1) * dt * z;
      this.yaw -= kx * KEY_X * e;
      this.pitch -= ky * KEY_Y * e;
    } else this.ramp = 0;
    const m = Math.hypot(sx, sy);
    if (m > 0) {
      const c = (0.25 + 0.75 * Math.min(1, m) ** 1.6) * dt * z;
      const level = 1 - 0.6 * clamp((Math.abs(sx) / m - 0.7) / 0.25, 0, 1) * (1 - clamp((Math.abs(sy) - 0.3) / 0.3, 0, 1));
      this.yaw -= sx * STICK_X * c * f.stickX;
      this.pitch -= sy * STICK_Y * c * f.stickY * level;
    }
    if (this.selfie) this.pitch = -this.pitch || 0;
    return this;
  }
}


export function poseLabel(s: string, i = 0) {
  const t = String(s ?? '').trim();
  if (!t) return `Pose ${i + 1}`;
  if (/\s/.test(t) || /^[A-Z]/.test(t)) return t;
  const w = t.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export interface Kept { aspect: string; grid: boolean }
export function kept(v: unknown): Kept {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Kept>;
  return { aspect: ASPECTS.some((a) => a.id === o.aspect) ? o.aspect! : ASPECTS[0].id, grid: o.grid !== false };
}
