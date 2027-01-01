import type { XZ } from '../../core/data.ts';
import { LIP, MOUTH, PEN_D, PEN_W, inPen, lawnAt, ofAlley, stands, type Carts, type Pen } from './alleys.ts';
import { B_HARD, B_MARK, B_PATH, sample, strip, type Out } from './build-roads.ts';
import { ROAD_Y, hwAt, type Street } from './layout.ts';
import { rp, type Mesh } from './mesh.ts';
import type { Model } from './model.ts';
import type { Barrier } from './props.ts';
import { L } from './surfaces.ts';
import { clamp, dist, hash2, hashStr, noise, rng, smooth } from './util.ts';
import { placeSeed } from './place-seed.ts';

export const PAD_Y = ROAD_Y - 0.012;

export function buildAlley(o: Out, M: Model, st: Street, s0: number, s1: number) {
  const { g } = o, e = st.e, lo = st.end[0].trim, hi = e.line.len - st.end[1].trim, pens = M.alleys!.byStreet.get(st) ?? [];
  for (const p of pens) if (p.s >= s0 && p.s < s1 && stands(p)) pad(g, M, p);
  const loose = st.s.layer === L.gravel || st.s.layer === L.dirt;
  const r = sample(st, s0, s1, 2.2), seed = hashStr(e.road.id) % 997;
  for (const si of [0, 1]) {
    if (st.side[si].curb) continue;
    const d = si ? 1 : -1;
    const w = r.s.map((s, i) => {
      const hw = hwAt(st, s), [x, z] = rp(r, i, d * (hw + 0.5));
      if (!lawnAt(M, x, z) || M.L.onRoad(x, z, 0.2) || M.F.inBuilding(x, z, 0.6)) return 0;
      const fade = Math.min(st.end[0].next ? 1 : smooth(lo, lo + 3, s), st.end[1].next ? 1 : smooth(hi, hi - 3, s));
      return fade * clamp(0.25 + 0.75 * noise(s / 7, si * 9, seed) + 0.3 * (hash2(Math.round(s * 3), si, seed) - 0.5), 0.2, 1.1);
    });
    const inner = (i: number) => d * (hwAt(st, r.s[i]) - 0.15), outer = (i: number) => d * (hwAt(st, r.s[i]) + w[i]);
    if (loose) g.use(L.dirt, 0xffffff, 1.2, B_HARD); else g.use(L.gravel, 0xe0d4c4, 0.85, B_HARD);
    strip(g, M.L, st, r, inner, outer, ROAD_Y - 0.016, 0.012, false, (i) => !w[i] || !w[i + 1]);
  }
  if (!o.worn && st.minor && st.s.layer === L.asphalt) {
    const R = rng(seed + Math.floor(s0));
    for (let s = s0 + R() * 8; s < s1 - 5; s += 8 + R() * 12) {
      const c = (R() - 0.5) * e.hw, h = 0.4 + R() * 0.6;
      g.use(L.asphalt, 0xffffff, 0.7 + R() * 0.15, B_MARK - 1);
      strip(g, M.L, st, sample(st, s, s + 1.2 + R() * 3.5, 6), c - h, c + h, ROAD_Y - 0.004, undefined, false);
    }
  }
}

function pad(g: Mesh, M: Model, p: Pen) {
  const w = PEN_W + LIP, back = PEN_D + LIP, front = -PEN_D - MOUTH - 0.15;
  const c = [inPen(p, -w, front), inPen(p, w, front), inPen(p, w, back), inPen(p, -w, back)];
  g.use(L.concrete, 0xf0ebe2, 0.82, B_PATH);
  g.quad(c[0], c[1], c[2], c[3], PAD_Y);
  const top = (q: XZ, y = PAD_Y) => [q[0], M.t.at(q[0], q[1]) + y, q[1]];
  for (let i = 1; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    g.faceTo(top(a, -0.1), top(b, -0.1), top(b), top(a), (a[0] + b[0]) / 2 - p.x, 0, (a[1] + b[1]) / 2 - p.z);
  }
}

const TONES: [number, number][] = [[0xffffff, 1], [0xe8e0d8, 0.8], [0xb8c8e0, 0.95], [0xffe0c0, 1.1]];
const WING_H = 1.25;

function buildAlleyFence(m: Mesh, b: Barrier) {
  const t = m.t, seed = placeSeed(b.pts[0][0], b.pts[0][1]), [tint, k] = TONES[seed % TONES.length], pen = !b.id.startsWith('alley:f');
  const post = (x: number, z: number, yaw: number, h: number) => {
    m.frame(x, t.at(x, z), z, yaw).use(L.wood, tint, k * 0.8, 0);
    m.box(0, -0.2, 0, pen ? 0.14 : 0.1, h + 0.26, pen ? 0.14 : 0.1);
  };
  for (let i = 0; i < b.pts.length - 1; i++) {
    const a = b.pts[i], c = b.pts[i + 1], l = dist(a, c), h = pen && i !== 1 ? WING_H : b.h;
    if (l < 0.05) continue;
    const dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l, nx = -dz, nz = dx, yaw = Math.atan2(-dx, -dz);
    const n = Math.max(1, Math.ceil(l / 2.6 - 0.1)), sl = l / n;
    const P = (s: number, y: number, o: number) => { const x = a[0] + dx * s + nx * o, z = a[1] + dz * s + nz * o; return [x, t.at(x, z) + y, z]; };
    const slab = (u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, cap: boolean) => {
      const A = P(u0, y0, o1), B = P(u1, y0, o1), C = P(u1, y1, o1), D = P(u0, y1, o1), E = P(u0, y0, o0), F = P(u1, y0, o0), G = P(u1, y1, o0), H = P(u0, y1, o0);
      m.faceTo(A, B, C, D, nx, 0, nz); m.faceTo(E, F, G, H, -nx, 0, -nz);
      if (cap) m.faceTo(D, C, G, H, 0, 1, 0);
    };
    if (i === 0) post(a[0], a[1], yaw, h);
    for (let q = 0; q < n; q++) {
      const u0 = q * sl, u1 = u0 + sl;
      post(a[0] + dx * u1, a[1] + dz * u1, yaw, pen && i < 2 ? b.h : h);
      if (b.h < 1.4) {
        m.use(L.wood, tint, k * (0.9 + 0.2 * hash2(q, i, seed)), 0);
        for (const f of [0.3, 0.6, 0.9]) slab(u0, u1, h * f - 0.07, h * f + 0.07, 0.05, 0.09, false);
        continue;
      }
      const groups = Math.max(1, Math.round(sl / 0.65)), bw = sl / groups;
      for (let j = 0; j < groups; j++) {
        const v = hash2(q * 8 + j, i, seed);
        m.use(L.wood, tint, k * (0.85 + 0.25 * v), 0);
        slab(u0 + j * bw, u0 + (j + 1) * bw, 0.04, h - 0.02 * v, 0.04, 0.07, false);
      }
      m.use(L.wood, tint, k * 0.85, 0);
      slab(u0, u1, h - 0.03, h + 0.02, 0.0, 0.11, true);
      slab(u0, u1, h * 0.6, h * 0.6 + 0.09, -0.01, 0.04, false);
    }
  }
}

const CARTS = [[0x2c3a30, 0x2a4a7a], [0x3a3b3d, 0x2a4a7a], [0x2c3a30, 0x3a3b3d]];

function buildCarts(m: Mesh, c: Carts) {
  const seed = Math.round(c.x * 7 + c.z * 13), pair = CARTS[Math.abs(seed) % CARTS.length];
  pair.forEach((hex, i) => {
    const [x, z] = inPen(c, i ? 0.42 : -0.42, 0.1 * hash2(seed, i, 1));
    m.frame(x, m.t.at(x, z), z, c.yaw + (hash2(seed, i, 2) - 0.5) * 0.3);
    const ring = (w: number, f: number, r: number, y: number) => [m.P(-w, y, f), m.P(w, y, f), m.P(w, y, r), m.P(-w, y, r)];
    const lo = ring(0.24, -0.2, 0.28, 0.08), hi = ring(0.32, -0.36, 0.34, 0.98);
    m.solid(hex);
    for (let q = 0; q < 4; q++) {
      const n = (q + 1) % 4;
      m.faceTo(lo[q], lo[n], hi[n], hi[q], (hi[q][0] + hi[n][0]) / 2 - x, 0, (hi[q][2] + hi[n][2]) / 2 - z);
    }
    m.use(L.solid, hex, 0.8, 0);
    m.box(0, 0.98, -0.02, 0.7, 0.07, 0.8, true);
    m.box(0, 0.9, 0.39, 0.5, 0.05, 0.08);
    m.solid(0x161616);
    for (const s of [-1, 1]) m.box(s * 0.28, 0, 0.24, 0.06, 0.24, 0.24);
  });
}

export function drewAlleyFence(m: Mesh, M: Model, b: Barrier) {
  if (!ofAlley(b)) return false;
  buildAlleyFence(m, b);
  const c = M.alleys?.carts.get(b);
  if (c && !M.input.lentBins) buildCarts(m, c);
  return true;
}
