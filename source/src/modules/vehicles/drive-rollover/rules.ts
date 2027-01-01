
export const clamp = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
export const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a));

export const LEFT = 0, RIGHT = 1, ROOF = 2;

export const HARD = 15;
const WORST = 28;

export function faceDown(up: number, right: number) {
  if (up < -0.55) return ROOF;
  if (up < 0.5 && Math.abs(right) > 0.75) return right < 0 ? RIGHT : LEFT;
  return -1;
}

export function toppleOf(fall: number, pace: number, spin: number, tough = 1) {
  const hit = Math.hypot(Math.max(0, fall), Math.min(8, Math.abs(spin)) * 0.7);
  const k = 0.4 + 0.4 * ramp(1.5, 10, hit) + 0.2 * ramp(4, 25, pace);
  return clamp(k * Math.sqrt(clamp(tough, 0.5, 1.3)));
}

export const gather = (had: number, more: number) => Math.min(1, Math.max(had, more) + 0.4 * Math.min(had, more));

export const scrapeOf = (pace: number, run: number, soft = false) => (0.3 + 0.7 * ramp(2, 18, pace)) * (0.35 + 0.65 * ramp(0, 8, run)) * (soft ? 0.55 : 1);

export const flankDent = (k: number) => 0.22 + 0.3 * k;

export function landingOf(fall: number, air: number, rough = 0) {
  if (!(fall > HARD) || air < 0.6) return 0;
  return clamp(0.15 + 0.85 * ramp(HARD, WORST, fall) + 0.1 * clamp(rough));
}

export const wheelBlow = (k: number) => 0.58 + 0.26 * k;

export function leadCorner(nose: number, cant: number, id: number) {
  const rear = nose > 0.06 ? 2 : 0;
  const right = Math.abs(cant) > 0.03 ? cant < 0 : (id & 1) === 1;
  return rear + (right ? 1 : 0);
}
