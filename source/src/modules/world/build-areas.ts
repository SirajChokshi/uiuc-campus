import type { Bounds, XZ } from '../../core/data.ts';
import { layPaving } from './terrainfix/seams/paving.ts';
import { waterY, zoneBox, zoneTri, type Zone } from './areas.ts';
import { isApron } from './fuel/ground.ts';
import { buildApron } from './storefronts/apron.ts';
import { buildPaving } from './build-fronts.ts';
import { buildUpwells } from './terrainfix/water/upwells-draw.ts';
import { upwellsOf } from './terrainfix/water/upwells.ts';
import { buildPad, overPads, padOf } from './pad-ground.ts';
import { B_HARD, B_MARK, B_SOFT, type Out, B_ROAD } from './build-roads.ts';
import { offWalls } from './lot-walls.ts';
import type { Mesh } from './mesh.ts';
import { filled, grime } from './terrainfix/water/fills-draw.ts';
import type { Model } from './model.ts';
import { curbLeft } from './creek/held.ts';
import { finishOn } from './showcase/finish.ts';
import { L } from './surfaces.ts';
import { isCurbScrap } from './terrainfix/roads/lot-strips.ts';
import { buildPoolside } from './triage/poolside.ts';
import { coverOf, underCover, type Cover } from './terrainfix/layers/cover.ts';
import { COVER_SLACK } from './terrainfix/paths/stack.ts';
import { curbSpans } from './terrainfix/ugrad/aprons.ts';
import { offLaid, onLaid } from './underpass.ts';
import { area, clamp, miters, noise, clipHalf, dist, inPoly, lerp, obbPt, segDist, segX, type OBB } from './util.ts';

const clipBox = (p: number[][], b: Bounds) => {
  let inside = true;
  for (const q of p) if (q[0] < b.minX || q[0] > b.maxX || q[1] < b.minZ || q[1] > b.maxZ) { inside = false; break; }
  return inside ? p : clipHalf(clipHalf(clipHalf(clipHalf(p, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);
};
const owns = (b: Bounds, x: number, z: number) => x >= b.minX && x < b.maxX && z >= b.minZ && z < b.maxZ;

export function buildZone(o: Out, water: Mesh, M: Model, z: Zone, b: Bounds) {
  const upwells = upwellsOf(z);
  if (upwells) return buildUpwells(o, M, z, upwells, b);
  const pad = z.patch?.poured && padOf(M, z);
  if (pad) return buildPad(o, z, pad, b);
  const cover = coverOf(M, z, o.lod);
  if (cover) underCover(o.g, cover, () => drawZone(o, water, M, z, b, cover)); else drawZone(o, water, M, z, b);
}
function drawZone(o: Out, water: Mesh, M: Model, z: Zone, b: Bounds, cover?: Cover) {
  if (z.front) return buildPaving(o, z.front, b, o.lod === 0 ? M.fronts.ribs(z.front) : z.front.ribs);
  const { g, lod } = o;
  if (lod === 2 && z.size < 400) return;
  if (isApron(z.patch)) return buildApron(o, M, z, b);
  const { pts, idx } = cover?.tri ?? zoneTri(z);
  const box = zoneBox(z), lift = z.lift;
  const aligned = z.a.kind === 'plaza' || z.a.kind === 'field' || z.a.kind === 'pitch';
  const firm = z.hard || z.a.kind === 'pitch' || !!z.patch?.id.startsWith('grounds:');
  let V = (p: XZ, h = lift) => (aligned ? [p[0], p[1], p[0] * box.ux + p[1] * box.uz, -p[0] * box.uz + p[1] * box.ux, h] : [p[0], p[1], p[0], p[1], h]);
  g.use(z.s.layer, z.s.tint, 1, firm ? B_HARD : B_SOFT);
  if (M.fronts.beds.has(z)) g.use(z.s.layer, z.s.tint, 1, B_ROAD);
  if (z.patch?.finish) { const on = finishOn(g, z.patch.finish, box, B_HARD); if (on) V = (p, h = lift) => on(p, h); }
  const tol = g.tol;
  g.exact = lod === 0 && !!z.patch?.id.startsWith('herowalk:');
  g.tol = firm || z.water ? (lod > 0 ? 0.03 : 0) : lod > 0 ? 0.1 : 0.04;
  if (lod === 0 && g.tol > 0) g.slack = COVER_SLACK;
  for (let i = 0; i < idx.length; i += 3) {
    if (layPaving(o, z, b, pts, idx)) break;
    const A = pts[idx[i]], B = pts[idx[i + 1]], C = pts[idx[i + 2]];
    if (Math.max(A[0], B[0], C[0]) < b.minX || Math.min(A[0], B[0], C[0]) > b.maxX || Math.max(A[1], B[1], C[1]) < b.minZ || Math.min(A[1], B[1], C[1]) > b.maxZ) continue;
    const poly = clipBox([V(A), V(B), V(C)], b);
    if (poly.length < 3) continue;
    if (z.laid) for (const q of offLaid(z.laid, poly)) waterPoly(water, M, z, q, lod);
    else if (z.water) waterPoly(water, M, z, poly, lod);
    else if (!firm && !z.water && overPads(M, A, B, C)) { const loose = g.tol; g.tol = 0; g.drape(poly); g.tol = loose; }
    else g.drape(poly);
  }
  g.tol = tol; g.exact = false; g.slack = 0;
  if (lod === 2 || z.bare) return;
  if (z.water) { if (z.basin && lod < 2 && !buildPoolside(o, M, z, owns(b, box.cx, box.cz))) shore(o, M, z, b); return; }
  if (z.a.kind === 'parking') parking(o, M, z, b);
  else if (z.a.kind === 'pitch') pitch(o, M, z, b, box);
  else if (z.a.kind === 'track') track(g, z, b);
  else if (z.patch) { grime(o, M, z, b); if (z.patch.border) { g.use(L.cast, 0xffffff, 1, B_HARD + 1); rim(g, z, b, z.patch.border, lift + 0.01); } }
  else if (z.a.kind === 'plaza') {
    g.use(L.cast, 0xffffff, 1, B_HARD + 1);
    rim(g, z, b, 0.6, lift + 0.01);
    if (lod === 0 && z.size > 150) {
      if (z.s.layer === L.concrete) g.use(L.pavers, 0xffffff, 1, B_HARD + 1); else g.use(L.concrete, 0xffffff, 0.95, B_HARD + 1);
      const pitchW = 9, bw = 0.45;
      for (const axis of [0, 1]) {
        const half = axis ? box.hw : box.hl, [ax, az] = axis ? [-box.uz, box.ux] : [box.ux, box.uz], c0 = box.cx * ax + box.cz * az;
        for (let i = 0; i < idx.length; i += 3) {
          const tri = clipBox([V(pts[idx[i]], lift + 0.008), V(pts[idx[i + 1]], lift + 0.008), V(pts[idx[i + 2]], lift + 0.008)], b);
          if (tri.length < 3) continue;
          const ds = tri.map((p) => p[0] * ax + p[1] * az - c0);
          for (let k = Math.ceil(Math.min(...ds) / pitchW - 0.05); k * pitchW <= Math.max(...ds); k++) {
            if (Math.abs(k * pitchW) > half - 2) continue;
            const e = c0 + k * pitchW, q = clipHalf(clipHalf(tri, ax, az, e - bw / 2), -ax, -az, -(e + bw / 2));
            if (q.length >= 3) g.drape(q);
          }
        }
      }
    }
  } else if (lod === 0 && z.a.kind === 'garden') { g.use(L.cast, 0xffffff, 0.9, B_HARD + 1); rim(g, z, b, 0.2, lift + 0.012); }
}

function waterPoly(w: Mesh, M: Model, z: Zone, poly: number[][], lod: number) {
  const emit = (q: number[][]) => {
    if (q.length < 3) return;
    const i0 = w.n;
    for (const p of q) w.v(p[0], waterY(z, M.t, p[0], p[1]), p[1], 0, 1, 0, p[0], p[1]);
    for (let i = 1; i < q.length - 1; i++) w.up(i0, i0 + i, i0 + i + 1);
  };
  if (M.t.flat || (z.seat && lod < 2)) return emit(poly);
  if (z.seat) z = { ...z, seat: undefined };
  if (Number.isNaN(z.level) && lod < 2) { w.tol = 0.05; w.drape(poly.map((p) => [p[0], p[1], p[0], p[1], waterY(z, M.t, p[0], p[1]) - M.t.at(p[0], p[1])])); return; }
  const s = lod === 0 ? 8 : lod === 1 ? 16 : 64;
  const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  for (let x = Math.floor(Math.min(...xs) / s) * s; x < Math.max(...xs); x += s) {
    const col = clipHalf(clipHalf(poly, 1, 0, x), -1, 0, -(x + s));
    if (col.length < 3) continue;
    for (let y = Math.floor(Math.min(...zs) / s) * s; y < Math.max(...zs); y += s) emit(clipHalf(clipHalf(col, 0, 1, y), 0, -1, -(y + s)));
  }
}

const inward = (r: XZ[], hole: boolean) => (area(r) > 0 ? 1 : -1) * (hole ? -1 : 1);

function eachEdge(z: Zone, b: Bounds, f: (p: XZ, q: XZ, m0: XZ, m1: XZ, n: XZ) => void) {
  z.poly.forEach((r, ri) => {
    const sg = inward(r, ri > 0), n = r.length;
    const closed = [r[n - 1], ...r, r[0]], mm = miters(closed, 2.5);
    const M = (i: number): XZ => [mm[i + 1][0] * sg, mm[i + 1][1] * sg];
    for (let i = 0; i < n; i++) {
      const a = r[i], c = r[(i + 1) % n], ma = M(i), mc = M((i + 1) % n), l = dist(a, c), k = Math.max(1, Math.ceil(l / 8));
      const nn: XZ = [(-(c[1] - a[1]) / l) * sg, ((c[0] - a[0]) / l) * sg];
      const at = (t: number): XZ => [lerp(a[0], c[0], t / k), lerp(a[1], c[1], t / k)];
      for (let t = 0; t < k; t++) {
        const p = at(t), q = at(t + 1);
        if (owns(b, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) f(p, q, t ? nn : ma, t < k - 1 ? nn : mc, nn);
      }
    }
  });
}
const off = (a: XZ, m: XZ, o: number): XZ => [a[0] + m[0] * o, a[1] + m[1] * o];
function rim(g: Mesh, z: Zone, b: Bounds, w: number, h: number, o = 0) {
  eachEdge(z, b, (p, q, m0, m1) => g.quad(off(p, m0, o), off(q, m1, o), off(q, m1, o + w), off(p, m0, o + w), h));
}
function shore(o: Out, M: Model, z: Zone, b: Bounds) {
  const g = o.g, walled = !!z.basin || /yes|wall|concrete/.test(z.a.tags?.embankment ?? z.a.tags?.wall ?? '');
  if (z.basin) {
    const deck = z.basin === 'pool' ? 2.5 : 0.5, top = z.basin === 'pool' ? 0.1 : 0.4;
    eachEdge(z, b, (p, q, m0, m1) => {
      const P = (a: XZ, m: XZ, k: number, h: number) => [a[0] + m[0] * k, z.seat && h < -0.5 ? Math.min(z.level + h, M.t.at(a[0] + m[0] * k, a[1] + m[1] * k) - 0.2) : waterY(z, M.t, a[0], a[1]) + h, a[1] + m[1] * k];
      o.s.use(z.basin === 'pool' ? L.concrete : L.cast, 0xffffff, 1.05, 0);
      o.s.faceTo(P(p, m0, 0, top), P(q, m1, 0, top), P(q, m1, -deck, top), P(p, m0, -deck, top), 0, 1, 0);
      o.s.faceTo(P(p, m0, 0, -0.1), P(q, m1, 0, -0.1), P(q, m1, 0, top), P(p, m0, 0, top), m0[0], 0, m0[1]);
      o.s.faceTo(P(p, m0, -deck, -0.6), P(q, m1, -deck, -0.6), P(q, m1, -deck, top), P(p, m0, -deck, top), -m0[0], 0, -m0[1]);
    });
    return;
  }
  const zb = z.b, others = M.zones.grid.box(zb.minX - 1, zb.minZ - 1, zb.maxX + 1, zb.maxZ + 1).filter((w) => w !== z && w.water);
  const laid = z.laid;
  const shoreOf = (p: XZ, q: XZ, m0: XZ, m1: XZ) => {
    const n = Math.max(1, Math.ceil(dist(p, q) / 2)), at = (k: number): XZ => [lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)];
    const hit = (k: number) => { const [x, y] = at(k); return onLaid(laid!, x, y); };
    let k0 = 0;
    for (let k = 0; k <= n; k++) if (k === n || hit(k) || hit(k + 0.5) || hit(k + 1)) {
      if (k === n && !k0) return bank(p, q, m0, m1);
      if (k > k0) bank(at(k0), at(k), m0, m1);
      k0 = k + 1;
    }
  };
  const put = laid ? shoreOf : bank;
  eachEdge(z, b, (p, q, m0, m1, n) => (others.length ? dryShore(z, others, p, q, m0, m1, n, put) : put(p, q, m0, m1)));
  function bank(p: XZ, q: XZ, m0: XZ, m1: XZ) {
    const P = (a: XZ, m: XZ, o: number, h: number) => { const [x, y] = off(a, m, o); return [x, y, x, y, h]; };
    const lift = (a: XZ) => waterY(z, M.t, a[0], a[1]) - M.t.at(a[0], a[1]) + 0.06;
    const wob = (a: XZ) => (walled ? 0.5 : 1.1 + 1.2 * noise(a[0] / 7, a[1] / 7, 5));
    const hp = lift(p), hq = lift(q);
    if (walled) g.use(L.concrete, 0xffffff, 0.85, B_HARD); else g.use(L.gravel, 0xd8c8b0, 0.75, B_HARD);
    g.drape([P(p, m0, -wob(p), 0.012), P(q, m1, -wob(q), 0.012), P(q, m1, 0, hq), P(p, m0, 0, hp)]);
    g.drape([P(p, m0, 0, hp), P(q, m1, 0, hq), P(q, m1, 1.2, hq - 0.4), P(p, m0, 1.2, hp - 0.4)]);
  }
}

function dryShore(z: Zone, others: Zone[], p: XZ, q: XZ, m0: XZ, m1: XZ, n: XZ, f: (p: XZ, q: XZ, m0: XZ, m1: XZ) => void) {
  const x0 = Math.min(p[0], q[0]) - 0.5, x1 = Math.max(p[0], q[0]) + 0.5, z0 = Math.min(p[1], q[1]) - 0.5, z1 = Math.max(p[1], q[1]) + 0.5;
  const near = others.filter((w) => w.b.minX <= x1 && w.b.maxX >= x0 && w.b.minZ <= z1 && w.b.maxZ >= z0);
  if (!near.length) return f(p, q, m0, m1);
  const inside = (w: Zone, [x, y]: XZ) => (w.index ? w.index.has(x, y) : inPoly(w.poly, x, y));
  const l = dist(p, q);
  const cuts = [0, 1];
  for (const w of near) for (const r of w.poly) for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length];
    if ((a[0] < x0 && c[0] < x0) || (a[0] > x1 && c[0] > x1) || (a[1] < z0 && c[1] < z0) || (a[1] > z1 && c[1] > z1)) continue;
    const x = segX(p, q, a, c);
    if (x) cuts.push(x[0]);
    for (const v of [a, c]) {
      const t = ((v[0] - p[0]) * (q[0] - p[0]) + (v[1] - p[1]) * (q[1] - p[1])) / (l * l);
      if (t > 0 && t < 1 && segDist(v[0], v[1], p, q) < 0.5) cuts.push(t);
    }
  }
  cuts.sort((u, v) => u - v);
  const at = (t: number): XZ => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  let from = -1;
  const flush = (to: number) => {
    if (from < 0) return;
    f(from === 0 ? p : at(from), to === 1 ? q : at(to), from === 0 ? m0 : n, to === 1 ? m1 : n);
    from = -1;
  };
  for (let i = 1; i < cuts.length; i++) {
    const t0 = cuts[i - 1], t1 = cuts[i];
    if (t1 - t0 <= 1e-6) continue;
    const c = at((t0 + t1) / 2), out = off(c, n, -0.4), inn = off(c, n, 0.1);
    if (near.some((w) => inside(w, out) || (w.pri < z.pri && inside(w, inn)))) flush(t0);
    else if (from < 0) from = t0;
  }
  flush(1);
}

function seg(g: Mesh, a: XZ, c: XZ, w: number, h: number) {
  const l = dist(a, c); if (l < 0.01) return;
  const nx = (-(c[1] - a[1]) / l) * w / 2, nz = ((c[0] - a[0]) / l) * w / 2;
  g.quad([a[0] - nx, a[1] - nz], [c[0] - nx, c[1] - nz], [c[0] + nx, c[1] + nz], [a[0] + nx, a[1] + nz], h);
}

const WHOLE: [number, number][] = [[0, 1]];

function parking(o: Out, M: Model, z: Zone, b: Bounds) {
  const { g, s: m, lod } = o, h = z.lift + 0.012;
  const stalls = M.F.painted(z);
  g.use(L.paint, 0xe6e6dc, 0.95, B_MARK - 2);
  stalls.forEach((s, i) => {
    if (!owns(b, s.x, s.z)) return;
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx;
    const P = (a: number, c: number): XZ => [s.x + fx * a + rx * c, s.z + fz * a + rz * c];
    g.use(L.paint, 0xe6e6dc, 0.95, B_MARK - 2);
    seg(g, P(-s.l / 2, -s.w / 2), P(s.l / 2, -s.w / 2), 0.11, h);
    const nx = stalls[i + 1];
    if (!nx || Math.hypot(nx.x - s.x, nx.z - s.z) > s.w * 1.2) seg(g, P(-s.l / 2, s.w / 2), P(s.l / 2, s.w / 2), 0.11, h);
    if (lod === 0 && i % 3 === 0 && !o.decals && z.s.layer === L.asphalt) {
      g.use(L.asphalt, 0xffffff, 0.7, B_HARD + 1);
      g.quad(P(0.2, -0.4), P(1.6, -0.4), P(1.6, 0.4), P(0.2, 0.4), h - 0.005);
    }
  });
  if (lod === 0 && z.hard) eachEdge(z, b, (p0, q0, m0, _m1, n) => {
    const [nx, nz] = m0;
    if (filled(M, p0, q0, n)) return;
    const mx = (p0[0] + q0[0]) / 2, mz = (p0[1] + q0[1]) / 2;
    if (M.apron?.(mx, mz) || M.L.onRoad(mx, mz, 1.5) || M.L.g.near(mx, mz, 8, (e) => e.cls !== 'rail').some((e) => e.d < e.e.hw + 4)) return;
    const w = 0.2, t = 0.16;
    if (isCurbScrap(M, z, mx, mz)) return;
    for (const [k0, k1] of offWalls(M.input.buildings, p0, q0, curbSpans(M, z, p0, q0, n, curbLeft(M, p0, q0, n[0], n[1], w, WHOLE)))) {
      const at = (k: number): XZ => (k === 0 ? p0 : k === 1 ? q0 : [lerp(p0[0], q0[0], k), lerp(p0[1], q0[1], k)]);
      const p = at(k0), q = at(k1);
      const y0 = M.t.at(p[0], p[1]), y1 = M.t.at(q[0], q[1]);
      const A = [p[0], y0 + t, p[1]], B = [q[0], y1 + t, q[1]], C = [q[0] + nx * w, y1 + t, q[1] + nz * w], D = [p[0] + nx * w, y0 + t, p[1] + nz * w];
      m.use(L.concrete, 0xffffff, 1, 0);
      m.faceTo(A, B, C, D, 0, 1, 0);
      m.faceTo([C[0], y1, C[2]], [D[0], y0, D[2]], D, C, nx, 0, nz);
      m.faceTo([A[0], y0 - 0.1, A[2]], [B[0], y1 - 0.1, B[2]], B, A, -nx, 0, -nz);
      const dx = q[0] - p[0], dz = q[1] - p[1];
      if (k0 > 0) m.faceTo([A[0], y0 - 0.1, A[2]], [D[0], y0 - 0.1, D[2]], D, A, -dx, 0, -dz);
      if (k1 < 1) m.faceTo([B[0], y1 - 0.1, B[2]], [C[0], y1 - 0.1, C[2]], C, B, dx, 0, dz);
    }
  });
}

function track(g: Mesh, z: Zone, b: Bounds) {
  const r = z.poly[0], sg = inward(r, false);
  g.use(L.paint, 0xeeeeee, 1, B_MARK - 2);
  const lanes = z.poly.length > 1 ? 8 : 0;
  if (!lanes && z.size < 1000) return;
  for (let k = 0; k <= lanes; k++) {
    const off = 0.3 + k * 1.22;
    const pts = r.map((p, i): XZ => {
      const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length], l = dist(a, c) || 1;
      return [p[0] - ((c[1] - a[1]) / l) * sg * off, p[1] + ((c[0] - a[0]) / l) * sg * off];
    });
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length], mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      if (owns(b, mx, mz) && inPoly(z.poly, mx, mz)) seg(g, a, c, 0.08, z.lift + 0.012);
    }
  }
}

function pitch(o: Out, M: Model, z: Zone, b: Bounds, box: OBB) {
  const { g, s: m, lod } = o, h = z.lift + 0.015;
  const P = (u: number, v: number) => obbPt(box, u, v);
  const ln = (u0: number, v0: number, u1: number, v1: number, w = 0.12) => {
    const n = Math.max(1, Math.ceil(Math.hypot(u1 - u0, v1 - v0) / 10));
    for (let i = 0; i < n; i++) {
      const a = P(lerp(u0, u1, i / n), lerp(v0, v1, i / n)), c = P(lerp(u0, u1, (i + 1) / n), lerp(v0, v1, (i + 1) / n));
      if (owns(b, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2)) seg(g, a, c, w, h);
    }
  };
  const rect = (u0: number, v0: number, u1: number, v1: number, w?: number) => { ln(u0, v0, u1, v0, w); ln(u1, v0, u1, v1, w); ln(u1, v1, u0, v1, w); ln(u0, v1, u0, v0, w); };
  const arc = (cu: number, cv: number, r: number, a0 = 0, a1 = Math.PI * 2, w = 0.12) => {
    const n = Math.max(6, Math.ceil(((a1 - a0) * r) / 1.2));
    for (let i = 0; i < n; i++) { const s = lerp(a0, a1, i / n), t = lerp(a0, a1, (i + 1) / n); ln(cu + Math.cos(s) * r, cv + Math.sin(s) * r, cu + Math.cos(t) * r, cv + Math.sin(t) * r, w); }
  };
  const fill = (q: number[][], dh = 0.008) => {
    const poly = clipBox(q.map(([u, v]) => { const p = P(u, v); return [p[0], p[1], p[0], p[1], z.lift + dh]; }), b);
    if (poly.length >= 3) g.drape(poly);
  };
  const yaw = Math.atan2(-box.ux, -box.uz);
  const at = (u: number, v: number, turn = 0) => { const p = P(u, v); if (!owns(b, p[0], p[1])) return false; m.frame(p[0], M.t.at(p[0], p[1]), p[1], yaw + turn); return true; };
  const white = () => g.use(L.paint, 0xf0f0f0, 1, B_MARK - 2);
  let sport = z.sport;
  if (!sport || sport === 'multi') sport = box.hl > 35 ? 'soccer' : box.hl > 12 && z.hard ? 'basketball' : '';
  const stripes = (hl: number, hw: number, n: number) => {
    if (z.hard) return;
    g.use(L.turf, 0xffffff, 1.18, B_HARD + 1);
    for (let i = 0; i < n; i += 2) { const a = -hl + (2 * hl * i) / n, c = -hl + (2 * hl * (i + 1)) / n; fill([[a, -hw], [c, -hw], [c, hw], [a, hw]], 0.006); }
  };

  switch (sport) {
    case 'soccer': case 'rugby': case 'rugby_union': case 'lacrosse': case 'field_hockey': case 'ultimate': {
      const hl = Math.min(box.hl - 1.5, 55), hw = Math.min(box.hw - 1.5, 35), k = clamp(hl / 50, 0.4, 1);
      if (hl < 8 || hw < 5) return;
      stripes(hl, hw, 12); white();
      rect(-hl, -hw, hl, hw); ln(0, -hw, 0, hw); arc(0, 0, 9.15 * k);
      for (const d of [-1, 1]) {
        rect(d * hl, -20.15 * k, d * (hl - 16.5 * k), 20.15 * k); rect(d * hl, -9.16 * k, d * (hl - 5.5 * k), 9.16 * k);
        arc(d * (hl - 11 * k), 0, 9.15 * k, d > 0 ? Math.PI - 0.92 : -0.92, d > 0 ? Math.PI + 0.92 : 0.92);
        if (at(d * hl, 0, d > 0 ? 0 : Math.PI)) {
          const gw = 3.66 * Math.max(k, 0.7), gh = 2.44 * Math.max(k, 0.8);
          m.solid(0xf2f2f2);
          for (const s of [-1, 1]) { m.rod(s * gw, 0, 0, s * gw, gh, 0, 0.06); m.rod(s * gw, gh, 0, s * gw, gh, -1, 0.03); m.rod(s * gw, gh, -1, s * gw, 0, -2, 0.03); m.rod(s * gw, 0.03, 0, s * gw, 0.03, -2, 0.03); }
          m.rod(-gw, gh, 0, gw, gh, 0, 0.06); m.rod(-gw, 0.03, -2, gw, 0.03, -2, 0.03);
          if (lod === 0) { m.solid(0xcfcfcf); for (let x = -gw; x <= gw; x += 0.5) m.rod(x, gh, -1, x, 0, -2, 0.012, 3); for (let y = 0.4; y < gh; y += 0.4) m.rod(-gw, y, -2 + y / gh, gw, y, -2 + y / gh, 0.012, 3); }
        }
      }
      return;
    }
    case 'flag_football': if (box.hl > 15) { stripes(box.hl - 1, box.hw - 1, 8); white(); rect(-box.hl + 1, -box.hw + 1, box.hl - 1, box.hw - 1); for (let i = -2; i <= 2; i++) ln((i * box.hl) / 2.6, -box.hw + 1, (i * box.hl) / 2.6, box.hw - 1); } return;
    case 'playground': return;
    case 'athletics':
      if (z.s.key === 'concrete' || z.s.key === 'sidewalk') { white(); arc(0, 0, Math.min(1.25, box.hw * 0.7)); }
      else if (!z.hard && box.hl > 30) { white(); arc(0, 0, box.hw * 0.6, -0.35, 0.35); }
      return;
    case 'american_football': case 'canadian_football': {
      const k = Math.min(1, (box.hl - 1) / 54.86, (box.hw - 1) / 24.4), hl = 54.86 * k, hw = 24.4 * k, yd = 0.9144 * k;
      if (k < 0.4) return;
      stripes(hl - 10 * yd, hw, 20);
      g.use(L.turf, 0x8090ff, 0.8, B_HARD + 1);
      for (const d of [-1, 1]) fill([[d * hl, -hw], [d * (hl - 10 * yd), -hw], [d * (hl - 10 * yd), hw], [d * hl, hw]], 0.006);
      white(); rect(-hl, -hw, hl, hw, 0.3);
      for (let i = -50; i <= 50; i += 5) ln(i * yd, -hw, i * yd, hw);
      if (lod === 0) for (let i = -49; i < 50; i++) if (i % 5) for (const v of [-6.1 * k, 6.1 * k, -hw + 0.6, hw - 0.6]) ln(i * yd, v - 0.3, i * yd, v + 0.3);
      for (const d of [-1, 1]) if (at(d * hl, 0, d > 0 ? 0 : Math.PI)) {
        m.solid(0xf0c020);
        m.rod(0, 0, -1.8, 0, 2.4, -1.8, 0.1); m.rod(0, 2.4, -1.8, 0, 3.05, 0, 0.1); m.rod(-2.82, 3.05, 0, 2.82, 3.05, 0, 0.08);
        for (const s of [-1, 1]) m.rod(s * 2.82, 3.05, 0, s * 2.82, 9, 0, 0.06);
      }
      return;
    }
    case 'tennis': case 'pickleball': {
      const [cl, cw] = sport === 'tennis' ? [11.885, 5.485] : [6.7, 3.05];
      const n = clamp(Math.floor((box.hw * 2 + 2) / (cw * 2 + 5)), 1, 8);
      const k = Math.min(1, (box.hl - 0.3) / cl, (box.hw - 0.3) / cw);
      if (k < 0.6) return;
      for (let i = 0; i < n; i++) {
        const cv = (i - (n - 1) / 2) * ((box.hw * 2) / n), l = cl * k, w = cw * k;
        g.use(L.court, 0x4f9a70, 1, B_HARD + 1); fill([[-l, cv - w], [l, cv - w], [l, cv + w], [-l, cv + w]]);
        white(); rect(-l, cv - w, l, cv + w, 0.08);
        const sv = sport === 'tennis' ? 6.4 * k : 2.13 * k, sw = sport === 'tennis' ? 4.115 * k : w;
        if (sport === 'tennis') { ln(-l, cv - sw, l, cv - sw, 0.08); ln(-l, cv + sw, l, cv + sw, 0.08); ln(-sv, cv, sv, cv, 0.08); } else { ln(-l, cv, -sv, cv, 0.08); ln(sv, cv, l, cv, 0.08); }
        ln(-sv, cv - sw, -sv, cv + sw, 0.08); ln(sv, cv - sw, sv, cv + sw, 0.08);
        if (at(0, cv)) net(m, w + 0.6, 0.1, 1.0);
      }
      return;
    }
    case 'basketball': {
      const k = Math.min(1, (box.hl - 0.5) / 14, (box.hw - 0.5) / 7.5);
      if (k < 0.5) return;
      const hl = 14 * k, hw = 7.5 * k;
      white(); rect(-hl, -hw, hl, hw, 0.08); ln(0, -hw, 0, hw, 0.08); arc(0, 0, 1.8, 0, 6.283, 0.08);
      for (const d of [-1, 1]) {
        g.use(L.court, 0xc87a50, 1, B_HARD + 1); fill([[d * hl, -2.45], [d * (hl - 5.8), -2.45], [d * (hl - 5.8), 2.45], [d * hl, 2.45]]);
        white(); rect(d * hl, -2.45, d * (hl - 5.8), 2.45, 0.08); arc(d * (hl - 5.8), 0, 1.8, 0, 6.283, 0.08);
        const r3 = Math.min(6.75, hw - 0.5); arc(d * (hl - 1.6), 0, r3, d > 0 ? Math.PI / 2 : -Math.PI / 2, d > 0 ? Math.PI * 1.5 : Math.PI / 2, 0.08);
        if (at(d * (hl + 0.8), 0, d > 0 ? Math.PI : 0)) {
          m.metal(0x333a44); m.rod(0, 0, 0, 0, 3.4, 0, 0.09); m.rod(0, 3.4, 0, 0, 3.4, -2, 0.07);
          m.solid(0xf4f4f4); m.box(0, 2.9, -2, 1.8, 1.05, 0.05, true);
          m.solid(0xe85a10); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, c = ((i + 1) / 8) * 6.283; m.rod(Math.cos(a) * 0.23, 3.05, -2.4 + Math.sin(a) * 0.23, Math.cos(c) * 0.23, 3.05, -2.4 + Math.sin(c) * 0.23, 0.02, 3); }
        }
      }
      return;
    }
    case 'volleyball': case 'beachvolleyball': {
      const hl = Math.min(9, box.hl - 0.5), hw = Math.min(4.5, box.hw - 0.5);
      g.use(L.paint, 0x3060c0, 1, B_MARK - 2); rect(-hl, -hw, hl, hw, 0.08);
      if (at(0, 0)) net(m, hw + 0.8, 1.4, 2.4);
      return;
    }
    case 'baseball': case 'softball': {
      const r = z.poly[0]; let best = 0, ba = 9;
      r.forEach((p, i) => {
        const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length];
        const l1 = dist(a, p), l2 = dist(c, p); if (l1 < 15 || l2 < 15) return;
        const ang = Math.acos(clamp(((a[0] - p[0]) * (c[0] - p[0]) + (a[1] - p[1]) * (c[1] - p[1])) / (l1 * l2), -1, 1));
        if (ang < ba - 0.05) { ba = ang; best = i; }
      });
      const hp = r[best]; let dx = box.cx - hp[0], dz = box.cz - hp[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const base = sport === 'softball' ? 18.3 : 27.4, k = clamp((dl * 1.6) / (base * 3.6), 0.5, 1), B = base * k;
      const Q = (f: number, s: number): XZ => [hp[0] + dx * (f + 4) - dz * s, hp[1] + dz * (f + 4) + dx * s];
      const F = (q: XZ[], dh: number) => { const poly = clipBox(q.map((p) => [p[0], p[1], p[0], p[1], z.lift + dh]), b); if (poly.length >= 3) g.drape(poly); };
      const D = B * Math.SQRT2, mound = B * 0.67;
      g.use(L.dirt, 0xffd0b0, 1.5, B_HARD + 1);
      const fan: XZ[] = [Q(-3, 0)];
      fan.push(Q(D * 0.3 - 1, -D * 0.3 - 2));
      for (let i = 0; i <= 12; i++) { const a = -0.95 + (1.9 * i) / 12; fan.push(Q(mound + Math.cos(a) * B * 1.05, Math.sin(a) * B * 1.05)); }
      fan.push(Q(D * 0.3 - 1, D * 0.3 + 2));
      for (let i = 1; i < fan.length - 1; i++) F([fan[0], fan[i], fan[i + 1]], 0.006);
      F(Array.from({ length: 10 }, (_, i) => Q(Math.cos(i * 0.628) * 4 * k, Math.sin(i * 0.628) * 4 * k)), 0.006);
      if (sport === 'baseball') { g.use(L.turf, 0xffffff, 1.1, B_HARD + 1); F([Q(5 * k, 0), Q(D / 2, D / 2 - 2), Q(D - 2, 0), Q(D / 2, -D / 2 + 2)], 0.012); g.use(L.dirt, 0xffd0b0, 1.5, B_HARD + 1); F(Array.from({ length: 10 }, (_, i) => Q(mound + Math.cos(i * 0.628) * 2.7, Math.sin(i * 0.628) * 2.7)), 0.02); }
      white();
      for (const s of [-1, 1]) for (let f = 0; f < dl * 2; f += 8) { const a = Q(f, s * f), c = Q(f + 8, s * (f + 8)); if (!inPoly(z.poly, c[0], c[1])) break; if (owns(b, a[0], a[1])) seg(g, a, c, 0.12, h + 0.01); }
      for (const [f, s] of [[0, 0], [D / 2, D / 2], [D, 0], [D / 2, -D / 2]]) { const p = Q(f, s); if (owns(b, p[0], p[1])) { m.frame(p[0], M.t.at(p[0], p[1]), p[1], 0).solid(0xffffff); m.box(0, 0, 0, 0.4, 0.1, 0.4); } }
      return;
    }
    default:
      if (box.hl > 6 && z.size > box.hl * box.hw * 3) { white(); rect(-box.hl + 1, -box.hw + 1, box.hl - 1, box.hw - 1); }
  }
}

function net(m: Mesh, hw: number, y0: number, y1: number) {
  m.metal(0x2c3a30); for (const s of [-1, 1]) m.rod(s * hw, 0, 0, s * hw, y1 + 0.05, 0, 0.05);
  m.solid(0x2a2a2a); m.box(0, y0, 0, hw * 2, y1 - y0 - 0.06, 0.015);
  m.solid(0xf0f0f0); m.box(0, y1 - 0.07, 0, hw * 2, 0.07, 0.03);
}
