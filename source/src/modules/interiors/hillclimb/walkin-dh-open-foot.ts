
import { LEVEL, RISER, SILL, TREAD } from './walkin-dh.ts';
import { floorUnder, spanOver, type Rise } from './walkin-dh-open.ts';
import { CLEAR, HUNG, PANE, Picture, SOLID, median, paint, type Soup } from './walkin-portal-scan.ts';

interface Box { s0: number; s1: number; y0: number; y1: number }
interface Hole extends Box { front: number; back: number; cut: number; mask?: Uint8Array; held?: boolean }

export interface Below {
  face: number; lo: number; hi: number;
  seen: boolean;
  head?: Box & { a: number };
  known?: number;
  way?: Box; leaved?: boolean;
  drawn?: { s: number; width: number };
}

const C = 0.025;
const ON = 0.14, PROUD = 0.2;

export function treadAt(soup: Soup, a: number, s: number, lo: number, hi: number): number {
  const T = soup.t;
  let best = NaN;
  for (let t = 0; t < soup.n; t++) {
    if (soup.kind[t] !== SOLID) continue;
    const o = t * 9, a0 = T[o], s0 = T[o + 1], y0 = T[o + 2];
    const da = T[o + 3] - a0, ds = T[o + 4] - s0, dy = T[o + 5] - y0, ea = T[o + 6] - a0, es = T[o + 7] - s0, ey = T[o + 8] - y0;
    const det = da * es - ea * ds;
    if (Math.abs(det) < 1e-6) continue;
    const u = ((a - a0) * es - ea * (s - s0)) / det, v = (da * (s - s0) - (a - a0) * ds) / det;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const na = ds * ey - dy * es, ns = dy * ea - da * ey;
    if (Math.abs(det) < 0.8 * Math.hypot(na, ns, det)) continue;
    const y = y0 + u * dy + v * ey;
    if (y >= lo && y <= hi && !(y <= best)) best = y;
  }
  return best;
}

export function footOf(b: Box, B: Below, out: Soup, floor: number): number {
  const w = b.s1 - b.s0, top = b.y0 + 0.02, mid = (b.s0 + b.s1) / 2;
  if (w < 0.5) return NaN;
  const h = B.head, shared = h ? Math.min(h.s1, b.s1) - Math.max(h.s0, b.s0) : 0;
  const said = h && shared > 0.6 * Math.min(w, h.s1 - h.s0) && Math.abs(h.a - B.face) < 0.6 ? h.y0 : NaN, own = said === said ? said : B.known ?? NaN;
  let foot: number;
  if (own === own && Math.abs(own - top) < 1.6) {
    foot = own;
    if (said !== said && B.seen && foot < top) { const t = treadAt(out, B.face + 0.25, mid, foot, top + 0.6); if (t > foot) foot = t; }
  } else {
    if (!(floor < top - LEVEL) || !B.seen) return NaN;
    foot = floor;
    {
      const p = paint(new Picture(b.s0 + 0.12, b.s1 - 0.12, floor - 0.1, top + 1, C), out, 1, B.lo, B.hi, (k) => k !== HUNG);
      const row = (j: number, f: (d: number) => boolean) => { let n = 0; for (let i = 0; i < p.w; i++) { const d = p.d[j * p.w + i]; if (d === d && f(d)) n++; } return n / p.w; };
      const low: number[] = [];
      for (let c = p.row(top + 0.6) * p.w; c < p.d.length; c++) if (Math.abs(p.d[c] - B.face) < 0.3) low.push(p.d[c]);
      if (low.length > p.w * 4) {
        const face = median(low), same = (d: number) => Math.abs(d - face) < ON || Math.abs(d - B.face) < ON, proud = (d: number) => d > Math.max(face, B.face) + PROUD;
        for (let j = p.row(top + 0.6); j >= p.row(top); j--) if (row(j, proud) > 0.6) return NaN;
        let last = p.row(top + 0.05), miss = 0;
        for (let j = last; j >= 0 && p.yAt(j) > floor - 0.05; j--) {
          if (row(j, proud) > 0.6) break;
          if (row(j, same) > 0.5) { last = j; miss = 0; } else if (++miss > 4) break;
        }
        foot = Math.max(floor, Math.min(top, p.yAt(last) - C / 2));
        if (foot - floor < 0.08 && miss > 4) foot = floor;
      }
      const t = treadAt(out, B.face + 0.25, mid, floor, top + 0.6);
      if (t > foot) foot = t;
    }
  }
  return top - foot > LEVEL ? foot : NaN;
}

export function stretch(m: Uint8Array, was: Box, y0: number, W = 256, H = 96): Uint8Array {
  const o = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    const y = y0 + ((j + 0.5) / H) * (was.y1 - y0), k = Math.max(0, Math.min(H - 1, Math.floor(((y - was.y0) / (was.y1 - was.y0)) * H)));
    o.set(m.subarray(k * W, k * W + W), j * W);
  }
  return o;
}

const ownHead = (b: Box, B: Below) => {
  const h = B.head, w = b.s1 - b.s0;
  return h && Math.min(h.s1, b.s1) - Math.max(h.s0, b.s0) > 0.6 * Math.min(w, h.s1 - h.s0) && Math.abs(h.a - B.face) < 0.6 && h.y1 - h.y0 > 1.6 && h.y1 - h.y0 < 5 ? h : undefined;
};

export function headOf(b: Box, B: Below, out: Soup, from: number, to: number): number {
  const h = ownHead(b, B);
  if (h) return h.y1;
  if (!B.seen || !out.n || to - from < 0.1) return NaN;
  const T = out.t, mid = (b.s0 + b.s1) / 2;
  let pane = NaN;
  for (let t = 0; t < out.n; t++) {
    const o = t * 9;
    if (out.kind[t] !== PANE || Math.abs(T[o] - B.face) > 0.05) continue;
    if (Math.min(T[o + 1], T[o + 4], T[o + 7]) > mid + 0.2 || Math.max(T[o + 1], T[o + 4], T[o + 7]) < mid - 0.2) continue;
    const y = Math.max(T[o + 2], T[o + 5], T[o + 8]);
    if (y >= from && y <= to && !(y <= pane)) pane = y;
  }
  if (pane === pane) return pane;
  const p = paint(new Picture(b.s0, b.s1, from - 0.8, to + 0.6, C), out, 1, B.lo, B.hi, (k) => k !== HUNG);
  const i0 = p.col(b.s0 + 0.15), i1 = p.col(b.s1 - 0.15);
  const share = (j: number, f: (c: number) => boolean) => { let n = 0; for (let i = i0; i <= i1; i++) if (f(j * p.w + i)) n++; return n / (i1 - i0 + 1); };
  const on = (c: number) => Math.abs(p.d[c] - B.face) < ON, glass = (c: number) => on(c) && (p.k[c] === CLEAR || p.k[c] === PANE);
  const j0 = p.row(from - 0.3), f = share(j0, glass) > 0.5 ? glass : on;
  if (share(j0, f) < 0.5) return NaN;
  let last = j0, miss = 0;
  for (let j = j0; j < p.h && p.yAt(j) <= to + 0.3; j++) { if (share(j, f) > 0.5) { last = j; miss = 0; } else if (++miss > 5) break; }
  const y = p.yAt(last) + C / 2;
  return miss > 5 && y >= from && y <= to ? y : NaN;
}

export interface Refit {   foot?: number;   head?: number;   meet?: number }

export function stoopBefore(door: Hole, B: Below, out: Soup, R: Rise): number {
  const mid = (door.s0 + door.s1) / 2, w = (door.s1 - door.s0) * 0.3, top = Math.max(0, R.in) + SILL;
  const hit = R.solid?.(door.front + 0.15, mid) ?? NaN;
  if (hit - R.out > SILL && hit <= top) return hit;
  let y = NaN;
  if (B.seen && out.n) {
    const at = (d: number, s: number) => treadAt(out, door.front + d, s, R.out, top);
    const row = [-w, 0, w].map((o) => at(0.25, mid + o)).filter((v) => v === v).sort((p, q) => p - q);
    if (row.length >= 2 && row[row.length - 1] - row[0] < 0.06 && Math.abs(at(0.4, mid) - row[1]) < 0.06) y = row[1];
  }
  if (!(y === y)) { const k = ownHead(door, B)?.y0 ?? B.known ?? NaN; if (k <= top) y = k; }
  return y - R.out > SILL ? y : NaN;
}

export function refit(door: Hole, B: Below, out: Soup, R: Rise): Refit {
  if (!R.risers.length) {
    const q = B.drawn;
    if (q && Math.min(door.s1, q.s + q.width / 2) - Math.max(door.s0, q.s - q.width / 2) < 0.4) return {};
    const stoop = door.front - door.back > 0.01 && R.out < R.in - SILL ? stoopBefore(door, B, out, R) : NaN;
    if (stoop === stoop) {
      if (R.in - stoop <= SILL) return { meet: R.in };
      sink(door, stoop);
      return { foot: stoop };
    }
    const foot = footOf(door, B, out, R.out);
    if (!(foot === foot)) return {};
    sink(door, foot);
    return { foot };
  }
  const way = B.way ?? { s0: door.s0, s1: door.s1, y0: 0, y1: door.y1 }, was = Math.min(way.y0, 0);
  const under = floorUnder(R, door.back), front = floorUnder(R, Math.max(B.face, door.front));
  const res: Refit = {};
  if (R.taken !== undefined) {
    if (!door.mask) door.y1 = Math.max(door.y1, R.taken);
  } else if (R.lifted !== undefined && under > was) {
    res.head = R.lifted;
    if (!door.mask) {
      door.y1 = R.lifted;
      if (door.front - door.back < 0.5) { door.s0 = Math.max(door.s0, way.s0 - 0.1); door.s1 = Math.min(door.s1, way.s1 + 0.1); }
      if (way.s0 >= door.s0 - 0.1 && way.s1 <= door.s1 + 0.1) delete door.held;
    }
  } else if (spanOver(was, way.y1, under)) {
    const low = Math.max(under + 1.95, Math.min(way.y1, R.in + 1.8));
    const head = under < was ? headOf(door, B, out, low, way.y1 + 0.1) : NaN, known = head === head;
    const S = spanOver(was, way.y1, under, under < was ? Math.max(low, known ? head : Math.min(door.y1, way.y1)) : undefined)!;
    res.head = S.y1;
    if (B.leaved !== false && !door.mask) {
      door.y1 = under > was ? Math.max(door.y1, S.y1) : known ? S.y1 : Math.max(door.y1, S.y1);
      if (way.s0 >= door.s0 - 0.1 && way.s1 <= door.s1 + 0.1) delete door.held;
    }
  } else if (B.leaved && R.in - R.out > SILL && door.y1 < way.y1 - 0.05 && !door.mask && !((ownHead(door, B)?.y0 ?? -1) > R.in - SILL)) {
    door.y1 = way.y1;
    if (way.s0 >= door.s0 - 0.1 && way.s1 <= door.s1 + 0.1) delete door.held;
  }
  const foot = Math.min(under, front);
  if (-foot > LEVEL) { sink(door, foot); res.foot = foot; }
  return res;
}

function sink(door: Hole, foot: number) {
  const y0 = Math.min(door.y0, foot - 0.02);
  if (door.mask && y0 < door.y0) door.mask = stretch(door.mask, door, y0);
  door.y0 = y0;
}

export interface Face { p: number[][]; n: number[] }
const q = (n: number[], ...p: number[][]): Face => ({ n, p });

export function underFaces(D: Hole, top: number, foot: number, riser = 0.19, tread = 0.28): Face[] {
  const rise = top - foot, s0 = D.s0 - 0.01, s1 = D.s1 + 0.01, low = foot - 0.05, run = D.front - D.back;
  if (rise <= 0.01) return [];
  const up = (a: number, y0: number, y1: number) => q([0, 0, 1], [s0, y0, a], [s1, y0, a], [s1, y1, a], [s0, y1, a]);
  const flat = (a0: number, a1: number, y: number) => q([0, 1, 0], [s0, y, a0], [s1, y, a0], [s1, y, a1], [s0, y, a1]);
  const n = rise > SILL ? Math.ceil(rise / riser - 1e-6) : 1;
  if (n < 2 || run < (n - 1) * tread) {
    const a = D.back + 0.005;
    return run > 0.01 ? [up(a, low, top), flat(a, D.front + 0.04, foot - 0.004)] : [up(a, low, top)];
  }
  const out: Face[] = [], r = rise / n;
  for (let i = 0; i < n; i++) {
    const a = D.back + 0.005 + i * tread, y = top - i * r;
    out.push(up(a, i === n - 1 ? low : y - r, y));
    out.push(flat(a, i === n - 1 ? D.front + 0.04 : a + tread, y - r - (i === n - 1 ? 0.004 : 0)));
  }
  return out;
}

export interface Under {
  foot: number;
  built: boolean;
  flush: boolean;
  level?: boolean;
}

export function underOf(D: Hole, top: number, U: Under, Q: { floor: Face[]; walls: Face[]; roof: Face[] }) {
  if (U.level) return Q;
  const floor = U.built ? [] : underFaces(D, top - 0.004, U.foot, RISER, TREAD);
  if (!U.flush) return { ...Q, floor };
  if (!U.built) floor.push(q([0, 1, 0], [D.s0, top - 0.006, D.back - 0.3], [D.s1, top - 0.006, D.back - 0.3], [D.s1, top - 0.006, D.back + 0.005], [D.s0, top - 0.006, D.back + 0.005]));
  return { floor, walls: [], roof: [] };
}

export const builtIn = (R: Rise, a: number) => R.risers.some((r) => r.a < a - 0.06);

export function drawnFor<D extends { s: number; width: number; a: number }>(q: D | undefined, way: Box, whole = 0): D | undefined {
  if (!q) return q;
  const w = way.s1 - way.s0, mid = (way.s0 + way.s1) / 2, off = Math.abs(q.s - mid);
  return Math.max(whole, q.width) > w * 1.8 && off > 0.3 ? { ...q, s: mid, width: w } : q;
}
