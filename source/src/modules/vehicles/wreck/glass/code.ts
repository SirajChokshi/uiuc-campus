



export const FRONT = 0, REAR = 1, FL = 2, FR = 3, RL = 4, RR = 5;
export const WEB_MOST = 0.95;
export const CRAZE_MOST = 0.9;
export const FOCUS = 0.3;
export const INSET = 1.5;

const q = (x: number, n: number) => Math.round(Math.min(1, Math.max(0, x)) * n);
const unit = (x: number) => x * 0.5 + 0.5;

export const codeScreen = (web: number, second: number, inside: boolean, topA: number, topB: number) =>
  (web > 0 ? Math.max(1, q(web, 127)) : 0) + 128 * q(second, 31) + 4096 * (inside ? 1 : 0) + 8192 * (q(topA, 15) + 16 * q(topB, 15));

export const codePane = (craze: number, open: number, from: number, focus: number) =>
  (craze > 0 ? Math.max(1, q(craze, 63)) : 0) + 64 * (open > 0 ? Math.max(1, q(open, 31)) : 0) + 2048 * q(unit(from), 15) +
  32768 * (Number.isNaN(focus) ? 0 : 1 + q((focus + 10) / 20, 126));

export const codeWebs = (ax: number, ay: number, bx: number, by: number) => q(unit(ax), 31) + 32 * q(unit(ay), 31) + 1024 * q(unit(bx), 31) + 32768 * q(unit(by), 31);

export const codeSplit = (split: number, footA: number, footB: number) => q((split + 10) / 20, 1023) + 1024 * (q(footA, 15) + 16 * q(footB, 15));
