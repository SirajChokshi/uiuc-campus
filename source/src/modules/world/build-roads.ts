import type { XZ } from '../../core/data.ts';
import { triangulate } from './areas.ts';
import { CURB_H, CURB_W, PATH_Y, RAIL_H, ROAD_Y, armS, hwAt, isInner, isShared, laneAt, sideW, taperStops, type Corner, type Junction, type Layout, type Side, type Street } from './layout.ts';
import { Mesh, rib, rp, type Rib } from './mesh.ts';
import { outDir, type GNode } from './graph.ts';
import { L, SLAB } from './surfaces.ts';
import { buildRamp } from './terrainfix/water/ramp.ts';
import { wayOf } from './tags.ts';
import { outsideRounds } from './terrainfix/paths/rounds.ts';
import { wedge } from './terrainfix/stairs/wedges.ts';
import { holdAbove, release } from './terrainfix/paths/stack.ts';
import { DASH_W, dashes, hasEdgeLine } from './lane-paint.ts';
import { wornPaint } from './realism/roadwear-paint.ts';
import { outsidePads } from './terrainfix/paths/pads.ts';
import { wears } from './realism/roadwear-plan.ts';
import { drawMedians } from './terrainfix/bridges/medians-draw.ts';
import { boardStops } from './terrainfix/bridges/boardwalk.ts';
import { mouthLift, mouthStops } from './terrainfix/roads/spur-curbs.ts';
import { inlay, spreadOn } from './realism/roadwear-lanes.ts';
import { clamp, dist, hashStr, lerp, noise, rng } from './util.ts';
import { buildCorner, buildSide, type Kerbs } from './realism/curbs.ts';
import { paintSpan } from './terrainfix/roads/fork-crossings.ts';
import type { Takeover } from './infra/types.ts';
import { paveToApron } from './terrainfix/roads/aprons.ts';

export const B_SOFT = 1, B_HARD = 2, B_PATH = 3, B_ROAD = 4, B_MARK = 6;
const WHITE = 0xe8e8e0, YELLOW = 0xe8b830, GREEN = 0x3f9a62;

export interface Out { g: Mesh; s: Mesh; lod: number;   decals?: boolean;   worn?: boolean; inlaid?: boolean;   lawn?: (x: number, z: number) => number | undefined; kerbs?: Kerbs }
export interface Out { took?: Takeover }
export interface Out { cast?: (kind: number) => void }

export function sample(st: Street, s0: number, s1: number, step: number, extra: number[] = []): Rib {
  const Ln = st.e.line, ss: number[] = [s0, s1];
  for (let i = Ln.seg(s0) + 1; i < Ln.p.length && Ln.s[i] < s1; i++) ss.push(Ln.s[i]);
  if (st.boardwalk) extra = [...extra, ...boardStops(st)];
  for (const x of extra) if (x > s0 && x < s1) ss.push(x);
  ss.sort((a, b) => a - b);
  const out: number[] = [s0];
  for (let i = 1; i < ss.length; i++) {
    const a = out[out.length - 1], b = ss[i];
    if (b - a < 0.15 && i < ss.length - 1) continue;
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let k = 1; k <= n; k++) out.push(a + ((b - a) * k) / n);
  }
  if (out.length > 2 && out[out.length - 1] - out[out.length - 2] < 0.1) out.splice(out.length - 2, 1);
  const r = rib(out.map((s) => Ln.pt(s)), out);
  if (s0 <= 0.01 && st.end[0].miter) r.m[0] = st.end[0].miter;
  if (s1 >= Ln.len - 0.01 && st.end[1].miter) r.m[r.m.length - 1] = st.end[1].miter;
  return r;
}

type F = number | ((i: number) => number);
const val = (f: F, i: number) => (typeof f === 'number' ? f : f(i));

const slabs = (w: number) => (w > SLAB * 0.5 ? Math.max(1, Math.round(w / SLAB)) * SLAB : 0);

export function strip(m: Mesh, lay: Layout, st: Street, r: Rib, o0: F, o1: F, h0: F, h1: F = h0, along = true, skip?: (i: number) => boolean) {
  let prev = -1;
  let fit = 0, mid = 0;
  if (along && m.layer === L.sidewalk) {
    for (let i = 0; i < r.p.length; i++) mid += Math.abs(val(o1, i) - val(o0, i)) / r.p.length;
    fit = slabs(mid);
  }
  const grow = fit ? Math.sqrt(Math.min(1.4, Math.max(0.7, fit / mid))) : 1;
  for (let i = 0; i < r.p.length - 1; i++) {
    if (skip?.(i)) { prev = -1; continue; }
    const a0 = val(o0, i), a1 = val(o1, i), b0 = val(o0, i + 1), b1 = val(o1, i + 1);
    const ua0 = fit ? 0 : a0, ua1 = fit || a1, ub0 = fit ? 0 : b0, ub1 = fit || b1, va = r.s[i] * grow, vb = r.s[i + 1] * grow;
    if (Math.abs(a1 - a0) < 0.01 && Math.abs(b1 - b0) < 0.01) { prev = -1; continue; }
    const A = rp(r, i, a0), B = rp(r, i, a1), C = rp(r, i + 1, b1), D = rp(r, i + 1, b0);
    const ha = val(h0, i), hb = val(h1, i), hc = val(h1, i + 1), hd = val(h0, i + 1);
    if (st.prof) {
      const ya = lay.deck(st, r.s[i]), yb = lay.deck(st, r.s[i + 1]);
      if (prev < 0) { prev = m.v(A[0], ya + ha, A[1], 0, 1, 0, ua0, va); m.v(B[0], ya + hb, B[1], 0, 1, 0, ua1, va); }
      const nx = m.v(D[0], yb + hd, D[1], 0, 1, 0, ub0, vb); m.v(C[0], yb + hc, C[1], 0, 1, 0, ub1, vb);
      m.up(prev, prev + 1, nx + 1); m.up(prev, nx + 1, nx); prev = nx;
      continue;
    }
    if (along) m.drape([[A[0], A[1], ua0, va, ha], [B[0], B[1], ua1, va, hb], [C[0], C[1], ub1, vb, hc], [D[0], D[1], ub0, vb, hd]]);
    else m.drape([[A[0], A[1], A[0], A[1], ha], [B[0], B[1], B[0], B[1], hb], [C[0], C[1], C[0], C[1], hc], [D[0], D[1], D[0], D[1], hd]]);
  }
}

function wall(m: Mesh, lay: Layout, st: Street, r: Rib, o: F, h0: F, h1: F, dir: number, skip?: (i: number) => boolean) {
  for (let i = 0; i < r.p.length - 1; i++) {
    if (skip?.(i)) continue;
    const a = rp(r, i, val(o, i)), b = rp(r, i + 1, val(o, i + 1));
    const ya = lay.y(st, r.s[i], a[0], a[1]), yb = lay.y(st, r.s[i + 1], b[0], b[1]);
    m.faceTo([a[0], ya + val(h0, i), a[1]], [b[0], yb + val(h0, i + 1), b[1]], [b[0], yb + val(h1, i + 1), b[1]], [a[0], ya + val(h1, i), a[1]], r.m[i][0] * dir, 0, r.m[i][1] * dir);
  }
}

export function buildStreet(o: Out, lay: Layout, st: Street, s0: number, s1: number) {
  if (st.ramp) return buildRamp(o, st.ramp, s0, s1);
  const { g, lod } = o, e = st.e;
  if (st.minor && paveToApron(g, st, s0, s1, B_ROAD)) return;
  const step = lod === 0 ? (lay.t.flat ? 24 : 6) : lod === 1 ? 16 : 48;
  const extra = taperStops(st);
  const mouth = mouthStops(st);
  const r = sample(st, s0, s1, st.prof ? Math.min(step, 8) : step, mouth.length ? [...extra, ...mouth] : extra);
  const hw = (i: number) => hwAt(st, r.s[i]);
  const tone = 0.92 + (hashStr(e.road.name ?? e.road.id) % 16) / 100;
  g.use(st.s.layer, st.s.tint, tone, st.minor ? B_ROAD : B_ROAD + 1);
  const lift = mouth.length ? (i: number) => mouthLift(st, r.s[i], ROAD_Y) : st.minor ? ROAD_Y - 0.008 : ROAD_Y;
  const pave = (along: boolean) => strip(g, lay, st, r, (i) => -hw(i), hw, lift, undefined, along);
  if (!(o.inlaid && lod < 2 && inlay(g, lay.streets, st, () => pave(true)))) pave(st.s.layer === L.pavers);

  if (o.kerbs) { if (st.side[0].curb || st.side[1].curb) buildSide(o.kerbs, g, lay, st, s0, s1); }
  else if (lod < 2) {
    const cutS: number[] = [...extra];
    if (lod === 0) for (const c of st.cuts) cutS.push(c.s0 - 1.2, c.s0, c.s1, c.s1 + 1.2);
    if (st.shared) for (const runs of st.shared) for (const [a, b] of runs) cutS.push(a, b);
    const rc = cutS.length > extra.length ? sample(st, s0, s1, step, cutS) : r;
    for (const si of [0, 1]) if (st.side[si].curb) band(o, lay, st, rc, si);
  }
  if (lay.medians) drawMedians(o, lay, st, s0, s1);
  if (st.prof) structure(o, lay, st, r);
  const worn = !!o.worn && wears(st);
  if (lod < 2 && !st.minor) { if (worn) wornPaint(g, st, () => markings(o, lay, st, s0, s1)); else markings(o, lay, st, s0, s1); }
  if (lod === 0 && !worn && !st.minor && !st.prof && st.s.layer === L.asphalt) wear(o, lay, st, s0, s1);
  for (const k of [0, 1] as const) {
    const en = st.end[k], at = k ? e.line.len : 0;
    if (en.miter || en.junction || en.spur || st.prof || Math.abs((k ? s1 : s0) - at) > 0.01) continue;
    const [x, z, dx, dz] = e.line.at(at), sg = k ? 1 : -1;
    g.use(st.s.layer, st.s.tint, tone, B_ROAD);
    cap(g, x, z, dx * sg, dz * sg, e.hw, ROAD_Y - 0.005);
  }
}

function cap(g: Mesh, x: number, z: number, dx: number, dz: number, rad: number, lift: number, n = 8, onward?: number[]) {
  const fit = onward && g.layer === L.sidewalk ? slabs(2 * rad) : 0, grow = fit ? Math.sqrt(Math.min(1.4, Math.max(0.7, fit / (2 * rad)))) : 1;
  const V = (f: number, q: number) => {
    const px = x + dx * f - dz * q, pz = z + dz * f + dx * q;
    if (!onward) return [px, pz, px, pz, lift];
    const o = q * onward[1];
    return [px, pz, fit ? (o / rad / 2 + 0.5) * fit : o, (onward[0] + f * onward[2]) * grow, lift];
  };
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI, b = -Math.PI / 2 + ((i + 1) / n) * Math.PI;
    const P = (t: number) => V(Math.cos(t) * rad, Math.sin(t) * rad);
    g.drape([V(0, 0), P(a), P(b)]);
  }
}

function band(o: Out, lay: Layout, st: Street, r: Rib, si: number) {
  const { g, lod } = o, sd = st.side[si], d = si ? 1 : -1;
  const off = (k: number) => (i: number) => d * (hwAt(st, r.s[i]) + k);
  const cut = r.s.map((s) => (lod === 0 ? lay.cutAt(st, s, si) : 0));
  const top = (i: number) => ROAD_Y + CURB_H * (1 - cut[i]) + 0.004;
  const full = ROAD_Y + CURB_H;
  const W = sideW(sd), v1 = CURB_W + sd.verge;
  const apron = (i: number) => { const m = (r.s[i] + r.s[i + 1]) / 2; return st.cuts.some((c) => c.side === si && c.depth === 1 && !(c.apron && sd.walk) && m > c.s0 && m < c.s1); };
  const open = st.shared?.[si].length ? (i: number) => isShared(st, (r.s[i] + r.s[i + 1]) / 2, si) : undefined;
  const apronOn = lod === 0 && st.cuts.some((c) => c.depth === 1);
  const skip = open ? (i: number) => open(i) || (apronOn && apron(i)) : apronOn ? apron : undefined;
  g.use(L.concrete, 0xffffff, 1.05, B_ROAD);
  if (lod === 0) {
    wall(g, lay, st, r, off(0), ROAD_Y - 0.02, top, -d, open);
    strip(g, lay, st, r, off(0), off(CURB_W), top, top, true, skip);
    if (!st.prof) { g.use(L.concrete, 0xffffff, 0.78, B_MARK - 1); strip(g, lay, st, r, off(-0.4), off(0), ROAD_Y + 0.004, ROAD_Y + 0.004, true, open); }
  }
  const inner = lod === 0 ? CURB_W : 0;
  const paved = lod === 0 && sd.walk && sd.verge && st.cuts.some((c) => c.apron && c.side === si) ? (i: number) => { const m = (r.s[i] + r.s[i + 1]) / 2; return st.cuts.some((c) => c.apron && c.side === si && m > c.s0 && m < c.s1); } : undefined;
  if (paved) { g.use(L.concrete, 0xffffff, 1, B_ROAD); strip(g, lay, st, r, off(inner), off(v1), top, (i) => lerp(full, top(i), 0.3), true, (i) => !paved(i) || !!skip?.(i)); }
  if (sd.verge) { g.use(L.grass, 0xffffff, 1, B_SOFT); strip(g, lay, st, r, off(inner), off(v1), top, (i) => lerp(full, top(i), 0.3), false, paved ? (i) => paved(i) || !!skip?.(i) : skip); }
  if (sd.walk) {
    g.use(L.sidewalk, 0xffffff, 1, B_ROAD);
    strip(g, lay, st, r, off(sd.verge ? v1 : inner), off(W), sd.verge ? (i) => lerp(full, top(i), 0.3) : top, full, true, skip);
    if (lod === 0) for (const c of st.cross) {
      if (c.s < r.s[0] || c.s >= r.s[r.s.length - 1] || sd.verge || isShared(st, c.s, si)) continue;
      const rr = sample(st, c.s - 1, c.s + 1, 5);
      g.use(L.court, 0xc8503c, 1, B_MARK);
      const h = (k: number) => lerp(ROAD_Y + CURB_H * 0.15, full, (k - CURB_W) / sd.walk) + 0.012;
      strip(g, lay, st, rr, d * (st.e.hw + 0.35), d * (st.e.hw + 0.95), h(0.35), h(0.95));
    }
  } else if (lod === 1) { g.use(L.concrete, 0xffffff, 1, B_ROAD); strip(g, lay, st, r, off(0), off(CURB_W + 0.2), top, top, true, open); }
  if (lod === 0) {
    g.use(sd.verge && !sd.walk ? L.grass : L.concrete, 0xffffff, 0.85, 0);
    wall(g, lay, st, r, off(W), sd.walk ? full : top, -0.15, d, open);
    if (open) for (let i = 1; i < r.p.length - 1; i++) {
      const a0 = open(i - 1);
      if (a0 === open(i)) continue;
      const a = rp(r, i, off(0)(i)), b = rp(r, i, off(W)(i)), y = lay.y(st, r.s[i], a[0], a[1]), [, , dx, dz] = st.e.line.at(r.s[i]), sg = a0 ? -1 : 1;
      g.faceTo([a[0], y - 0.15, a[1]], [b[0], y - 0.15, b[1]], [b[0], y + full, b[1]], [a[0], y + top(i), a[1]], dx * sg, 0, dz * sg);
    }
    for (const i of [0, r.p.length - 1]) {
      const en = st.end[i ? 1 : 0], atEnd = i ? r.s[i] > st.e.line.len - 0.01 : r.s[i] < 0.01;
      if (!atEnd || en.miter) continue;
      const a = rp(r, i, off(0)(i)), b = rp(r, i, off(W)(i)), y = lay.y(st, r.s[i], a[0], a[1]), [, , dx, dz] = st.e.line.at(r.s[i]), sg = i ? 1 : -1;
      g.faceTo([a[0], y - 0.15, a[1]], [b[0], y - 0.15, b[1]], [b[0], y + full, b[1]], [a[0], y + full, a[1]], dx * sg, 0, dz * sg);
    }
  }
}

function structure(o: Out, lay: Layout, st: Street, r: Rib) {
  const { s: m, lod } = o, e = st.e;
  const wl = e.cls === 'rail' ? 2.0 : e.hw + sideW(st.side[0]), wr = e.cls === 'rail' ? 2.0 : e.hw + sideW(st.side[1]);
  const lift = e.cls === 'drive' ? ROAD_Y : e.cls === 'rail' ? 0.1 : PATH_Y;
  const edgeH = (si: number) => lift + (st.side[si].curb ? CURB_H : 0);
  const P = (i: number, off: number, h: number) => { const p = rp(r, i, off); return [p[0], lay.deck(st, r.s[i]) + h, p[1]]; };
  const clear = (i: number) => lay.deck(st, r.s[i]) - lay.t.at(r.p[i][0], r.p[i][1]);
  const thick = e.cls === 'walk' ? 0.35 : 0.9;
  if (e.cls === 'rail' && !e.bridge) return o.took?.fill.has(st) ? undefined : embankment(o, lay, st, r, wl);
  if (o.took?.deck.has(st)) return;
  for (let i = 0; i < r.p.length - 1; i++) {
    const c = Math.max(clear(i), clear(i + 1));
    if (c < 0.12 && !e.bridge) continue;
    const open = e.bridge && c > thick + 0.3;
    for (const [d, w, si] of [[-1, wl, 0], [1, wr, 1]]) {
      const nx = r.m[i][0] * d, nz = r.m[i][1] * d, oo = d * (w + 0.3);
      const lo = (k: number) => (open ? -thick : -clear(k) - 0.5);
      const rail = c > 0.8 || e.bridge ? (e.cls === 'walk' ? 0.1 : e.cls === 'rail' ? 0.3 : 0.85) : 0;
      if (e.cls === 'rail') m.metal(0x5a4a40); else m.use(L.concrete, 0xffffff, 0.9, 0);
      m.faceTo(P(i, oo, lo(i)), P(i + 1, oo, lo(i + 1)), P(i + 1, oo, edgeH(si) + rail), P(i, oo, edgeH(si) + rail), nx, 0, nz);
      m.faceTo(P(i, d * w, edgeH(si) + rail), P(i + 1, d * w, edgeH(si) + rail), P(i + 1, oo, edgeH(si) + rail), P(i, oo, edgeH(si) + rail), 0, 1, 0);
      if (rail) m.faceTo(P(i, d * w, edgeH(si)), P(i + 1, d * w, edgeH(si)), P(i + 1, d * w, edgeH(si) + rail), P(i, d * w, edgeH(si) + rail), -nx, 0, -nz);
      if (e.cls === 'walk' && lod < 2) {
        m.metal(0x3a3d40);
        m.tube(P(i, d * (w + 0.1), 1.1), P(i + 1, d * (w + 0.1), 1.1), 0.04, 4);
        if (lod === 0) {
          m.tube(P(i, d * (w + 0.1), 0.6), P(i + 1, d * (w + 0.1), 0.6), 0.025, 4);
          const n = Math.max(1, Math.round((r.s[i + 1] - r.s[i]) / 2));
          for (let k = 0; k < n; k++) { const a = P(i, d * (w + 0.1), 0), b = P(i + 1, d * (w + 0.1), 0), q = a.map((v, j) => lerp(v, b[j], k / n)); m.tube(q, [q[0], q[1] + 1.1, q[2]], 0.035, 4); }
        }
      }
    }
    if (open) { if (e.cls === 'rail') m.metal(0x3a302a); else m.use(L.concrete, 0xffffff, 0.7, 0); m.faceTo(P(i, -wl - 0.3, -thick), P(i, wr + 0.3, -thick), P(i + 1, wr + 0.3, -thick), P(i + 1, -wl - 0.3, -thick), 0, -1, 0); }
  }
  if (!e.bridge) return;
  const s0 = r.s[0], s1 = r.s[r.s.length - 1], span = 24;
  for (let s = span; s < e.line.len - 8; s += span) {
    if (s < s0 || s >= s1) continue;
    const [x, z, dx, dz] = e.line.at(s), y = lay.deck(st, s) - thick, gy = lay.t.at(x, z);
    if (y - gy < 2 || lay.onRoad(x, z, 2)) continue;
    m.use(L.concrete, 0xffffff, 0.85, 0).frame(x, gy - 1, z, Math.atan2(-dx, -dz));
    const n = Math.max(1, Math.round((wl + wr) / 6));
    for (let k = 0; k < n; k++) m.cyl(-wl + ((k + 0.5) * (wl + wr)) / n, 0, 0, e.cls === 'walk' ? 0.25 : 0.5, e.cls === 'walk' ? 0.25 : 0.5, y - gy + 1, lod ? 6 : 10, false);
    if (e.cls !== 'walk') m.box((wr - wl) / 2, y - gy + 0.2, 0, wl + wr, 0.8, 1.2, true);
  }
}

function embankment(o: Out, lay: Layout, st: Street, r: Rib, w: number) {
  const { s: m } = o, e = st.e, N = r.p.length;
  const top = (i: number, off: number) => { const p = rp(r, i, off); return [p[0], lay.deck(st, r.s[i]) + 0.05, p[1]]; };
  const toes = [-1, 1].map((d) => r.s.map((s, i) => { const p = rp(r, i, d * lay.toe(st, s, d, w)); return [p[0], lay.t.at(p[0], p[1]) - 0.3, p[1]]; }));
  const toe = (i: number, d: number) => toes[d > 0 ? 1 : 0][i];
  for (let i = 0; i < N - 1; i++) for (const d of [-1, 1]) {
    const a = top(i, d * w), b = toe(i, d), run = Math.hypot(a[0] - b[0], a[2] - b[2]), steep = a[1] - b[1] > run * 1.5 + 0.3;
    if (steep) m.use(L.concrete, 0xffffff, 0.85, 0); else m.use(L.grass, 0xffffff, 0.95, 0);
    m.faceTo(a, top(i + 1, d * w), toe(i + 1, d), b, r.m[i][0] * d, 0.5, r.m[i][1] * d);
  }
  for (const k of [0, 1]) {
    const i = k ? N - 1 : 0, n = k ? e.b : e.a;
    if (Math.abs(r.s[i] - (k ? e.line.len : 0)) > 0.01 || !n.edges.some((q) => q.bridge)) continue;
    const [, , dx, dz] = e.line.at(r.s[i]), sg = k ? 1 : -1, a = top(i, -w), b = top(i, w);
    const A = [a[0], lay.t.at(a[0], a[2]) - 0.5, a[2]], B = [b[0], lay.t.at(b[0], b[2]) - 0.5, b[2]];
    m.use(L.concrete, 0xffffff, 0.85, 0);
    m.faceTo(A, B, b, a, dx * sg, 0, dz * sg);
    const t0 = toe(i, -1), t1 = toe(i, 1);
    m.faceTo(t0, A, a, a, dx * sg, 0, dz * sg); m.faceTo(B, t1, b, b, dx * sg, 0, dz * sg);
  }
}

function crowded(lay: Layout, st: Street, s: number, off: number, own = true) {
  if (!st.shared || st.prof) return false;
  const [x, z] = st.e.line.pt(s, off);
  return !!lay.rival(st, x, z, -0.3, own);
}
const inset = (st: Street, r: Rib, off: number, w: number) => (i: number) => { const m = hwAt(st, r.s[i]) - w / 2 - 0.2; return clamp(off, -m, m); };

function line(g: Mesh, lay: Layout, st: Street, a: number, b: number, off: number, w: number, lift = ROAD_Y + 0.01, own = true) {
  if (b - a < 0.05) return;
  if (st.shared && w < 3) {
    const r = sample(st, a, b, 2, taperStops(st)), c = inset(st, r, off, w);
    const keep = r.s.slice(1).map((s, i) => !crowded(lay, st, (s + r.s[i]) / 2, off, own));
    if (keep.some((k) => !k)) { strip(g, lay, st, r, (i) => c(i) - w / 2, (i) => c(i) + w / 2, lift, lift, true, (i) => !keep[i]); return; }
  }
  const edge = Math.min(hwAt(st, a), hwAt(st, b));
  if (w < 3 && edge < st.e.hw && Math.abs(off) + w / 2 > edge - 0.2) {
    const r = sample(st, a, b, 12, taperStops(st)), c = inset(st, r, off, w);
    strip(g, lay, st, r, (i) => c(i) - w / 2, (i) => c(i) + w / 2, lift);
    return;
  }
  strip(g, lay, st, sample(st, a, b, 12), off - w / 2, off + w / 2, lift);
}

function markings(o: Out, lay: Layout, st: Street, s0: number, s1: number) {
  const { g, lod } = o, e = st.e, len = e.line.len;
  const cl = (a: number, b: number, f: (a: number, b: number) => void) => { const x = Math.max(a, s0), y = Math.min(b, s1); if (y > x) f(x, y); };
  for (const c of st.cross) {
    if (c.style === 'none' || (c.s < s0 && s0 > st.end[0].trim + 0.01) || (c.s >= s1 && s1 < len - st.end[1].trim - 0.01)) continue;
    if (paintSpan(g, c, WHITE, B_MARK)) continue;
    g.use(L.paint, WHITE, 1, B_MARK);
    const h = Math.min(e.hw, hwAt(st, c.s - c.w / 2), hwAt(st, c.s + c.w / 2)) - 0.5, [cx, cz, dx, dz] = e.line.at(c.s), at = clamp(c.s, 0, len) - c.s;
    const span = (a: number, b: number) => rib([[cx + dx * (a - at), cz + dz * (a - at)], [cx + dx * (b - at), cz + dz * (b - at)]], [c.s + a, c.s + b]);
    if (c.style === 'surface') {
      const r = span(-c.w / 2, c.w / 2);
      strip(g, lay, st, r, -h, h, ROAD_Y + 0.01);
      g.use(L.pavers, 0xffffff, 1.1, B_MARK + 1);
      strip(g, lay, st, span(-c.w / 2 + 0.25, c.w / 2 - 0.25), -h, h, ROAD_Y + 0.014);
      continue;
    }
    if (c.style !== 'lines') {
      const n = Math.floor((2 * h) / 1.2), r = span(-c.w / 2, c.w / 2);
      for (let i = 0; i < n; i++) { const q = (i - (n - 1) / 2) * 1.2; strip(g, lay, st, r, q - 0.3, q + 0.3, ROAD_Y + 0.01); }
    }
    if (c.style !== 'zebra') for (const d of [-1, 1]) strip(g, lay, st, span((d * c.w) / 2 - 0.15, (d * c.w) / 2 + 0.15), -h, h, ROAD_Y + 0.01);
  }
  const lo = st.end[0].ctl !== 'none' || st.end[0].junction ? Math.max(st.end[0].stop, st.end[0].trim) : 0;
  const hi = len - (st.end[1].ctl !== 'none' || st.end[1].junction ? Math.max(st.end[1].stop, st.end[1].trim) : 0);
  const lw = st.laneW, C = st.center, first = st.mid - (e.oneway ? (st.nF * lw) / 2 : C + st.nB * lw);
  const left = st.bikes[0] ? st.bikes[0].inner + (st.bikes[0].gap ?? 0) : first, right = st.bikes[1] ? st.bikes[1].inner - (st.bikes[1].gap ?? 0) : first + (st.nF + st.nB) * lw + 2 * C;
  const inner = isInner(st), scrap = inner || !!st.end[0].junction && !!st.end[1].junction && (hi - lo < 6 || (len < 30 && hi - lo < e.hw * 2));
  for (const k of [0, 1] as const) {
    const en = st.end[k];
    if (en.ctl === 'none' || inner || hi < lo || (en.ctl === 'stop' && e.rank < 4 && !st.marked)) continue;
    const s = k ? len - en.stop : en.stop;
    if (s < s0 || s >= s1 || crowded(lay, st, s, 0)) continue;
    const a = e.oneway ? left : k ? st.mid : left, b = e.oneway ? right : k ? right : st.mid;
    g.use(L.paint, WHITE, 1, B_MARK);
    line(g, lay, st, s - 0.25, s + 0.25, (a + b) / 2, b - a);
  }
  if (lod === 0 && st.arrows.length) {
    g.use(L.paint, WHITE, 1, B_MARK);
    for (const { s, d, lanes } of st.arrows) {
      if (s < s0 || s >= s1) continue;
      lanes.forEach((t, i) => {
        const c = e.oneway ? first + (i + 0.5) * lw : laneAt(st, d, i);
        if (crowded(lay, st, s, c)) return;
        const ls = /left/.test(t), rs = /right/.test(t), turn = ls !== rs ? (ls ? -1 : 1) : 0;
        if (/merge/.test(t) && turn) arrow(g, lay, st, s, c, d, turn, true);
        else if (turn) arrow(g, lay, st, s, c, d, turn, /through/.test(t));
        else if ((ls && rs) || /through/.test(t)) arrow(g, lay, st, s, c, d, 0);
      });
    }
  }
  if (scrap || (!st.marked && !st.bikes.some(Boolean) && !st.park.some(Boolean) && !st.arrows.length && !st.sharrows)) return;
  const open = (all: boolean, pad: number) => {
    const out: [number, number][] = [];
    let cur = all && st.end[0].junction ? lo + pad : lo;
    const end = all && st.end[1].junction ? hi - pad : hi;
    for (const c of st.cross) if (all || c.style !== 'none') { if (c.s - c.w / 2 - pad > cur) out.push([cur, Math.min(end, c.s - c.w / 2 - pad)]); cur = Math.max(cur, c.s + c.w / 2 + pad); }
    if (end > cur) out.push([cur, end]);
    return out;
  };
  const runs = open(false, 0.5);
  const solid = (off: number, w = 0.12, own = true) => runs.forEach(([a, b]) => cl(a, b, (x, y) => line(g, lay, st, x, y, off, w, undefined, own)));
  const dash = (off: number, w = 0.12) => { if (lod > 0) return; for (const [a, b] of dashes(st, runs)) cl(a, b, (x, y) => line(g, lay, st, x, y, off, w)); };
  if (st.marked) {
    if (!e.oneway) {
      g.use(L.paint, YELLOW, 1, B_MARK);
      if (C) for (const d of [-1, 1]) { solid(st.mid + d * (C + 0.13)); dash(st.mid + d * (C - 0.13)); }
      else { solid(st.mid - 0.13); solid(st.mid + 0.13); }
    }
    g.use(L.paint, WHITE, 1, B_MARK);
    if (e.oneway) for (let i = 1; i < st.nF; i++) dash(first + i * lw, DASH_W);
    else { for (let i = 1; i < st.nB; i++) dash(laneAt(st, -1, i - 0.5), DASH_W); for (let i = 1; i < st.nF; i++) dash(laneAt(st, 1, i - 0.5), DASH_W); }
    if (C && lod === 0) repeat(runs, 70, 40, 14, (s, k) => {
      if (s < s0 || s >= s1 || crowded(lay, st, s, st.mid)) return;
      if (k !== 1) arrow(g, lay, st, s - 2.2, st.mid, 1, -1);
      if (k !== 0) arrow(g, lay, st, s + 2.2, st.mid, -1, -1);
    }, st);
    for (const i of [0, 1]) if (hasEdgeLine(st, i, left, right)) solid(i ? right : left, 0.12, false);
  }
  if (lod === 0 && st.sharrows) {
    g.use(L.paint, WHITE, 1, B_MARK);
    const ways = open(true, 0);
    st.sharrows.forEach((c, i) => {
      if (c === null) return;
      repeat(ways, 65, 10, 12, (s) => { if (s >= s0 && s < s1 && !crowded(lay, st, s, c, false)) sharrow(g, lay, st, s, c, i || e.oneway ? 1 : -1); }, st);
    });
  }
  if (st.park.some(Boolean)) {
    const bays = open(true, 6);
    g.use(L.paint, WHITE, 0.9, B_MARK);
    for (const i of [0, 1]) {
      if (!st.park[i]) continue;
      const d = i ? 1 : -1, bike = st.bikes[i], edge = i ? right : -left, pitchL = 7;
      const inner = bike ? bike.inner + d * bike.w : d * clamp(edge + 0.1, e.hw - 2.4, e.hw - 2.1);
      for (const [a, b] of bays) {
        if (b - a < pitchL) continue;
        if (!bike) cl(a, b, (x, y) => line(g, lay, st, x, y, inner, 0.1, undefined, false));
        if (lod > 0) continue;
        const n = Math.floor((b - a) / pitchL), s = (a + b - n * pitchL) / 2;
        for (let k = 0; k <= n; k++) {
          const q = s + k * pitchL;
          if (q < s0 || q >= s1 || crowded(lay, st, q, inner, false) || st.cuts.some((c) => c.side === i && q > c.s0 - 1 && q < c.s1 + 1)) continue;
          const from = inner + d * 0.05, to = inner + d * 0.9;
          glyph(g, lay, st, q, 0, 1, [[-0.06, from], [-0.06, to], [0.06, to], [0.06, from]]);
        }
      }
    }
  }
  for (const [i, bike] of st.bikes.entries()) if (bike) {
    const d = i ? 1 : -1, fwd = e.oneway ? 1 : d, { inner, w, gap = 0 } = bike, outer = inner + d * w, track = bike.kind === 'track';
    g.use(L.paint, WHITE, 1, B_MARK); solid(inner, track ? 0.25 : 0.15, false); solid(outer, 0.12, false);
    if (gap) {
      const from = inner - d * gap;
      solid(from, 0.15, false);
      if (lod === 0) for (const [a, b] of runs) for (let s = Math.ceil(a / 5) * 5; s < b - 2; s += 5) if (s >= s0 && s < s1 && !crowded(lay, st, s + 1, inner, false)) glyph(g, lay, st, s, 0, 1, [[0, from], [0.25, from], [gap + 0.25, inner], [gap, inner]]);
    }
    g.use(L.paint, GREEN, 0.9, B_MARK - 1);
    const mid0 = (a: number) => a <= 0 && !!st.end[0].next, mid1 = (b: number) => b >= len && !!st.end[1].next;
    const bare = (x: number, y: number) => lay.g.partAt(e, (x + y) / 2).tags['cycleway:surface:colour'] === 'none';
    for (const [a, b] of runs) {
      if (!mid0(a)) cl(a, Math.min(b, a + 12), (x, y) => bare(x, y) || line(g, lay, st, x, y, (inner + outer) / 2, w - 0.2, ROAD_Y + 0.006, false));
      if (!mid1(b) && (b - a > 30 || mid0(a))) cl(Math.max(a, b - 12), b, (x, y) => bare(x, y) || line(g, lay, st, x, y, (inner + outer) / 2, w - 0.2, ROAD_Y + 0.006, false));
    }
    if (lod === 0) { g.use(L.paint, WHITE, 1, B_MARK); for (const [a, b] of runs) { const s = fwd > 0 ? a + 6 : b - 6; if (b - a > 14 && !(fwd > 0 ? mid0(a) : mid1(b)) && s >= s0 && s < s1 && !crowded(lay, st, s, (inner + outer) / 2, false)) bikeGlyph(g, lay, st, s, (inner + outer) / 2, fwd); } }
  }
  for (const ar of st.arrows) {
    if (ar.lanes.length < 2 || !st.marked) continue;
    const ahead = ar.d > 0 ? hi - ar.s : ar.s - lo, k = ar.d > 0 ? 1 : 0;
    if (ahead > 16 || !st.end[k].junction) continue;
    g.use(L.paint, WHITE, 1, B_MARK);
    for (let i = 1; i < ar.lanes.length; i++) {
      if (!/^(left|right)$/.test(ar.lanes[i - 1]) && !/^(left|right)$/.test(ar.lanes[i])) continue;
      const o = e.oneway ? first + i * lw : laneAt(st, ar.d, i - 0.5);
      if (ar.d > 0) cl(Math.max(lo, ar.s - 15), hi, (x, y) => line(g, lay, st, x, y, o, 0.22)); else cl(lo, Math.min(hi, ar.s + 15), (x, y) => line(g, lay, st, x, y, o, 0.22));
    }
  }
}

function repeat(runs: [number, number][], every: number, least: number, pad: number, f: (s: number, k: number) => void, st: Street) {
  for (const [a, b] of runs) {
    if (b - a < least) continue;
    const room = b - a - 2 * pad, n = Math.max(1, Math.round(room / every) + 1);
    for (let i = 0; i < n; i++) {
      const s = n === 1 ? (a + b) / 2 : a + pad + (i * room) / (n - 1);
      f(s, i === n - 1 && b > st.e.line.len - 40 ? 1 : i === 0 && a < 40 ? 0 : 2);
    }
  }
}

function glyph(g: Mesh, lay: Layout, st: Street, s: number, c: number, d: number, pts: number[][]) {
  const v = pts.map(([a, b]) => { const p = st.e.line.pt(s + a * d, c + b * d); return [p[0], p[1], p[0], p[1], ROAD_Y + 0.012]; });
  if (st.prof) { const y = lay.deck(st, s) + ROAD_Y + 0.012, i0 = g.n; v.forEach((p) => g.v(p[0], y, p[1], 0, 1, 0, p[0], p[1])); for (let i = 1; i < v.length - 1; i++) g.up(i0, i0 + i, i0 + i + 1); }
  else g.drape(v);
}
function arrow(g: Mesh, lay: Layout, st: Street, s: number, c: number, d: number, turn: number, through = false) {
  if (!turn) { glyph(g, lay, st, s, c, d, [[-1.5, -0.12], [0.6, -0.12], [0.6, 0.12], [-1.5, 0.12]]); glyph(g, lay, st, s, c, d, [[0.6, -0.4], [1.6, 0], [0.6, 0.4]]); return; }
  const k = through ? 0.8 : 1, back = through ? -0.7 : 0;
  const G = (p: number[][]) => glyph(g, lay, st, s, c, d, p.map(([x, y]) => [x + back, (y + 0.3) * k * turn]));
  if (through) arrow(g, lay, st, s + d * 0.2, c, d, 0);
  else G([[-1.5, -0.42], [0.2, -0.42], [0.2, -0.18], [-1.5, -0.18]]);
  G([[0.2, -0.42], [0.75, -0.2], [0.6, 0.0], [0.2, -0.18]]);
  G([[0.75, -0.2], [0.95, 0.2], [0.71, 0.2], [0.6, 0.0]]);
  G([[0.4, 0.2], [0.83, 0.85], [1.26, 0.2]]);
}
function bikeGlyph(g: Mesh, lay: Layout, st: Street, s: number, c: number, d: number) {
  for (const a of [-0.6, 0.6]) for (let i = 0; i < 8; i++) {
    const p = (k: number, r: number) => [a + Math.cos((k / 8) * 6.283) * r, Math.sin((k / 8) * 6.283) * r];
    glyph(g, lay, st, s, c, d, [p(i, 0.32), p(i + 1, 0.32), p(i + 1, 0.24), p(i, 0.24)]);
  }
  glyph(g, lay, st, s, c, d, [[-0.6, -0.04], [0.6, -0.04], [0.6, 0.04], [-0.6, 0.04]]);
  glyph(g, lay, st, s, c, d, [[0.2, -0.04], [0.3, -0.04], [0.3, 0.4], [0.2, 0.4]]);
}

function sharrow(g: Mesh, lay: Layout, st: Street, s: number, c: number, d: number) {
  bikeGlyph(g, lay, st, s - 0.5 * d, c, d);
  for (const a of [0.7, 1.3]) for (const k of [-1, 1]) glyph(g, lay, st, s, c, d, [[a, k * 0.5], [a + 0.45, 0], [a + 0.7, 0], [a + 0.25, k * 0.5]]);
}

function wear(o: Out, lay: Layout, st: Street, s0: number, s1: number) {
  const { g } = o, e = st.e, R = rng(hashStr(e.road.id) + Math.floor(s0));
  const n = st.nF + st.nB, left = st.mid - (n * st.laneW) / 2;
  const r = sample(st, s0, s1, 12);
  for (let i = 0; i < n; i++) {
    const c = e.oneway ? left + (i + 0.5) * st.laneW : i < st.nB ? laneAt(st, -1, i) : laneAt(st, 1, i - st.nB);
    g.use(L.asphalt, 0xffffff, 0.9, B_MARK - 1);
    strip(g, lay, st, r, c - 0.3, c + 0.3, ROAD_Y + 0.003, undefined, false);
  }
  for (let s = s0 + R() * 30; !o.decals && s < s1 - 4; s += 25 + R() * 50) {
    const c = (R() * 1.4 - 0.7) * e.hw, l = 1.5 + R() * 5, w = 0.6 + R() * 1.2;
    g.use(L.asphalt, 0xffffff, R() < 0.7 ? 0.78 : 1.15, B_MARK - 1);
    line(g, lay, st, s, Math.min(s1, s + l), c, w, ROAD_Y + 0.005);
  }
  for (let s = s0 + 10 + R() * 40; !o.decals && s < s1 - 2; s += 70 + R() * 60) {
    const [x, z] = e.line.pt(s, (R() - 0.5) * e.hw);
    g.use(L.metal, 0x3b3632, 1, B_MARK);
    g.drape(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.283, px = x + Math.cos(a) * 0.35, pz = z + Math.sin(a) * 0.35; return [px, pz, px, pz, ROAD_Y + 0.012]; }));
  }
  for (const k of [0, 1] as const) {
    if (!st.end[k].junction) continue;
    const s = k ? e.line.len - st.end[1].trim - 1.5 : st.end[0].trim + 1.5;
    if (s < s0 || s >= s1) continue;
    g.use(L.metal, 0x2a2a2a, 1, B_MARK);
    for (const si of [0, 1]) if (st.side[si].curb && !isShared(st, s, si)) line(g, lay, st, s - 0.5, s + 0.5, (si ? 1 : -1) * (e.hw - 0.22), 0.36, ROAD_Y + 0.012);
  }
}

export function buildJunction(o: Out, lay: Layout, j: Junction) {
  const { g, lod } = o, top = j.arms.reduce((p, q) => (q.st.e.rank > p.st.e.rank ? q : p)).st.e;
  const tone = 0.92 + (hashStr(top.road.name ?? top.road.id) % 16) / 100;
  const ring = j.ring.filter((p, i) => dist(p, j.ring[(i + 1) % j.ring.length]) > 0.02);
  if (ring.length < 3) return;
  g.use(j.s.layer, j.s.tint, tone, B_ROAD + 1);
  const { pts, idx } = triangulate([ring]);
  const grid = o.inlaid && lod < 2 ? spreadOn(lay.streets, j) : null;
  for (let i = 0; i < idx.length; i += 3) {
    const t = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]];
    if (j.y !== undefined) { const k = g.n; t.forEach((p) => g.v(p[0], j.y! + ROAD_Y, p[1], 0, 1, 0, p[0], p[1])); g.up(k, k + 1, k + 2); }
    else g.drape(t.map((p) => [p[0], p[1], ...(grid ? grid(p[0], p[1]) : p), ROAD_Y]));
  }
  if (j.fills) for (const f of j.fills) { const t = triangulate([f.ring]); for (let i = 0; i < t.idx.length; i += 3) g.drape([0, 1, 2].map((k) => { const [x, z] = t.pts[t.idx[i + k]]; return [x, z, x, z, ROAD_Y]; })); }
  if (lod < 2) for (const c of j.corners) corner(o, lay, j, c);
}

export function cornerRib(c: Corner): Rib | null {
  if ((!c.sa.curb && !c.sb.curb) || c.line.len < 0.05) return null;
  const pts = c.pts.filter((p, i) => i === 0 || dist(p, c.pts[i - 1]) > 0.02);
  if (pts.length < 2) return null;
  const ss = [0]; for (let i = 1; i < pts.length; i++) ss.push(ss[i - 1] + dist(pts[i - 1], pts[i]));
  const r = rib(pts, ss);
  const na = c.a.st.e.line.at(armS(c.a, c.a.st.end[c.a.end].trim)), nb = c.b.st.e.line.at(armS(c.b, c.b.st.end[c.b.end].trim));
  const ka = c.a.end ? -1 : 1, kb = c.b.end ? 1 : -1;
  r.m[0] = [na[3] * ka, -na[2] * ka];
  r.m[pts.length - 1] = [nb[3] * kb, -nb[2] * kb];
  return r;
}

function corner(o: Out, lay: Layout, j: Junction, c: Corner) {
  const r = cornerRib(c);
  if (!r) return;
  if (o.kerbs) return buildCorner(o.kerbs, o.g, lay, j, c, r);
  const { g, lod } = o, ss = r.s, T = ss[ss.length - 1];
  const mix = (f: (s: Side) => number) => (i: number) => lerp(f(c.sa), f(c.sb), ss[i] / T);
  const cw = mix((s) => (s.curb ? CURB_W : 0)), vw = mix((s) => (s.curb ? CURB_W + s.verge : 0)), tw = mix(sideW);
  const st = { ...c.a.st, prof: j.y !== undefined ? new Float32Array([j.y, j.y]) : undefined } as Street;
  const h = ROAD_Y + CURB_H, neg = (f: (i: number) => number) => (i: number) => -f(i);
  g.use(L.concrete, 0xffffff, 1.05, B_ROAD);
  if (lod === 0) wall(g, lay, st, r, 0, ROAD_Y - 0.02, h, 1);
  strip(g, lay, st, r, 0, neg(cw), h);
  g.use(L.grass, 0xffffff, 1, B_SOFT); strip(g, lay, st, r, neg(cw), neg(vw), h, h, false);
  g.use(L.sidewalk, 0xffffff, 1, B_ROAD); strip(g, lay, st, r, neg(vw), neg(tw), h);
  if (lod === 0) { g.use(L.concrete, 0xffffff, 0.85, 0); wall(g, lay, st, r, neg(tw), h, -0.15, -1); }
}

export function buildPath(o: Out, lay: Layout, st: Street, s0: number, s1: number) {
  [s0, s1] = outsidePads(o.g, lay, st, s0, s1, o.lod);
  if (s1 <= s0) return;
  const { g, lod } = o, e = st.e;
  if (st.minor && paveToApron(g, st, s0, s1, B_ROAD)) return;
  if (lod === 2 && e.hw < 1.2) return;
  if (st.boardwalk && lod < 2 && o.took?.deck.has(st)) return;
  [s0, s1] = outsideRounds(g, lay, st, s0, s1, lod);
  if (s1 - s0 < 0.05) return;
  const r = sample(st, s0, s1, lod === 0 ? (lay.t.flat ? 24 : 5) : 16);
  const lift = PATH_Y + (e.hw > 1.5 ? 0.004 : 0) + (st.s.layer === L.pavers ? 0.003 : 0);
  g.use(st.s.layer, st.s.tint, 1, B_PATH);
  if (e.kind === 'steps' && lod === 0 && !st.prof) {
    for (let s = s0; s < s1 - 0.1; s += 0.4) {
      const rr = sample(st, s, Math.min(s1, s + 0.4), 1);
      g.use(L.concrete, 0xffffff, 1, B_PATH); strip(g, lay, st, rr, -e.hw, e.hw, lift + 0.08, lift + 0.08);
      g.use(L.concrete, 0xffffff, 0.6, B_PATH); strip(g, lay, st, sample(st, s, s + 0.08, 1), -e.hw, e.hw, lift + 0.09);
    }
    return;
  }
  if (lod === 0 && !st.prof) holdAbove(g, lay.zones);
  strip(g, lay, st, r, -e.hw, e.hw, lift, lift, true);
  release(g);
  if (lod === 0 && !st.prof && o.lawn && e.kind !== 'path') verge(g, lay, st, s0, s1, o.lawn);
  if (e.kind === 'cycleway' && e.hw >= 1.4 && lod === 0 && !e.oneway && st.s.layer === L.asphalt && !wayOf(e.tags)) {
    g.use(L.paint, YELLOW, 1, B_MARK);
    for (let s = Math.ceil(s0 / 4) * 4; s < s1 - 1; s += 4) line(g, lay, st, s, s + 1, 0, 0.1, lift + 0.01);
  }
  if (st.prof && !st.terraced) structure(o, lay, st, r);
  if (lod === 0 && !st.prof) holdAbove(g, lay.zones);
  if (lod < 2 && !st.prof) for (const k of [0, 1]) {
    const at = k ? e.line.len : 0, n = k ? e.b : e.a;
    if (lod === 0) wedge(g, lay, st, s0, s1, k, lift, B_PATH);
    if (Math.abs((k ? s1 : s0) - at) > 0.01 || n.edges.length < 2) continue;
    if (n.edges.length > 2 && (lod === 0 || e.hw > 1.5) && n.edges.every((q) => q === e || q.hw < e.hw || (q.hw === e.hw && q.i > e.i))) flare(g, lay, n, PATH_Y - 0.002);
    const [x, z, dx, dz] = e.line.at(at);
    g.use(st.s.layer, st.s.tint, 1, B_PATH);
    cap(g, x, z, k ? dx : -dx, k ? dz : -dz, e.hw, lift - 0.003, 6, [at, k ? 1 : -1, k ? 1 : -1]);
  }
  release(g);
}

function verge(g: Mesh, lay: Layout, st: Street, s0: number, s1: number, lawn: (x: number, z: number) => number | undefined) {
  const hw = st.e.hw, r = sample(st, s0, s1, 6), y = 0.02, tol = g.tol;
  g.tol = 0.05;
  for (const d of [-1, 1]) for (let i = 0; i < r.p.length - 1; i++) {
    const [mx, mz] = st.e.line.pt((r.s[i] + r.s[i + 1]) / 2, d * (hw + 0.5));
    const tint = lawn(mx, mz);
    if (tint === undefined || lay.onRoad(mx, mz) || lay.band(mx, mz)) continue;
    g.use(L.grass, tint, 1, B_HARD);
    const w = (k: number) => 0.3 + 0.7 * noise(r.p[k][0] / 11 + d * 7, r.p[k][1] / 11, 8);
    const V = (k: number, o: number) => { const [x, z] = rp(r, k, d * o); return [x, z, x, z, y]; };
    const a = V(i, hw), b = V(i + 1, hw), from = g.n, ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1;
    g.drape([a, b, V(i + 1, hw + w(i + 1)), V(i, hw + w(i))]);
    const reach = (w(i) + w(i + 1)) / 2;
    for (let k = from; k < g.n; k++) {
      const f = clamp(1 - Math.abs((g.pos[k * 3] - a[0]) * ez - (g.pos[k * 3 + 2] - a[1]) * ex) / l / reach, 0, 1);
      g.col[k * 4] = g.c[0] * (1 + 0.1 * f); g.col[k * 4 + 1] = g.c[1] * (1 - 0.12 * f); g.col[k * 4 + 2] = g.c[2] * (1 - 0.3 * f);
    }
  }
  g.tol = tol;
}

function flare(g: Mesh, lay: Layout, n: GNode, lift: number) {
  const arms = n.edges.filter((q) => !q.hidden).map((q) => {
    const o = lay.streets[q.i], [dx, dz] = outDir(q, n, 6), end = q.a === n;
    const seen = !o.prof && q.kind !== 'steps' && !!o.vis?.some(([a, b]) => (end ? a < 0.1 : b > q.line.len - 0.1));
    return { q, o, dx, dz, ang: Math.atan2(dz, dx), seen };
  }).sort((p, q) => p.ang - q.ang);
  for (let i = 0; i < arms.length; i++) {
    const a = arms[i], b = arms[(i + 1) % arms.length];
    if (!a.seen || !b.seen || a.o.s.layer !== b.o.s.layer) continue;
    let gap = b.ang - a.ang; if (gap <= 0) gap += Math.PI * 2;
    if (gap < 0.45 || gap > 2.3) continue;
    const ha = a.q.hw, hb = b.q.hw, den = a.dx * b.dz - a.dz * b.dx;
    const px = -a.dz * ha, pz = a.dx * ha, qx = b.dz * hb, qz = -b.dx * hb;
    const ta = ((qx - px) * b.dz - (qz - pz) * b.dx) / den, tb = ((qx - px) * a.dz - (qz - pz) * a.dx) / den;
    const R = clamp(Math.min(ha, hb) * 1.1, 0.6, 2.2) * clamp(1 / Math.tan(gap / 2), 0.7, 1.6);
    if (ta < -1 || tb < -1 || ta + R > a.q.line.len * 0.5 || tb + R > b.q.line.len * 0.5) continue;
    const bent = (m: typeof a, t: number) => { const p = m.q.line.pt(m.q.a === n ? t : m.q.line.len - t); return Math.hypot(p[0] - n.x - m.dx * t, p[1] - n.z - m.dz * t) > 0.4; };
    if (bent(a, ta + R) || bent(b, tb + R)) continue;
    const cx = n.x + px + a.dx * ta, cz = n.z + pz + a.dz * ta;
    const x0 = cx + a.dx * R, z0 = cz + a.dz * R, x1 = cx + b.dx * R, z1 = cz + b.dz * R;
    const V = (x: number, z: number) => [x, z, x, z, lift];
    const poly = [V(cx - a.dx * 0.3 - b.dx * 0.3, cz - a.dz * 0.3 - b.dz * 0.3)];
    for (let s = 0; s <= 4; s++) {
      const u = s / 4, w0 = (1 - u) ** 2, w1 = 2 * u * (1 - u), w2 = u * u;
      poly.push(V(w0 * x0 + w1 * cx + w2 * x1, w0 * z0 + w1 * cz + w2 * z1));
    }
    g.use(a.o.s.layer === L.sidewalk ? L.concrete : a.o.s.layer, a.o.s.tint, 1, B_HARD);
    g.drape(poly);
  }
}

export function buildRail(o: Out, lay: Layout, st: Street, s0: number, s1: number) {
  const { g, s: m, lod } = o;
  const r = sample(st, s0, s1, lod === 0 ? 6 : 16), w = clamp(st.e.hw, 1.6, 2.6);
  if (o.took?.track.has(st)) { if (st.prof) structure(o, lay, st, r); return; }
  g.use(L.gravel, 0xc8c0b8, 0.85, B_PATH);
  strip(g, lay, st, r, -1.5, 1.5, RAIL_H);
  const wo = st.prof ? 2.0 : w + 0.6;
  strip(g, lay, st, r, -wo, -1.5, -0.02, RAIL_H);
  strip(g, lay, st, r, 1.5, wo, RAIL_H, -0.02);
  if (st.prof) structure(o, lay, st, r);
  if (lod === 2) return;
  const Y = (s: number, off: number, h: number) => { const p = st.e.line.pt(s, off); return [p[0], lay.y(st, s, p[0], p[1]) + h, p[1]]; };
  if (lod === 0) for (let s = Math.ceil(s0 / 0.6) * 0.6; s < s1; s += 0.6) {
    const [x, z, dx, dz] = st.e.line.at(s);
    m.use(L.wood, 0x9a9088, 0.55 + ((Math.floor(s / 0.6) * 7) % 5) * 0.05, 0).frame(x, lay.y(st, s, x, z) + RAIL_H - 0.05, z, Math.atan2(-dx, -dz));
    m.box(0, 0, 0, 2.6, 0.13, 0.23);
  }
  for (const d of [-0.75, 0.75]) for (let i = 0; i < r.p.length - 1; i++) {
    const a = r.s[i], b = r.s[i + 1], y0 = RAIL_H + 0.08, y1 = RAIL_H + 0.24, [nx, nz] = r.m[i];
    m.metal(0x8a8580); m.faceTo(Y(a, d - 0.04, y1), Y(a, d + 0.04, y1), Y(b, d + 0.04, y1), Y(b, d - 0.04, y1), 0, 1, 0);
    m.metal(0x4a3a30);
    for (const k of [-1, 1]) m.faceTo(Y(a, d + k * 0.04, y0), Y(b, d + k * 0.04, y0), Y(b, d + k * 0.04, y1), Y(a, d + k * 0.04, y1), nx * k, 0, nz * k);
  }
}

export function buildLevelCrossing(o: Out, lay: Layout, st: Street, s: number) {
  const a = Math.max(0, s - 14), b = Math.min(st.e.line.len, s + 14);
  o.g.use(L.metal, 0x55504c, 1, B_MARK + 1);
  for (let q = a; q < b; q += 1) {
    const [x, z] = st.e.line.at(q + 0.5);
    if (!lay.onRoad(x, z, 0.3)) continue;
    const r = sample(st, q, Math.min(b, q + 1), 2);
    for (const d of [-0.75, 0.75]) strip(o.g, lay, st, r, d - 0.06, d + 0.06, ROAD_Y + 0.015);
  }
}
