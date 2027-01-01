

const CUTS = [0.3, 0.55, 0.78], BANDS = [0, 0.42, 0.66, 0.92];
const SEAM = 0.004;

export interface Cut { y: number; lo: number; hi: number; s: Float32Array; two: Uint8Array; n: number; groups: Float64Array }

export const cutsOf = (y: number, clear: number) => CUTS.map((c, i) => ({ y: y + c * clear, lo: y + BANDS[i] * clear, hi: y + BANDS[i + 1] * clear }));

export function cutFaces(T: Float32Array, two: Uint8Array, n: number, y: number, lo: number, hi: number): Cut {
  const raw: number[] = [], side: number[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * 9, a = T[o + 1] > y, b = T[o + 4] > y, c = T[o + 7] > y;
    if (a === b && b === c) continue;
    let x0 = 0, z0 = 0, x1 = 0, z1 = 0, k = 0;
    for (let e = 0; e < 3; e++) {
      const p = o + e * 3, q = o + ((e + 1) % 3) * 3;
      if ((T[p + 1] > y) === (T[q + 1] > y)) continue;
      const t = (y - T[p + 1]) / (T[q + 1] - T[p + 1]), x = T[p] + (T[q] - T[p]) * t, z = T[p + 2] + (T[q + 2] - T[p + 2]) * t;
      if (k++ === 0) { x0 = x; z0 = z; } else { x1 = x; z1 = z; }
    }
    const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx, dx = x1 - x0, dz = z1 - z0;
    if (dx * dx + dz * dz < 1e-10 || Math.abs(nx) + Math.abs(nz) < 1e-12) continue;
    if (-dz * nx + dx * nz < 0) raw.push(x1, z1, x0, z0); else raw.push(x0, z0, x1, z1);
    side.push(two[i]);
  }
  return join(raw, side, y, lo, hi);
}

interface Line { ux: number; uz: number; d: number; two: number; I: number[] }

function join(raw: number[], side: number[], y: number, lo: number, hi: number): Cut {
  const lines = new Map<number, Line>();
  for (let i = 0; i < side.length; i++) {
    const x0 = raw[i * 4], z0 = raw[i * 4 + 1], x1 = raw[i * 4 + 2], z1 = raw[i * 4 + 3], two = side[i];
    let ux = x1 - x0, uz = z1 - z0;
    const l = Math.sqrt(ux * ux + uz * uz); ux /= l; uz /= l;
    if (two && (ux < 0 || (ux === 0 && uz < 0))) { ux = -ux; uz = -uz; }
    const d = -uz * x0 + ux * z0, key = ((Math.round(d / SEAM) + 1e6) * 4096 + Math.round(Math.atan2(uz, ux) * 500) + 2048) * 2 + two;
    let g = lines.get(key);
    if (!g) lines.set(key, (g = { ux, uz, d, two, I: [] }));
    const a = g.ux * x0 + g.uz * z0, b = g.ux * x1 + g.uz * z1;
    g.I.push(a < b ? a : b, a < b ? b : a);
  }
  const s: number[] = [], w: number[] = [];
  for (const g of lines.values()) {
    const I = g.I, m = I.length / 2, put = (a: number, b: number) => { s.push(g.ux * a - g.uz * g.d, g.uz * a + g.ux * g.d, g.ux * b - g.uz * g.d, g.uz * b + g.ux * g.d); w.push(g.two); };
    if (m === 1) { put(I[0], I[1]); continue; }
    const idx = Array.from({ length: m }, (_, i) => i * 2).sort((i, j) => I[i] - I[j]);
    let a = I[idx[0]], b = I[idx[0] + 1];
    for (let i = 1; i < m; i++) { const c = I[idx[i]], d = I[idx[i] + 1]; if (c <= b + SEAM) { if (d > b) b = d; } else { put(a, b); a = c; b = d; } }
    put(a, b);
  }
  const n = w.length, keys = new Float64Array(n);
  for (let i = 0; i < n; i++) keys[i] = Math.floor((s[i * 4] + s[i * 4 + 2]) / 8) * 65536 + Math.floor((s[i * 4 + 1] + s[i * 4 + 3]) / 8);
  const idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => keys[i] - keys[j]);
  const S = new Float32Array(n * 4), T = new Uint8Array(n), groups: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = idx[i], o = i * 4;
    for (let k = 0; k < 4; k++) S[o + k] = s[j * 4 + k];
    T[i] = w[j];
    if (i === 0 || keys[j] !== keys[idx[i - 1]]) groups.push(Infinity, Infinity, -Infinity, -Infinity, 0);
    const g = groups.length - 5;
    groups[g] = Math.min(groups[g], S[o], S[o + 2]) - 0.1; groups[g + 1] = Math.min(groups[g + 1], S[o + 1], S[o + 3]) - 0.1;
    groups[g + 2] = Math.max(groups[g + 2], S[o], S[o + 2]) + 0.1; groups[g + 3] = Math.max(groups[g + 3], S[o + 1], S[o + 3]) + 0.1; groups[g + 4] = i + 1;
  }
  return { y, lo, hi, s: S, two: T, n, groups: Float64Array.from(groups) };
}

const FINE = 16;
const fine = new Float32Array(256 * FINE);

export function reach(cuts: readonly Cut[], ex: number, ez: number, a: number, sg: number, near: number, s0: number, step: number, cols: number, least: Float32Array, most: Float32Array) {
  const W = cols * FINE, k = FINE / step, s1 = s0 + step * cols;
  fine.fill(0, 0, W);
  for (let n = 0; n < cuts.length; n++) {
    const { s: S, two, groups: R } = cuts[n];
    for (let c = 0, from = 0; c < R.length; from = R[c + 4], c += 5) {
      const A0 = a === 0 ? R[c] - ex : R[c + 1] - ez, A1 = a === 0 ? R[c + 2] - ex : R[c + 3] - ez, U0 = a === 0 ? R[c + 1] - ez : R[c] - ex, U1 = a === 0 ? R[c + 3] - ez : R[c + 2] - ex;
      const wf = sg > 0 ? A1 : -A0;
      if (wf < near) continue;
      const wn = Math.max(near, sg > 0 ? A0 : -A1);
      if (U0 > s1 * (s1 > 0 ? wf : wn) || U1 < s0 * (s0 < 0 ? wf : wn)) continue;
      for (let i = from, N = R[c + 4]; i < N; i++) {
        const o = i * 4, x0 = S[o] - ex, z0 = S[o + 1] - ez, x1 = S[o + 2] - ex, z1 = S[o + 3] - ez;
        let w0 = (a === 0 ? x0 : z0) * sg, w1 = (a === 0 ? x1 : z1) * sg;
        if (w0 < near && w1 < near) continue;
        if (!two[i] && (z1 - z0) * x0 - (x1 - x0) * z0 <= 0) continue;
        let u0 = a === 0 ? z0 : x0, u1 = a === 0 ? z1 : x1;
        if (w0 < near) { u0 += ((u1 - u0) * (near - w0)) / (w1 - w0); w0 = near; } else if (w1 < near) { u1 += ((u0 - u1) * (near - w1)) / (w0 - w1); w1 = near; }
        let A = 1 / w0, B = 1 / w1, p = (u0 * A - s0) * k, q = (u1 * B - s0) * k;
        if (q < p) { let t = p; p = q; q = t; t = A; A = B; B = t; }
        if (q < 0 || p > W) continue;
        const i0 = Math.max(0, Math.ceil(p - 0.5)), i1 = Math.min(W - 1, Math.floor(q - 0.5));
        if (i0 > i1) continue;
        const g = (B - A) / (q - p);
        let d = A + g * (i0 + 0.5 - p);
        for (let i = i0; i <= i1; i++, d += g) if (d > fine[i]) fine[i] = d;
      }
    }
  }
  for (let c = 0; c < cols; c++) {
    let lo = Infinity, hi = 0;
    for (let i = c * FINE, e = i + FINE; i < e; i++) { const d = fine[i]; if (d < lo) lo = d; if (d > hi) hi = d; }
    least[c] = lo; most[c] = hi;
  }
}

export function lengthen(c: Cut, by: number) {
  const S = c.s;
  for (let o = 0; o < c.n * 4; o += 4) {
    const dx = S[o + 2] - S[o], dz = S[o + 3] - S[o + 1], k = by / (Math.hypot(dx, dz) || 1);
    S[o] -= dx * k; S[o + 1] -= dz * k; S[o + 2] += dx * k; S[o + 3] += dz * k;
  }
  return c;
}
