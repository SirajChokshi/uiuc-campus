
import { Levels, fillsOf, type Fill, type Run } from './walkin-bay-fill.ts';
import type { Light } from './walkin-bay-shell.ts';
import { CLOSE, crossed, crowded, inside, together, whole, type Judged } from './walkin-bay-strict.ts';
import { MASK_H, MASK_W, type Asked, type Box, type Fitted, type Hole, type Pane } from './walkin-portal-fit.ts';
import { CLEAR, HUNG, PANE, Picture, SOLID, Soup, median, paint, type Kind } from './walkin-portal-scan.ts';

export const BAY = 4, OVER = 1.4;
export const ADDED = 2;
const APART = 2.4;
const PLANE = 0.7;
const CELL = 0.05, TOP = 4.6;
const tri = new Float32Array(9);
const LEAST = 0.8;
const PIER = 1.2;
const BAR = 0.3;

export const bayOf = (D: Box): Box => ({ s0: D.s0 - BAY, s1: D.s1 + BAY, y0: 0.05, y1: Math.min(TOP, D.y1 + OVER) });

const opaque = (k: number) => k !== CLEAR && k !== HUNG;
const has = (v: number) => v === v;

interface Cand extends Light { clear: boolean }

export function lightsOf(panes: readonly Pane[]): Cand[] {
  const out: Cand[] = [];
  for (const p of panes) {
    if (p.clear) { out.push({ a: p.a, s0: p.s0, s1: p.s1, y0: p.y0, y1: p.y1, edge: 0, clear: true }); continue; }
    if (p.bars <= 0) continue;
    const n = Math.max(1, p.bars), w = (p.s1 - p.s0) / n;
    for (let i = 0; i < n; i++) out.push({ a: p.a, s0: p.s0 + i * w, s1: p.s0 + (i + 1) * w, y0: p.y0, y1: p.y1, edge: 0.035, clear: false });
  }
  return out;
}

export function bodyLights(out: Soup, R: Box, glazed: (t: number) => boolean): Light[] {
  const T = out.t, by = new Map<number, Soup>();
  for (let t = 0; t < out.n; t++) {
    if (out.face[t] === -1 || !glazed(t)) continue;
    const o = t * 9, a0 = Math.min(T[o], T[o + 3], T[o + 6]), a1 = Math.max(T[o], T[o + 3], T[o + 6]);
    if (a1 - a0 > 0.08 || (T[o + 1] < R.s0 && T[o + 4] < R.s0 && T[o + 7] < R.s0) || (T[o + 1] > R.s1 && T[o + 4] > R.s1 && T[o + 7] > R.s1)) continue;
    const k = Math.round(((a0 + a1) / 2) * 20);
    let S = by.get(k);
    if (!S) by.set(k, (S = new Soup()));
    for (let q = 0; q < 9; q++) tri[q] = T[o + q];
    S.add(tri, PANE, 1);
  }
  const found: Light[] = [];
  for (const S of [...by.values()].sort((p, q) => q.n - p.n).slice(0, 6)) {
    const G = paint(new Picture(R.s0, R.s1, R.y0, R.y1, CELL), S, 1, -10, 10), { w, h, d } = G, seen = new Uint8Array(w * h), stack: number[] = [];
    for (let c0 = 0; c0 < d.length; c0++) {
      if (seen[c0] || !has(d[c0])) continue;
      let n = 0, i0 = w, i1 = 0, j0 = h, j1 = 0;
      seen[c0] = 1; stack.push(c0);
      while (stack.length) {
        const c = stack.pop()!, i = c % w, j = (c / w) | 0;
        n++; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
        for (const e of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) if (e >= 0 && e < d.length && !seen[e] && has(d[e])) { seen[e] = 1; stack.push(e); }
      }
      const bw = i1 - i0 + 1, bh = j1 - j0 + 1;
      if (bw < 6 || bh < 6 || n < 0.85 * bw * bh) continue;
      found.push({ a: d[c0], s0: G.sAt(i0) - CELL / 2, s1: G.sAt(i1) + CELL / 2, y0: G.yAt(j0) - CELL / 2, y1: G.yAt(j1) + CELL / 2, edge: 0.035 });
    }
  }
  return found;
}

export function opens(h: Hole, s: number, y: number) {
  if (s < h.s0 || s > h.s1 || y < h.y0 || y > h.y1) return false;
  if (!h.mask) return true;
  const i = Math.min(MASK_W - 1, Math.floor(((s - h.s0) / (h.s1 - h.s0)) * MASK_W)), j = Math.min(MASK_H - 1, Math.floor(((y - h.y0) / (h.y1 - h.y0)) * MASK_H));
  return h.mask[j * MASK_W + i] > 127;
}

const faceOf = (D: Hole) => (D.front > D.back + 0.01 ? D.front : D.front + Math.max(0, D.cut - 0.06) * 0.5);

export function* bayWindows(ask: Asked, F: Fitted, outerAll: Soup, innerAll: Soup, panes: readonly Pane[], more: readonly Light[] = [], fills?: Fill[]): Generator<void, Hole[]> {
  const D = F.door;
  if (!F.seen || !outerAll.n) return [];
  const R = bayOf(D), face = faceOf(D);
  const cands: Cand[] = [...lightsOf(panes), ...more.map((l) => ({ ...l, clear: false }))]
    .filter((l) => l.s1 > R.s0 && l.s0 < R.s1 && l.y1 > R.y0 && l.y0 < R.y1 && Math.abs(l.a - face) < PLANE && l.a > D.back - 0.6);
  if (!cands.length) return [];
  const pic = () => new Picture(R.s0, R.s1, R.y0, R.y1, CELL);
  const G = pic(), { w, h } = G, N = w * h;
  const taken = new Uint8Array(N);
  G.each(D.s0 - 0.03, D.s1 + 0.03, -1, D.y1 + 0.03, (c) => { taken[c] = 1; });
  for (const o of F.windows) G.each(o.s0, o.s1, o.y0, o.y1, (c, i, j) => { if (opens(o, G.sAt(i), G.yAt(j))) taken[c] = 1; });
  const left = new Uint8Array(N);
  let spare = 0;
  for (const l of cands) G.each(l.s0, l.s1, l.y0, l.y1, (c) => { if (!taken[c] && !left[c]) { left[c] = 1; spare++; } });
  if (spare * CELL * CELL < LEAST) return [];
  const inn = within(innerAll, R, D.back - APART - 0.5, Math.max(D.back + APART, face + 1));
  yield;
  const out = within(outerAll, R, face - PLANE - 1.6, face + PLANE + 0.2);
  yield;

  const front = new Float32Array(w).fill(NaN);
  const glass = paint(pic(), inn, 1, D.back - APART, D.back + APART, (k) => k === CLEAR);
  yield;
  const glassB = paint(pic(), inn, -1, D.back - APART, D.back + APART, (k) => k === CLEAR);
  for (let c = 0; c < N; c++) if (!has(glass.d[c])) glass.d[c] = glassB.d[c];
  yield;
  const col: number[] = [];
  for (let i = 0; i < w; i++) {
    const s = G.sAt(i);
    col.length = 0;
    for (let j = G.row(0.6); j <= G.row(2.2); j += 2) { const v = glass.d[j * w + i]; if (has(v)) col.push(v); }
    if (col.length > 4) { front[i] = median(col, 0.7); continue; }
    if (!ask.roomy) { front[i] = D.back; continue; }
    for (let a = face + 0.2; a > face - APART - 0.4; a -= 0.2) if (ask.roomy(a, s)) { front[i] = a + 0.1; break; }
  }
  const edge = front.slice();
  for (let i = 0; i < w; i++) if (!has(edge[i])) for (let k = 1; k <= 3; k++) { const v = has(front[i - k]) ? front[i - k] : front[i + k]; if (has(v)) { edge[i] = v; break; } }
  const fronts = Array.from(edge).filter(has);
  if (!fronts.length) return [];
  const lo = Math.min(...fronts), hi = Math.max(...fronts);
  yield;
  const near = (t: number) => { const o = t * 9, T = inn.t, a = (T[o] + T[o + 3] + T[o + 6]) / 3, e = edge[G.col((T[o + 1] + T[o + 4] + T[o + 7]) / 3)]; return has(e) && a > e - 0.45 && a < e + 0.6; };
  const shut = paint(pic(), inn, 1, lo - 0.5, hi + 0.7, (k, t) => opaque(k) && near(t));
  yield;
  paint(shut, inn, -1, lo - 0.5, hi + 0.7, (k, t) => opaque(k) && near(t));
  const bars = bridge(w, h, (c) => has(glass.d[c]) && !(shut.d[c] > glass.d[c] + 0.1));
  const levels = fills ? new Levels(innerAll) : null;
  const declared = new Uint8Array(N);
  for (const q of ask.windows) if (q.a > lo - 1 && q.a < hi + 1) G.each(q.s0 - 0.1, q.s1 + 0.1, q.y0 - 0.1, q.y1 + 0.1, (c) => { declared[c] = 1; });
  yield;
  const outer = paint(pic(), out, 1, face - PLANE - 0.1, face + PLANE + 0.1, (k) => k === SOLID || k === PANE);
  const close = (t: number) => { const o = t * 9, T = inn.t, a = (T[o] + T[o + 3] + T[o + 6]) / 3, e = edge[G.col((T[o + 1] + T[o + 4] + T[o + 7]) / 3)]; return has(e) && a > e - CLOSE && a < e - 0.1; };
  const behindGlass = paint(pic(), inn, 1, lo - CLOSE, hi, (k, t) => opaque(k) && close(t));
  yield;
  const free = (c: number) => !has(shut.d[c]) || (has(glass.d[c]) && shut.d[c] < glass.d[c] - 0.1);
  const share = (b: Box, f: (c: number) => boolean) => { let n = 0, m = 0; G.each(b.s0, b.s1, b.y0, b.y1, (c) => { n++; if (f(c)) m++; }); return n ? m / n : 0; };

  const planes: { a: number; clear: boolean; list: Cand[]; weight: number }[] = [];
  for (const l of cands) {
    const s0 = Math.max(l.s0, R.s0), s1 = Math.min(l.s1, R.s1), y0 = Math.max(l.y0, R.y0), y1 = Math.min(l.y1, R.y1);
    const off = Math.max(s0 - D.s1, D.s0 - s1, 0), k = (Math.max(0, s1 - s0) * Math.max(0, y1 - y0)) / (1 + off);
    let p = planes.find((q) => q.clear === l.clear && Math.abs(q.a - l.a) < 0.06);
    if (!p) planes.push((p = { a: l.a, clear: l.clear, list: [], weight: 0 }));
    p.list.push(l); p.weight += k;
  }
  planes.sort((p, q) => q.weight - p.weight);
  planes.splice(ADDED + 1);
  planes.sort((p, q) => q.a - p.a);

  const found: Hole[] = [];
  for (const P of planes) {
    if (found.length >= ADDED) break;
    yield;
    const open = new Uint8Array(N), a = P.a;
    const behind = P.clear ? paint(pic(), out, 1, a - 1.5, a - 0.04, (k) => k === SOLID) : null;
    const usable = (i: number) => has(edge[i]) && a - edge[i] < APART && edge[i] - a < 0.6;
    const judged: Judged[] = [], held = new Uint8Array(N);
    for (const l of P.list) {
      let b: Box = { s0: Math.max(l.s0, R.s0), s1: Math.min(l.s1, R.s1), y0: Math.max(l.y0, R.y0), y1: Math.min(l.y1, R.y1) };
      if (b.s1 - b.s0 < 0.2 || b.y1 - b.y0 < 0.2) continue;
      if (!P.clear && !inside(l, R)) continue;
      if (P.clear) {
        G.each(b.s0, b.s1, b.y0, b.y1, (c, i) => { if (!taken[c] && usable(i) && (has(glass.d[c]) ? !(shut.d[c] > glass.d[c] + 0.1) : declared[c] && !has(shut.d[c]))) open[c] = 1; });
        continue;
      }
      const i0 = G.col(b.s0 + CELL / 2), i1 = G.col(b.s1 - CELL / 2), all = b, J: Judged = { l, cut: null };
      judged.push(J);
      let m0 = -1, m1 = -1;
      for (let i = i0; i <= i1; i++) if (usable(i)) { if (m0 < 0) m0 = i; m1 = i; }
      if (m0 < 0) continue;
      if (m0 > i0 + 1) b = { ...b, s0: G.sAt(m0) - CELL / 2 };
      if (m1 < i1 - 1) b = { ...b, s1: G.sAt(m1) + CELL / 2 };
      const cut = fitLight(G, b, (c) => !!bars[c] || free(c), (c) => has(glass.d[c]) || !!declared[c], (c) => !!taken[c], (c) => has(outer.d[c]) && outer.d[c] > a + 0.04);
      if (!cut) continue;
      if (share(cut, (c) => has(glass.d[c])) > 0.4) G.each(cut.s0, cut.s1, cut.y0, cut.y1, (c) => { held[c] = 1; });
      if (!whole(l, all, cut)) continue;
      const e = Math.min(l.edge, 0.08), core = { s0: cut.s0 + e, s1: cut.s1 - e, y0: cut.y0 + e, y1: cut.y1 - e };
      const framed = share(core, (c) => !free(c)), gap = a - edge[(m0 + m1) >> 1];
      if (crossed(framed, gap) || crowded(share(core, (c) => has(behindGlass.d[c])))) continue;
      J.cut = cut;
    }
    for (const { l, cut } of together(judged, (q) => share({ s0: Math.max(q.s0, R.s0), s1: Math.min(q.s1, R.s1), y0: Math.max(q.y0, R.y0), y1: Math.min(q.y1, R.y1) }, (c) => !!taken[c]) > 0.5)) {
      if (!cut) continue;
      const e = Math.min((l as Cand).edge, 0.08);
      G.each(cut.s0 + (cut.s0 > l.s0 + 0.01 ? 0 : e), cut.s1 - (cut.s1 < l.s1 - 0.01 ? 0 : e), cut.y0 + (cut.y0 > l.y0 + 0.01 ? 0 : e), cut.y1 - (cut.y1 < l.y1 - 0.01 ? 0 : e), (c) => { if (!taken[c]) open[c] = 1; });
    }
    if (P.clear) tidy(open, w, h, taken);
    prune(open, w, h, P.clear ? 4 : 2);
    keepRun(open, G, D, held, (c) => has(glass.d[c]));
    let n = 0, i0 = w, i1 = -1, j0 = h, j1 = -1;
    const backs: number[] = [];
    for (let c = 0; c < N; c++) if (open[c]) {
      n++; const i = c % w, j = (c / w) | 0;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      if (behind && has(behind.d[c])) backs.push(behind.d[c]);
    }
    if (n * CELL * CELL < LEAST) continue;
    const B = { s0: G.sAt(i0) - CELL / 2, s1: G.sAt(i1) + CELL / 2, y0: G.yAt(j0) - CELL / 2, y1: G.yAt(j1) + CELL / 2 };
    const mask = new Uint8Array(MASK_W * MASK_H);
    for (let j = 0; j < MASK_H; j++) {
      const r = G.row(B.y0 + ((j + 0.5) / MASK_H) * (B.y1 - B.y0)) * w;
      for (let i = 0; i < MASK_W; i++) if (open[r + G.col(B.s0 + ((i + 0.5) / MASK_W) * (B.s1 - B.s0))]) mask[j * MASK_W + i] = 255;
    }
    for (let c = 0; c < N; c++) if (open[c]) taken[c] = 1;
    for (const l of P.list) G.each(l.s0 - 0.1, l.s1 + 0.1, l.y0 - 0.1, l.y1 + 0.1, (c) => { taken[c] = 1; });

    const skew = P.clear ? 0 : Math.min(0.15, Math.max(0, ...P.list.map((l) => l.a + (l.skew ?? 0) - a)));
    const cut = !P.clear ? 0.012 + skew : backs.length > n / 2 ? -Math.max(0.05, Math.min(0.1, a - median(backs, 0.9) - 0.03)) : -0.1;
    found.push({ ...B, front: a, back: a, cut, glass: P.clear ? 0 : 1, door: false, mask });
    if (fills && levels) for (const X of fillsOf(runsOf(open, G, D, edge), a, D, F.way, levels, ask.roomy)) {
      const o = fills.find((Y) => Math.min(Y.s1, X.s1) - Math.max(Y.s0, X.s0) > 0.2);
      if (!o) { fills.push(X); continue; }
      if (X.s0 < o.s0) { o.s0 = X.s0; o.ends[0] = X.ends[0]; }
      if (X.s1 > o.s1) { o.s1 = X.s1; o.ends[1] = X.ends[1]; }
      o.front = Math.max(o.front, X.front); o.y1 = Math.max(o.y1, X.y1);
    }
  }
  return found;
}

function bridge(w: number, h: number, open: (c: number) => boolean): Uint8Array {
  const out = new Uint8Array(w * h), on = new Uint8Array(w * h), most = Math.round(BAR / CELL);
  for (let c = 0; c < on.length; c++) on[c] = +open(c);
  const sweep = (n: number, len: number, dk: number, di: number) => {
    for (let k = 0; k < n; k++) for (let i = 0, last = -1; i < len; i++) {
      if (!on[k * dk + i * di]) continue;
      if (last >= 0 && i - last > 1 && i - last - 1 <= most) for (let m = last + 1; m < i; m++) out[k * dk + m * di] = 1;
      last = i;
    }
  };
  sweep(h, w, w, 1); sweep(w, h, 1, w);
  return out;
}

function runsOf(open: Uint8Array, G: Picture, D: Box, edge: Float32Array): Run[] {
  const { w, h } = G, out: (Run & { backs: number[]; last: number })[] = [];
  let cur: (typeof out)[number] | null = null;
  for (let i = 0; i < w; i++) {
    const s = G.sAt(i), b = edge[i];
    if (s > D.s0 && s < D.s1) { cur = null; continue; }
    let lo = -1, hi = -1;
    for (let j = 0; j < h; j++) if (open[j * w + i]) { if (lo < 0) lo = j; hi = j; }
    if (lo < 0 || !has(b)) continue;
    const y0 = G.yAt(lo) - CELL / 2, y1 = G.yAt(hi) + CELL / 2;
    if (cur && (i - cur.last) * CELL < 0.8 && Math.abs(b - cur.back) < 0.6) { cur.s1 = s + CELL / 2; cur.y0 = Math.min(cur.y0, y0); cur.y1 = Math.max(cur.y1, y1); cur.backs.push(b); cur.last = i; }
    else out.push((cur = { s0: s - CELL / 2, s1: s + CELL / 2, back: b, y0, y1, backs: [b], last: i }));
  }
  return out.map(({ s0, s1, y0, y1, backs }) => ({ s0, s1, y0, y1, back: median(backs) }));
}

function within(S: Soup, R: Box, a0: number, a1: number) {
  const T = S.t, o2 = new Soup();
  for (let t = 0; t < S.n; t++) {
    if (S.kind[t] === HUNG) continue;
    const o = t * 9;
    if ((T[o] < a0 && T[o + 3] < a0 && T[o + 6] < a0) || (T[o] > a1 && T[o + 3] > a1 && T[o + 6] > a1)) continue;
    if ((T[o + 1] < R.s0 && T[o + 4] < R.s0 && T[o + 7] < R.s0) || (T[o + 1] > R.s1 && T[o + 4] > R.s1 && T[o + 7] > R.s1)) continue;
    if ((T[o + 2] < R.y0 && T[o + 5] < R.y0 && T[o + 8] < R.y0) || (T[o + 2] > R.y1 && T[o + 5] > R.y1 && T[o + 8] > R.y1)) continue;
    for (let k = 0; k < 9; k++) tri[k] = T[o + k];
    o2.add(tri, S.kind[t] as Kind, S.face[t]);
  }
  return o2;
}

function stretch(v: number[], least: number, dip: number): [number, number] | null {
  let best: [number, number] | null = null, from = -1, last = -1;
  for (let i = 0; i <= v.length; i++) {
    if (i < v.length && v[i] >= least) { if (from < 0) from = i; last = i; continue; }
    if (from >= 0 && (i === v.length || i - last > dip)) { if (!best || last - from > best[1] - best[0]) best = [from, last]; from = -1; }
  }
  return best;
}

function fitLight(G: Picture, b: Box, free: (c: number) => boolean, glazed: (c: number) => boolean, taken: (c: number) => boolean, hidden: (c: number) => boolean): Box | null {
  const { w } = G;
  const I0 = G.col(b.s0 + CELL / 2), I1 = G.col(b.s1 - CELL / 2), J0 = G.row(b.y0 + CELL / 2), J1 = G.row(b.y1 - CELL / 2);
  const share = (x0: number, x1: number, y0: number, y1: number, f: (c: number) => boolean) => {
    let n = 0, m = 0;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { n++; if (f(j * w + i)) m++; }
    return n ? m / n : 0;
  };
  if (share(I0, I1, J0, J1, taken) > 0.5) return null;
  const ok = (c: number) => free(c) || taken(c);
  const backed = share(I0, I1, J0, J1, glazed) > 0.4;
  if (share(I0, I1, J0, J1, ok) > (backed ? 0.75 : 0.88)) return share(I0, I1, J0, J1, hidden) > 0.5 ? null : b;
  const rows = (x0: number, x1: number) => Array.from({ length: J1 - J0 + 1 }, (_, k) => share(x0, x1, J0 + k, J0 + k, ok));
  const cols = (y0: number, y1: number) => Array.from({ length: I1 - I0 + 1 }, (_, k) => share(I0 + k, I0 + k, y0, y1, ok));
  let r = stretch(rows(I0, I1), 0.4, 4);
  if (!r) return null;
  const q = stretch(cols(J0 + r[0], J0 + r[1]), 0.5, 4);
  if (!q) return null;
  r = stretch(rows(I0 + q[0], I0 + q[1]), 0.5, 4);
  if (!r) return null;
  const i0 = I0 + q[0], i1 = I0 + q[1], j0 = J0 + r[0], j1 = J0 + r[1];
  if (i1 - i0 < 5 || j1 - j0 < 5) return null;
  const kept = ((i1 - i0 + 1) * (j1 - j0 + 1)) / ((I1 - I0 + 1) * (J1 - J0 + 1));
  const proof = share(i0, i1, j0, j1, glazed) > 0.4;
  if (share(i0, i1, j0, j1, ok) < (proof ? 0.65 : 0.88) || share(i0, i1, j0, j1, hidden) > 0.5) return null;
  const small = (I1 - I0) * CELL < 1.6 && (J1 - J0) * CELL < 2.6;
  if (kept > (small ? 0.75 : 0.92)) return b;
  if (kept < (proof ? 0.3 : 0.7)) return null;
  const H = CELL / 2;
  return { s0: i0 - I0 > 2 ? G.sAt(i0) - H : b.s0, s1: I1 - i1 > 2 ? G.sAt(i1) + H : b.s1, y0: j0 - J0 > 2 ? G.yAt(j0) - H : b.y0, y1: J1 - j1 > 2 ? G.yAt(j1) + H : b.y1 };
}

function tidy(open: Uint8Array, w: number, h: number, taken: Uint8Array) {
  const src = open.slice();
  const hit = (i: number, j: number, di: number, dj: number) => { for (let k = 1; k <= 3; k++) { const x = i + di * k, y = j + dj * k; if (x < 0 || y < 0 || x >= w || y >= h) return false; if (src[y * w + x]) return true; } return false; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = j * w + i;
    if (!src[c] && !taken[c] && ((hit(i, j, -1, 0) && hit(i, j, 1, 0)) || (hit(i, j, 0, -1) && hit(i, j, 0, 1)))) open[c] = 1;
  }
}

function prune(open: Uint8Array, w: number, h: number, r: number) {
  const core = new Uint8Array(open.length), keep = new Uint8Array(open.length);
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) {
    const c = j * w + i;
    if (open[c] && open[c - r] && open[c + r] && open[c - r * w] && open[c + r * w] && open[c - r * w - r] && open[c + r * w + r]) core[c] = 1;
  }
  const stack: number[] = [], part: number[] = [];
  for (let c0 = 0; c0 < core.length; c0++) {
    if (!core[c0]) continue;
    part.length = 0; stack.push(c0); core[c0] = 0;
    while (stack.length) {
      const c = stack.pop()!; part.push(c);
      for (const d of [c - 1, c + 1, c - w, c + w]) if (core[d]) { core[d] = 0; stack.push(d); }
    }
    if (part.length * CELL * CELL < 0.05) continue;
    for (const c of part) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) keep[c + y * w + x] = 1;
  }
  for (let c = 0; c < open.length; c++) open[c] &= keep[c];
}

function keepRun(open: Uint8Array, G: Picture, D: Box, held: Uint8Array, backed: (c: number) => boolean) {
  const { w, h } = G, on = new Uint8Array(w);
  for (let c = 0; c < open.length; c++) if (open[c] || held[c]) on[c % w] = 1;
  const gap = Math.round(PIER / CELL);
  const reach = (from: number, dir: number) => {
    let last = from;
    for (let i = from; i >= 0 && i < w && Math.abs(i - last) <= gap; i += dir) if (on[i]) last = i;
    return last;
  };
  const lo = reach(G.col(D.s0), -1), hi = reach(G.col(D.s1), 1);
  on.fill(0);
  for (let c = 0; c < open.length; c++) if (open[c]) on[c % w] = 1;
  const l0 = reach(G.col(D.s0), -1), h0 = reach(G.col(D.s1), 1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = j * w + i; if (i < lo || i > hi || ((i < l0 || i > h0) && !backed(c))) open[c] = 0; }
}

export function glazedSides(F: Pick<Fitted, 'door' | 'windows'>): [boolean, boolean, boolean] {
  const D = F.door, side: [boolean, boolean, boolean] = [false, false, false];
  if (D.front - D.back < 0.01) return side;
  const any = (s0: number, s1: number, y0: number, y1: number) => {
    let n = 0, m = 0;
    for (let s = s0; s <= s1; s += 0.1) for (let y = y0; y <= y1; y += 0.1) { n++; if (F.windows.some((o) => Math.abs(o.front - D.front) < 0.4 && opens(o, s, y))) m++; }
    return m / n > 0.3;
  };
  side[0] = any(D.s0 - 0.7, D.s0 - 0.1, 0.5, D.y1 - 0.3);
  side[1] = any(D.s1 + 0.1, D.s1 + 0.7, 0.5, D.y1 - 0.3);
  side[2] = any(D.s0 + 0.2, D.s1 - 0.2, D.y1 + 0.1, D.y1 + 0.6);
  return side;
}

export function missing(had: Box, R: Box): [number, number][] {
  const out: [number, number][] = [];
  if (R.s0 < had.s0 - 0.3) out.push([R.s0, had.s0]);
  if (R.s1 > had.s1 + 0.3) out.push([had.s1, R.s1]);
  return out;
}

export function join(into: Soup, S: Soup, R: Box) {
  const T = S.t, base = into.meshes.length;
  for (let t = 0; t < S.n; t++) {
    const o = t * 9;
    if (!((T[o + 1] < R.s0 && T[o + 4] < R.s0 && T[o + 7] < R.s0) || (T[o + 1] > R.s1 && T[o + 4] > R.s1 && T[o + 7] > R.s1))) continue;
    for (let k = 0; k < 9; k++) tri[k] = T[o + k];
    into.add(tri, S.kind[t] as Kind, S.face[t], S.src[t] + base, S.at[t]);
  }
  into.meshes.push(...S.meshes);
  return into;
}
