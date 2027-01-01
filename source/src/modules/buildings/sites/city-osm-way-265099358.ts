import { SURF, MODE, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Door } from './_api.ts';
type Q = [number, number];
const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, p: Q[], o: number) => m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const rect = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
function box(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, o0 = 0, back = false) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, d), at(e, s0, y1, d)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
  m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, d), at(e, s0, y1, d), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, d), at(e, s1, y1, d), at(e, s1, y1, o0)], e.tx, 0, e.tz);
  if (back) m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o0), at(e, s0, y1, o0)], -e.nx, 0, -e.nz);
}
function course(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lod: number) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  if (lod) return;
  m.faceTo([at(e, s0, y1, 0), at(e, s1, y1, 0), at(e, s1, y1, d), at(e, s0, y1, d)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, 0), at(e, s1, y0, 0), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
}
function slab(m: MeshBuf, e: Edge, p: Q[], o0: number, o1: number, sides = true) {
  flat(m, e, p, o1);
  if (!sides) return;
  let cs = 0, cy = 0;
  for (const [s, y] of p) { cs += s / p.length; cy += y / p.length; }
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], ds = (a[0] + b[0]) / 2 - cs, dy = (a[1] + b[1]) / 2 - cy;
    m.faceTo([at(e, a[0], a[1], o0), at(e, b[0], b[1], o0), at(e, b[0], b[1], o1), at(e, a[0], a[1], o1)], e.tx * ds, dy, e.tz * ds);
  }
}
function ring(m: MeshBuf, e: Edge, c: number, y: number, r0: number, r1: number, d: number, n: number, a0 = 0, a1 = Math.PI, sides = false, o0 = 0) {
  const P = (r: number, a: number): Q => [c + Math.cos(a) * r, y + Math.sin(a) * r];
  for (let i = 0; i < n; i++) {
    const u = a0 + ((a1 - a0) * i) / n, v = a0 + ((a1 - a0) * (i + 1)) / n, w = (u + v) / 2;
    flat(m, e, [P(r0, u), P(r1, u), P(r1, v), P(r0, v)], d);
    if (!sides) continue;
    for (const [r, k] of [[r1, 1], [r0, -1]]) {
      const A = P(r, u), B = P(r, v);
      m.faceTo([at(e, A[0], A[1], o0), at(e, B[0], B[1], o0), at(e, B[0], B[1], d), at(e, A[0], A[1], d)], e.tx * Math.cos(w) * k, Math.sin(w) * k, e.tz * Math.cos(w) * k);
    }
  }
}
function seg(m: MeshBuf, e: Edge, c: number, y: number, hw: number, rise: number, t: number, d: number, n: number, sides = false) {
  const R = (hw * hw + rise * rise) / (2 * rise), a = Math.asin(hw / R);
  ring(m, e, c, y + rise - R, R, R + t, d, n, Math.PI / 2 - a, Math.PI / 2 + a, sides);
}
const disc = (c: number, y: number, rx: number, ry: number, n: number): Q[] => Array.from({ length: n }, (_, i) => [c + Math.cos((i / n) * 6.2832) * rx, y + Math.sin((i / n) * 6.2832) * ry] as Q);
function extrude(m: MeshBuf, e: Edge, s0: number, s1: number, p: Q[]) {
  let co = 0, cy = 0;
  for (const [o, y] of p) { co += o / p.length; cy += y / p.length; }
  m.faceTo(p.map(([o, y]) => at(e, s0, y, o)), -e.tx, 0, -e.tz);
  m.faceTo(p.map(([o, y]) => at(e, s1, y, o)), e.tx, 0, e.tz);
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], d = (a[0] + b[0]) / 2 - co;
    m.faceTo([at(e, s0, a[1], a[0]), at(e, s1, a[1], a[0]), at(e, s1, b[1], b[0]), at(e, s0, b[1], b[0])], e.nx * d, (a[1] + b[1]) / 2 - cy, e.nz * d);
  }
}
const gnd = (k: MassSite, e: Edge, s: number, o = 0) => k.groundY(e.a[0] + e.tx * s + e.nx * o, e.a[1] + e.tz * s + e.nz * o);

import { forced, layout } from '../model.ts';

const STONE = S(0xd3c9b4, SURF.dressed), RED = S(0x6e2a2a), BLUE = S(0x24406e), WHITE = S(0xe8e6de), IRON = S(0x3a3a3c, SURF.metal);

function awning(k: MassSite, e: Edge, s0: number, s1: number, y: number, hi: number, d: number) {
  k.m.paint(BLUE);
  extrude(k.m, e, s0, s1, [[0, y], [d, y], [d, y + 0.4], [0, hi]]);
}

function pipe(m: MeshBuf, p: P3[]) { m.paint(WHITE); for (let i = 0; i < p.length; i++) m.beam(p[i], p[(i + 1) % p.length], 0.05); }

function corner(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, b = k.model.base, c = o.s, hw = 1.15, d = 1.25, y = b + 3.55, hi = b + 4.85;
  awning(k, e, c - hw, c + hw, y, hi, d);
  for (const [s, dir] of [[c - hw, -1], [c + hw, 1]]) {
    m.paint(BLUE); box(m, e, s - 0.03, s + 0.03, o.ground - 0.2, y, d, 0, true);
    if (lod < 2) {
      m.paint(S(0x3a4650, SURF.glass));
      for (const f of [-1, 1]) { const t = s + f * 0.04; m.faceTo([at(e, t, y - 0.85, 0.3), at(e, t, y - 0.85, d - 0.2), at(e, t, y - 0.15, d - 0.2), at(e, t, y - 0.15, 0.3)], e.tx * f, 0, e.tz * f); }
      if (!lod) pipe(m, [at(e, s + dir * 0.02, y + 0.5, 0.2), at(e, s + dir * 0.02, y + 0.5, d - 0.35), at(e, s + dir * 0.02, hi - 0.35, 0.2)]);
    }
    m.paint(BLUE); box(m, e, dir < 0 ? s : s - 0.3, dir < 0 ? s + 0.3 : s, o.ground - 0.2, y, d, d - 0.05, true);
  }
  if (lod === 2) return;
  k.signs.push({ text: 'COURIER CAFE', p: at(e, c, y + 0.2, d + 0.03), nx: e.nx, nz: e.nz, w: 2.1, h: 0.3, fg: 0xf2f2f2, bg: BLUE.c, serif: false, lit: false });
  const Y = (t: number) => hi + (y + 0.4 - hi) * (t / d) + 0.02;
  pipe(m, [at(e, c - hw + 0.25, Y(0.25), 0.25), at(e, c + hw - 0.25, Y(0.25), 0.25), at(e, c + hw - 0.25, Y(d - 0.2), d - 0.2), at(e, c - hw + 0.25, Y(d - 0.2), d - 0.2)]);
}

function shop(k: MassSite, e: Edge, c: number, hw: number, lo: number, hi: number, first: boolean) {
  const { m, lod } = k, t = hi - 0.7;
  m.paint(STONE);
  box(m, e, c - hw - 0.15, c + hw + 0.15, hi, hi + 0.38, 0.05);
  box(m, e, c - hw - 0.15, c + hw + 0.15, lo - 0.15, lo, 0.1);
  rect(m, e, c - hw - 0.05, c + hw + 0.05, lo - 0.75, lo - 0.3, 0.02);
  m.paint(S(0x6f7f9c, SURF.glass)); rect(m, e, c - hw, c + hw, t, hi, 0.03);
  m.paint(RED);
  rect(m, e, c - hw, c + hw, t - 0.1, t, 0.06);
  if (lod === 2) return;
  for (const s of [c - hw, c + hw - 0.08]) box(m, e, s, s + 0.08, lo, hi, 0.07);
  rect(m, e, c - hw, c + hw, lo, lo + 0.08, 0.06); rect(m, e, c - hw, c + hw, hi - 0.08, hi, 0.06);
  m.paint(S(0x4a4a4c)); rect(m, e, c - 0.55, c + 0.55, lo - 1.3, lo - 0.75, 0.03);
  m.paint(S(0x7c7a68));
  const n = lod ? 3 : 5;
  for (let i = 0; i < n; i++) flat(m, e, disc(c + ((i + 0.5) / n - 0.5) * (2 * hw - 0.2), t + 0.35 + (i % 2 ? 0.1 : -0.08), 0.1, 0.13, lod ? 4 : 6), 0.045);
  if (lod) return;
  m.paint(S(0xffe2a8, SURF.lamp));
  for (let s = c - hw + 0.16; s < c + hw - 0.1; s += 0.16) rect(m, e, s, s + 0.04, t - 0.2, t - 0.16, 0.04);
  for (let y = lo + 0.15; y < t - 0.25; y += 0.16) for (const s of [c - hw + 0.14, c + hw - 0.18]) rect(m, e, s, s + 0.04, y, y + 0.04, 0.04);
  if (first) k.signs.push({ text: 'THE COURIER CAFE', p: at(e, c, t - 0.5, 0.05), nx: e.nx, nz: e.nz, w: 1.25, h: 0.2, fg: 0xd8a84a, bg: 0x2a2622, serif: true, lit: false });
  const g = gnd(k, e, c, 0.6);
  m.paint(IRON);
  box(m, e, c - 0.65, c + 0.65, g + 0.42, g + 0.47, 0.75, 0.3, true);
  for (const v of [0.6, 0.72, 0.84]) box(m, e, c - 0.65, c + 0.65, g + v, g + v + 0.06, 0.34, 0.3, true);
  for (const s of [c - 0.62, c + 0.58]) box(m, e, s, s + 0.04, g, g + 0.65, 0.72, 0.32, true);
}

function front(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, brick = k.detail.style.wall, dk = S(shade(brick.c, 0.82), brick.s);
  let first = true;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const c = p.a + p.bw / 2, hw = p.win.w / 2, lo = p.base + p.win.sill, hi = lo + p.win.h;
    if (hw > 0.6) { shop(k, e, c, hw, lo, hi, first); first = false; continue; }
    if (c < 2) {
      m.paint(STONE);
      course(m, e, -0.03, e.len + 0.03, lo - 0.16, lo, 0.06, lod);
      course(m, e, -0.03, e.len + 0.03, hi, hi + 0.36, 0.05, lod);
    }
    if (lod === 0 && c < 2 && e.len > 5) { m.paint(S(0xc9c8c0)); box(m, e, c - 0.3, c + 0.3, lo + 0.03, lo + 0.45, 0.3); }
  }
  m.paint(dk);
  course(m, e, -0.05, e.len + 0.05, k.top - 1.5, k.top - 1.3, 0.1, lod);
  course(m, e, -0.05, e.len + 0.05, k.top - 0.9, k.top - 0.75, 0.08, lod);
  course(m, e, -0.05, e.len + 0.05, k.top - 0.15, k.top + 0.05, 0.08, lod);
  for (const o of k.doors) if (o.wall === w) {
    if (o.main) corner(k, o);
    else {
      const y = o.ground + o.rise + o.h - 0.35;
      awning(k, e, o.s - 0.7, o.s + 0.7, y, y + 1.3, 0.7);
      if (!lod) { m.paint(S(0x8a2a26)); slab(m, e, disc(o.s - 0.95, y + 0.85, 0.16, 0.16, 8), 0, 0.1); }
    }
  }
}

function flank(k: MassSite, w: Wall) {
  const { m, lod, mass: q } = k, e = w.e, st = w.style, win = st.win, brick = st.wall, dk = S(shade(brick.c, 0.8), brick.s);
  for (const r of w.runs) {
    if (r.hide > q.y0) continue;
    m.paint(dk);
    course(m, e, r.s0, r.s1, k.top - 0.15, k.top + 0.04, 0.06, lod);
    if (lod < 2) course(m, e, r.s0, r.s1, k.top - 0.8, k.top - 0.62, 0.08, lod);
    if (q.part === 0) {
      const east = e.tx > 0.9, west = e.tx < -0.9;
      if (east || west) {
        const a = east ? k.top : k.top + 0.7, z = east ? k.top + 0.7 : k.top;
        m.paint(brick);
        slab(m, e, [[0, k.top - 0.1], [e.len, k.top - 0.1], [e.len, z + 0.02], [0, a + 0.02]], -0.3, 0);
        m.faceTo([at(e, 0, k.top - 0.1, -0.3), at(e, e.len, k.top - 0.1, -0.3), at(e, e.len, z + 0.02, -0.3), at(e, 0, a + 0.02, -0.3)], -e.nx, 0, -e.nz);
      }
    }
    if (lod === 2 || win.mode === MODE.none) continue;
    const [n, bw, a] = layout(r.s0, r.s1, st.bay, st.margin, win, forced(w, r));
    m.paint(dk);
    for (let f = 0; f < st.floors; f++) for (let i = 0; i < n; i++) {
      const c = a + (i + 0.5) * bw, hi = q.y0 + f * st.floorH + win.sill + win.h;
      seg(m, e, c, hi, win.w / 2 + 0.06, 0.16, 0.24, 0.05, lod ? 3 : 5);
    }
  }
}

export default {
  id: 'osm:way/265099358',
  keepCorrections: true,
  style(st) { st.bands = false; },
  draw(k) {
    for (const w of k.detail.walls) if (k.mass.part === 1 && w.e.nx > 0.5) front(k, w); else flank(k, w);
  },
  collide(k) {
    for (const o of k.doors) if (o.main) for (const s of [o.s - 1.15, o.s + 1.15]) k.m.ebox(o.wall.e, s - 0.05, s + 0.05, o.ground - 0.2, o.ground + 2.3, 0, 1.25);
  },
} satisfies Site;
