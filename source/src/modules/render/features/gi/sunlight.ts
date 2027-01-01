import { CELL, WIDE } from './grid.ts';

export function sweep(top: Float32Array, lit: Float32Array, L: readonly number[]) {
  const alongX = Math.abs(L[0]) >= Math.abs(L[2]);
  const major = Math.max(Math.abs(alongX ? L[0] : L[2]), 1e-4), minor = alongX ? L[2] : L[0];
  const sign = (alongX ? L[0] : L[2]) >= 0 ? 1 : -1;
  const drift = minor / major, drop = (CELL * Math.max(L[1], 0.05)) / major;
  const A = alongX ? 1 : WIDE, B = alongX ? WIDE : 1;
  const whole = Math.floor(drift), part = drift - whole, rest = 1 - part;
  const lo = Math.min(WIDE, Math.max(0, -whole)), hi = Math.max(lo, Math.min(WIDE, WIDE - 1 - whole));
  const start = (sign > 0 ? WIDE - 1 : 0) * A, step = -sign * A, shift = whole * B;
  for (let b = 0; b < WIDE; b++) lit[start + b * B] = top[start + b * B];
  for (let s = 1; s < WIDE; s++) {
    const at = start + s * step, prev = at - step;
    const near = lit[prev] * rest + lit[prev] * part - drop, end = lit[prev + (WIDE - 1) * B];
    const far = end * rest + end * part - drop;
    for (let b = 0; b < lo; b++) { const k = at + b * B, y = top[k]; lit[k] = near > y ? near : y; }
    for (let b = lo; b < hi; b++) {
      const k = at + b * B, p = prev + b * B + shift, from = lit[p] * rest + lit[p + B] * part - drop, y = top[k];
      lit[k] = from > y ? from : y;
    }
    for (let b = hi; b < WIDE; b++) { const k = at + b * B, y = top[k]; lit[k] = far > y ? far : y; }
  }
}
