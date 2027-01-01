export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const OLD_APEX = 1.15, OLD_RISE = 0.33, OLD_AIR = 0.66;
export const OLD_REACH = 1.22;

export interface Arc {
  apex: number; rise: number;
  v0: number; up: number; down: number;
  air: number;
}

export function arcFor(apex: number, rise: number, quicker = 1.25): Arc {
  const up = (2 * apex) / (rise * rise), down = up * quicker;
  return { apex, rise, v0: up * rise, up, down, air: rise + Math.sqrt((2 * apex) / down) };
}

export function arcAt(speed: number): Arc {
  const run = ease(0.8, 4.3, speed), fast = ease(4.3, 7.5, speed);
  return arcFor(0.5 + 0.14 * run + 0.09 * fast, 0.275 + 0.025 * run + 0.035 * fast, 1.25 - 0.12 * fast);
}

export function arcOver(base: Arc, height: number): Arc {
  const apex = clamp(height + 0.16, base.apex, OLD_APEX + 0.08);
  if (apex <= base.apex + 1e-3) return base;
  return arcFor(apex, mix(base.rise, 0.37, clamp((apex - base.apex) / 0.6, 0, 1)), 1.3);
}

export function arcAcross(base: Arc, seconds: number): Arc {
  if (seconds <= base.air + 1e-3) return base;
  const k = Math.min(seconds, OLD_AIR + 0.06) / base.air;
  return arcFor(Math.min(base.apex * k * 1.05, 1.0), base.rise * k);
}

export const FALL = 18.5;

export function gravityOf(a: Arc | null, vy: number, below: number) {
  if (!a) return FALL;
  if (vy > 0) return a.up;
  return mix(a.down, FALL, clamp(below / 1.5, 0, 1));
}

export function timeToLand(vy: number, gap: number, up: number, down: number) {
  const climb = vy > 0 ? vy / up : 0, h = Math.max(0, gap + 0.5 * Math.max(vy, 0) * climb), v = Math.min(vy, 0);
  return climb + (v + Math.sqrt(v * v + 2 * down * h)) / down;
}

export function oldHeight(t: number) {
  if (t <= 0 || t >= OLD_AIR) return 0;
  const u = (t - OLD_RISE) / OLD_RISE;
  return OLD_APEX * (1 - u * u);
}

export const COYOTE = 0.15, BUFFER = 0.18;

export const canJump = (buffer: number, grounded: boolean, jumped: boolean, air: number) =>
  buffer > 0 && (grounded || (!jumped && air < COYOTE));

export function bufferFor(vy: number, left: number | null) {
  return left !== null && vy <= 2 && left < 0.4 ? Math.max(BUFFER, left + 0.1) : BUFFER;
}

export function impactOf(drop: number, own = 0) {
  const d = Math.max(0, drop);
  if (own > 0.2) {
    const top = Math.min(own, OLD_APEX), extra = d - top;
    if (extra <= 0) return Math.sqrt(40 * (d / top));
    return Math.sqrt(40 * (d + (1 - top) * clamp(1 - extra / 2, 0, 1)));
  }
  return Math.sqrt(40 * (d <= OLD_APEX ? d * (1 / OLD_APEX) : d - (OLD_APEX - 1) * clamp(1 - (d - OLD_APEX) / 2, 0, 1)));
}

export function dragOf(drop: number) {
  const light = 0.03 * ease(0.3, 0.7, drop), mid = 0.02 * ease(1.2, 2.5, drop);
  const hard = clamp((drop - 2.6) / 1, 0, 1);
  return { slow: light + mid + hard * 0.33, time: mix(0.2, 0.5, hard), hard };
}
