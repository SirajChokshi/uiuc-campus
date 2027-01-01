
import { lerp, type Line } from '../../util.ts';

const CLEAR = 0.5;

function turn(L: Line, k: number) {
  const a = L.p[k - 1], b = L.p[k], c = L.p[k + 1];
  const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
  const l = Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1;
  return ux * vx + uz * vz < 0 ? 1 : Math.abs(ux * vz - uz * vx) / l;
}

function pinches(L: Line, s: number) {
  for (let k = Math.max(1, L.seg(s - CLEAR)); k < L.p.length - 1 && L.s[k] <= s + CLEAR; k++) if (L.s[k] >= s - CLEAR && turn(L, k) > 0.002) return true;
  return false;
}

function clearOf(L: Line, s: number, lo: number, hi: number) {
  let best = s, gap = Infinity;
  for (let k = L.seg(lo); k < L.p.length - 1 && L.s[k] < hi; k++) {
    const a = Math.max(lo, L.s[k] + CLEAR), b = Math.min(hi, L.s[k + 1] - CLEAR);
    if (b < a) continue;
    const c = Math.min(b, Math.max(a, s));
    if (Math.abs(c - s) < gap) { gap = Math.abs(c - s); best = c; }
  }
  return best;
}

export function pieceCuts(L: Line, a: number, b: number, n: number): number[] {
  const out = [a], reach = ((b - a) / n) * 0.4;
  for (let i = 1; i < n; i++) {
    const s = lerp(a, b, i / n);
    out.push(pinches(L, s) ? clearOf(L, s, s - reach, s + reach) : s);
  }
  out.push(b);
  return out;
}
