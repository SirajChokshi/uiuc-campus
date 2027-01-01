const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const LAUNCH = 7.9;
export const APEX = 1.15, AIRTIME = 0.66;
const RISE = 28, HANG = 13, FALL = 35, BAND = 2.2;
const REFERENCE = 20;

export function gravity(vy: number, jumped: boolean) {
  if (!jumped) return 26;
  const k = clamp((Math.abs(vy) - BAND * 0.4) / (BAND * 0.6), 0, 1);
  return HANG + ((vy > 0 ? RISE : FALL) - HANG) * k;
}

export function impactOf(drop: number) {
  const d = Math.max(0, drop);
  return Math.sqrt(2 * REFERENCE * (d <= APEX ? d * (1 / APEX) : d - (APEX - 1) * clamp(1 - (d - APEX) / 2, 0, 1)));
}

export const COYOTE = 0.15, BUFFER = 0.18;

export const canJump = (buffer: number, grounded: boolean, jumped: boolean, airTime: number) =>
  buffer > 0 && (grounded || (!jumped && airTime < COYOTE));

export function bufferFor(vy: number, gap: number | null, g: number) {
  if (gap === null || vy > 2) return BUFFER;
  const t = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, gap))) / g;
  return t < 0.32 ? Math.max(BUFFER, t + 0.08) : BUFFER;
}

export function recovery(impact: number) {
  const hard = clamp((impact - 10) / 3, 0, 1);
  return { hard, slow: hard * 0.75, time: hard ? 0.35 + hard * 0.2 : 0 };
}
