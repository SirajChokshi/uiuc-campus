import type { XZ } from '../../../../core/data.ts';
import type { Out } from '../../build-roads.ts';
import { CURB_H, CURB_W, ROAD_Y, type Layout, type Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import { sideCut } from '../../realism/curbs-plan.ts';
import { inlay } from '../../realism/roadwear-lanes.ts';
import { wornPaint } from '../../realism/roadwear-paint.ts';
import { wears } from '../../realism/roadwear-plan.ts';
import { L as WL, SLAB } from '../../surfaces.ts';
import { hashStr, lerp } from '../../util.ts';
import type { Median, MedianRow } from './medians.ts';

const B_ROAD = 4, B_MARK = 6, YELLOW = 0xe8b830;
const INSET = 0.3, LINE = 0.12, HATCH = 3;

const across = (r: MedianRow, o: number): XZ => { const dx = r.q[0] - r.p[0], dz = r.q[1] - r.p[1], l = Math.hypot(dx, dz) || 1; return [r.p[0] + (dx / l) * o, r.p[1] + (dz / l) * o]; };
const width = (r: MedianRow) => Math.hypot(r.q[0] - r.p[0], r.q[1] - r.p[1]);
const V = (p: XZ, u: number, v: number, h: number) => [p[0], p[1], u, v, h];

function mix(a: MedianRow, b: MedianRow, d: number): MedianRow {
  const t = (d - a.d) / (b.d - a.d || 1), m = (p: XZ, q: XZ): XZ => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  return { ...a, p: m(a.p, b.p), q: m(a.q, b.q), gap: lerp(a.gap, b.gap, t), d };
}
function rowAt(R: MedianRow[], d: number) {
  let i = 0;
  while (i < R.length - 2 && R[i + 1].d < d) i++;
  return mix(R[i], R[i + 1], d);
}

export function drawMedians(o: Out, lay: Layout, st: Street, s0: number, s1: number) {
  for (const M of lay.medians!.of(st)) {
    const R = M.rows, mine = (i: number) => R[i].st === st && R[i].s >= s0 - 1e-6 && R[i].s < s1 - 1e-6 && R[i + 1].d - R[i].d > 0.02;
    let a = 0;
    while (a < R.length - 1 && !mine(a)) a++;
    if (a >= R.length - 1) continue;
    let b = a;
    while (b < R.length - 1 && (mine(b) || (R[b].st === st && R[b].s < s1 - 1e-6))) b++;
    if (M.raised) cap(o, lay, M, a, b); else paint(o, lay, st, M, a, b);
  }
}

function paint(o: Out, lay: Layout, st: Street, M: Median, a: number, b: number) {
  const g = o.g, R = M.rows, e = st.e, step = o.lod ? 4 : 2;
  g.use(st.s.layer, st.s.tint, 0.92 + (hashStr(e.road.name ?? e.road.id) % 16) / 100, B_ROAD + 1);
  const along = (r: MedianRow) => (r.st === st ? r.s : e.line.len);
  const runs: [number, number][] = [];
  for (let i = a; i < b; i += step) runs.push([i, Math.min(b, i + step)]);
  const lay1 = (inl: boolean) => {
    for (const [i, k] of runs) {
      const A = R[i], B = R[k], h = ROAD_Y - 0.001, hw = e.hw;
      const P = (r: MedianRow, w: number) => { const p = across(r, w); return inl ? V(p, -hw - w, along(r), h) : V(p, p[0], p[1], h); };
      g.drape([P(A, -0.15), P(A, width(A) + 0.15), P(B, width(B) + 0.15), P(B, -0.15)]);
    }
    for (const [n, i] of [[0, a === 0 ? 0 : -1], [1, b === R.length - 1 ? b : -1]]) {
      const nose = i < 0 ? null : M.noses[n];
      if (!nose) continue;
      const r = R[i], [, , dx, dz] = e.line.at(r.s), c: XZ = [(r.p[0] + r.q[0]) / 2, (r.p[1] + r.q[1]) / 2];
      const Q = (p: XZ) => (inl ? V(p, -e.hw - ((p[0] - r.p[0]) * dz - (p[1] - r.p[1]) * dx), r.s + (p[0] - r.p[0]) * dx + (p[1] - r.p[1]) * dz, ROAD_Y - 0.001) : V(p, p[0], p[1], ROAD_Y - 0.001));
      const ring = [r.p, ...(nose[0] && Math.hypot(nose[0][0] - r.p[0], nose[0][1] - r.p[1]) > Math.hypot(nose[0][0] - r.q[0], nose[0][1] - r.q[1]) ? [...nose].reverse() : nose), r.q];
      for (let k = 0; k < ring.length - 1; k++) g.drape([Q(c), Q(ring[k]), Q(ring[k + 1])]);
    }
  };
  if (!(o.inlaid && o.lod < 2 && inlay(g, lay.streets, st, () => lay1(true)))) lay1(false);
  if (o.lod > 1) return;

  const crossing = (r: MedianRow) => r.st.cross.some((c) => Math.abs(c.s - r.s) < c.w / 2 + 0.5) || r.o.cross.some((c) => Math.abs(c.s - r.os) < c.w / 2 + 0.5);
  const h = ROAD_Y + 0.01, left = -INSET, right = (r: MedianRow) => width(r) + INSET;
  const draw = () => {
    g.use(WL.paint, YELLOW, 1, B_MARK);
    for (const [i, k] of runs) {
      const A = R[i], B = R[k];
      if (crossing(A) || crossing(B)) continue;
      for (const [u, v] of [[left, left], [right(A), right(B)]]) g.drape([V(across(A, u - LINE / 2), -1, A.d, h), V(across(A, u + LINE / 2), 1, A.d, h), V(across(B, v + LINE / 2), 1, B.d, h), V(across(B, v - LINE / 2), -1, B.d, h)]);
    }
    if (o.lod) return;
    const d0 = R[0].d, end = R[R.length - 1].d;
    for (let d = d0 + 0.8 + Math.ceil(Math.max(0, R[a].d - d0 - 0.8) / HATCH) * HATCH; d < R[b].d; d += HATCH) {
      const A = rowAt(R, d), lean = width(A) + 2 * INSET;
      if (d + lean + 0.3 > end) break;
      const B = rowAt(R, d + lean);
      if (crossing(A) || crossing(B)) continue;
      const p = across(A, left), q = across(B, right(B)), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (-(q[1] - p[1]) / l) * 0.1, nz = ((q[0] - p[0]) / l) * 0.1;
      const W = (c: XZ, k: number) => [c[0] + nx * k, c[1] + nz * k, c[0] + nx * k, c[1] + nz * k, h];
      g.drape([W(p, -1), W(p, 1), W(q, 1), W(q, -1)]);
    }
  };
  if (o.worn && wears(st)) wornPaint(g, st, draw); else draw();
}

function cap(o: Out, lay: Layout, M: Median, a: number, b: number) {
  const g = o.g, R = M.rows, K = o.kerbs?.plan;
  if (o.lod > 1) return;
  const lift = (r: MedianRow) => ROAD_Y + CURB_H * (1 - Math.max(sideCut(K, lay, r.st, r.s, 0), sideCut(K, lay, r.o, r.os, 0))) - 0.004;
  const inset = o.lod ? 0.1 : CURB_W - 0.04, H = new Map<number, number>(), at = (i: number) => H.get(i) ?? H.set(i, lift(R[i])).get(i)!;
  g.use(WL.sidewalk, 0xffffff, 1, B_ROAD);
  for (let i = a; i < b;) {
    let k = i + 1;
    while (k < b && k - i < 4 && Math.abs(at(k + 1) - at(i)) < 1e-3 && Math.abs(at(k) - at(i)) < 1e-3) k++;
    const A = R[i], B = R[k];
    if (B.d - A.d > 0.02) g.drape([V(across(A, inset), 0, A.d, at(i)), V(across(A, width(A) - inset), SLAB, A.d, at(i)), V(across(B, width(B) - inset), SLAB, B.d, at(k)), V(across(B, inset), 0, B.d, at(k))]);
    i = k;
  }
  for (const n of [0, 1]) {
    const ring = M.noses[n], i = n ? R.length - 1 : 0;
    if (!ring || (n ? b !== i : a !== 0)) continue;
    const c: XZ = [ring.reduce((t, p) => t + p[0], 0) / ring.length, ring.reduce((t, p) => t + p[1], 0) / ring.length];
    const r = R[i], [, , dx, dz] = r.st.e.line.at(r.s);
    const Q = (p: XZ, k: number) => {
      const l = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1, m = k === 0 || k === ring.length - 1 ? 0 : Math.min(inset, l * 0.8);
      const q: XZ = [p[0] + ((c[0] - p[0]) / l) * m, p[1] + ((c[1] - p[1]) / l) * m];
      const cut = K ? K.cut(p[0], p[1], dz, -dx) : lay.cutAt(r.st, r.s, 0);
      return V(q, (q[0] - r.p[0]) * dz - (q[1] - r.p[1]) * dx, r.d + (q[0] - r.p[0]) * dx + (q[1] - r.p[1]) * dz, ROAD_Y + CURB_H * (1 - cut) - 0.006);
    };
    const C = Q(c, 0), P = ring.map(Q);
    for (let k = 0; k < P.length; k++) g.drape([C, P[k], P[(k + 1) % P.length]]);
  }
  if (o.lod) return;
  g.use(WL.concrete, 0xffffff, 0.85, B_ROAD);
  if (a === 0 && !M.noses[0]) close(g, lay, R[0], R[Math.min(R.length - 1, 2)], at(0));
  if (b === R.length - 1 && !M.noses[1]) close(g, lay, R[b], R[Math.max(0, b - 2)], at(b));
}

function close(g: Mesh, lay: Layout, r: MedianRow, inner: MedianRow, h: number) {
  const y0 = lay.t.at(r.p[0], r.p[1]), y1 = lay.t.at(r.q[0], r.q[1]);
  g.faceTo([r.p[0], y0 - 0.1, r.p[1]], [r.q[0], y1 - 0.1, r.q[1]], [r.q[0], y1 + h, r.q[1]], [r.p[0], y0 + h, r.p[1]], r.p[0] - inner.p[0], 0, r.p[1] - inner.p[1]);
}
