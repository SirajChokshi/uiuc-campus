import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as K from './_city-0-kit.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const front = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const back = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);
const slat = (m: MeshBuf, e: Edge, s: number, w: number, y0: number, y1: number, o0: number, o1: number) => {
  front(m, e, s - w / 2, s + w / 2, y0, y1, o1); cheek(m, e, s - w / 2, y0, y1, o0, o1, -1); cheek(m, e, s + w / 2, y0, y1, o0, o1, 1);
};
function lights(w: Wall, doors: Door[]) {
  const out: { c: number; hw: number; y0: number; y1: number }[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id || Math.abs(p.depth) > 0.01) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, hw = Math.min(p.win.w, p.bw) / 2, y0 = p.base + r * p.win.floorH + p.win.sill, y1 = y0 + p.win.h;
      if (doors.some((o) => o.wall === w && Math.abs(o.s - c) < o.w / 2 + hw + 0.3 && y0 < o.ground + o.rise + o.h + 0.5)) continue;
      out.push({ c, hw, y0, y1 });
    }
  }
  return out;
}

const WHITE = plain(0xe4e2dc), PAVE = plain(0xb5b1a8, SURF.concrete), PIPE = plain(0x7d7468, SURF.metal);
const RED = plain(0x6e3328), DECK = plain(0xa9a59c, SURF.concrete), EDGE = plain(0xcfcac0), TREAD = plain(0xb4b0a6, SURF.concrete);
const LEAF = plain(0x5a3a30), LAMP = plain(0xffd9a0, SURF.lamp), SOFFIT = plain(0xd9d6ce);

const CX = 639.2, CZ = -562.5;
const F: Edge = edgeAB([CX, CZ], [CX + 100, CZ]);
const WING: Edge = edgeAB([CX, CZ + 100], [CX, CZ]);
const P = (u: number, y: number, v: number): P3 => [CX + u, y, CZ + v];
const box = (m: MeshBuf, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, open = 0) => m.ebox(F, u0, u1, y0, y1, v0, v1, open);
const level = (m: MeshBuf, u0: number, u1: number, y: number, v0: number, v1: number, up = 1) => m.faceTo([P(u0, y, v0), P(u1, y, v0), P(u1, y, v1), P(u0, y, v1)], 0, up, 0);
const side = (m: MeshBuf, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, nu: number, nv: number) => m.faceTo([P(u0, y0, v0), P(u1, y0, v1), P(u1, y1, v1), P(u0, y1, v0)], nu, 0, nv);

const FALL = 0.16, D = 1.5, WLEN = 10.7, LLEN = 14.0, LANE = 1.1;

function guard(k: MassSite, A: [number, number, number], B: [number, number, number], h = 1.0) {
  const m = k.m, du = B[0] - A[0], dv = B[2] - A[2], L = Math.hypot(du, dv);
  if (L < 0.1) return;
  const nu = -dv / L, nv = du / L, Q = (t: number, up: number) => P(A[0] + du * t, A[1] + (B[1] - A[1]) * t + up, A[2] + dv * t);
  const sheet = (t0: number, t1: number, a: number, b: number, both = true) => { for (const q of both ? [1, -1] : [1]) m.faceTo([Q(t0, a), Q(t1, a), Q(t1, b), Q(t0, b)], nu * q, 0, nv * q); };
  if (k.col) { sheet(0, 1, 0, h, false); return; }
  if (k.lod === 2) return;
  m.paint(RED);
  if (k.lod === 1) { sheet(0, 1, h - 0.12, h); return; }
  m.beam(Q(0, h), Q(1, h), 0.07); m.beam(Q(0, 0.12), Q(1, 0.12), 0.05);
  const n = Math.max(2, Math.round(L / (k.close ? 0.16 : 0.32)));
  for (let i = 1; i < n; i++) sheet(i / n - 0.015 / L, i / n + 0.015 / L, 0.12, h);
}

function deck(k: MassSite, u0: number, u1: number, v0: number, v1: number, y: number) {
  const m = k.m;
  if (k.col) { box(m, u0, u1, y - 0.2, y, v0, v1); return; }
  m.paint(EDGE);
  side(m, u1, v0, u1, v1, y - 0.22, y, 1, 0); side(m, u0, v1, u1, v1, y - 0.22, y, 0, 1);
  if (k.lod === 2) return;
  if (u0 > 0.01) side(m, u0, v0, u0, v1, y - 0.22, y, -1, 0);
  if (v0 > 0.01) side(m, u0, v0, u1, v0, y - 0.22, y, 0, -1);
  m.paint(DECK); level(m, u0, u1, y, v0, v1);
  m.paint(plain(0x8a5a4c)); level(m, u0, u1, y - 0.22, v0, v1, -1);
}

function flight(k: MassSite, axis: 0 | 1, a0: number, y0: number, a1: number, y1: number, c0: number, c1: number) {
  const m = k.m, Q = (a: number, y: number, c: number): [number, number, number] => (axis ? [c, y, a] : [a, y, c]);
  const W = (a: number, y: number, c: number) => P(...Q(a, y, c));
  const ramp = (d: number): P3[] => [W(a0, y0 - d, c0), W(a0, y0 - d, c1), W(a1, y1 - d, c1), W(a1, y1 - d, c0)];
  guard(k, Q(a0, y0, c1), Q(a1, y1, c1));
  if (k.col) { m.faceTo(ramp(0), 0, 1, 0); return; }
  const dir = Math.sign(a1 - a0), N = (s: number): [number, number] => (axis ? [s, 0] : [0, s]);
  const stringer = (c: number, s: number, lo: number, hi: number) => { const [nu, nv] = N(s); m.faceTo([W(a0, y0 + lo, c), W(a1, y1 + lo, c), W(a1, y1 + hi, c), W(a0, y0 + hi, c)], nu, 0, nv); };
  if (k.lod > 0) {
    m.paint(TREAD); stringer(c1, 1, -0.25, 0.05);
    if (k.lod === 1) { stringer(c0, -1, -0.25, 0.05); m.faceTo(ramp(0), 0, 1, 0); }
    return;
  }
  const n = Math.round((y1 - y0) / 0.19);
  m.paint(TREAD);
  for (let i = 1; i < n; i++) {
    const a = a0 + ((a1 - a0) * (i - 1)) / n, b = a0 + ((a1 - a0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    const [p, q] = [Q(Math.min(a, b), y, c0 + 0.04), Q(Math.max(a, b), y, c1 - 0.04)];
    box(m, p[0], q[0], y - 0.06, y, p[2], q[2]);
  }
  for (const c of [c0 + 0.02, c1 - 0.02]) {
    stringer(c + 0.02, 1, -0.22, 0.06); stringer(c - 0.02, -1, -0.22, 0.06);
    m.faceTo([W(a0, y0 + 0.06, c - 0.02), W(a0, y0 + 0.06, c + 0.02), W(a1, y1 + 0.06, c + 0.02), W(a1, y1 + 0.06, c - 0.02)], axis ? 0 : -dir * 0.5, 1, axis ? -dir * 0.5 : 0);
  }
}

function post(k: MassSite, u: number, v: number, y0: number, y1: number) {
  if (k.lod === 2 && !k.col) return;
  k.m.paint(RED);
  if (k.lod === 1 && !k.col) { side(k.m, u + 0.07, v - 0.08, u + 0.07, v + 0.08, y0, y1, 1, 0); side(k.m, u - 0.08, v + 0.07, u + 0.08, v + 0.07, y0, y1, 0, 1); return; }
  box(k.m, u - 0.07, u + 0.07, y0, y1, v - 0.07, v + 0.07, 3);
}

function unitDoor(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m;
  if (k.col || k.lod === 2) return;
  if (k.lod === 0) { m.paint(WHITE); front(m, e, s - 0.56, s + 0.56, y, y + 2.08, 0.03); }
  m.paint(LEAF); front(m, e, s - 0.46, s + 0.46, y, y + 2.0, 0.05);
  if (k.lod > 0) return;
  m.paint(WHITE).relief(e, s - 0.6, s + 0.6, y + 2.06, y + 2.14, 0.08, true);
  m.paint(plain(0xc9c6bd, SURF.metal)).relief(e, s + 0.3, s + 0.4, y + 0.98, y + 1.04, 0.1, true);
  m.paint(LAMP).relief(e, s + 0.7, s + 0.84, y + 1.75, y + 1.98, 0.1, true);
}

const LU = 645.36 - CX, LV = -559.02 - CZ, END = 17.6, VEND = -551.0 - CZ;
const groundAt = (k: MassSite, u: number, v: number) => k.groundY(CX + u, CZ + v);
function paveY(k: MassSite, u: number, v: number) {
  const t = Math.max(0, 1 - Math.hypot(Math.max(LU - u, 0), Math.max(LV - v, 0)) / 3);
  return groundAt(k, u, v) + 0.05 + 0.12 * t * t * (3 - 2 * t);
}
function paving(k: MassSite) {
  const m = k.m;
  m.paint(PAVE);
  const Q = (u: number, v: number, d = 0): P3 => P(u, paveY(k, u, v) - d, v);
  const grid = (us: number[], vs: number[]) => {
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++)
      m.faceTo([Q(us[i], vs[j]), Q(us[i + 1], vs[j]), Q(us[i + 1], vs[j + 1]), Q(us[i], vs[j + 1])], 0, 1, 0);
  };
  const skirt = (u0: number, v0: number, u1: number, v1: number, nu: number, nv: number) => m.faceTo([Q(u0, v0), Q(u1, v1), Q(u1, v1, 0.5), Q(u0, v0, 0.5)], nu, 0, nv);
  const fine = k.lod === 0 && !k.col;
  const us = fine ? [0, 1.5, 3, 4, 5, LU] : [0, 3, LU], ue = fine ? [LU, 9, 12, 15, END] : [LU, 12, END];
  const vs = fine ? [0, 1, 2, LV] : [0, 1.5, LV], vv = fine ? [LV, 5.5, 7.5, 9.5, VEND] : [LV, 7.5, VEND];
  grid(us, vs); grid(ue, vs); grid(us, vv);
  const all = [...vs, ...vv.slice(1)];
  for (let j = vs.length - 1; j < all.length - 1; j++) skirt(LU, all[j], LU, all[j + 1], 1, 0);
  for (let i = 0; i < ue.length - 1; i++) skirt(ue[i], LV, ue[i + 1], LV, 0, 1);
  for (let i = 0; i < us.length - 1; i++) skirt(us[i], VEND, us[i + 1], VEND, 0, 1);
  for (let j = 0; j < vs.length - 1; j++) skirt(END, vs[j], END, vs[j + 1], 1, 0);
}

function cover(k: MassSite) {
  const m = k.m, R = k.detail.roof, fall = FALL, y0 = R.eave + 0.03, O = D + 0.35, S = D + LANE + 0.5, V0 = 5.6, V1 = WLEN + 0.3, U1 = LLEN + 0.3;
  const T = (d: number) => y0 - fall * d;
  const roof = k.detail.style.roof;
  const slab = (pts: [number, number, number][], nu: number, nv: number, edges: number[]) => {
    const top = pts.map(([u, v, d]) => P(u, T(d), v)), low = pts.map(([u, v, d]) => P(u, T(d) - 0.16, v));
    m.paint(roof).faceTo(top, nu * fall, 1, nv * fall);
    if (k.lod === 2) return;
    m.paint(SOFFIT).faceTo(low, 0, -1, 0);
    m.paint(WHITE);
    for (const i of edges) {
      const a = top[i], b = top[(i + 1) % top.length], c = top.reduce((s, p) => [s[0] + p[0] / top.length, 0, s[2] + p[2] / top.length], [0, 0, 0]);
      const ex = b[0] - a[0], ez = b[2] - a[2];
      let nx = -ez, nz = ex;
      if (nx * ((a[0] + b[0]) / 2 - c[0]) + nz * ((a[2] + b[2]) / 2 - c[2]) < 0) { nx = -nx; nz = -nz; }
      m.faceTo([low[i], low[(i + 1) % top.length], b, a], nx, 0, nz);
    }
  };
  const I = -0.2;
  slab([[I, I, I], [U1, I, I], [U1, O, O], [O, O, O]], 0, 1, [1, 2]);
  slab([[I, I, I], [O, O, O], [O, V0, O], [I, V0, I]], 1, 0, [1]);
  slab([[I, V0, I], [S, V0, S], [S, V1, S], [I, V1, I]], 1, 0, [0, 1, 2]);
}

function gallery(k: MassSite) {
  const m = k.m, base = k.model.base;
  const L1 = base + 2.4, L2 = base + 4.95, top = k.detail.roof.eave - FALL * D - 0.12;
  if (k.lod < 2 || k.col) paving(k);
  const w0 = 9.6, w1 = 7.0, wl = w1 - 1.2;
  const l0 = 8.6, l1 = 11.4, ll = l1 + 1.2;
  for (const [i, y] of [L1, L2].entries()) {
    deck(k, 0, D, 0, WLEN, y); deck(k, D, LLEN, 0, D, y);
    deck(k, D, D + LANE, wl, w1, y); deck(k, l1, ll, D, D + LANE, y);
    const r = D - 0.05, q = D + LANE - 0.05;
    guard(k, [0, y, WLEN - 0.05], [r, y, WLEN - 0.05]);
    guard(k, [r, y, i ? WLEN - 0.05 : w0], [r, y, w1]); guard(k, [r, y, wl], [r, y, r]);
    guard(k, [r, y, r], [i ? l1 : l0 - 1.1, y, r]);
    if (!i) guard(k, [l0, y, r], [l1, y, r]); guard(k, [ll, y, r], [LLEN - 0.05, y, r]);
    guard(k, [LLEN - 0.05, y, r], [LLEN - 0.05, y, 0]);
    guard(k, [r, y, wl + 0.05], [q, y, wl + 0.05]); guard(k, [q, y, wl + 0.05], [q, y, w1]);
    guard(k, [ll - 0.05, y, r], [ll - 0.05, y, q]); guard(k, [ll - 0.05, y, q], [l1, y, q]);
    flight(k, 1, w0, i ? L1 : paveY(k, D + 0.5, w0), w1, y, D, D + LANE);
    flight(k, 0, l0, i ? L1 : paveY(k, l0, D + 0.5), l1, y, D, D + LANE);
  }
  deck(k, D, D + LANE, w0, WLEN, L1); deck(k, l0 - 1.1, l0, D, D + LANE, L1);
  guard(k, [D - 0.05, L1, WLEN - 0.05], [D + LANE - 0.05, L1, WLEN - 0.05]); guard(k, [D + LANE - 0.05, L1, WLEN - 0.05], [D + LANE - 0.05, L1, w0]);
  guard(k, [l0 - 1.05, L1, D - 0.05], [l0 - 1.05, L1, D + LANE - 0.05]); guard(k, [l0 - 1.05, L1, D + LANE - 0.05], [l0, L1, D + LANE - 0.05]);
  const pp = D - 0.08, lo = base - 0.7;
  for (const v of [pp, 4.0, wl, w1, WLEN - 0.08]) post(k, pp, v, lo, top);
  for (const u of [4.6, 7.5, l1, ll, LLEN - 0.08]) post(k, u, pp, lo, top);
  const st = k.detail.roof.eave - FALL * (D + LANE) - 0.12;
  for (const v of [wl + 0.08, w1, WLEN - 0.08]) post(k, D + LANE - 0.08, v, lo, st);
  for (const u of [l1, ll - 0.08]) post(k, u, D + LANE - 0.08, lo, L2);
  post(k, l0 - 1.02, D + LANE - 0.08, lo, L1);
  if (k.col) return;
  cover(k);
  if (k.lod === 0) {
    m.paint(RED);
    box(m, pp - 0.06, pp + 0.06, top - 0.2, top + 0.02, pp, WLEN, 2); box(m, pp, LLEN, top - 0.2, top + 0.02, pp - 0.06, pp + 0.06, 2);
    box(m, D + LANE - 0.14, D + LANE - 0.02, st - 0.2, st + 0.02, wl, WLEN, 2);
  }
  for (const [i, y] of [0, L1, L2].entries()) {
    for (const v of [3.0, 8.2]) unitDoor(k, WING, 100 - v, i ? y : paveY(k, 0, v));
    for (const u of [3.4, 5.4, 9.8]) if (i || u !== 5.4) unitDoor(k, F, u, i ? y : paveY(k, u, 0));
  }
}

function pediments(k: MassSite) {
  const m = k.m;
  for (const g of k.detail.roof.walls) {
    const e = g.e;
    let s0 = Infinity, s1 = -Infinity, y = Infinity;
    for (const p of g.pts) { const s = (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz; s0 = Math.min(s0, s); s1 = Math.max(s1, s); y = Math.min(y, p[1]); }
    if (s1 - s0 < 4) continue;
    m.paint(WHITE);
    if (k.lod === 2) continue;
    m.relief(e, s0, s1, y - 0.2, y + 0.05, 0.12, k.lod === 1);
  }
}

function build(k: MassSite) {
  const m = k.m, base = k.model.base;
  gallery(k);
  if (k.col) return;
  const walls = K.outerWalls(k);
  for (const d of k.doors) K.entrance(k, d, { kind: 'casing', head: 'plain', color: WHITE });
  pediments(k);
  for (const w of k.detail.walls) {
    const e = w.e;
    if (k.lod === 0 && e.nx > 0.9 && e.a[0] > 650) {
      const s = e.len / 2 + 1.3;
      m.paint(PIPE); slat(m, e, s, 0.06, base + 0.1, k.mass.y1 - 0.2, 0.02, 0.08);
      m.relief(e, s, e.len - 1.0, base + 1.5, base + 1.56, 0.07);
      m.relief(e, s + 0.5, s + 0.56, base + 0.1, base + 1.5, 0.07);
    }
  }
  const outer = walls.filter((w) => !((w.e.nx > 0.9 && w.e.a[0] < 650) || (w.e.nz > 0.9 && w.e.a[1] < -560)));
  K.eaves(k, outer, { fascia: 0.22, frieze: 0.15, color: WHITE, soffit: WHITE });
  const wins = K.windows(k, walls);
  if (k.lod === 0) K.surround(k, wins, { sill: { kind: 'stone', h: 0.1, d: 0.07 }, head: false, casing: { width: 0.1, d: 0.05 }, color: WHITE });
  else if (k.lod === 1) {
    m.paint(WHITE);
    for (const x of wins) {
      const e = x.wall.e, a = x.s - x.width / 2, b = x.s + x.width / 2, t = 0.1, y1 = x.y0 + x.height;
      front(m, e, a - t, b + t, x.y0 - t, x.y0, 0.04); front(m, e, a - t, b + t, y1, y1 + t, 0.04);
    }
  }
}

export default {
  id: 'osm:way/556865779',
  keepCorrections: true,
  arrange(city, model, reg) { K.prepare(city, model, reg, { doors: 'all', noSteps: 'all', trim: true, noSign: true }); },
  draw: build,
  collide: build,
} satisfies Site;
