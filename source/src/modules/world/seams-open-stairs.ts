
import { GOING } from './grading.ts';
import type { Run } from './terraces.ts';

const OVER = 0.1, TREAD = 0.04;
const LAND = 0.7;
const STEP = 0.1;

export function proud(runs: readonly Run[], len: number, lo: number, low: (u: number) => number) {
  let sum = 0, n = 0;
  for (let u = 0; u <= len; u += 0.25, n++) {
    let y = lo;
    for (const r of runs) if (u >= r.from) y = r.y + Math.min(r.n, Math.floor((u - r.from) / r.going) + 1) * r.rise;
    sum += Math.max(0, y - low(u));
  }
  return sum / n;
}

export function hugGround(was: Run[], n: number, r: number, lo: number, len: number, u0: number, u1: number, high: (u: number) => number, low: (u: number) => number, railed = false): Run[] {
  const room = u1 - u0;
  if (n < 4 || room < 5 || room < n * GOING * 1.6) return was;
  const N = Math.ceil(len / STEP), env = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) env[i] = Math.max(i ? env[i - 1] : -Infinity, high(Math.min(len, i * STEP)));
  const clear = (y: number) => { for (let i = 0; i <= N; i++) if (env[i] > y) return i * STEP; return len; };

  const before = proud(was, len, lo, low);
  let best = was, score = before - 0.04;
  for (const m of railed ? [4, 3] : [3, 2, 1]) {
    const groups = Math.ceil(n / m), each = Array.from({ length: groups }, (_, i) => Math.floor(n / groups) + (i < n % groups ? 1 : 0));
    const treads = each.reduce((s, k) => s + k - 1, 0), need = treads * GOING + (groups - 1) * LAND;
    if (groups < 2 || need > room) continue;
    const runs: Run[] = [];
    let y = lo;
    for (const k of each) { runs.push({ from: 0, n: k, going: GOING, rise: r, y }); y += k * r; }
    const span = (q: Run) => (q.n - 1) * GOING;
    let limit = u1;
    for (let i = groups - 1; i >= 0; i--) {
      const q = runs[i];
      let at = Math.min(limit - span(q), clear(q.y + OVER));
      for (let k = 0; k < q.n - 1; k++) at = Math.min(at, clear(q.y + (k + 1) * r + TREAD) - (k + 1) * GOING);
      q.from = at;
      limit = at - LAND;
    }
    let least = Math.min(u0, 0.15);
    for (const q of runs) { q.from = Math.max(q.from, least); least = q.from + span(q) + LAND; }
    const last = runs[groups - 1];
    if (last.from + span(last) > u1 + 1e-6) continue;
    const v = proud(runs, len, lo, low) + groups * 0.006;
    if (v < score) { best = runs; score = v; }
  }
  return best;
}

export function partBank(w: Float32Array, h: ArrayLike<number>, step: number) {
  let open = 0, shut = 0;
  for (let i = 0; i < w.length; i++) if (h[i] >= 0.08) { if (w[i]) open++; else shut++; }
  if (!shut || open * step < 4 || shut > open) return false;
  for (let i = 0; i < w.length; i++) if (!w[i] && h[i] < 0.08) w[i] = 0.6;
  for (let i = 1; i < w.length; i++) w[i] = Math.min(w[i], Math.max(w[i] ? 0.4 : 0, w[i - 1] + step * 0.8));
  for (let i = w.length - 2; i >= 0; i--) w[i] = Math.min(w[i], Math.max(w[i] ? 0.4 : 0, w[i + 1] + step * 0.8));
  return true;
}
