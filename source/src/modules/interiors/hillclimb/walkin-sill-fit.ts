import type { Steps } from '../hero-pace.ts';
import { Depths, GLASS, GROUND, has, INNER, median, type Soup } from './walkin-sill-probe.ts';

export interface Hole {
  hw: number; top: number;
  s0: number; s1: number; hi: number; back: number; front: number;
  ground?: (s: number, a: number) => number;
}

export interface Quad { p: number[][]; n: number[] }
export interface Fill {
  sill: Quad[]; lining: Quad[];
  floorLike: number; jambLike: number;
  spans: { a0: number; a1: number; drop: number }[];
  gaps: { side: 'left' | 'right' | 'head'; width: number; a0: number; a1: number }[];
}

const STEP = 0.03;
const DIP = 0.035;
const BRIDGE = 0.8, WIDE = 0.45;
const TUCK = 0.003;

const quad = (n: number[], ...p: number[][]): Quad => ({ p, n });
const solid = (k: number) => !(k & GLASS);

export const reachOf = (H: Hole) => ({ a0: Math.max(-1.6, Math.min(-0.8, H.back - 0.3)), a1: Math.min(3, Math.max(1.4, H.front + 0.8)) });

export function* fit(S: Soup, H: Hole): Steps<Fill> {
  const F: Fill = { sill: [], lining: [], floorLike: -1, jambLike: -1, spans: [], gaps: [] };
  const { a0, a1 } = reachOf(H), hw = H.hw;

  const fl = new Depths(1, 0, 2, -hw, hw, a0, a1, Math.max(0.08, hw / 5), STEP).paint(S, 1, -1.2, 0.3, solid, 0.6);
  yield;
  if (H.ground) for (let j = 0; j < fl.h; j++) {
    const g = H.ground(0, fl.vAt(j));
    if (!has(g) || g > 0.3) continue;
    for (let i = 0; i < fl.w; i++) { const c = j * fl.w + i; if (!(fl.d[c] >= g)) fl.d[c] = g; }
  }
  const prof: number[] = [];
  for (let j = 0; j < fl.h; j++) {
    const row: number[] = [];
    for (let i = 1; i < fl.w - 1; i++) row.push(has(fl.d[j * fl.w + i]) ? fl.d[j * fl.w + i] : -9);
    prof.push(median(row, 0.3));
  }
  const N = prof.length, reach = Math.round(BRIDGE / fl.cv);
  const peak = (j: number, dir: number) => { let m = -9; for (let q = 1; q <= reach; q++) { const k = j + dir * q; if (k < 0 || k >= N) break; if (prof[k] > m) m = prof[k]; } return m; };
  const low = prof.map((y, j) => y < Math.min(peak(j, -1), peak(j, 1)) - DIP);
  for (let j = 0; j < N; j++) {
    if (!low[j]) continue;
    let k = j;
    while (k + 1 < N && (low[k + 1] || (k + 2 < N && low[k + 2]))) k++;
    const first = j; j = k;
    if (first === 0 || k === N - 1) continue;
    const s0 = fl.v0 + first * fl.cv, s1 = fl.v0 + (k + 1) * fl.cv, y0 = prof[first - 1], y1 = prof[k + 1];
    if (s1 - s0 > BRIDGE || s1 < Math.min(H.back, -0.3) - 0.2 || s0 > H.front + 0.3 || Math.abs(y1 - y0) > 0.25) continue;
    let drop = 0;
    for (let q = first; q <= k; q++) drop = Math.max(drop, y0 + ((y1 - y0) * (q - first + 1)) / (k - first + 2) - prof[q]);
    if (drop < DIP || (s0 < -0.25 && s1 - s0 > 0.3)) continue;
    const deep = Math.min(drop, 0.5) + 0.02, l = -hw - 0.03, r = hw + 0.03, b0 = s0 - fl.cv, b1 = s1 + fl.cv;
    const t0 = y0 - TUCK, t1 = y1 - TUCK;
    F.spans.push({ a0: s0, a1: s1, drop: Math.min(drop, 9) });
    F.sill.push(quad([0, 1, 0], [l, t0, b0], [r, t0, b0], [r, t1, b1], [l, t1, b1]));
    F.sill.push(quad([0, 0, 1], [l, t1 - deep, b1], [r, t1 - deep, b1], [r, t1, b1], [l, t1, b1]));
    F.sill.push(quad([0, 0, -1], [l, t0 - deep, b0], [r, t0 - deep, b0], [r, t0, b0], [l, t0, b0]));
    F.sill.push(quad([-1, 0, 0], [l, t0 - deep, b0], [l, t1 - deep, b1], [l, t1, b1], [l, t0, b0]));
    F.sill.push(quad([1, 0, 0], [r, t0 - deep, b0], [r, t1 - deep, b1], [r, t1, b1], [r, t0, b0]));
  }
  const edge = F.spans[0]?.a0 ?? 0;
  if (F.spans.length) {
    const room = new Depths(1, 0, 2, -hw - 0.5, hw + 0.5, -1.6, Math.max(0.1, edge), 0.15, 0.1).paint(S, 1, -0.3, 0.2, (k) => k === INNER, 0.6);
    F.floorLike = pick(S, room, (_i, j) => 1 / (0.3 + Math.max(0, edge - room.vAt(j))), false, true);
    if (F.floorLike < 0) F.floorLike = pick(S, room, () => 1, true);
  }

  const lo = Math.max(a0, Math.min(-0.5, H.back)), hi = Math.min(a1, Math.max(0.5, H.front + 0.2));
  const C = 0.025, m = WIDE + 0.15;
  const face = new Depths(2, 0, 1, -hw - m, hw + m, 0, H.top + m, C, 0.05).paint(S, 1, lo, hi, (k) => (k & 3) !== GROUND);
  yield;
  const back = new Depths(2, 0, 1, -hw - m, hw + m, 0, H.top + m, C, 0.05).paint(S, -1, lo, hi, (k) => (k & 3) !== GROUND);
  yield;
  const filled = (s: number, y: number) => has(face.get(s, y));

  interface Side { side: 'left' | 'right' | 'head'; g: number; front: number; back: number; found: boolean; line: boolean }
  const measure = (side: Side['side'], n: number, at: (i: number, d: number) => [number, number], step: number): Side => {
    const widths: number[] = [], fronts: number[] = [], backs: number[] = [];
    for (let i = 0; i < n; i++) for (let d = step / 2; d <= WIDE + step; d += step) {
      const [s, y] = at(i, d);
      if (!filled(s, y)) continue;
      widths.push(d - step / 2);
      const [s2, y2] = at(i, d + 0.04), c = face.cell(s2, y2);
      if (has(face.d[c])) { fronts.push(face.d[c]); backs.push(back.d[c]); }
      break;
    }
    const open = widths.filter((w) => w >= 0.04);
    return { side, g: open.length >= n * 0.5 ? median(open, 0.7) : 0, front: median(fronts), back: median(backs), found: widths.length >= n * 0.5, line: false };
  };
  const rows = Math.floor((H.top - 0.35) / 0.1), cols = Math.max(2, Math.floor((2 * hw - 0.2) / 0.1));
  const L = measure('left', rows, (i, d) => [-hw - d, 0.25 + i * 0.1], C), R = measure('right', rows, (i, d) => [hw + d, 0.25 + i * 0.1], C);
  const U = measure('head', cols, (i, d) => [-hw + 0.1 + i * 0.1, H.top + d], 0.05);
  const j1 = Math.max(0, Math.min(H.front, median([L.front, R.front, U.front].filter((v) => v < hi - 0.05)) || 0)), j0 = -0.02;
  const walls = (k: number) => (k & 3) !== GROUND;
  const share = (D: Depths) => { let m = 0; for (const v of D.d) if (!has(v)) m++; return m / D.d.length; };
  if (j1 - j0 > 0.08) {
    for (const [Q, dir] of [[L, -1], [R, 1]] as [Side, number][]) {
      if (!Q.found) continue;
      const a = dir * (hw - 0.1), b = dir * (hw + Q.g + 0.12);
      Q.line = share(new Depths(0, 2, 1, j0, j1, 0.3, H.top - 0.2, STEP, 0.15).paint(S, -dir, Math.min(a, b), Math.max(a, b), walls)) > 0.4;
    }
    if (U.found) U.line = share(new Depths(1, 0, 2, -hw + 0.1, hw - 0.1, j0, j1, 0.15, STEP).paint(S, -1, H.top - 0.1, H.top + U.g + 0.12, walls)) > 0.4;
    if (j1 > 0.6 && !(L.line && R.line && U.line)) L.line = R.line = U.line = false;
    yield;
  }
  for (const [Q, dir] of [[L, -1], [R, 1]] as [Side, number][]) {
    if (!Q.g && !Q.line) continue;
    const b0 = Q.line ? j0 : -0.03, b1 = Q.line ? j1 : 0.03, x = dir * (hw + 0.005), xo = dir * (hw + Q.g + 0.03), top = H.top;
    F.gaps.push({ side: Q.side, width: Q.g, a0: b0, a1: b1 });
    F.lining.push(quad([-dir, 0, 0], [x, 0, b0], [x, 0, b1], [x, top, b1], [x, top, b0]));
    if (Q.g) {
      F.lining.push(quad([0, 0, 1], [x, 0, b1], [xo, 0, b1], [xo, top, b1], [x, top, b1]));
      F.lining.push(quad([0, 0, -1], [x, 0, b0], [xo, 0, b0], [xo, top, b0], [x, top, b0]));
    }
  }
  if (U.g || U.line) {
    const b0 = U.line ? j0 : -0.03, b1 = U.line ? j1 : 0.03, y = H.top + 0.005, e = hw + 0.005;
    F.gaps.push({ side: 'head', width: U.g, a0: b0, a1: b1 });
    F.lining.push(quad([0, -1, 0], [-e, y, b0], [e, y, b0], [e, y, b1], [-e, y, b1]));
    if (U.g) {
      const l = -hw - L.g - 0.03, r = hw + R.g + 0.03, t = y + U.g + 0.03;
      F.lining.push(quad([0, 0, 1], [l, y, b1], [r, y, b1], [r, t, b1], [l, t, b1]));
      F.lining.push(quad([0, 0, -1], [l, y, b0], [r, y, b0], [r, t, b0], [l, t, b0]));
    }
  }
  if (F.lining.length) {
    const own = new Depths(2, 0, 1, -hw - m, hw + m, 0.2, H.top + m, 0.04, 0.1).paint(S, 1, -0.6, 0.8, (k) => k === INNER);
    F.jambLike = pick(S, own, (i, j) => { const s = Math.abs(own.uAt(i)), y = own.vAt(j); return s < hw && y < H.top ? 0 : 1 / (0.05 + Math.max(0, s - hw) + Math.max(0, y - H.top)); });
  }
  return F;
}

function pick(S: Soup, D: Depths, weight: (i: number, j: number) => number, any = false, floor = false): number {
  const by = new Map<number, number>(), each = new Map<number, number>();
  for (let j = 0; j < D.h; j++) for (let i = 0; i < D.w; i++) {
    const t = D.tri[j * D.w + i];
    if (t < 0 || S.k[t] !== INNER) continue;
    let w = weight(i, j);
    if (w <= 0 || !usable(S, t, any)) continue;
    if (floor) { const n = (S.srcs[S.src[t]].mesh.material as { name: string }).name; w *= FLOOR.test(n) ? 4 : MIXED.test(n) ? 0.1 : 1; }
    by.set(S.src[t], (by.get(S.src[t]) ?? 0) + w); each.set(t, (each.get(t) ?? 0) + w);
  }
  let src = -1, bw = 0;
  for (const [s, w] of by) if (w > bw) { bw = w; src = s; }
  let best = -1; bw = 0;
  for (const [t, w] of each) if (S.src[t] === src && w > bw) { bw = w; best = t; }
  return best;
}

const ODD = /emissive|sign|poster|art|print|pic|letter|decal|screen|menu|neon|logo|mirror|notice|vinyl|plant|leaf|foliage|light|lamp|glow/i;
const MATS = /(^|_)(door)?mat($|_)|rug|carpet|entmat|doormat|fabric|cloth|goods|food|trim/i;
const FLOOR = /floor|tile|terrazzo|conc|stone|plank|boards|mosaic|pave|granite|marble|slate/i, MIXED = /props|atlas|kit|misc|furn|detail|metal|steel|alu|chrome/i;
function usable(S: Soup, t: number, any: boolean) {
  const m = S.srcs[S.src[t]].mesh, mat = m.material as { name: string; emissive?: { r: number; g: number; b: number }; emissiveMap?: unknown; isMeshStandardMaterial?: boolean };
  if (!mat.isMeshStandardMaterial || ODD.test(mat.name) || (!any && MATS.test(mat.name)) || m.userData.glazing) return false;
  return !(mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05);
}
