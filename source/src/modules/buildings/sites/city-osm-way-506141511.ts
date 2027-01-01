
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const STONE: Surf = { s: SURF.concrete, c: 0xd8cfbd };
const STONE_LO: Surf = { s: SURF.concrete, c: 0xcfc6b4 };
const BRICK: Surf = { s: SURF.brick2, c: 0xb8805c };
const TOWERS: [number, number, number][] = [[6.5, 3.7, 7.4], [15.45, 3.7, 6.8]];
const OUT = 0.08, BACK = -1.1, BAND = 4.2;

type Prof = [number, number][];

function mould(k: MassSite, e: Edge, s0: number, s1: number, prof: Prof, m0: boolean, m1: boolean) {
  const b = k.m;
  const P = (end: number, [o, y]: Prof[number]): P3 => at(e, end ? s1 + (m1 ? o : 0) : s0 - (m0 ? o : 0), y, o);
  for (let i = 0; i + 1 < prof.length; i++) {
    const p = prof[i], q = prof[i + 1], out = q[1] - p[1], up = p[0] - q[0];
    b.faceTo([P(0, p), P(1, p), P(1, q), P(0, q)], e.nx * out, up, e.nz * out);
  }
}

function cap(k: MassSite, e: Edge, a: number, z: number, prof: Prof) {
  const r = [pt2(e, a, OUT), pt2(e, z, OUT), pt2(e, z, BACK), pt2(e, a, BACK)];
  for (let i = 0; i < 4; i++) mould(k, edgeAB(r[i], r[(i + 1) % 4]), 0, i % 2 ? OUT - BACK : z - a, prof, true, true);
  const [o, y] = prof[prof.length - 1];
  k.m.faceTo([at(e, a - o, y, OUT + o), at(e, z + o, y, OUT + o), at(e, z + o, y, BACK - o), at(e, a - o, y, BACK - o)], 0, 1, 0);
}

function tower(k: MassSite, e: Edge, c: number, w: number, top: number) {
  const b = k.m, a = c - w / 2, z = c + w / 2, y = k.model.base + top, lo = k.model.base + BAND, deck = k.mass.y1 - 0.05;
  const neck = y - 0.42;
  const side = (s: number, g: number, y0: number, y1: number, o0: number, o1: number) =>
    b.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * g, 0, e.tz * g);
  b.paint(BRICK);
  if (k.lod === 2) {
    b.wall(e, a, z, k.top, neck, a, k.top, OUT);
    side(a, -1, deck, y, BACK, OUT); side(z, 1, deck, y, BACK, OUT);
    b.paint(STONE).wall(e, a, z, neck, y, a, neck, OUT);
    b.faceTo([at(e, a, y, OUT), at(e, z, y, OUT), at(e, z, y, BACK), at(e, a, y, BACK)], 0, 1, 0);
    return;
  }
  b.wall(e, a, z, lo, neck, a, lo, OUT);
  side(a, -1, lo, neck, 0, OUT); side(z, 1, lo, neck, 0, OUT);
  side(a, -1, deck, neck, BACK, 0); side(z, 1, deck, neck, BACK, 0);
  b.faceTo([at(e, a, deck, BACK), at(e, z, deck, BACK), at(e, z, neck, BACK), at(e, a, neck, BACK)], -e.nx, 0, -e.nz);
  b.paint(STONE);
  if (k.lod === 1) cap(k, e, a, z, [[0, neck], [0.08, neck], [0.08, y]]);
  else cap(k, e, a, z, [[0, neck], [0.07, neck], [0.07, neck + 0.08], [0.04, neck + 0.1], [0.04, y - 0.14], [0.11, y - 0.09], [0.11, y]]);
}

function cornice(k: MassSite, e: Edge, s0: number, s1: number, m0: boolean, m1: boolean) {
  const b = k.m.paint(STONE), t = k.top;
  if (k.lod === 2) return;
  if (k.lod === 1) {
    mould(k, e, s0, s1, [[0, t - 0.32], [0.12, t - 0.32], [0.12, t + 0.02], [-0.3, t + 0.02]], m0, m1);
    b.paint(STONE_LO).wall(e, s0, s1, t - 0.74, t - 0.54, s0, t, 0.03);
    return;
  }
  mould(k, e, s0, s1, [[0, t - 0.34], [0.06, t - 0.34], [0.06, t - 0.22], [0.13, t - 0.14], [0.13, t + 0.03], [-0.32, t + 0.03]], m0, m1);
  b.paint(STONE_LO);
  mould(k, e, s0, s1, [[0, t - 0.76], [0.06, t - 0.72], [0.06, t - 0.56], [0, t - 0.53]], m0, m1);
}

const SLAB: Surf = { s: SURF.concrete, c: 0xbab6ae };
const JOINT: Surf = { s: SURF.plain, c: 0x8f8b84 };
const IRON: Surf = { s: SURF.plain, c: 0x1c1d1f };
const CANVAS: Surf = { s: SURF.plain, c: 0x1c7a52 };
const LIFT = 0.14;
const W0 = -0.4, W1 = 10.1, S0 = -2.0, N0 = 4.2, ROUND = 1.8;

type UV = [number, number];
interface Frame { e: Edge; k: MassSite }

const xz = (f: Frame, u: number, v: number) => pt2(f.e, v, u);
const deck = (f: Frame, u: number, v: number) => { const [x, z] = xz(f, u, v); return f.k.groundY(x, z) + LIFT; };
const P = (f: Frame, u: number, v: number, h = 0): P3 => at(f.e, v, deck(f, u, v) + h, u);
const dir = (f: Frame, u: number, v: number): UV => [f.e.nx * u + f.e.tx * v, f.e.nz * u + f.e.tz * v];

function rim(d: number, from: number, to: number, n: number): UV[] {
  const r = ROUND - d, cu = W1 - ROUND, out: UV[] = [[from, S0 + d]];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * (Math.PI / 2); out.push([cu + r * Math.cos(a), S0 + ROUND + r * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * (Math.PI / 2); out.push([cu + r * Math.cos(a), N0 - ROUND + r * Math.sin(a)]); }
  out.push([to, N0 - d]);
  return out;
}

function slab(f: Frame) {
  const { k } = f, b = k.m.paint(SLAB), cu = W1 - ROUND, cols = k.lod ? 2 : 5, rows = k.lod ? 1 : 3;
  const U = (i: number) => W0 + ((cu - W0) * i) / cols, V = (j: number) => S0 + ((N0 - S0) * j) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) b.faceTo([P(f, U(i), V(j)), P(f, U(i + 1), V(j)), P(f, U(i + 1), V(j + 1)), P(f, U(i), V(j + 1))], 0, 1, 0);
  const end = rim(0, cu, cu, k.lod ? 2 : 5).slice(1, -1);
  b.faceTo(end.map(([u, v]) => P(f, u, v)), 0, 1, 0);
  const edge: UV[] = [];
  for (let i = 0; i < cols; i++) edge.push([U(i), S0]);
  edge.push(...end);
  for (let i = cols - 1; i >= 0; i--) edge.push([U(i), N0]);
  edge.push([W0, S0]);
  for (let i = 0; i + 1 < edge.length; i++) {
    const [u0, v0] = edge[i], [u1, v1] = edge[i + 1], [nx, nz] = dir(f, v1 - v0, u0 - u1);
    b.faceTo([P(f, u0, v0, -0.5), P(f, u1, v1, -0.5), P(f, u1, v1), P(f, u0, v0)], nx, 0, nz);
  }
  if (k.lod) return;
  b.paint(JOINT);
  const J = (u: number, v: number) => P(f, u, v, 0.012);
  for (const u of [2.2, 4.2, 6.2, 8.2]) for (let j = 0; j < rows; j++) b.faceTo([J(u, V(j)), J(u + 0.03, V(j)), J(u + 0.03, V(j + 1)), J(u, V(j + 1))], 0, 1, 0);
  for (let i = 0; i < cols; i++) b.faceTo([J(U(i), 1), J(U(i + 1), 1), J(U(i + 1), 1.03), J(U(i), 1.03)], 0, 1, 0);
  b.faceTo([J(cu, 1), J(W1, 1), J(W1, 1.03), J(cu, 1.03)], 0, 1, 0);
}

function block(f: Frame, c: Surf, u: number, v: number, y: number, w: number, h: number, d: number, du: number, dv: number, open = 1) {
  const [x, z] = xz(f, u, v), [ax, az] = dir(f, -dv, du);
  f.k.m.paint(c).box(x, y, z, w, h, d, ax, az, open);
}

function fence(f: Frame, path: UV[]) {
  const { k } = f, b = k.m, H = 1.05;
  let total = 0, done = 0, next = 0;
  for (let i = 0; i + 1 < path.length; i++) total += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
  const gap = total / Math.max(1, Math.round(total / 2.1));
  for (let i = 0; i + 1 < path.length; i++) {
    const [u0, v0] = path[i], [u1, v1] = path[i + 1], len = Math.hypot(u1 - u0, v1 - v0), du = (u1 - u0) / len, dv = (v1 - v0) / len;
    const y0 = deck(f, u0, v0), y1 = deck(f, u1, v1), [nx, nz] = dir(f, dv, -du);
    const Q = (t: number, h: number): P3 => at(f.e, v0 + dv * t, y0 + ((y1 - y0) * t) / len + h, u0 + du * t);
    const strip = (t0: number, t1: number, h0: number, h1: number) => {
      const q = [Q(t0, h0), Q(t1, h0), Q(t1, h1), Q(t0, h1)];
      b.faceTo(q, nx, 0, nz); b.faceTo(q, -nx, 0, -nz);
    };
    if (k.col) { block(f, IRON, (u0 + u1) / 2, (v0 + v1) / 2, Math.min(y0, y1) - 0.2, len, H + 0.3, 0.1, dv, -du); continue; }
    b.paint(IRON);
    if (k.lod) { strip(0, len, H - 0.12, H); strip(0, len, 0.1, 0.2); if (len > 1.5) block(f, IRON, u0, v0, y0, 0.07, H, 0.07, du, dv, 3); continue; }
    b.beam(Q(0, H - 0.03), Q(len, H - 0.03), 0.05);
    b.beam(Q(0, 0.14), Q(len, 0.14), 0.04);
    const n = Math.max(1, Math.round(len / 0.16));
    for (let j = 0; j < n; j++) {
      const t = ((j + 0.5) * len) / n;
      strip(t - 0.012, t + 0.012, 0.14, H - 0.03);
    }
    for (; next * gap <= done + len + 1e-6; next++) {
      const t = next * gap - done;
      block(f, IRON, u0 + du * t, v0 + dv * t, y0 + ((y1 - y0) * t) / len - 0.05, 0.065, H + 0.09, 0.065, du, dv);
    }
    done += len;
  }
}

function chair(f: Frame, u: number, v: number, du: number, dv: number) {
  const y = deck(f, u, v);
  const B = (r: number, a: number, h: number, w: number, t: number, d: number, open = 1) => block(f, IRON, u + du * a - dv * r, v + dv * a + du * r, y + h, w, t, d, du, dv, open);
  B(0, 0, 0.43, 0.44, 0.04, 0.44, 0);
  B(0, -0.21, 0.62, 0.44, 0.26, 0.03, 0);
  for (const r of [-0.19, 0.19]) { B(r, -0.2, 0, 0.035, 0.62, 0.035, 3); B(r, 0.19, 0, 0.035, 0.43, 0.035, 3); }
}

function table(f: Frame, u: number, v: number, turn: number, seats: number, shade: boolean) {
  const { k } = f, b = k.m, [x, z] = xz(f, u, v), y = deck(f, u, v);
  if (k.col) { block(f, IRON, u, v, y, 0.8, 0.75, 0.8, 1, 0); return; }
  b.paint(IRON);
  if (k.lod) block(f, IRON, u, v, y + 0.35, 1.1, 0.4, 1.1, 1, 0);
  else {
    b.cyl(x, y + 0.72, z, 0.42, 0.42, 0.04, 8);
    b.cyl(x, y, z, 0.04, 0.04, 0.72, 5, false);
    b.cyl(x, y, z, 0.26, 0.22, 0.04, 6);
    for (let i = 0; i < seats; i++) {
      const a = turn + (i * Math.PI * 2) / seats, du = Math.cos(a), dv = Math.sin(a);
      chair(f, u + du * 0.72, v + dv * 0.72, -du, -dv);
    }
  }
  if (!shade) return;
  b.paint(IRON).box(x, y + 0.7, z, 0.05, 1.9, 0.05, 1, 0, 3);
  const n = k.lod ? 6 : 8, R = 1.3, lo = y + 2.25, tip: P3 = [x, y + 2.68, z];
  const E = (j: number, r = R, h = lo): P3 => { const a = turn + (j / n) * Math.PI * 2; return [x + r * Math.cos(a), h, z + r * Math.sin(a)]; };
  b.paint(CANVAS);
  for (let i = 0; i < n; i++) {
    const p = E(i), q = E(i + 1);
    b.faceTo([p, q, tip], 0, 1, 0);
    b.faceTo([p, q, tip], 0, -1, 0);
    if (k.lod) continue;
    const skirt = [E(i, R, lo - 0.1), E(i + 1, R, lo - 0.1), q, p], ox = (p[0] + q[0]) / 2 - x, oz = (p[2] + q[2]) / 2 - z;
    b.faceTo(skirt, ox, 0, oz); b.faceTo(skirt, -ox, 0, -oz);
    b.faceTo([E(i, 0.38, y + 2.64), E(i + 1, 0.38, y + 2.64), [x, y + 2.8, z]], 0, 1, 0);
  }
}

function patio(k: MassSite, e: Edge) {
  const f = { e, k };
  if (!k.col) slab(f);
  fence(f, [[0.15, -0.1], ...rim(0.3, 0.15, 5.2, k.lod || k.col ? 2 : 4)]);
  table(f, 4.5, -0.45, 0.5, 3, true);
  table(f, 8.2, 0.3, 1.2, 3, true);
  table(f, 6.3, 2.3, 2.0, 3, true);
}

export default {
  id: 'osm:way/506141511',
  keepCorrections: true,
  draw(k) {
    for (const { e } of k.detail.walls) {
      if (e.nx < 0.9) { cornice(k, e, 0, e.len, true, true); continue; }
      if (k.lod < 2) patio(k, e);
      let s = 0;
      for (const [c, w, top] of TOWERS) {
        cornice(k, e, s, c - w / 2, s === 0, false);
        tower(k, e, c, w, top);
        s = c + w / 2;
      }
      cornice(k, e, s, e.len, false, true);
    }
  },
  collide(k) {
    const w = k.detail.walls.find((q) => q.e.nx > 0.9);
    if (w) patio(k, w.e);
  },
} satisfies Site;
