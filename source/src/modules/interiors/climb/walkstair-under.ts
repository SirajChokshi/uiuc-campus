import type { XZ } from '../../../core/data.ts';
import { inRing } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { aheadOf, beyond, sideOf, type WalkStair } from './walkstair-spec.ts';

const CELL = 0.1, STEP = 0.42, HEAD = 1.3, FLAT = 0.6, SKIN = 0.08, PAD = 1.5;
const CLOSED = 2;

export interface Under {
  d: number; na: number; ns: number; a0: number; s0: number;
  top: Float32Array;
  on: Uint8Array;
}

export function underStair(w: Pick<WalkStair, 'at' | 'n' | 'y' | 'width' | 'well'> & { rise: number }, v: ArrayLike<number>, i: ArrayLike<number>, roof: number): Under {
  const A = w.well.map((p) => aheadOf(w, p[0], p[1])), S = w.well.map((p) => sideOf(w, p[0], p[1]));
  const a0 = Math.min(...A) - PAD, s0 = Math.min(...S) - PAD, a1 = PAD, s1 = Math.max(...S) + PAD;
  const d = Math.max(CELL, Math.sqrt(((a1 - a0) * (s1 - s0)) / 20000)), na = Math.ceil((a1 - a0) / d), ns = Math.ceil((s1 - s0) / d), n = na * ns;
  const cols: number[][] = Array.from({ length: n }, () => []);
  const ring: XZ[] = A.map((a, k) => [a, S[k]]);
  const la = (k: number) => aheadOf(w, v[k * 3], v[k * 3 + 2]), ls = (k: number) => sideOf(w, v[k * 3], v[k * 3 + 2]);
  const high = w.rise + HEAD + 0.5;
  for (let t = 0; t + 2 < i.length; t += 3) {
    const p = i[t], q = i[t + 1], r = i[t + 2];
    const pa = la(p), qa = la(q), ra = la(r), ps = ls(p), qs = ls(q), rs = ls(r);
    const lo = Math.min(pa, qa, ra), hi = Math.max(pa, qa, ra), l2 = Math.min(ps, qs, rs), h2 = Math.max(ps, qs, rs);
    if (hi < a0 || lo > a1 || h2 < s0 || l2 > s1) continue;
    const py = v[p * 3 + 1] - w.y, qy = v[q * 3 + 1] - w.y, ry = v[r * 3 + 1] - w.y;
    if (Math.max(py, qy, ry) < -0.3 || Math.min(py, qy, ry) > high) continue;
    const det = (qa - pa) * (rs - ps) - (ra - pa) * (qs - ps);
    if (Math.abs(det) < 1e-6) continue;
    const ux = (qa - pa), uy = qy - py, uz = qs - ps, vx = ra - pa, vy = ry - py, vz = rs - ps;
    const flat = Math.abs(det) / Math.hypot(uy * vz - uz * vy, det, ux * vy - uy * vx) >= FLAT;
    for (let k = Math.max(0, Math.floor((lo - a0) / d)); k < na && a0 + k * d <= hi; k++) for (let m = Math.max(0, Math.floor((l2 - s0) / d)); m < ns && s0 + m * d <= h2; m++) {
      const a = a0 + (k + 0.5) * d - pa, s = s0 + (m + 0.5) * d - ps;
      const u = (a * (rs - ps) - s * (ra - pa)) / det, e = ((qa - pa) * s - (qs - ps) * a) / det;
      if (u < -1e-4 || e < -1e-4 || u + e > 1 + 1e-4) continue;
      cols[k * ns + m].push(py + uy * u + vy * e, flat ? 1 : 0);
    }
  }
  const at = (k: number) => a0 + (Math.floor(k / ns) + 0.5) * d, sd = (k: number) => s0 + ((k % ns) + 0.5) * d;
  const inWell = (k: number) => inRing(ring, at(k), sd(k));
  const free = (k: number, y: number) => {
    const c = cols[k];
    for (let j = 0; j < c.length; j += 2) if (c[j] > y + 0.35 && c[j] < y + HEAD) return false;
    return true;
  };
  const step = (k: number, y: number) => {
    const c = cols[k];
    let best = NaN;
    for (let j = 0; j < c.length; j += 2) {
      const h = c[j];
      if (!c[j + 1] || Math.abs(h - y) > STEP || h < -0.3 || h > w.rise + 0.3 || !free(k, h)) continue;
      if (!(Math.abs(h - y) >= Math.abs(best - y))) best = h;
    }
    return best;
  };
  const y = new Float32Array(n).fill(NaN), todo: number[] = [];
  const lane = (k: number) => at(k) > -0.6 && Math.abs(sd(k)) < w.width / 2;
  for (let k = 0; k < n; k++) {
    if (at(k) > 0 || !lane(k)) continue;
    const h = step(k, 0);
    if (Math.abs(h) < 0.4) { y[k] = h; todo.push(k); }
  }
  const nb = (k: number) => {
    const m = k % ns, out: number[] = [];
    if (k >= ns) out.push(k - ns);
    if (k + ns < n) out.push(k + ns);
    if (m > 0) out.push(k - 1);
    if (m < ns - 1) out.push(k + 1);
    return out;
  };
  const take = (k: number, h: number) => {
    if (!(Number.isNaN(y[k]) || h < y[k] - 0.5)) return false;
    y[k] = h; todo.push(k);
    return true;
  };
  const spread = (ok: (k: number) => boolean) => {
    for (let j = 0; j < todo.length && j < n * 4; j++) {
      const k = todo[j];
      for (const o of nb(k)) {
        if (!ok(o)) continue;
        const h = step(o, y[k]);
        if (!Number.isNaN(h)) { take(o, h); continue; }
        const q = o + (o - k);
        if (!cols[o].length && nb(o).includes(q) && ok(q)) {
          const g = step(q, y[k]);
          if (!Number.isNaN(g) && take(q, g)) take(o, Math.min(g, y[k]));
        }
      }
    }
  };
  spread(inWell);
  if (!todo.some((k) => y[k] > w.rise - 0.5)) spread((k) => at(k) < 0);
  for (let k = 0; k < n; k++) if (lane(k) && y[k] > 0.5) y[k] = NaN;
  const top = new Float32Array(n).fill(-1), on = new Uint8Array(n);
  let any = false;
  for (let k = 0; k < n; k++) {
    if (!inWell(k)) continue;
    if (Number.isNaN(y[k])) { top[k] = lane(k) ? 0 : Math.min(roof, Math.max(CLOSED, w.rise)); continue; }
    any = true; on[k] = 1;
    top[k] = Math.max(0, y[k] - SKIN);
  }
  if (!any) {
    const deep = Math.max(0.5, -Math.min(...A));
    for (let k = 0; k < n; k++) if (inWell(k)) top[k] = Math.max(0, (w.rise * -at(k)) / deep - SKIN - 0.2);
    return { d, na, ns, a0, s0, top, on };
  }
  for (let k = 0; k < n; k++) if (on[k]) for (const o of nb(k)) if (on[o] && y[o] < y[k]) top[k] = Math.max(0, Math.min(top[k], y[o] - SKIN));
  const reach = Math.max(1, Math.round(0.3 / d));
  const look = (k: number, o: number) => {
    for (let j = 1, c = k; j <= reach; j++) {
      if (Math.abs(o) === 1 && Math.floor((c + o) / ns) !== Math.floor(k / ns)) break;
      c += o;
      if (c < 0 || c >= n || top[c] < 0) break;
      if (on[c]) return top[c];
    }
    return NaN;
  };
  for (let k = 0; k < n; k++) {
    if (on[k] || top[k] < 0 || lane(k)) continue;
    const a = look(k, 1), b = look(k, -1), c = look(k, ns), e = look(k, -ns);
    if (!Number.isNaN(a + b)) top[k] = Math.min(a, b);
    else if (!Number.isNaN(c + e)) top[k] = Math.min(c, e);
  }
  return { d, na, ns, a0, s0, top, on };
}

export function underBoxes(U: Under): { a: number; s: number; la: number; ls: number; h: number }[] {
  const out: { a: number; s: number; la: number; ls: number; h: number }[] = [];
  let prev = new Map<string, (typeof out)[number]>();
  for (let k = 0; k < U.na; k++) {
    const now = new Map<string, (typeof out)[number]>();
    for (let m = 0; m < U.ns;) {
      const h = U.top[k * U.ns + m];
      if (h <= 0.02) { m++; continue; }
      let e = m + 1, lo = h;
      while (e < U.ns && U.top[k * U.ns + e] > 0.02 && Math.abs(U.top[k * U.ns + e] - h) < 0.03) lo = Math.min(lo, U.top[k * U.ns + e++]);
      const key = `${m}:${e}`, last = prev.get(key);
      if (last && Math.abs(last.h - lo) < 0.01) { last.a += U.d / 2; last.la += U.d; last.h = Math.min(last.h, lo); now.set(key, last); }
      else { const b = { a: U.a0 + (k + 0.5) * U.d, s: U.s0 + ((m + e) * U.d) / 2, la: U.d, ls: (e - m) * U.d, h: lo }; out.push(b); now.set(key, b); }
      m = e;
    }
    prev = now;
  }
  return out;
}

export function drawUnder(M: Mesher, U: Under, at: XZ, n: XZ, mat: Mat, col: number) {
  const f = { at, n }, side = shade(col, 0.92);
  M.place();
  const wall = (a: number, s: number, b: number, t: number, y0: number, y1: number) => {
    const p = beyond(f, a, s), q = beyond(f, b, t);
    M.quad(mat, side, [p[0], y0, p[1]], [q[0] - p[0], 0, q[1] - p[1]], [0, y1 - y0, 0]);
    M.quad(mat, side, [q[0], y0, q[1]], [p[0] - q[0], 0, p[1] - q[1]], [0, y1 - y0, 0]);
  };
  const of = (k: number, m: number) => (k < 0 || m < 0 || k >= U.na || m >= U.ns ? 0 : Math.max(0, U.top[k * U.ns + m]));
  for (let k = 0; k < U.na; k++) for (let m = 0; m < U.ns; m++) {
    const h = U.top[k * U.ns + m];
    if (h < 0.02) continue;
    const a = U.a0 + k * U.d, s = U.s0 + m * U.d, b = a + U.d, t = s + U.d;
    for (const [o, x0, z0, x1, z1] of [[of(k - 1, m), a, s, a, t], [of(k + 1, m), b, s, b, t], [of(k, m - 1), a, s, b, s], [of(k, m + 1), a, t, b, t]]) if (h - o > 0.01) wall(x0, z0, x1, z1, o, h);
    if (U.on[k * U.ns + m]) continue;
    const p = beyond(f, a, s), q = beyond(f, b, s), r = beyond(f, a, t);
    M.quad(mat, col, [p[0], h, p[1]], [r[0] - p[0], 0, r[1] - p[1]], [q[0] - p[0], 0, q[1] - p[1]]);
    M.quad(mat, col, [p[0], h, p[1]], [q[0] - p[0], 0, q[1] - p[1]], [r[0] - p[0], 0, r[1] - p[1]]);
  }
}
