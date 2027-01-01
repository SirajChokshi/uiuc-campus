

import { railed, SMALL } from './walkin-dh-polish.ts';

export type Family = 'stone' | 'concrete' | 'brick' | 'wood' | 'tile' | 'carpet';
export type Slot = 'tread' | 'riser' | 'nose' | 'strip' | 'cheek' | 'cap' | 'rail' | 'shade';
export type P3 = [number, number, number];

export interface Face { slot: Slot; p: P3[]; n: P3 | P3[]; k?: number[];   e?: number[] }

export interface Edge {
  wall: number;
  free: number;
}

export interface Shape {
  width: number;
  risers: { t: number; y: number }[];
  outY: number; inY: number;
  a1: number; a0: number;
  sunk: boolean;
  sill?: boolean;
  family: Family;
  outdoors: boolean;
  edges: [Edge, Edge];
  rail: boolean;
  strip: boolean;
  back?: boolean;
  slope?: { run: number };
  drop?: number;
  passage?: number;
}

export interface Built {
  faces: Face[];
  guards: number[][];
  rails: number;
  cheeks: ('wall' | 'kerb' | 'stringer' | 'plain' | 'lined')[];
}

export const RAILED = 4;
const GRIP = 0.9, TUBE = 0.021;
export const SNUG = 0.35;

interface Profile { over: number; thick: number; round: number; segs: number }
const PROFILES: Record<Family, Profile> = {
  stone: { over: 0.022, thick: 0.05, round: 0.01, segs: 2 },
  concrete: { over: 0, thick: 0.03, round: 0.014, segs: 2 },
  brick: { over: 0.015, thick: 0.065, round: 0.006, segs: 1 },
  wood: { over: 0.028, thick: 0.032, round: 0.014, segs: 3 },
  tile: { over: 0.012, thick: 0.03, round: 0.008, segs: 2 },
  carpet: { over: 0.02, thick: 0.04, round: 0.018, segs: 3 },
};

interface Climb { dir: number; o: number; u: number[]; y: number[]; foot: number; end: number }

function climbOf(S: Shape): Climb {
  const R = S.risers, up = S.inY > S.outY, ys = [S.outY, ...R.map((r) => r.y)];
  if (up) { const o = R[0].t; return { dir: -1, o, u: R.map((r) => o - r.t), y: ys, foot: S.a1 - o, end: o - S.a0 }; }
  const n = R.length, o = R[n - 1].t;
  return { dir: 1, o, u: R.map((r) => r.t - o).reverse(), y: ys.reverse(), foot: o - S.a0, end: S.a1 - o };
}

class Pen {
  faces: Face[] = [];
  guards: number[][] = [];
  private C: Climb;
  constructor(C: Climb) { this.C = C; }
  a(u: number) { return this.C.o + this.C.dir * u; }
  pt(s: number, y: number, u: number): P3 { return [s, y, this.a(u)]; }
  dir(s: number, y: number, u: number): P3 { const l = Math.hypot(s, y, u) || 1; return [s / l, y / l, (this.C.dir * u) / l]; }
  face(slot: Slot, n: P3, p: P3[], k?: number[] | number, e?: number[]) {
    const f: Face = { slot, n: this.dir(...n), p: p.map((q) => this.pt(...q)) };
    if (k !== undefined) f.k = typeof k === 'number' ? p.map(() => k) : k;
    if (e) f.e = e;
    this.faces.push(f);
  }
  top(slot: Slot, s0: number, s1: number, y: number, u0: number, u1: number, k0 = 1, k1 = k0) {
    if (u1 - u0 > 1e-4 && s1 - s0 > 1e-4) this.face(slot, [0, 1, 0], [[s0, y, u0], [s1, y, u0], [s1, y, u1], [s0, y, u1]], [k0, k0, k1, k1]);
  }
  across(slot: Slot, s0: number, s1: number, u: number, y0: number, y1: number, d: number, k0 = 1, k1 = k0) {
    if (y1 - y0 > 1e-4 && s1 - s0 > 1e-4) this.face(slot, [0, 0, d], [[s0, y0, u], [s1, y0, u], [s1, y1, u], [s0, y1, u]], [k0, k0, k1, k1]);
  }
  along(slot: Slot, s: number, u0: number, u1: number, y0: number, y1: number, d: number, k0 = 1, k1 = k0) {
    if (y1 - y0 > 1e-4 && u1 - u0 > 1e-4) this.face(slot, [d, 0, 0], [[s, y0, u0], [s, y0, u1], [s, y1, u1], [s, y1, u0]], [k0, k0, k1, k1]);
  }
  box(slot: Slot, s0: number, s1: number, y0: number, y1: number, u0: number, u1: number, k0 = 1, k1 = 1, lid: Slot = slot) {
    this.top(lid, s0, s1, y1, u0, u1, k1);
    this.across(slot, s0, s1, u0, y0, y1, -1, k0, k1); this.across(slot, s0, s1, u1, y0, y1, 1, k0, k1);
    this.along(slot, s0, u0, u1, y0, y1, -1, k0, k1); this.along(slot, s1, u0, u1, y0, y1, 1, k0, k1);
  }
  slab(slot: Slot, s0: number, s1: number, u0: number, u1: number, lo0: number, hi0: number, lo1: number, hi1: number, o: { lid?: Slot; ends?: boolean; under?: boolean; k0?: number; k1?: number } = {}) {
    if (u1 - u0 < 1e-4) return;
    const { lid = slot, ends = false, under = false, k0 = 1, k1 = 1 } = o, du = u1 - u0;
    this.face(lid, [0, du, -(hi1 - hi0)], [[s0, hi0, u0], [s1, hi0, u0], [s1, hi1, u1], [s0, hi1, u1]], k1);
    if (under) this.face(slot, [0, -du, lo1 - lo0], [[s0, lo0, u0], [s1, lo0, u0], [s1, lo1, u1], [s0, lo1, u1]], k0);
    this.face(slot, [-1, 0, 0], [[s0, lo0, u0], [s0, lo1, u1], [s0, hi1, u1], [s0, hi0, u0]], [k0, k0, k1, k1]);
    this.face(slot, [1, 0, 0], [[s1, lo0, u0], [s1, lo1, u1], [s1, hi1, u1], [s1, hi0, u0]], [k0, k0, k1, k1]);
    if (ends) { this.across(slot, s0, s1, u0, lo0, hi0, -1, k0, k1); this.across(slot, s0, s1, u1, lo1, hi1, 1, k0, k1); }
  }
  tube(slot: Slot, path: P3[], r: number, sides = 8, caps = true) {
    const P = path.filter((q, i) => !i || Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1], q[2] - path[i - 1][2]) > 1e-3);
    if (P.length < 2) return;
    const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const unit = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const seg = P.slice(1).map((q, i) => unit(sub(q, P[i])));
    let X = unit(cross(seg[0], Math.abs(seg[0][0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const rings = P.map((c, i) => {
      const A = seg[Math.max(0, i - 1)], B = seg[Math.min(seg.length - 1, i)], T: P3 = unit([A[0] + B[0], A[1] + B[1], A[2] + B[2]]);
      const Y = unit(cross(T, X)); X = unit(cross(Y, T));
      const mitre = 1 / Math.max(0.6, T[0] * A[0] + T[1] * A[1] + T[2] * A[2]);
      const bend = unit(sub(B, A));
      const ring: { p: P3; n: P3 }[] = [];
      for (let j = 0; j < sides; j++) {
        const t = (j / sides) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
        const n: P3 = [X[0] * cs + Y[0] * sn, X[1] * cs + Y[1] * sn, X[2] * cs + Y[2] * sn];
        const w = Math.abs(n[0] * bend[0] + n[1] * bend[1] + n[2] * bend[2]), q = r * (1 + (mitre - 1) * w);
        ring.push({ p: this.pt(c[0] + n[0] * q, c[1] + n[1] * q, c[2] + n[2] * q), n: this.dir(...n) });
      }
      return ring;
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < sides; j++) {
      const m = (j + 1) % sides, q = [rings[i][j], rings[i][m], rings[i + 1][m], rings[i + 1][j]];
      this.faces.push({ slot, p: q.map((v) => v.p), n: q.map((v) => v.n) });
    }
    if (caps) {
      const A = seg[0], B = seg[seg.length - 1];
      this.faces.push({ slot, p: rings[0].map((v) => v.p), n: this.dir(-A[0], -A[1], -A[2]) });
      this.faces.push({ slot, p: rings[rings.length - 1].map((v) => v.p), n: this.dir(...B) });
    }
  }
  guard(s0: number, s1: number, y0: number, y1: number, u0: number, u1: number) {
    const a = this.a(u0), b = this.a(u1);
    this.guards.push([Math.min(s0, s1), y0, Math.min(a, b), Math.max(s0, s1), y1, Math.max(a, b)]);
  }
  shadow(s0: number, u0: number, s1: number, u1: number, ds: number, du: number, y: number, k: number) {
    this.face('shade', [0, 1, 0], [[s0, y, u0], [s1, y, u0], [s1 + ds, y, u1 + du], [s0 + ds, y, u0 + du]], k, [0, 0, 1, 1]);
  }
}

const span = (side: number, from: number, to: number): [number, number] => (side > 0 ? [from, to] : [-to, -from]);

export function shapeOf(S: Shape): Built {
  const C = climbOf(S), pen = new Pen(C), out: Built = { faces: pen.faces, guards: pen.guards, rails: 0, cheeks: [] };
  const n = C.u.length, hw = S.width / 2, lo = C.y[0], hi = C.y[n], rise = hi - lo;
  if (!n || rise < 0.01) return out;
  const end = Math.max(C.end, C.u[n - 1]), foot = Math.max(0, C.foot), FOOT = 0.06 + Math.max(0, S.drop ?? 0);
  const stop = S.passage === undefined ? Infinity : (S.passage - C.o) * C.dir;
  const snug = S.edges.map((e) => e.wall <= SNUG);

  const into = S.sunk && !S.sill && !S.slope ? null : 0.01;
  const s0 = -hw - (snug[0] && into !== null ? Math.max(0, S.edges[0].wall) + into : 0), s1 = hw + (snug[1] && into !== null ? Math.max(0, S.edges[1].wall) + into : 0);

  if (S.sill || S.slope) {
    const run = S.slope?.run ?? Math.max(0.08, rise * 1.8), u0 = S.slope ? C.u[n - 1] / 2 - run / 2 : -run;
    slope(pen, S, out, s0, s1, lo, hi, u0, u0 + run, Math.max(end, u0 + run), S.sunk ? Math.max(0, foot + u0) : 0, snug, FOOT);
    return out;
  }

  const F = PROFILES[S.family];
  const going = n > 1 ? C.u[n - 1] / (n - 1) : 0.3, pitch = n > 1 ? (hi - C.y[1]) / Math.max(0.1, C.u[n - 1]) : rise / 0.3;
  const line = (u: number) => Math.min(hi, C.y[1] + Math.max(0, u) * pitch);
  const floorAt = (u: number) => { let y = lo; for (let i = 0; i < n; i++) if (u >= C.u[i] - 1e-6) y = C.y[i + 1]; return y; };

  const kinds: Built['cheeks'] = [];
  const reach: [number, number] = [s0, s1];
  const kerbTop: (number | null)[] = [null, null];
  const kerbAt: number[] = [0, 0];
  const wooden = S.family === 'wood', flank = Math.min(end, Math.max(C.u[n - 1], stop));
  for (const i of [0, 1]) {
    const side = i ? 1 : -1, E = S.edges[i];
    if (snug[i]) {
      kinds.push('wall');
      const w = hw + Math.max(0, E.wall);
      if (S.sunk) {
        let u = -foot;
        for (let j = 0; j < n; j++) { pen.along('cheek', side * hw, u, C.u[j], C.y[j] - 0.01, hi, -side, 0.62, 0.95); u = C.u[j]; }
        const [l0, l1] = span(side, hw - 0.012, w + 0.03);
        pen.box('cap', l0, l1, hi - 0.035, hi + 0.012, -foot - 0.012, C.u[n - 1], 0.85, 1);
      }
      if (!S.outdoors) {
        const [b0, b1] = span(side, w - 0.016, w + 0.01), up = 0.1, slot: Slot = wooden || S.family === 'carpet' ? 'cap' : 'cheek';
        const run = C.u[n - 1];
        if (S.sunk) {
          const [c0, c1] = span(side, w - 0.022, w + 0.01);
          pen.slab(slot, c0, c1, -foot, run, hi, hi + up, hi, hi + up, { ends: true });
          continue;
        }
        pen.slab(slot, b0, b1, 0, run, lo, Math.min(hi + up, C.y[1] + up), hi - 0.02, hi + up);
        if (!S.sunk && end - run > 0.02) pen.slab(slot, b0, b1, run, end, hi - 0.02, hi + up, hi - 0.02, hi + up);
        pen.across(slot, b0, b1, 0, lo, Math.min(hi + up, C.y[1] + up), -1);
        if (end - run <= 0.02) pen.across(slot, b0, b1, run, hi - 0.02, hi + up, 1);
      }
      continue;
    }
    if (S.sunk) {
      kinds.push('lined');
      const from = -foot, to = C.u[n - 1], w = hw;
      let u = from;
      for (let j = 0; j < n; j++) { pen.along('cheek', side * w, u, C.u[j], C.y[j] - 0.01, hi, -side, 0.62, 0.95); u = C.u[j]; }
      const [l0, l1] = span(side, w - 0.012, w + 0.07);
      pen.box('cap', l0, l1, hi - 0.035, hi + 0.012, from - 0.012, to, 0.85, 1);
      kerbAt[i] = w + 0.035;
      continue;
    }
    const thick = wooden ? 0.04 : S.outdoors ? 0.2 : 0.12;
    if (n >= 2 && E.free >= thick + 0.02 && (S.outdoors || wooden || n >= 3)) {
      const [b0, b1] = span(side, hw, hw + thick), run = C.u[n - 1];
      if (wooden) {
        kinds.push('stringer');
        const up = 0.05, u0 = -0.04;
        pen.slab('cheek', b0, b1, u0, run, lo - FOOT, C.y[1] + up, lo - FOOT, hi + up, { k0: 0.75 });
        pen.across('cheek', b0, b1, u0, lo - FOOT, C.y[1] + up, -1, 0.75, 1);
        if (flank - run > 0.02) { pen.slab('cheek', b0, b1, run, flank, lo - FOOT, hi + up, lo - FOOT, hi + up, { k0: 0.75 }); pen.across('cheek', b0, b1, flank, lo - FOOT, hi + up, 1, 0.75, 1); }
        else pen.across('cheek', b0, b1, run, lo - FOOT, hi + up, 1, 0.75, 1);
        pen.guard(b0, b1, lo, hi, u0, flank);
        kerbTop[i] = up;
      } else {
        kinds.push('kerb');
        const up = S.outdoors ? 0.14 : 0.1, cap = 0.05, lip = 0.015, blocks = Math.max(1, Math.round(run / 1.1)), len = (run + 0.06) / blocks;
        for (let b = 0; b < blocks; b++) {
          const u0 = -0.06 + b * len, u1 = b === blocks - 1 ? flank : u0 + len, top = line(b === blocks - 1 ? run : u0 + len) + up;
          pen.box('cheek', b0, b1, lo - FOOT, top - cap, u0, u1, 0.7, 0.92);
          pen.box('cap', b0 - lip, b1 + lip, top - cap, top, u0 - lip, b === blocks - 1 && (!S.back || flank < end) ? u1 : u1 + (b === blocks - 1 ? lip : 0), 0.9, 1);
          pen.face('cap', [0, -1, 0], [[b0 - lip, top - cap, u0 - lip], [b1 + lip, top - cap, u0 - lip], [b1 + lip, top - cap, u1], [b0 - lip, top - cap, u1]], 0.6);
          pen.guard(b0, b1, lo, top, u0, u1);
        }
        kerbTop[i] = up;
        pen.shadow(side * (hw + thick), -0.06, side * (hw + thick), flank, side * 0.25, 0, lo + 0.008, 0.4);
      }
      kerbAt[i] = hw + thick / 2;
      continue;
    }
    kinds.push('plain');
    for (let j = 0; j < n; j++) {
      const u0 = C.u[j], u1 = j + 1 < n ? C.u[j + 1] : flank;
      pen.along('cheek', side * hw, u0, u1, lo - FOOT, C.y[j + 1], side, 0.72, 0.95);
    }
    if (flank > 0.02) pen.shadow(side * hw, 0, side * hw, flank, side * 0.22, 0, lo + 0.008, 0.35);
  }
  if (!S.sunk && end - flank > 0.01) for (const i of [0, 1]) if (!snug[i]) pen.along('cheek', i ? hw : -hw, flank, end, lo - FOOT, hi, i ? 1 : -1, 0.72, 0.95);
  out.cheeks = kinds;
  const [t0, t1] = reach;

  if (S.sunk && foot > 0.005) {
    const g = Math.min(0.2, foot);
    pen.top('tread', t0, t1, lo, -foot, -g, 0.95, 0.95);
    pen.top('tread', t0, t1, lo, -g, 0, 0.95, 0.62);
    if (S.back !== false) pen.across('cheek', t0, t1, -foot, lo - 0.01, hi, 1, 0.62, 0.9);
  }
  for (let j = 0; j < n; j++) {
    const u = C.u[j], y0 = C.y[j], y1 = C.y[j + 1], h = y1 - y0;
    if (h < 0.005) continue;
    const last = j === n - 1, next = last ? end : C.u[j + 1], deep = next - u;
    const thick = Math.min(F.thick, h * 0.45), r = Math.min(F.round, thick * 0.6), over = F.over, nose = u - over;
    const base = j === 0 && !S.sunk ? y0 - FOOT : y0;
    const mid = y0 + (h - thick) * 0.55;
    pen.across('riser', t0, t1, u, base, mid, -1, S.outdoors ? 0.72 : 0.62, 0.92);
    pen.across('riser', t0, t1, u, mid, y1 - thick, -1, 0.92, over ? (S.outdoors ? 0.7 : 0.55) : 0.96);
    if (over) pen.face('nose', [0, -1, 0], [[t0, y1 - thick, nose], [t1, y1 - thick, nose], [t1, y1 - thick, u], [t0, y1 - thick, u]], 0.55);
    pen.across('nose', t0, t1, nose, y1 - thick, y1 - r, -1, 0.95, 1);
    for (let q = 0; q < F.segs; q++) {
      const A = (q / F.segs) * Math.PI / 2, B = ((q + 1) / F.segs) * Math.PI / 2;
      const at = (t: number): [number, number] => [y1 - r + r * Math.sin(t), nose + r - r * Math.cos(t)];
      const [ya, ua] = at(A), [yb, ub] = at(B), na = pen.dir(0, Math.sin(A), -Math.cos(A)), nb = pen.dir(0, Math.sin(B), -Math.cos(B));
      pen.faces.push({ slot: 'nose', p: [pen.pt(t0, ya, ua), pen.pt(t1, ya, ua), pen.pt(t1, yb, ub), pen.pt(t0, yb, ub)], n: [na, na, nb, nb] });
    }
    if (over) for (const i of [0, 1]) if (kinds[i] === 'plain') pen.along('nose', i ? t1 : t0, nose, u, y1 - thick, y1, i ? 1 : -1, 0.9);
    let v = nose + r;
    const lip = Math.min(next, u + (over ? 0.03 : 0.02));
    const onFloor = last && deep < 0.08;
    if (onFloor) {
      const w = u + 0.05;
      pen.top('nose', t0, t1, y1 + 0.006, v, w);
      pen.across('nose', t0, t1, w, y1, y1 + 0.006, 1);
      continue;
    }
    pen.top('nose', t0, t1, y1, v, lip);
    v = Math.max(v, lip);
    if (S.strip && deep > 0.2 && t1 - t0 > 0.5) {
      const w = v + 0.045, inset = 0.06;
      pen.top('strip', t0 + inset, t1 - inset, y1, v, w);
      pen.top('tread', t0, t0 + inset, y1, v, w); pen.top('tread', t1 - inset, t1, y1, v, w);
      v = w;
    }
    if (last) {
      const cuts = Math.max(1, Math.ceil((next - v) / 0.6));
      for (let c = 0; c < cuts; c++) pen.top('tread', t0, t1, y1, v + ((next - v) * c) / cuts, v + ((next - v) * (c + 1)) / cuts);
    } else {
      const g = Math.max(v, next - Math.min(S.outdoors ? 0.14 : 0.18, (next - v) * 0.6));
      pen.top('tread', t0, t1, y1, v, g, 1, S.outdoors ? 0.97 : 0.94);
      pen.top('tread', t0, t1, y1, g, next, S.outdoors ? 0.97 : 0.94, S.outdoors ? 0.74 : 0.6);
    }
  }
  if (!S.sunk) {
    pen.shadow(t0, 0, t1, 0, 0, -0.24, lo + 0.008, 0.38);
    if (S.back && end - C.u[n - 1] > 0.02) pen.across('cheek', t0, t1, end, lo - FOOT, hi, 1, 0.7, 0.95);
  }

  if (S.rail && n >= RAILED && railed(rise)) {
    const run = C.u[n - 1];
    const both = S.width >= 1.5;
    const right = C.dir > 0 ? 1 : 0, [f0, f1] = S.edges.map((e) => Math.min(e.free, 3));
    const pick = snug[0] !== snug[1] ? (snug[0] ? 0 : 1) : Math.abs(f0 - f1) > 0.5 ? (f0 > f1 ? 0 : 1) : right;
    for (const i of [0, 1]) {
      const side = i ? 1 : -1, kind = kinds[i];
      const guarded = kind === 'lined' && rise > 0.6;
      if (!both && i !== pick && !guarded) continue;
      if (kind === 'lined') {
        const s = side * kerbAt[i], u0 = Math.min(-0.02, -foot + 0.08), u1 = run + 0.1, y = hi + GRIP;
        pen.tube('rail', [[s, hi - 0.02, u0], [s, y, u0], [s, y, u1], [s, hi - 0.02, u1]], TUBE, 8, false);
        const posts = Math.max(1, Math.ceil((u1 - u0) / 1.3));
        for (let q = 1; q < posts; q++) { const u = u0 + ((u1 - u0) * q) / posts; pen.tube('rail', [[s, hi - 0.02, u], [s, y, u]], TUBE * 0.8, 6, false); }
        for (const d of [0.3, 0.6]) pen.tube('rail', [[s, y - d, u0], [s, y - d, u1]], 0.012, 6, false);
        pen.guard(s - 0.03, s + 0.03, hi, y, u0, u1);
        out.rails++;
        continue;
      }
      if (kind === 'wall') {
        const w = hw + Math.max(0, S.edges[i].wall), s = side * (w - 0.065), wall = side * (w + 0.005);
        const ua = S.sunk ? Math.min(0, Math.max(-foot + 0.05, -0.25)) : -0.25, ub = run + Math.min(0.3, Math.max(0, S.sunk ? 0.3 : flank - run - 0.05));
        const ya = C.y[1] + GRIP, yb = hi + GRIP;
        pen.tube('rail', [[wall, ya, ua], [s, ya, ua], [s, ya, 0], [s, yb, run], [s, yb, ub], [wall, yb, ub]], TUBE, 8, false);
        const posts = Math.max(2, Math.ceil(run / 1.2) + 1);
        for (let q = 0; q < posts; q++) {
          const u = 0.1 + ((run - 0.2) * q) / (posts - 1), y = line(u) + GRIP;
          pen.tube('rail', [[wall, y - 0.07, u], [s, y - 0.07, u], [s, y, u]], 0.008, 6, false);
          pen.tube('rail', [[wall, y - 0.07, u], [wall - side * 0.015, y - 0.07, u]], 0.035, 8);
        }
        out.rails++;
        continue;
      }
      const onKerb = kind === 'kerb' || kind === 'stringer';
      const s = side * (onKerb ? kerbAt[i] : hw - 0.06);
      const stand = (u: number) => {
        if (kind === 'kerb') {
          const blocks = Math.max(1, Math.round(run / 1.1)), len = (run + 0.06) / blocks, b = Math.min(blocks - 1, Math.max(0, Math.floor((u + 0.06) / len)));
          return line(b === blocks - 1 ? run : -0.06 + (b + 1) * len) + kerbTop[i]!;
        }
        if (kind === 'stringer') return Math.min(hi, C.y[1] + ((hi - C.y[1]) * (u + 0.04)) / (run + 0.04)) + kerbTop[i]!;
        return floorAt(u);
      };
      const ua = Math.min(0.08, going * 0.3), ub = S.sunk ? run + 0.08 : Math.max(run, Math.min(run + 0.08, flank - 0.04));
      const ya = line(ua) + GRIP, yb = hi + GRIP;
      const ext = S.sunk ? 0.25 : Math.max(0, Math.min(0.3, flank - ub - 0.05));
      const path: P3[] = [[s, ya, ua], [s, yb, run]];
      if (ub + ext > run + 0.01) path.push([s, yb, ub + ext]);
      pen.tube('rail', [[s, stand(ua) - 0.02, ua], ...path, [s, stand(ub + ext) - 0.02, ub + ext]], TUBE, 8, false);
      const posts = Math.max(1, Math.ceil((ub + ext - ua) / 1.3));
      for (let q = 1; q < posts; q++) { const u = ua + ((ub + ext - ua) * q) / posts; pen.tube('rail', [[s, stand(u) - 0.02, u], [s, line(u) + GRIP, u]], TUBE * 0.8, 6, false); }
      for (const u of [ua, ub + ext]) pen.tube('rail', [[s, stand(u) - 0.01, u], [s, stand(u) + 0.012, u]], 0.045, 8);
      if (rise > 0.6) {
        if (wooden && !S.outdoors) {
          const bars = Math.floor((ub + ext - ua) / 0.13);
          for (let q = 1; q < bars; q++) { const u = ua + ((ub + ext - ua) * q) / bars; pen.tube('rail', [[s, stand(u), u], [s, line(u) + GRIP, u]], 0.008, 4, false); }
        } else for (const d of [0.3, 0.6]) {
          const mid: P3[] = [[s, ya - d, ua], [s, yb - d, run]];
          if (ub + ext > run) mid.push([s, yb - d, ub + ext]);
          pen.tube('rail', mid, 0.012, 6, false);
        }
      }
      pen.guard(s - 0.03, s + 0.03, Math.min(stand(ua), hi), yb, ua, ub + ext);
      out.rails++;
    }
  }
  return out;
}

function slope(pen: Pen, S: Shape, out: Built, s0: number, s1: number, lo: number, hi: number, u0: number, u1: number, end: number, foot: number, snug: boolean[], drop: number) {
  const h = hi - lo, run = u1 - u0, hw = S.width / 2, ramp = !S.sill;
  const top = S.sunk ? hi : hi + 0.002, base = S.sunk ? lo : lo - 0.003, slot: Slot = ramp ? 'tread' : 'nose';
  const flat = ramp || S.sunk ? end : Math.max(end, u1 + 0.04);
  const yAt = (u: number) => base + ((top - base) * Math.max(0, Math.min(run, u - u0))) / run;
  const cuts = ramp ? Math.max(1, Math.ceil(run / 0.6)) : 1;
  for (let c = 0; c < cuts; c++) {
    const a = u0 + (run * c) / cuts, b = u0 + (run * (c + 1)) / cuts;
    pen.face(slot, [0, run, -h], [[s0, yAt(a), a], [s1, yAt(a), a], [s1, yAt(b), b], [s0, yAt(b), b]], ramp ? 1 : [0.85, 0.85, 1, 1]);
  }
  const more = Math.max(1, Math.ceil((flat - u1) / 0.6));
  for (let c = 0; c < more; c++) pen.top(slot, s0, s1, top, u1 + ((flat - u1) * c) / more, u1 + ((flat - u1) * (c + 1)) / more);
  if (foot > 0.005) {
    pen.top('tread', s0, s1, lo, u0 - foot, u0, 0.95);
    if (S.back !== false) pen.across('cheek', s0, s1, u0 - foot, lo - 0.01, hi, 1, 0.62, 0.9);
  }
  const rails = ramp && S.rail && railed(h);
  for (const i of [0, 1]) {
    const d = i ? 1 : -1, s = i ? s1 : s0;
    if (snug[i]) out.cheeks.push('wall');
    else if (S.sunk) {
      out.cheeks.push('lined');
      pen.along('cheek', s, u0 - foot, u0, lo, hi, -d, 0.62, 0.95);
      pen.face('cheek', [-d, 0, 0], [[s, lo, u0], [s, hi, u1], [s, hi, u0]], [0.62, 0.95, 0.95]);
      const [l0, l1] = span(d, hw - 0.012, hw + 0.07);
      pen.box('cap', l0, l1, hi - 0.035, hi + 0.006, u0 - foot - 0.012, u1, 0.85, 1);
    } else if (ramp && h > SMALL) {
      out.cheeks.push('kerb');
      const [b0, b1] = span(d, hw, hw + 0.1), up = 0.1;
      pen.slab('cheek', b0, b1, u0, u1, lo - drop, lo + up, lo - drop, hi + up, { lid: 'cap', k0: 0.72 });
      pen.slab('cheek', b0, b1, u1, flat, lo - drop, hi + up, lo - drop, hi + up, { lid: 'cap', k0: 0.72 });
      pen.across('cheek', b0, b1, u0, lo - drop, lo + up, -1, 0.72, 1);
      pen.across('cheek', b0, b1, flat, lo - drop, hi + up, 1, 0.72, 1);
      pen.guard(b0, b1, lo, hi, u0, flat);
    } else {
      out.cheeks.push('plain');
      pen.face(slot, [d, 0, 0], [[s, lo - 0.02, u0], [s, lo - 0.02, flat], [s, top, flat], [s, top, u1], [s, base, u0]], 0.8);
    }
    if (!rails) continue;
    const walled = snug[i], w = hw + Math.max(0, walled ? S.edges[i].wall : 0), x = d * (walled ? w - 0.065 : S.sunk ? hw + 0.035 : hw + 0.05);
    const stand = (u: number) => (S.sunk ? hi : yAt(u) + 0.08);
    const a = u0, b = Math.min(u1 + 0.3, S.sunk ? u1 + 0.3 : Math.max(u1, flat - 0.05)), ya = lo + GRIP, yb = hi + GRIP;
    const path: P3[] = [[x, ya, a], [x, yb, u1], [x, yb, b]];
    if (walled) {
      const wall = d * (w + 0.005);
      pen.tube('rail', [[wall, ya, a], ...path, [wall, yb, b]], TUBE, 8, false);
      const k = Math.max(1, Math.ceil(run / 1.2));
      for (let q = 0; q <= k; q++) { const u = a + 0.1 + ((run - 0.2) * q) / k, y = yAt(u) + GRIP; pen.tube('rail', [[wall, y - 0.07, u], [x, y - 0.07, u], [x, y, u]], 0.008, 6, false); }
    } else {
      pen.tube('rail', [[x, stand(a) - 0.02, a], ...path, [x, stand(b) - 0.02, b]], TUBE, 8, false);
      const k = Math.max(1, Math.ceil((b - a) / 1.5));
      for (let q = 1; q < k; q++) { const u = a + ((b - a) * q) / k; pen.tube('rail', [[x, stand(u) - 0.02, u], [x, yAt(u) + GRIP, u]], TUBE * 0.8, 6, false); }
      pen.tube('rail', path.map(([p, y, u]): P3 => [p, y - 0.45, u]), 0.012, 6, false);
      pen.guard(x - 0.03, x + 0.03, lo, yb, a, b);
    }
    out.rails++;
  }
}
