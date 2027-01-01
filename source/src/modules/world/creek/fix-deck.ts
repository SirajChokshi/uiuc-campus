
import type { Bounds } from '../../../core/data.ts';
import { B_SOFT, sample, type Out } from '../build-roads.ts';
import { cellOf, inside, outside, overlap, type Cell } from '../cuts/shape.ts';
import { PATH_Y, ROAD_Y, hwAt, sideW, taperStops, type Street } from '../layout.ts';
import { rp, type Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { lerp } from '../util.ts';
import { heldBy } from './held.ts';

const TUCK = 0.05;
const BELOW = 0.04;
const NEAR = 0.02;

interface Span extends Cell {
  first: boolean; last: boolean;
}

const cache = new WeakMap<Model, Map<number, Span[]>>();
const own = new WeakMap<Model, Map<number, Span[]>>();

const onCreek = (M: Model, st: Street) => {
  const e = st.e, [x, z] = e.line.at(e.line.len / 2);
  return M.zones.grid.near(x, z, e.line.len / 2 + 6).some((q) => q.water && /boneyard/i.test(q.a.name ?? ''));
};

function spansOf(M: Model, lod: number, rebuilt = false): Span[] {
  const store = rebuilt ? own : cache, held = heldBy(M);
  let byLod = store.get(M);
  if (!byLod) store.set(M, (byLod = new Map()));
  let out = byLod.get(lod);
  if (out) return out;
  byLod.set(lod, (out = []));
  const L = M.L;
  for (const st of L.streets) {
    const e = st.e;
    if (!e.bridge || !st.prof || e.hidden || e.cls === 'rail' || !onCreek(M, st)) continue;
    if (rebuilt ? !held?.dry(st) : held?.deck(st)) continue;
    const road = e.cls === 'drive', lift = road ? ROAD_Y - (st.minor ? 0.008 : 0) : PATH_Y;
    const l0 = sideW(st.side[0]) + TUCK, l1 = sideW(st.side[1]) + TUCK, hw = (s: number) => (road ? hwAt(st, s) : e.hw);
    for (const [a, b] of road ? [[st.end[0].trim, e.line.len - st.end[1].trim]] : st.vis ?? []) {
      if (b - a < 0.2) continue;
      const n = Math.ceil((b - a) / 64), step = lod === 0 ? (L.t.flat ? 24 : road ? 6 : 5) : 16;
      for (let k = 0; k < n; k++) {
        const r = sample(st, lerp(a, b, k / n), lerp(a, b, (k + 1) / n), road ? Math.min(step, 8) : step, road ? taperStops(st) : []), N = r.p.length - 1;
        for (let i = 0; i < N; i++) {
          const p = r.p[i], q = r.p[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (l < 1e-3) continue;
          const w0 = hw(r.s[i]), w1 = hw(r.s[i + 1]);
          const c = cellOf([rp(r, i, -w0 - l0), rp(r, i, w0 + l1), rp(r, i + 1, w1 + l1), rp(r, i + 1, -w1 - l0)], L.deck(st, r.s[i]) + lift, L.deck(st, r.s[i + 1]) + lift, p, [(q[0] - p[0]) / l, (q[1] - p[1]) / l], l);
          out.push({ ...c, first: k === 0 && i === 0, last: k === n - 1 && i === N - 1 });
        }
      }
    }
  }
  return out;
}

const along = (c: Span, x: number, z: number) => (x - c.ox) * c.ux + (z - c.oz) * c.uz;
const deckAt = (c: Span, x: number, z: number) => lerp(c.y0, c.y1, Math.min(1, Math.max(0, along(c, x, z) / c.len)));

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
  const all = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const { b } of spans) { all.minX = Math.min(all.minX, b.minX); all.minZ = Math.min(all.minZ, b.minZ); all.maxX = Math.max(all.maxX, b.maxX); all.maxZ = Math.max(all.maxZ, b.maxZ); }

  for (let i = 0, count = I.length; i < count; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2], code = C[a * 4 + 3];
    if (ground && ((code & 7) > B_SOFT || N[a * 3 + 1] < 60)) continue;
    const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
    const box = { minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx), minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz) };
    if (!overlap(box, all)) continue;
    const top = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]);
    let rest: number[][][] | undefined;
    for (const s of spans) {
      if (!overlap(box, s.b) || top < Math.min(s.y0, s.y1) - NEAR) continue;
      const from = rest ?? [[vert(a), vert(b), vert(c)]], next: number[][][] = [];
      let hit = false;
      for (const poly of from) {
        const cut = inside(s.planes, poly);
        if (cut.length < 3 || !cut.some((q) => q[2] > deckAt(s, q[0], q[1]) - NEAR)) { next.push(poly); continue; }
        const left = outside(s.planes, poly);
        if (left.length === 1 && left[0] === poly) { next.push(poly); continue; }
        hit = true;
        next.push(...left);
        const low = (q: number[]) => Math.min(q[2], deckAt(s, q[0], q[1]) - BELOW);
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
      const turn = (q[0] - p[0]) * nz - (q[1] - p[1]) * nx;
      if (turn > 0) m.idx.push(A, B, D, A, D, E); else m.idx.push(A, D, B, A, E, D);
    }
  }
}

export function clearDecks(M: Model, o: Out, water: Mesh, b: Bounds) {
  if (o.lod > 1) return;
  const spans = spansOf(M, o.lod).filter((s) => overlap(s.b, b, 1));
  if (!spans.length) return;
  lower(o.g, spans, true);
  lower(water, spans, false);
}

export function dryDecks(M: Model, o: Out, water: Mesh, b: Bounds) {
  if (o.lod > 1 || !heldBy(M)) return;
  const spans = spansOf(M, o.lod, true).filter((s) => overlap(s.b, b, 1));
  if (!spans.length) return;
  lower(o.g, spans, true);
  lower(water, spans, false);
}
