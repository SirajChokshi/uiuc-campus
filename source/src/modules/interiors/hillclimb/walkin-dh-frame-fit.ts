

import { CLEAR, HUNG, PANE, median, type Soup } from './walkin-portal-scan.ts';

export interface Box { s0: number; s1: number; y0: number; y1: number }

export interface Outline extends Box {
  top: number[];
  arched: boolean;
}

export const UNKNOWN = 0, WALL = 1, FILL = 2, TRIM = 3, LEAF = 4;

export interface Outer extends Outline {
  face: number;
  proud: number;
  jamb: number;
  by: 'recess' | 'fill' | 'record';
}

export interface Seek {
  way: Box; inner: number;
  rec?: Box & { a: number; sure?: boolean; held?: boolean };
  floor: number;
  kind?: (t: number) => number;
}

const C = 0.025;
export const SPAN = 33;
export const WIDER = 0.6, TALLER = 0.8;

export class Sheet {
  readonly w: number; readonly h: number; readonly s0: number; readonly y0: number; readonly c: number;
  readonly d: Float32Array; readonly t: Int32Array;
  constructor(s0: number, s1: number, y0: number, y1: number, c = C) {
    this.s0 = s0; this.y0 = y0; this.c = c;
    this.w = Math.max(1, Math.ceil((s1 - s0) / c)); this.h = Math.max(1, Math.ceil((y1 - y0) / c));
    this.d = new Float32Array(this.w * this.h).fill(NaN); this.t = new Int32Array(this.w * this.h).fill(-1);
  }
  col(s: number) { return Math.max(0, Math.min(this.w - 1, Math.floor((s - this.s0) / this.c))); }
  row(y: number) { return Math.max(0, Math.min(this.h - 1, Math.floor((y - this.y0) / this.c))); }
  sAt(i: number) { return this.s0 + (i + 0.5) * this.c; }
  yAt(j: number) { return this.y0 + (j + 0.5) * this.c; }
  paint(S: Soup, dir: number, lo: number, hi: number, take: (t: number) => boolean = () => true, both = false) {
    const T = S.t, { w, h, c, s0, y0, d } = this;
    for (let t = 0; t < S.n; t++) {
      if ((!both && S.face[t] === -dir) || !take(t)) continue;
      const o = t * 9, a0 = T[o], a1 = T[o + 3], a2 = T[o + 6];
      if ((a0 < lo && a1 < lo && a2 < lo) || (a0 > hi && a1 > hi && a2 > hi)) continue;
      const x0 = (T[o + 1] - s0) / c - 0.5, v0 = (T[o + 2] - y0) / c - 0.5, x1 = (T[o + 4] - s0) / c - 0.5, v1 = (T[o + 5] - y0) / c - 0.5, x2 = (T[o + 7] - s0) / c - 0.5, v2 = (T[o + 8] - y0) / c - 0.5;
      const i0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), i1 = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2)));
      if (i0 > i1) continue;
      const j0 = Math.max(0, Math.ceil(Math.min(v0, v1, v2))), j1 = Math.min(h - 1, Math.floor(Math.max(v0, v1, v2)));
      if (j0 > j1) continue;
      const det = (x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0);
      if (Math.abs(det) < 1e-9) continue;
      const inv = 1 / det;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const u = ((i - x0) * (v2 - v0) - (x2 - x0) * (j - v0)) * inv, v = ((x1 - x0) * (j - v0) - (i - x0) * (v1 - v0)) * inv;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const a = a0 + u * (a1 - a0) + v * (a2 - a0);
        if (a < lo || a > hi) continue;
        const k = j * w + i, was = d[k];
        if (was === was && (dir > 0 ? a <= was : a >= was)) continue;
        d[k] = a; this.t[k] = t;
      }
    }
    return this;
  }
}

export function headAt(O: Outline, s: number) {
  const n = O.top.length - 1, x = Math.max(0, Math.min(n, ((s - O.s0) / (O.s1 - O.s0)) * n)), i = Math.min(n - 1, Math.floor(x));
  return O.top[i] + (O.top[i + 1] - O.top[i]) * (x - i);
}
export const square = (b: Box): Outline => ({ s0: b.s0, s1: b.s1, y0: b.y0, y1: b.y1, top: [b.y1, b.y1], arched: false });

export function headOf(raw: number[]): { top: number[]; arched: boolean; y1: number } {
  const n = raw.length, sm = raw.map((_, i) => median(raw.slice(Math.max(0, i - 2), i + 3)));
  const crown = median(sm.slice(Math.floor(n * 0.4), Math.ceil(n * 0.6)), 0.6);
  const edge = (median(sm.slice(1, 4)) + median(sm.slice(n - 4, n - 1))) / 2;
  const lean = Math.abs(median(sm.slice(1, 5)) - median(sm.slice(n - 5, n - 1)));
  const rise = crown - edge;
  if (rise < 0.12 || lean > Math.max(0.2, rise * 0.5)) { const y = median(sm.slice(), 0.6); return { top: [y, y], arched: false, y1: y }; }
  const half = Array.from({ length: Math.ceil(n / 2) }, (_, i) => (sm[i] + sm[n - 1 - i]) / 2);
  const mid = half.length - 1;
  half[mid] = Math.max(half[mid], crown);
  for (let i = mid - 1; i >= 0; i--) half[i] = Math.min(half[i], half[i + 1]);
  const spring = half[0], R = half[mid] - spring;
  const ell = (i: number, sp: number) => { const x = 1 - i / mid; return sp + (half[mid] - sp) * Math.sqrt(Math.max(0, 1 - x * x)); };
  let best = spring, err = Infinity;
  for (let sp = spring - R * 0.8; sp <= spring + R * 0.3; sp += 0.02) {
    let e = 0;
    for (let i = 1; i < mid; i++) e += (ell(i, sp) - half[i]) ** 2;
    if (e < err) { err = e; best = sp; }
  }
  const fit = Math.sqrt(err / Math.max(1, mid - 1)) < 0.05;
  const one = half.map((v, i) => (fit ? ell(i, best) : v));
  return { top: Array.from({ length: n }, (_, i) => one[Math.min(i, n - 1 - i)]), arched: true, y1: one[mid] };
}

export function outerOf(S: Soup, q: Seek): Outer | null {
  const W = q.way, ww = W.s1 - W.s0;
  let rec = q.rec;
  if (rec && (Math.min(rec.s1, W.s1) - Math.max(rec.s0, W.s0) < 0.5 * Math.min(ww, rec.s1 - rec.s0) || Math.abs(rec.a - q.inner) > 2.3)) rec = undefined;
  const seed = rec ?? W, sm = (seed.s0 + seed.s1) / 2, sw = seed.s1 - seed.s0;
  const base = rec?.sure ? rec.y0 : Math.max(q.floor, W.y0);
  const P = new Sheet(Math.min(W.s0, seed.s0) - WIDER - 0.4, Math.max(W.s1, seed.s1) + WIDER + 0.4, base - 0.3, Math.min(base + 4.2, 5.2))
    .paint(S, 1, q.inner - 1.3, Math.max(q.inner, rec?.a ?? 0) + 1.6, (t) => S.kind[t] !== HUNG);
  const K = new Uint8Array(P.w * P.h);
  for (let c = 0; c < K.length; c++) {
    const t = P.t[c];
    if (t >= 0) K[c] = S.kind[t] === CLEAR || S.kind[t] === PANE ? FILL : q.kind ? q.kind(t) : UNKNOWN;
  }
  const at = (i: number, j: number) => j * P.w + Math.max(0, Math.min(P.w - 1, i));
  const band0 = P.row(base + 0.7), band1 = P.row(Math.min(base + 1.7, rec?.sure ? Math.max(base + 1.1, rec.y1 - 0.2) : 9));
  const core: number[] = [], count = [0, 0, 0, 0, 0];
  let cells = 0;
  for (let j = band0; j <= band1; j += 2) for (let i = P.col(sm - sw * 0.3); i <= P.col(sm + sw * 0.3); i += 2) { const c = j * P.w + i, d = P.d[c]; cells++; if (d === d) { core.push(d); count[K[c]]++; } }
  if (core.length < 40) return null;
  const face = median(core, 0.4);
  const share = (i: number, j0: number, j1: number, f: (c: number) => boolean) => { let m = 0; for (let j = j0; j <= j1; j++) if (f(j * P.w + i)) m++; return m / (j1 - j0 + 1); };
  const across = (j: number, i0: number, i1: number, f: (c: number) => boolean) => { let m = 0; for (let i = i0; i <= i1; i++) if (f(j * P.w + i)) m++; return m / (i1 - i0 + 1); };
  const walk = (dir: number, most: number, gap: number, ok: (i: number) => boolean) => {
    let last = P.col(sm), miss = 0;
    for (let i = last + dir; i >= 0 && i < P.w; i += dir) {
      const off = Math.abs(P.sAt(i) - sm);
      if (off > most) return -1;
      if (ok(i) || off < 0.25) { last = i; miss = 0; } else if (++miss * C > gap) return last;
    }
    return -1;
  };
  const climb = (i: number, from: number, gap: number, ok: (c: number) => boolean) => {
    let last = from, miss = 0;
    for (let j = from; j < P.h; j++) {
      let m = 0;
      for (let e = -1; e <= 1; e++) if (ok(at(i + e, j))) m++;
      if (m >= 2) { last = j; miss = 0; } else if (++miss * C > gap) return last;
    }
    return -1;
  };
  const jambAt = (i0: number, i1: number) => {
    const j = P.row(base + 1.3);
    for (const o of [2, 3, 4, 6]) for (const i of [i0 - o, i1 + o]) { const c = at(i, j); if (P.t[c] >= 0 && K[c] !== FILL && K[c] !== LEAF) return P.t[c]; }
    return -1;
  };
  const proudOf = (i0: number, i1: number) => {
    const v: number[] = [];
    for (let j = band0; j <= band1; j += 3) for (let o = 2; o < 10; o += 2) for (const i of [i0 - o, i1 + o]) { const d = P.d[at(i, j)]; if (d === d) v.push(d - face); }
    return v.length ? Math.max(0, median(v)) : 0;
  };
  const footOf = (i0: number, i1: number) => {
    if (rec?.sure) return rec.y0;
    const a = i0 + Math.floor((i1 - i0) * 0.25), b = i1 - Math.floor((i1 - i0) * 0.25);
    for (let j = band0; j >= 0; j--) if (across(j, a, b, (c) => P.d[c] > face + 0.25) > 0.7) return P.yAt(j) + C / 2;
    return Math.min(base, q.floor);
  };
  const done = (O: Outline, by: Outer['by']): Outer => {
    const i0 = P.col(O.s0), i1 = P.col(O.s1);
    return { s0: O.s0, s1: O.s1, y0: O.y0, y1: O.y1, top: O.top, arched: O.arched, face, proud: proudOf(i0, i1), jamb: jambAt(i0, i1), by };
  };
  const fits = (b: Box) => b.s1 - b.s0 >= Math.max(0.6, Math.min(ww, sw) * 0.7) && b.y1 - b.y0 > 1.6 && b.y1 - b.y0 < 3.6;
  const near = (c: number) => Math.abs(P.d[c] - face) < 0.2;

  if (rec?.held) return done(square(rec), 'record');

  if (count[LEAF] > cells * 0.25) {
    const leaf = (c: number) => near(c) && K[c] === LEAF, any = (c: number) => near(c) && (K[c] === LEAF || K[c] === FILL);
    const ok = (i: number) => share(i, band0, band1, any) > 0.5;
    const i0 = walk(-1, sw / 2 + WIDER, 0.12, ok), i1 = walk(1, sw / 2 + WIDER, 0.12, ok);
    if (i0 >= 0 && i1 >= 0) {
      let top = -1;
      for (let j = P.h - 1; j > band0 && top < 0; j--) if (across(j, i0, i1, leaf) > 0.3) top = j;
      if (top >= 0) { const j = climb(i0 + 2, band0, 0.3, any); if (j >= 0) top = Math.min(top, Math.max(j, band1)); }
      const b = { s0: P.sAt(i0) - C / 2, s1: P.sAt(i1) + C / 2, y0: footOf(i0, i1), y1: P.yAt(Math.max(0, top)) + C / 2 };
      if (top >= 0 && fits(b)) {
        const raw = Array.from({ length: SPAN }, (_, k) => { const i = Math.round(i0 + 1 + ((i1 - i0 - 2) * k) / (SPAN - 1)); let j = top; while (j > band0 && !leaf(at(i, j))) j--; return P.yAt(j) + C / 2; });
        const H = headOf(raw);
        return done(H.arched && count[FILL] < cells * 0.1 ? { ...b, ...H } : square(b), 'fill');
      }
    }
  }

  if (count[FILL] > cells * 0.3) {
    const glass = (c: number) => near(c) && K[c] === FILL;
    const ok = (i: number) => share(i, band0, band1, glass) > 0.4;
    const reach = (dir: number, edge: number) => {
      let last = P.col(sm), miss = 0;
      for (let i = last + dir; i >= 0 && i < P.w; i += dir) {
        const off = Math.abs(P.sAt(i) - sm);
        if (off > sw / 2 + WIDER) return miss ? last : -1;
        if (ok(i) || off < 0.25) { last = i; miss = 0; continue; }
        if (Math.abs(P.sAt(i) - edge) < 0.3 || ++miss * C > 0.3) return last;
      }
      return -1;
    };
    const i0 = reach(-1, W.s0), i1 = reach(1, W.s1);
    if (i0 >= 0 && i1 >= 0) {
      let j = band0 + 8, top = -1;
      for (; j < P.h; j++) if (across(j, i0, i1, glass) < 0.25) { top = j - 1; break; }
      if (top > 0) {
        const y0 = footOf(i0, i1), b = { s0: P.sAt(i0) - C / 2, s1: P.sAt(i1) + C / 2, y0, y1: P.yAt(top) + C / 2 };
        let r = top + 1;
        while (r < top + 6 && r < P.h && across(r, i0, i1, (c) => K[c] === TRIM && near(c)) > 0.6) r++;
        if (r < top + 6 || count[TRIM] > cells * 0.1) b.y1 += (r - top - 1) * C;
        const stile = (i: number, dir: number) => { let k = 0; while (k < 12 && share(i + dir * (k + 1), band0, band1, (c) => K[c] === TRIM && near(c)) > 0.6) k++; return k < 12 ? Math.min(0.15, k * C) : 0; };
        if (count[TRIM] > cells * 0.1 || count[FILL] < cells * 0.9) { b.s0 -= stile(i0, -1); b.s1 += stile(i1, 1); }
        if (rec?.sure) {
          if (rec.y1 - b.y1 < 0.25) b.y1 = rec.y1;
          if (b.s0 - rec.s0 < 0.2) b.s0 = rec.s0;
          if (rec.s1 - b.s1 < 0.2) b.s1 = rec.s1;
          b.s0 = Math.max(b.s0, rec.s0); b.s1 = Math.min(b.s1, rec.s1); b.y1 = Math.min(b.y1, rec.y1);
        }
        if (fits(b)) return done(square(b), 'fill');
      }
    }
  }
  if (rec?.sure) return fits(rec) ? done(square(rec), 'record') : null;

  const back = (c: number) => { const d = P.d[c]; return d === d && d < face + 0.1 && d > face - 0.3; };
  const ok = (i: number) => share(i, band0, band1, back) > 0.5;
  const i0 = walk(-1, sw / 2 + 0.4, 0.12, ok), i1 = walk(1, sw / 2 + 0.4, 0.12, ok);
  if (i0 < 0 || i1 < 0 || proudOf(i0, i1) < 0.1) return null;
  const raw: number[] = [];
  for (let k = 0; k < SPAN; k++) { const j = climb(Math.round(i0 + 1 + ((i1 - i0 - 2) * k) / (SPAN - 1)), band1 - 4, 0.15, back); if (j < 0) return null; raw.push(P.yAt(j) + C / 2); }
  const H = headOf(raw), b = { s0: P.sAt(i0) - C / 2, s1: P.sAt(i1) + C / 2, y0: footOf(i0, i1), ...H };
  if (b.y1 > W.y1 + 0.35) return null;
  return fits(b) && b.s1 - b.s0 < ww + 0.6 ? done(b, 'recess') : null;
}


export interface Plan {
  O: Outline;
  a0: number; a1: number;
  l0: number; l1: number;
  floor: number;
  cut: boolean;
  head: number;
  by: Outer['by'] | 'inner';
  own?: boolean;
  fill?: Box;
}

export function archOf(tris: ArrayLike<number>, s0: number, s1: number): number[] | null {
  const top = new Array<number>(SPAN).fill(-Infinity), w = s1 - s0;
  for (let o = 0; o + 8 < tris.length; o += 9) for (let e = 0; e < 3; e++) {
    const i = o + e * 3, j = o + ((e + 1) % 3) * 3, x0 = tris[i], y0 = tris[i + 1], x1 = tris[j], y1 = tris[j + 1];
    const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
    const at = (k: number) => s0 + w * (0.015 + (0.97 * k) / (SPAN - 1));
    for (let k = Math.max(0, Math.floor(((lo - s0) / w) * (SPAN - 1)) - 1); k < SPAN; k++) {
      const x = at(k);
      if (x > hi) break;
      if (x < lo) continue;
      const y = hi - lo < 1e-6 ? Math.max(y0, y1) : y0 + ((y1 - y0) * Math.max(0, Math.min(1, (x - x0) / (x1 - x0))));
      if (y > top[k]) top[k] = y;
    }
  }
  let gaps = 0;
  for (let k = 0; k < SPAN; k++) if (top[k] === -Infinity) {
    let l = k - 1, r = k + 1;
    while (l >= 0 && top[l] === -Infinity) l--;
    while (r < SPAN && top[r] === -Infinity) r++;
    if (l < 0 || r >= SPAN || ++gaps > 3) return null;
    top[k] = top[l] + ((top[r] - top[l]) * (k - l)) / (r - l);
  }
  const H = headOf(top);
  return H.arched && H.y1 - H.top[0] > 0.2 ? H.top : null;
}

export function over(S: Soup, s: number, a: number, lo: number, hi: number) {
  const T = S.t;
  let best = Infinity;
  for (let t = 0; t < S.n; t++) {
    if (S.kind[t] === CLEAR || S.kind[t] === HUNG) continue;
    const o = t * 9, y0 = T[o + 2];
    if ((y0 < lo && T[o + 5] < lo && T[o + 8] < lo) || (y0 > hi && T[o + 5] > hi && T[o + 8] > hi)) continue;
    const a0 = T[o], s0 = T[o + 1], da = T[o + 3] - a0, ds = T[o + 4] - s0, ea = T[o + 6] - a0, es = T[o + 7] - s0, det = da * es - ea * ds;
    if (Math.abs(det) < 1e-6) continue;
    const u = ((a - a0) * es - ea * (s - s0)) / det, v = (da * (s - s0) - (a - a0) * ds) / det;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const y = y0 + u * (T[o + 5] - y0) + v * (T[o + 8] - y0);
    if (y >= lo && y <= hi && y < best) best = y;
  }
  return best;
}

function beside(S: Soup, a: number, s: number, y: number, dir: number, most: number) {
  const T = S.t;
  let best = NaN;
  for (let t = 0; t < S.n; t++) {
    if (S.kind[t] === HUNG) continue;
    const o = t * 9, a0 = T[o], y0 = T[o + 2], da = T[o + 3] - a0, dy = T[o + 5] - y0, ea = T[o + 6] - a0, ey = T[o + 8] - y0, det = da * ey - ea * dy;
    if (Math.abs(det) < 1e-7) continue;
    const u = ((a - a0) * ey - ea * (y - y0)) / det, v = (da * (y - y0) - (a - a0) * dy) / det;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const q = (T[o + 1] + u * (T[o + 4] - T[o + 1]) + v * (T[o + 7] - T[o + 1]) - s) * dir;
    if (q > -0.05 && q < most && !(q >= best)) best = q;
  }
  return best;
}

export interface Given {
  way: Box; inner: number;
  door: Box & { front: number; back: number; cut: number };
  floor: number; head: number;
  glass?: (s: number, y: number) => boolean;
  arch?: number[];
  deep?: Soup;
  raw?: (t: number) => boolean;
  roof?: number;
}

function cast(S: Soup, o: number[], d: number[], from: number, most: number) {
  const T = S.t;
  let best = most, hit = -1, rear = false, glazed = Infinity;
  for (let t = 0; t < S.n; t++) {
    if (S.kind[t] === HUNG) continue;
    const i = t * 9, ax = T[i], ay = T[i + 1], az = T[i + 2];
    const ux = T[i + 3] - ax, uy = T[i + 4] - ay, uz = T[i + 5] - az, vx = T[i + 6] - ax, vy = T[i + 7] - ay, vz = T[i + 8] - az;
    const px = d[1] * vz - d[2] * vy, py = d[2] * vx - d[0] * vz, pz = d[0] * vy - d[1] * vx, det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det, tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const k = (vx * qx + vy * qy + vz * qz) * inv;
    if (k < from || k >= best) continue;
    if (S.kind[t] === CLEAR) { glazed = Math.min(glazed, k); continue; }
    best = k; hit = t;
    rear = S.face[t] !== 0 && det > 0;
  }
  return glazed < best ? { t: -2, k: glazed, rear: false } : { t: hit, k: best, rear };
}

export function* bare(O: Outline, W: Box, head: number, floor: number, a: number, S: Soup, raw: (t: number) => boolean = () => false): Generator<void, number> {
  const pts: [number, number][] = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 12; j++) {
    const s = O.s0 + ((O.s1 - O.s0) * (i + 0.5)) / 9, y = floor + 0.2 + ((O.y1 - floor - 0.2) * (j + 0.5)) / 12;
    if (y > headAt(O, s) - 0.03) continue;
    if (s < W.s0 - 0.06 || s > W.s1 + 0.06 || y > head + 0.06) pts.push([s, y]);
  }
  if (!pts.length) return 0;
  const m = (O.s0 + O.s1) / 2;
  let bad = 0, n = 0;
  const every = Math.max(1, Math.ceil(pts.length / 24));
  for (let k = 0; k < pts.length; k += every) {
    const [s, y] = pts[k];
    if (n % 3 === 2) yield;
    const eye = [a + 4, m + (n % 2 ? 0.4 : -0.4), floor + 1.65], d = [a - eye[0], s - eye[1], y - eye[2]], l = Math.hypot(d[0], d[1], d[2]);
    const u = d.map((v) => v / l), h = cast(S, eye, u, l, l + 8);
    if (h.t === -1 && (Math.abs(u[1] * 8) > 3.4 || u[2] * 8 > 2.9 + O.y1 - y)) { n--; continue; }
    n++;
    if (h.t === -2) continue;
    if (h.t < 0 || h.rear || raw(h.t)) bad++;
  }
  return n ? bad / n : 0;
}

function innerOf(S: Soup, G: Given) {
  const W = G.way, P = new Sheet(W.s0 - WIDER - 0.4, W.s1 + WIDER + 0.4, W.y0, W.y1 + TALLER + 0.4, 0.05);
  const Q = new Sheet(P.s0, P.s0 + P.w * 0.05, P.y0, P.y0 + P.h * 0.05, 0.05);
  const solid = (t: number) => S.kind[t] !== CLEAR && S.kind[t] !== HUNG;
  P.paint(S, -1, G.inner - 0.9, G.inner + 0.5, solid, true);
  Q.paint(S, 1, G.inner - 0.9, G.inner + 0.5, solid, true);
  return { back: P, front: Q };
}

export function planFor(G: Given, O: Outer | null, inn: Soup): Plan | null {
  const g = planning(G, O, inn);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

export function* planning(G: Given, O: Outer | null, inn: Soup): Generator<void, Plan | null> {
  const W = G.way, D = G.door, floor = G.floor;
  if (G.glass && D.front - D.back > 0.6) return null;
  if (O && O.face < G.inner - 0.6) O = null;
  if (G.arch && !G.glass && !O?.arched) {
    const crown = Math.max(...G.arch), lift = floor - Math.min(W.y0, 0), k = (G.head - floor) / Math.max(1, W.y1 - Math.min(W.y0, 0));
    const moved = Math.abs(lift) > 0.05 || Math.abs(crown - G.head) > 0.05;
    const top = G.arch.map((y) => (moved ? floor + (y - Math.min(W.y0, 0)) * k : y));
    const { back } = innerOf(inn, G), deep: number[] = [];
    for (let y = W.y0 + 0.6; y < W.y1 - 0.6; y += 0.2) for (const s of [W.s0 - 0.08, W.s1 + 0.08]) { const v = back.d[back.row(y) * back.w + back.col(s)]; if (v === v) deep.push(v); }
    const rear = deep.length > 4 ? Math.max(G.inner - 0.5, Math.min(G.inner - 0.1, median(deep, 0.3))) : G.inner - 0.15;
    const face = Math.max(O?.face ?? D.front, G.inner), y1 = Math.max(...top);
    const fill = O && !O.arched && O.y1 > top[0] + 0.1 ? { s0: Math.min(W.s0, Math.max(O.s0, W.s0 - 0.2)), s1: Math.max(W.s1, Math.min(O.s1, W.s1 + 0.2)), y0: floor, y1: Math.max(O.y1, y1) } : undefined;
    if (fill) fill.y1 = Math.min(fill.y1, y1 + 0.3);
    return { O: { s0: W.s0, s1: W.s1, y0: Math.min(floor, D.y0 + 0.02), y1, top, arched: true }, a0: rear - 0.04, a1: Math.max(face, D.front) + 0.5, l0: rear - 0.04, l1: Math.max(face + 0.01, rear + 0.1), floor, cut: true, head: G.head, by: O?.by ?? 'inner', own: true, fill };
  }
  if (O) {
    const slack = O.by === 'fill' ? 0.3 : 0.12;
    const s0 = O.s0 > W.s0 && O.s0 - W.s0 < slack ? W.s0 : O.s0, s1 = O.s1 < W.s1 && W.s1 - O.s1 < slack ? W.s1 : O.s1;
    let top = O.top, arched = O.arched, y1 = O.y1;
    if (!arched && y1 < G.head && G.head - y1 < slack) { top = [G.head, G.head]; y1 = G.head; }
    else if (!arched && G.head - y1 > 0.3 && O.by !== 'record') return null;
    O = { ...O, s0, s1, top, arched, y1 };
  }
  const { back, front } = innerOf(inn, G);
  const deep: number[] = [];
  for (let y = W.y0 + 0.6; y < W.y1; y += 0.2) for (const s of [W.s0 - 0.08, W.s0 - 0.2, W.s1 + 0.08, W.s1 + 0.2]) {
    const c = back.row(y) * back.w + back.col(s);
    if (back.d[c] === back.d[c]) deep.push(back.d[c]);
  }
  for (let k = 0.2; k < 0.9; k += 0.15) {
    const c = back.row(W.y1 + 0.1) * back.w + back.col(W.s0 + (W.s1 - W.s0) * k);
    if (back.d[c] === back.d[c]) deep.push(back.d[c]);
  }
  const rear = deep.length > 4 ? Math.max(G.inner - 0.5, Math.min(G.inner - 0.1, median(deep, 0.3))) : G.inner - 0.15;
  const face = O ? Math.max(O.face, G.inner) : Math.max(D.front, G.inner);

  let s0 = W.s0, s1 = W.s1, top = [G.head, G.head], arched = false, by: Plan['by'] = 'inner';
  if (O) {
    by = O.by;
    s0 = Math.max(O.s0, W.s0 - WIDER); s1 = Math.min(O.s1, W.s1 + WIDER);
    if (s1 - s0 < Math.min(0.8, W.s1 - W.s0)) { s0 = W.s0; s1 = W.s1; }
    top = O.top.slice(); arched = O.arched;
    const lim = Math.max(G.head, W.y1) + TALLER;
    const m = (s0 + s1) / 2, roof = Math.min(over(inn, m, rear - 0.5, floor + 1.8, 8), over(inn, m, rear - 1.2, floor + 1.8, 8), G.roof ?? Infinity) - 0.03;
    const most = Math.max(Math.min(lim, roof), Math.min(G.head, lim));
    const least = floor + 1.9;
    let crownY = Math.max(...top);
    if (crownY < least) { top = [Math.max(least, Math.min(G.head, crownY + 0.3)), Math.max(least, Math.min(G.head, crownY + 0.3))]; arched = false; crownY = top[0]; }
    if (crownY > most) {
      if (arched) {
        const sp = Math.min(top[0], top[top.length - 1]);
        if (most - sp > 0.15) top = top.map((y) => sp + ((y - sp) * (most - sp)) / (crownY - sp));
        else { top = [most, most]; arched = false; }
      } else top = [most, most];
    }
    for (const dir of [-1, 1]) {
      const edge = dir < 0 ? W.s0 : W.s1, want = dir < 0 ? W.s0 - s0 : s1 - W.s1;
      if (want <= 0.02) continue;
      const hits = [0.4, 0.9].map((d) => beside(inn, rear - d, edge, floor + 1.2, dir, want + 0.05)).filter((v) => v === v);
      if (hits.length === 2 && Math.abs(hits[0] - hits[1]) < 0.08) { const r = Math.max(0, Math.min(...hits) - 0.01); if (dir < 0) s0 = W.s0 - r; else s1 = W.s1 + r; }
    }
  }
  const pane = new Sheet(front.s0, front.s0 + front.w * 0.05, front.y0, front.y0 + front.h * 0.05, 0.05).paint(inn, 1, G.inner - 0.6, G.inner + 0.3, (t) => inn.kind[t] === CLEAR, true);
  const glazed = (a: number, b: number, c: number, e: number) => {
    if (b - a < 0.04 || e - c < 0.04) return false;
    let n = 0, g = 0, o = 0;
    for (let s = a + 0.02; s < b; s += 0.05) for (let y = c + 0.02; y < e; y += 0.05) {
      n++;
      const q = pane.row(y) * pane.w + pane.col(s);
      if (pane.d[q] === pane.d[q] && !(front.d[q] > pane.d[q] + 0.02)) g++;
      if (G.glass?.(s, y)) o++;
    }
    return n > 0 && (g > n * 0.25 || o > n * 0.1);
  };
  const lo = Math.max(floor, W.y0) + 0.3;
  let crown = Math.max(...top);
  if (s0 < W.s0 && glazed(s0, W.s0, lo, Math.min(crown, G.head))) s0 = W.s0;
  if (s1 > W.s1 && glazed(W.s1, s1, lo, Math.min(crown, G.head))) s1 = W.s1;
  if (crown > G.head && glazed(W.s0, W.s1, G.head, crown)) { top = [G.head, G.head]; arched = false; crown = G.head; }
  if ((s0 > D.s0 + 0.1 && glazed(D.s0, s0, lo, G.head)) || (s1 < D.s1 - 0.1 && glazed(s1, D.s1, lo, G.head)) || (crown < D.y1 - 0.1 && glazed(W.s0, W.s1, crown, D.y1))) return null;
  const y1 = crown, y0 = Math.min(floor, D.y0 + 0.02);
  const out: Outline = { s0, s1, y0, y1, top, arched };
  const grows = W.s0 - s0 > 0.1 || s1 - W.s1 > 0.1 || y1 - G.head > 0.1;
  if (grows && G.deep) {
    if ((yield* bare(out, W, G.head, floor, rear - 0.06, G.deep, G.raw)) > 0.25) return null;
  }
  const spring = Math.min(top[0], top[top.length - 1]);
  const head = arched ? Math.max(Math.min(G.head, y1), Math.min(spring + 0.1, y1)) : y1;
  let n = 0, shut = 0;
  for (let i = 0; i < front.w; i++) for (let j = 0; j < front.h; j++) {
    const s = front.sAt(i), y = front.yAt(j);
    if (s < s0 + 0.02 || s > s1 - 0.02 || y < Math.max(floor, W.y0) + 0.1 || y > headAt(out, s) - 0.02) continue;
    n++; if (front.d[j * front.w + i] === front.d[j * front.w + i]) shut++;
  }
  const moved = Math.max(Math.abs(s0 - W.s0), Math.abs(s1 - W.s1), Math.abs(y1 - G.head));
  const rim = Math.max(W.s0 - D.s0, D.s1 - W.s1, D.y1 - Math.max(G.head, y1));
  const cut = moved > 0.05 || arched || shut > n * 0.04 || D.front - D.back > 0.01;
  if (!cut && rim < 0.03) return null;
  return { O: out, a0: rear - 0.04, a1: Math.max(face, D.front) + 0.5, l0: rear - 0.04, l1: Math.max(face + 0.01, rear + 0.1), floor, cut, head: Math.max(floor + 1.8, Math.min(head, y1)), by };
}

export function ringOf(O: Outline, grow = 0, y0 = O.y0, most = 16): [number, number][] {
  const n = Math.min(most, O.top.length - 1), r: [number, number][] = [[O.s0 - grow, y0], [O.s1 + grow, y0]];
  for (let i = n; i >= 0; i--) r.push([O.s0 - grow + ((O.s1 - O.s0 + 2 * grow) * i) / n, headAt(O, O.s0 + ((O.s1 - O.s0) * i) / n) + grow]);
  return r;
}

export function maskOf(O: Outline, b: Box, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w; i++) {
    const s = b.s0 + ((i + 0.5) / w) * (b.s1 - b.s0);
    if (s < O.s0 || s > O.s1) continue;
    const top = headAt(O, s);
    for (let j = 0; j < h; j++) { const y = b.y0 + ((j + 0.5) / h) * (b.y1 - b.y0); if (y <= top) m[j * w + i] = 255; }
  }
  return m;
}
