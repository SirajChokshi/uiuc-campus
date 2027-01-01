import type { XZ } from '../../../core/data.ts';

let hint = 0;
export function segOf(ss: Float64Array, s: number) {
  let lo = 0, hi = ss.length - 2;
  if (hi <= 0) return 0;
  const h = hint;
  if (h <= hi) {
    if (h === 0 || ss[h] <= s) {
      if (h === hi || !(ss[h + 1] <= s)) return h;
      if (h + 1 === hi || !(ss[h + 2] <= s)) return (hint = h + 1);
      lo = h + 2;
    } else hi = h - 1;
  }
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ss[m] <= s) lo = m; else hi = m - 1; }
  return (hint = lo);
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function turnOf(a: number, least: number) {
  return a > 1e-9 - least && a < least - 1e-9 ? a : wrap(a);
}

export function bends(xs: number[], zs: number[], n: number, loop: boolean, least: number) {
  const ix = (i: number) => (loop ? ((i % n) + n) % n : i < 0 ? 0 : i > n ? n : i);
  const ahead = new Float64Array(xs.length + 3), out = new Array<number>(xs.length);
  for (let i = -3; i < xs.length; i++) { const a = ix(i), b = ix(i + 3); ahead[i + 3] = Math.atan2(zs[b] - zs[a], xs[b] - xs[a]); }
  for (let i = 0; i < xs.length; i++) out[i] = !loop && (i < 2 || i > n - 2) ? 0 : turnOf(ahead[i + 3] - ahead[i], least);
  return out;
}

export function unfold(pts: XZ[]): XZ[] {
  const n = pts.length, X = new Float64Array(n), Z = new Float64Array(n), next = new Int32Array(n);
  for (let i = 0; i < n; i++) { X[i] = pts[i][0]; Z[i] = pts[i][1]; next[i] = i + 1; }
  const made = new Map<number, XZ>(), win = new Int32Array(16);
  let len = n, at = 0;
  for (let i = 0; i < len - 3; i++, at = next[at]) {
    const b = next[at], ax = X[at], az = Z[at], rx = X[b] - ax, rz = Z[b] - az;
    const m = Math.min(len - 1 - (i + 2), 13);
    for (let k = 0, q = next[b]; k <= m; k++, q = next[q]) win[k] = q;
    for (let k = Math.min(m - 1, 12); k >= 0; k--) {
      const c = win[k], cx = X[c], cz = Z[c];
      if (Math.abs(cx - ax) > 30 || Math.abs(cz - az) > 30) continue;
      const e = win[k + 1], sx = X[e] - cx, sz = Z[e] - cz, den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      X[b] = ax + rx * t; Z[b] = az + rz * t; next[b] = e;
      made.set(b, [X[b], Z[b]]);
      len -= k + 1;
      break;
    }
  }
  if (!made.size) return pts.slice();
  const out: XZ[] = [];
  for (let q = 0, i = 0; i < len; i++, q = next[q]) out.push(made.get(q) ?? pts[q]);
  return out;
}
