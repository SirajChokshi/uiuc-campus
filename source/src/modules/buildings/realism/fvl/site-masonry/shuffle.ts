

interface Course { y: number; h: number; cuts: number[] }
export const CHOICES = 8;

export interface Shuffle {
  y0: number; rows: number;
  across: number; per: number; up: number;
  phase: number[];
  size: number; slides: number[];
}

const wrap = (v: number) => v - Math.floor(v);
const gap = (a: number, b: number) => { const d = wrap(a - b); return Math.min(d, 1 - d); };
const near = (x: number, b: number[]) => { let d = 1; for (const y of b) d = Math.min(d, gap(x, y)); return d; };
const meets = (a: number[], b: number[], by: number, tol: number) => a.filter((x) => near(x + by, b) < tol).length / Math.max(a.length, b.length);
function mean(vals: number[], per: number) {
  let x = 0, y = 0;
  for (const v of vals) { x += Math.cos(2 * Math.PI * v * per); y += Math.sin(2 * Math.PI * v * per); }
  const m = wrap(Math.atan2(y, x) / (2 * Math.PI)); return m > 0.999 ? 0 : m / per;
}
const mix = (a: number, b: number) => { let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

function shared(rows: number[][], per: number, tol: number) {
  const at = (x: number) => wrap(x * per) / per;
  let best = 0, most = -1;
  for (const x of rows[0]) {
    const hits = rows.reduce((a, c) => a + c.filter((y) => gap(at(y) * per, at(x) * per) / per < tol).length, 0);
    if (hits > most) { most = hits; best = at(x); }
  }
  let sum = 0, k = 0;
  for (const c of rows) for (const y of c) { const d = (wrap((y - best) * per + 0.5) - 0.5) / per; if (Math.abs(d) < tol) { sum += d; k++; } }
  return { phase: at(best + sum / k), share: Math.min(1, k / (rows.length * per)) };
}

export function shuffleOf(list: Course[], width: number): Shuffle | undefined {
  const n = list.length;
  if (n < 10 || list.some((c) => Math.abs(c.h * n - 1) > 0.3 || !c.cuts.length)) return undefined;
  const y0 = mean(list.map((c) => c.y), n), C: number[][] = [];
  for (const c of list) {
    const r = wrap(c.y - y0) * n;
    if (Math.abs(r - Math.round(r)) > 0.15) return undefined;
    C[Math.round(r) % n] = c.cuts;
  }
  for (let i = 0; i < n; i++) if (!C[i]) return undefined;
  const tol = 0.016 / width;
  const score = (f: (c: number[], i: number) => number) => C.reduce((a, c, i) => a + f(c, i), 0) / n;

  let per = 0;
  for (let p = 16; p >= 3 && !per; p--) if (width / p > 0.15 && score((c) => meets(c, c, 1 / p, tol)) > 0.8) per = p;
  let up = 0;
  if (per) for (const v of [2, 4, 6, 3]) if (!up && n % v === 0 && n / v >= 4 && score((c, i) => meets(c, C[(i + v) % n], 0, tol)) > 0.8) up = v;

  if (per && up) {
    const seg = [1, 2, 3, 4].find((s) => per % s === 0 && (width / per) * s > 0.3) ?? 1;
    const seams = Array.from({ length: up }, (_, k) => shared(C.filter((_, i) => i % up === k), per, tol));
    if (seams.every((q) => q.share > 0.9)) return { y0, rows: n, across: per / seg, per, up, phase: seams.map((q) => q.phase), size: 1, slides: [] };
  }

  const bands = [4, 6, 5, 8, 7, 9, 3, 2, 10, 11, 12].map((size) => n / size).find((b) => Number.isInteger(b) && b >= 2) ?? 0;
  if (!bands) return undefined;
  const size = n / bands;
  const clash = (a: number, b: number) => {
    let s = 0, k = 0;
    for (let q = 0; q < bands; q++) {
      const lo = C[(q * size + size - 1) % n], hi = C[((q + 1) * size) % n];
      for (const x of lo) { s += Math.max(0, 1 - near(x - a + b, hi) / (0.05 / width)); k++; }
    }
    return s / k;
  };
  let steps = per;
  for (let p = 16; p >= 2 && !steps; p--) if (width / p > 0.15 && score((c) => meets(c, c, 1 / p, tol * 1.5)) > 0.6) steps = p;
  steps ||= 24;
  const apart = Math.min(0.2, 0.9 / steps), was = clash(0, 0), order = [0];
  while (order.length < CHOICES) {
    let best = -1, low = Infinity;
    for (let s = 0; s < steps; s++) {
      const d = s / steps, prev = order[order.length - 1];
      if (gap(d, prev) < apart || (order.length === CHOICES - 1 && gap(d, 0) < apart)) continue;
      const v = clash(prev, d) * 20 + (order.length === CHOICES - 1 ? clash(d, 0) * 20 : 0) + order.filter((o) => o === d).length * 2 + mix(s, order.length);
      if (v < low) { low = v; best = d; }
    }
    if (best < 0) return undefined;
    order.push(best);
  }
  const now = order.reduce((a, d, i) => a + clash(d, order[(i + 1) % CHOICES]), 0) / CHOICES;
  if (now > was + 0.2) return undefined;
  return { y0, rows: n, across: 0, per: 0, up: 0, phase: [], size, slides: order };
}

export function packShuffle(S: Shuffle) {
  const v = [...(S.across ? S.phase : S.slides), ...new Array(12).fill(0)].slice(0, 12);
  return [S.y0, S.rows, S.across || -S.size, S.per + 32 * S.up, ...v];
}
