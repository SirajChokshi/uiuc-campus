import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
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
const gnd = (k: MassSite, e: Edge, s: number, o = 0) => k.groundY(e.a[0] + e.tx * s + e.nx * o, e.a[1] + e.tz * s + e.nz * o);
function pave(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, step = 2, lift = 0.08) {
  const nx = Math.ceil((s1 - s0) / step), nz = Math.ceil((o1 - o0) / step);
  const P = (i: number, j: number): P3 => { const s = s0 + ((s1 - s0) * i) / nx, o = o0 + ((o1 - o0) * j) / nz; return at(e, s, gnd(k, e, s, o) + lift, o); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };


const RED = S(0x8e302a), RED2 = S(0x7a2823), STONE = S(0xb9b0a0, SURF.dressed), DARK = S(0x262626), GRAVEL = S(0x77756f, SURF.gravel);
const FOOT = 6.6, LAND0 = 10.8, LAND1 = 12.3, OUT = 1.15;

function door(k: MassSite, e: Edge, c: number, y: number, h: number) {
  const { m, lod } = k;
  m.paint(RED2); rect(m, e, c - 0.55, c + 0.55, y, y + h + 0.08, 0.03);
  m.paint(RED); rect(m, e, c - 0.46, c + 0.46, y, y + h, 0.05);
  if (!lod) { m.paint(S(0xb8b8b0, SURF.metal)); box(m, e, c + 0.3, c + 0.38, y + 1.0, y + 1.08, 0.12, 0.05); }
}

function stair(k: MassSite, e: Edge, y: number) {
  const { m, lod } = k, g = gnd(k, e, FOOT, 0.6);
  m.paint(RED);
  box(m, e, LAND0, LAND1, y - 0.16, y, OUT);
  for (const s of [LAND0 + 0.05, LAND1 - 0.05]) box(m, e, s - 0.05, s + 0.05, g - 0.3, y + 1.0, OUT, OUT - 0.1, true);
  for (const o of lod ? [OUT - 0.05] : [0.12, OUT - 0.05]) m.beam(at(e, FOOT, g - 0.05, o), at(e, LAND0, y - 0.1, o), 0.14);
  const n = lod ? 8 : 16;
  for (let i = 1; i < n; i++) {
    const s = FOOT + ((LAND0 - FOOT) * i) / n, v = g + ((y - g) * i) / n;
    if (lod) m.faceTo([at(e, s - 0.25, v, 0.1), at(e, s + 0.25, v, 0.1), at(e, s + 0.25, v, OUT), at(e, s - 0.25, v, OUT)], 0, 1, 0);
    else box(m, e, s - 0.13, s + 0.13, v - 0.05, v, OUT - 0.05, 0.12);
  }
  const o = OUT - 0.05;
  for (const h of lod ? [1.0] : [0.5, 1.0]) {
    m.beam(at(e, FOOT, g + h, o), at(e, LAND0, y + h, o), 0.05);
    box(m, e, LAND0, LAND1, y + h - 0.03, y + h + 0.03, o + 0.03, o - 0.03, true);
    box(m, e, LAND1 - 0.08, LAND1 - 0.02, y + h - 0.03, y + h + 0.03, o, 0, true);
  }
  if (!lod) for (const f of [0, 0.33, 0.66]) {
    const s = FOOT + (LAND0 - FOOT) * f, v = g + (y - g) * f;
    box(m, e, s - 0.03, s + 0.03, v, v + 1.0, o + 0.03, o - 0.03, true);
  }
}

function ivy(k: MassSite, e: Edge, g: number, y: number) {
  const { m, lod } = k, n = lod ? 16 : 150;
  for (let i = 0; i < n; i++) {
    const t = hash(i), u = hash(i + 100) - 0.5;
    const v = g + 0.15 + t * (y - g + 2.3), up = v > y - 0.3, spread = up ? 0.75 - (v - y) * 0.25 : 1.9 - (v - g) * 0.25;
    const c = (up ? 12.75 : 11.0) + u * 2 * spread, r = (lod ? 0.75 : 0.3) * (0.7 + hash(i + 7) * 0.6) * (up ? 0.75 : 1);
    m.paint(S([0x3a5229, 0x44602f, 0x314826][i % 3], SURF.foliage));
    const o = 0.07 + (i % 5) * 0.025, q = hash(i + 33) * 3;
    flat(m, e, [0, 1, 2, 3, 4].map((j) => [c + Math.cos(q + j * 1.2566) * r * (0.8 + 0.4 * hash(i * 5 + j)), Math.max(g - 0.1, v + Math.sin(q + j * 1.2566) * r)] as Q), o);
  }
}

function patio(k: MassSite, e: Edge) {
  const { m, lod } = k;
  m.paint(GRAVEL); pave(k, e, 0, e.len, 0, 7, lod ? 6 : 2.5, 0.2);
  if (lod) return;
  for (const [s, o] of [[13.6, 2.6], [15.2, 3.6]]) {
    const [x, , z] = at(e, s, 0, o), g = k.groundY(x, z);
    m.paint(DARK); m.cyl(x, g, z, 0.04, 0.04, 0.8, 5, false); m.cyl(x, g + 0.8, z, 0.36, 0.36, 0.04, 10);
    m.paint(S(0xe8e6e0));
    for (const d of [-1, 1]) {
      const c = s + d * 0.7, b = c + d * 0.2;
      box(m, e, c - 0.2, c + 0.2, g + 0.5, g + 0.54, o + 0.2, o - 0.2, true);
      box(m, e, b - 0.02, b + 0.02, g + 0.54, g + 0.95, o + 0.2, o - 0.2, true);
      for (const i of [-0.18, 0.18]) for (const j of [-0.18, 0.18]) m.beam(at(e, c + i, g, o + j), at(e, c + i, g + 0.5, o + j), 0.03);
    }
  }
}

export default {
  id: 'osm:way/650908956',
  keepCorrections: true,
  style(st) { st.bands = false; st.trim = { s: st.wall.s, c: shade(st.wall.c, 0.8) }; },
  arrange(_c, model) {
    for (const d of model.detail!) { const st = d.style, ids = d.ids.get(st); if (!st.ground || !ids) continue; d.style = { ...st, ground: { ...st.ground, frontOnly: true } }; d.ids.set(d.style, ids); }
  },
  draw(k) {
    const { m, lod, mass: q } = k, top = k.top, y = q.y0 + 4.2, brick = k.detail.style.wall;
    const dk = S(shade(brick.c, 0.85), brick.s);
    for (const w of k.detail.walls) {
      const e = w.e;
      const up = e.nz > 0.9 ? [9.4, e.len] : e.nz < -0.9 ? [0, e.len - 9.4] : e.nx > 0.9 ? [0, e.len] : null;
      if (up) { m.paint(brick); box(m, e, up[0], up[1], top - 0.05, top + 0.6, 0, -0.3, true); }
      if (lod < 2) {
        m.paint(S(0x6b625a));
        if (up) box(m, e, up[0] - 0.03, up[1] + 0.03, top + 0.6, top + 0.68, 0.04, -0.33, true);
      }
      if (e.nx > 0.9 && lod < 2) {
        m.paint(dk);
        course(m, e, 0, e.len, q.y0 + 4.0, q.y0 + 4.15, 0.08, lod);
        course(m, e, 0, e.len, q.y0 + 4.15, q.y0 + 4.3, 0.14, lod);
        course(m, e, 0, e.len, top - 0.5, top - 0.3, 0.08, lod);
        if (!lod) for (let s = 0.2; s < e.len - 0.2; s += 0.4) box(m, e, s, s + 0.2, top - 0.7, top - 0.5, 0.06);
      }
      if (e.nz < 0.9) continue;
      for (const p of w.fit?.panels ?? []) {
        if (!p.win || lod === 2) continue;
        const c = p.a + p.bw / 2, lo = p.base + p.win.sill, hi = lo + p.win.h, hw = p.win.w / 2;
        m.paint(STONE); box(m, e, c - hw - 0.1, c + hw + 0.1, lo - 0.14, lo, 0.1);
        m.paint(dk); seg(m, e, c, hi, hw + 0.05, 0.12, 0.22, 0.04, lod ? 3 : 6);
        m.paint(DARK); rect(m, e, c - hw, c + hw, lo + 0.45, lo + 0.53, 0.03);
      }
      const g = gnd(k, e, 13.4, 0.3);
      door(k, e, 11.55, y, 2.1);
      door(k, e, 13.5, g, 2.15);
      if (lod === 2) { m.paint(RED); box(m, e, LAND0, LAND1, y - 0.2, y, OUT); m.beam(at(e, FOOT, g, 0.6), at(e, LAND0, y, 0.6), 0.5); continue; }
      m.paint(S(shade(brick.c, 1.12), brick.s)); rect(m, e, 11.05, 12.05, y + 2.18, y + 2.8, 0.02);
      m.paint(dk); seg(m, e, 11.55, y + 2.8, 0.6, 0.2, 0.22, 0.04, lod ? 3 : 6);
      ivy(k, e, g, y);
      stair(k, e, y);
      patio(k, e);
      if (!lod) {
        m.paint(DARK); box(m, e, 5.3, 5.5, y + 3.3, y + 3.5, 0.2);
        m.paint(S(0xfff0d0, SURF.lamp)); rect(m, e, 5.33, 5.47, y + 3.33, y + 3.45, 0.21);
      }
    }
  },
  collide(k) {
    const w = k.detail.walls.find((x) => x.e.nz > 0.9);
    if (!w) return;
    const e = w.e, g = gnd(k, e, FOOT, 0.6);
    k.m.ebox(e, FOOT, 8.8, g - 0.3, g + 2.0, 0, OUT);
    k.m.ebox(e, LAND1 - 0.15, LAND1, g - 0.3, g + 2.0, OUT - 0.15, OUT);
  },
} satisfies Site;
