import type { SteeringWheel } from '../../characters/api.ts';

type V = [number, number, number];
const SECT = 32;
const sorted = (a: ArrayLike<number>) => Float64Array.from(a).sort();
const median = (a: ArrayLike<number>) => (a.length ? sorted(a)[a.length >> 1] : NaN);
const MOST = 6000;

export function spread(T: ArrayLike<number>, gap = 0.008) {
  const out: number[] = [];
  const thin = T.length / 9 > MOST;
  for (let o = 0; o < T.length; o += 9) {
    const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    const wx = ux - vx, wy = uy - vy, wz = uz - vz, l = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, wx * wx + wy * wy + wz * wz));
    if (thin && l < gap * 2) { out.push(T[o] + (ux + vx) / 3, T[o + 1] + (uy + vy) / 3, T[o + 2] + (uz + vz) / 3); continue; }
    const n = Math.min(24, Math.max(1, Math.ceil(l / gap)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const s = i / n, t = j / n;
      out.push(T[o] + ux * s + vx * t, T[o + 1] + uy * s + vy * t, T[o + 2] + uz * s + vz * t);
    }
  }
  const n = out.length / 3;
  if (n <= MOST * 1.5) return Float32Array.from(out);
  const few = new Float32Array(MOST * 3);
  for (let i = 0; i < MOST; i++) { const k = Math.floor(((i + 0.5) * n) / MOST) * 3; few[i * 3] = out[k]; few[i * 3 + 1] = out[k + 1]; few[i * 3 + 2] = out[k + 2]; }
  return few;
}

export function disc(n: readonly number[]): [V, V] {
  let ux = 1 - n[0] * n[0], uy = -n[0] * n[1], uz = -n[0] * n[2];
  const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  return [[ux, uy, uz], [n[1] * uz - n[2] * uy, n[2] * ux - n[0] * uz, n[0] * uy - n[1] * ux]];
}
const unit = (v: readonly number[]): V => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

function circle(P: number[][]): [number, number, number] | null {
  let mx = 0, my = 0;
  for (const p of P) { mx += p[0]; my += p[1]; }
  mx /= P.length; my /= P.length;
  let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0;
  for (const p of P) { const x = p[0] - mx, y = p[1] - my, z = x * x + y * y; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; }
  const det = xx * yy - xy * xy;
  if (Math.abs(det) < 1e-12) return null;
  const cx = (xz * yy - yz * xy) / det / 2, cy = (yz * xx - xz * xy) / det / 2;
  return [mx + cx, my + cy, Math.sqrt(cx * cx + cy * cy + (xx + yy) / P.length)];
}

export interface Fitted { wheel: SteeringWheel;   on: number }

export function refine(P: Float32Array, w: SteeringWheel, whole: boolean, turn = true): Fitted | null {
  let c: V = [w.at[0], w.at[1], w.at[2]], n = unit(w.axis), r = w.r, on = 0;
  const N = P.length / 3, L = new Float32Array(N), far = new Float32Array(SECT), sec = new Int8Array(N), rad = new Float32Array(N);
  const lo = new Float32Array(SECT), d0 = new Float32Array(SECT), d1 = new Float32Array(SECT);
  for (let it = 0; it < 8; it++) {
    const [U, W] = disc(n), deep = whole ? (it < 2 ? 0.15 : 0.07) : 0.045, wide = whole ? (it < 2 ? 0.12 : 0.06) : 0.04;
    far.fill(0);
    let used = 0;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] - c[0], y = P[i + 1] - c[1], z = P[i + 2] - c[2], d = x * n[0] + y * n[1] + z * n[2];
      if (d > deep || d < -deep) continue;
      const a = x * U[0] + y * U[1] + z * U[2], b = x * W[0] + y * W[1] + z * W[2], l = Math.sqrt(a * a + b * b);
      if (l - r > wide || r - l > wide) continue;
      const s = Math.floor((Math.atan2(a, b) / (Math.PI * 2) + 1) * SECT) % SECT;
      sec[used] = s; rad[used] = l; L[used++] = d;
      if (l > far[s]) far[s] = l;
    }
    const edges = [...far].filter((f) => f > 0);
    if (edges.length < SECT / 3) return null;
    const edge = median(edges);
    lo.fill(9); d0.fill(9); d1.fill(-9);
    for (let k = 0; k < used; k++) {
      const s = sec[k];
      if (rad[k] < far[s] - 0.04) continue;
      lo[s] = Math.min(lo[s], rad[k]); d0[s] = Math.min(d0[s], L[k]); d1[s] = Math.max(d1[s], L[k]);
    }
    const thick = Math.min(0.04, median([...far].map((f, s) => (f ? f - lo[s] : -1)).filter((t) => t >= 0)));
    const mids: number[][] = [];
    for (let s = 0; s < SECT; s++) {
      if (!far[s] || Math.abs(far[s] - edge) > (it < 2 ? 0.05 : 0.025)) continue;
      const a = ((s + 0.5) / SECT) * Math.PI * 2, m = far[s] - thick / 2;
      mids.push([Math.sin(a) * m, Math.cos(a) * m, (d0[s] + d1[s]) / 2]);
    }
    if (mids.length < SECT / 3) return null;
    const dm = median(mids.map((m) => m[2])), kept = mids.filter((m) => Math.abs(m[2] - dm) < (it < 2 ? 0.06 : 0.03));
    if (kept.length < SECT / 3) return null;
    const C = circle(kept);
    if (!C || C[2] < 0.08 || C[2] > 0.35) return null;
    let p = 0, q = 0, t = 0;
    for (const m of kept) p += m[2] / kept.length;
    if (turn) {
      let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, mx = 0, my = 0;
      for (const m of kept) { mx += m[0] / kept.length; my += m[1] / kept.length; }
      for (const m of kept) { const x = m[0] - mx, y = m[1] - my, z = m[2] - p; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; }
      const det = xx * yy - xy * xy;
      if (det > 1e-8) { q = (xz * yy - yz * xy) / det; t = (yz * xx - xz * xy) / det; p += q * (C[0] - mx) + t * (C[1] - my); }
    }
    c = [0, 1, 2].map((i) => c[i] + U[i] * C[0] + W[i] * C[1] + n[i] * p) as V;
    if (turn) n = unit([0, 1, 2].map((i) => n[i] - U[i] * q - W[i] * t));
    const moved = Math.hypot(C[0], C[1], p) + Math.abs(C[2] - r) + Math.hypot(q, t) * C[2];
    r = C[2];
    on = kept.filter((m) => Math.abs(Math.hypot(m[0] - C[0], m[1] - C[1]) - r) < 0.02).length / SECT;
    if (it >= 2 && moved < 0.0005) break;
  }
  if (n[1] * 0.6 + n[2] < 0) n = [-n[0], -n[1], -n[2]];
  return { wheel: { at: c, axis: n, r }, on };
}

export function fitRim(T: Float32Array, hint: SteeringWheel): Fitted | null {
  if (T.length < 9 * 8) return null;
  const P = spread(T);
  let best: Fitted | null = null;
  const attempt = (w: SteeringWheel) => { const f = refine(P, w, true); if (f && (!best || f.on > best.on + 0.03)) best = f; };
  attempt({ at: hint.at, axis: hint.axis, r: hint.r });
  if (!best || (best as Fitted).on < 0.8) {
    const xs: number[] = [], ys: number[] = [], zs: number[] = [];
    for (let i = 0; i < P.length; i += 3) { xs.push(P[i]); ys.push(P[i + 1]); zs.push(P[i + 2]); }
    const span = (a: number[]) => { const s = sorted(a); return [s[Math.floor(s.length * 0.02)], s[Math.floor(s.length * 0.98)]]; };
    const [x0, x1] = span(xs), mid: V = [(x0 + x1) / 2, median(ys), median(zs)], r0 = Math.min(0.3, Math.max(0.1, (x1 - x0) / 2 - 0.015));
    for (let a = 0; a <= 1.6; a += 0.2) {
      const n: V = [0, Math.sin(a), Math.cos(a)], [, W] = disc(n), vs: number[] = [], ds: number[] = [];
      for (let i = 0; i < P.length; i += 6) { const y = P[i + 1] - mid[1], z = P[i + 2] - mid[2]; vs.push(y * W[1] + z * W[2]); ds.push(y * n[1] + z * n[2]); }
      const [v0, v1] = span(vs), v = (v0 + v1) / 2, d = median(ds);
      attempt({ at: [mid[0], mid[1] + W[1] * v + n[1] * d, mid[2] + W[2] * v + n[2] * d], axis: n, r: r0 });
    }
  }
  return best;
}
