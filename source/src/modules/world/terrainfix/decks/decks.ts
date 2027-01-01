

import type { Bounds, XZ } from '../../../../core/data.ts';
import type { GroundPatch } from '../../api.ts';
import { B_SOFT, sample, type Out } from '../../build-roads.ts';
import { cellOf, cellY, convex, inside, outside, overlap, ringX, type Cell } from '../../cuts/shape.ts';
import { PATH_Y, type Street } from '../../layout.ts';
import { rp, type Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { lerp } from '../../util.ts';

const TUCK = 0.05;
const BELOW = 0.04;
const NEAR = 0.02;
const BLADES = 0.5;
const FRINGE = 0.35;

interface Span extends Cell { first: boolean; last: boolean }

const cache = new WeakMap<Model, Map<number, Span[]>>();

const footbridges = (M: Model) => M.L.streets.filter((st) => st.e.bridge && st.prof && !st.e.hidden && st.e.cls === 'walk');
const top = (M: Model, st: Street, s: number) => M.L.deck(st, s) + PATH_Y;
const onCreek = (M: Model, st: Street) => {
  const e = st.e, [x, z] = e.line.at(e.line.len / 2);
  return M.zones.grid.near(x, z, e.line.len / 2 + 6).some((q) => q.water && /boneyard/i.test(q.a.name ?? ''));
};

function spansOf(M: Model, lod: number): Span[] {
  let byLod = cache.get(M);
  if (!byLod) cache.set(M, (byLod = new Map()));
  let out = byLod.get(lod);
  if (out) return out;
  byLod.set(lod, (out = []));
  for (const st of footbridges(M)) {
    if (onCreek(M, st)) continue;
    const w = st.e.hw + TUCK;
    for (const [a, b] of st.vis ?? []) {
      if (b - a < 0.2) continue;
      const n = Math.ceil((b - a) / 64);
      for (let k = 0; k < n; k++) {
        const r = sample(st, lerp(a, b, k / n), lerp(a, b, (k + 1) / n), lod === 0 ? (M.L.t.flat ? 24 : 5) : 16), N = r.p.length - 1;
        for (let i = 0; i < N; i++) {
          const p = r.p[i], q = r.p[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          const ring = [rp(r, i, -w), rp(r, i, w), rp(r, i + 1, w), rp(r, i + 1, -w)];
          if (l < 1e-3 || !convex(ringX(ring))) continue;
          const c = cellOf(ring, top(M, st, r.s[i]), top(M, st, r.s[i + 1]), p, [(q[0] - p[0]) / l, (q[1] - p[1]) / l], l);
          out.push({ ...c, first: k === 0 && i === 0, last: k === n - 1 && i === N - 1 });
        }
      }
    }
  }
  return out;
}

function close(m: Mesh, s: Span, cut: number[][], low: (q: number[]) => number, put: (q: number[], y: number) => number) {
  for (const [nx, nz, k] of s.planes) {
    const facing = nx * s.ux + nz * s.uz;
    if ((facing > 0.7 && !s.first) || (facing < -0.7 && !s.last)) continue;
    for (let i = 0; i < cut.length; i++) {
      const p = cut[i], q = cut[(i + 1) % cut.length];
      if (Math.abs(nx * p[0] + nz * p[1] - k) > 2e-3 || Math.abs(nx * q[0] + nz * q[1] - k) > 2e-3) continue;
      const lp = low(p), lq = low(q);
      if (p[2] - lp < 1e-3 && q[2] - lq < 1e-3) continue;
      const A = put(p, lp), B = put(q, lq), D = put(q, q[2]), E = put(p, p[2]);
      if ((q[0] - p[0]) * nz - (q[1] - p[1]) * nx > 0) m.idx.push(A, B, D, A, D, E); else m.idx.push(A, D, B, A, E, D);
    }
  }
}

function lower(m: Mesh, spans: Span[], ground: boolean) {
  const P = m.pos, N = m.nor, U = m.uv, C = m.col, I = m.idx;
  const vert = (v: number) => [P[v * 3], P[v * 3 + 2], P[v * 3 + 1], N[v * 3], N[v * 3 + 1], N[v * 3 + 2], U[v * 2], U[v * 2 + 1], C[v * 4], C[v * 4 + 1], C[v * 4 + 2]];
  const put = (q: number[], y: number, code: number) => {
    P.push(q[0], y, q[1]); N.push(q[3], q[4], q[5]); U.push(q[6], q[7]); C.push(q[8], q[9], q[10], code);
    return P.length / 3 - 1;
  };
  const fan = (poly: number[][], code: number, y: (q: number[]) => number) => {
    const ids = poly.map((q) => put(q, y(q), code));
    for (let k = 1; k + 1 < ids.length; k++) m.up(ids[0], ids[k], ids[k + 1]);
  };
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const { b } of spans) { x0 = Math.min(x0, b.minX); z0 = Math.min(z0, b.minZ); x1 = Math.max(x1, b.maxX); z1 = Math.max(z1, b.maxZ); }

  for (let i = 0, count = I.length; i < count; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2], code = C[a * 4 + 3], layer = code & 7;
    if (ground && (layer > B_SOFT || N[a * 3 + 1] < 60)) continue;
    const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
    const box = { minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx), minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz) };
    if (box.maxX < x0 || box.minX > x1 || box.maxZ < z0 || box.minZ > z1) continue;
    const high = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]);
    const gap = ground ? BELOW + (B_SOFT - layer) * 0.005 : BELOW;
    let rest: number[][][] | undefined;
    for (const s of spans) {
      if (!overlap(box, s.b) || high < Math.min(s.y0, s.y1) - NEAR) continue;
      const from = rest ?? [[vert(a), vert(b), vert(c)]], next: number[][][] = [];
      let hit = false;
      for (const poly of from) {
        const cut = inside(s.planes, poly);
        if (cut.length < 3 || !cut.some((q) => q[2] > cellY(s, q[0], q[1]) - NEAR)) { next.push(poly); continue; }
        const left = outside(s.planes, poly);
        if (left.length === 1 && left[0] === poly) { next.push(poly); continue; }
        hit = true;
        next.push(...left);
        const low = (q: number[]) => Math.min(q[2], cellY(s, q[0], q[1]) - gap);
        fan(cut, code, low);
        close(m, s, cut, low, (q, y) => put(q, y, code));
      }
      if (hit) rest = next;
    }
    if (!rest) continue;
    I[i + 1] = I[i + 2] = a;
    for (const poly of rest) fan(poly, code, (q) => q[2]);
  }
}

export function clearFootbridges(M: Model, o: Out, water: Mesh, b: Bounds) {
  if (o.lod > 1) return;
  const spans = spansOf(M, o.lod).filter((s) => overlap(s.b, b, 1));
  if (!spans.length) return;
  lower(o.g, spans, true);
  lower(water, spans, false);
}

export function deckPatches(M: Model): GroundPatch[] {
  const out: GroundPatch[] = [];
  for (const st of footbridges(M)) {
    const w = st.e.hw + FRINGE;
    for (const [a, b] of st.vis ?? []) {
      if (b - a < 0.2) continue;
      const r = sample(st, a, b, 2);
      const low = (i: number) => [-w, 0, w].some((o) => { const [x, z] = rp(r, i, o); return top(M, st, r.s[i]) - M.t.at(x, z) < BLADES; });
      for (let i = 0; i < r.p.length - 1; i++) {
        if (!low(i) && !low(i + 1)) continue;
        const ring: XZ[] = [rp(r, i, -w), rp(r, i + 1, -w), rp(r, i + 1, w), rp(r, i, w)];
        out.push({ id: `deck:${st.e.road.id}:${out.length}`, polygon: [ringX(ring)], clear: true });
      }
    }
  }
  return out;
}
