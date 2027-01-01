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

const STONE = S(0xd8d0c0, SURF.dressed), WHITE = S(0xeeebe2), POST = S(0x6e7072, SURF.metal), IRON = S(0x262628);

function stacks(k: MassSite, w: Wall) {
  const { m, lod, mass: q } = k, e = w.e, brick = w.style.wall;
  const seen = new Set<number>();
  for (const b of w.fit?.balconies ?? []) {
    const key = Math.round(b.s0 * 10);
    if (seen.has(key)) continue;
    seen.add(key);
    const o = b.depth - 0.12, cap = q.y1 + 0.35, low = b.y;
    m.paint(WHITE); box(m, e, b.s0 - 0.5, b.s1 + 0.5, cap, cap + 0.3, b.depth + 0.6, -2.5, true);
    if (lod === 2) continue;
    for (const s of [b.s0 + 0.15, b.s1 - 0.15]) {
      const g = gnd(k, e, s, o);
      m.paint(POST); box(m, e, s - 0.07, s + 0.07, low, cap, o + 0.07, o - 0.07, true);
      m.paint(brick); box(m, e, s - 0.22, s + 0.22, g - 0.4, low - 0.1, o + 0.22, o - 0.22, true);
    }
  }
}

function trim(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e;
  if (lod === 2) return;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.win.sill < 0.2) continue;
    const a = p.a + (p.bw - p.win.w) / 2, b = p.a + p.n * p.bw - (p.bw - p.win.w) / 2;
    for (let r = 0; r < p.rows; r++) {
      const lo = p.base + r * p.win.floorH + p.win.sill, hi = lo + p.win.h;
      m.paint(WHITE);
      for (let i = 1; i < p.n; i++) { const s = p.a + i * p.bw; rect(m, e, s - 0.1, s + 0.1, lo, hi, 0.03); }
      m.paint(STONE);
      course(m, e, a - 0.12, b + 0.12, hi + 0.03, hi + 0.25, 0.06, lod);
      course(m, e, a - 0.1, b + 0.1, lo - 0.12, lo, 0.08, lod);
      if (p.n === 2) box(m, e, (a + b) / 2 - 0.12, (a + b) / 2 + 0.12, hi + 0.03, hi + 0.45, 0.08);
      if (p.n === 4 && r === 0 && !lod) for (const f of [-0.9, 0.9]) box(m, e, (a + b) / 2 + f - 0.1, (a + b) / 2 + f + 0.1, hi + 0.6, hi + 0.8, 0.05);
    }
  }
}

function entrance(k: MassSite, o: Door) {
  const { m, lod, mass: q } = k, e = o.wall.e, c = o.s, y = o.ground + o.rise, head = y + o.h, brick = o.wall.style.wall, b = k.model.base;
  const H = 2.5, hw = o.w / 2;
  const peak = q.y1 + 3.0, sh = q.y1 + 0.8, G = H + 0.3;
  m.paint(brick);
  flat(m, e, [[c - G, q.y1 - 0.1], [c + G, q.y1 - 0.1], [c + G, sh], [c, peak], [c - G, sh]], 0.02);
  for (const d of [-1, 1]) m.faceTo([at(e, c + d * G, q.y1 - 0.1, 0.02), at(e, c + d * G, q.y1 - 0.1, -5), at(e, c + d * G, sh, -5), at(e, c + d * G, sh, 0.02)], e.tx * d, 0, e.tz * d);
  for (const d of [-1, 1]) {
    const A = at(e, c + d * (G + 0.5), sh - 0.3, 0.5), B = at(e, c, peak + 0.12, 0.5), C = at(e, c, peak + 0.12, -8), D = at(e, c + d * (G + 0.5), sh - 0.3, -8);
    m.paint(k.detail.style.roof); m.faceTo([A, B, C, D], e.tx * d, 1, e.tz * d);
    m.paint(WHITE); m.faceTo([A, B, C, D].map((p) => [p[0], p[1] - 0.2, p[2]] as P3), 0, -1, 0);
    flat(m, e, [[c + d * (G + 0.5), sh - 0.5], [c, peak - 0.08], [c, peak + 0.12], [c + d * (G + 0.5), sh - 0.3]], 0.5);
  }
  const n = Math.ceil(o.rise / 0.17), land = Math.min(1.2, o.depth), out = land + (n - 1) * 0.32, sw = hw + 0.4;
  for (const d of [-1, 1]) {
    const s0 = d < 0 ? c - sw - 0.5 : c + sw, s1 = s0 + 0.5;
    m.paint(brick); extrude(m, e, s0, s1, [[0, o.ground - 1], [out, o.ground - 1], [out, o.ground + 1.0], [land, y + 0.9], [0, y + 0.9]]);
    if (lod < 2) { m.paint(STONE); extrude(m, e, s0 - 0.05, s1 + 0.05, [[0, y + 0.9], [land, y + 0.9], [out + 0.05, o.ground + 1.0], [out + 0.05, o.ground + 1.1], [land, y + 1.0], [0, y + 1.0]]); }
  }
  if (lod === 2) return;
  const win = { ...o.wall.style.win, frame: WHITE.c }, F = hw + 0.6;
  for (const d of [-1, 1]) {
    const s0 = d < 0 ? c - F : c + hw + 0.12, s1 = s0 + 0.48;
    m.paint(WHITE); rect(m, e, s0, s1, y, head, 0.03);
    k.pane(e, s0 + 0.07, s1 - 0.07, y + 0.1, head - 0.05, 0.05, win, MODE.punched);
  }
  const rise = 0.45, R = (F * F + rise * rise) / (2 * rise), cy = head + rise - R, a = Math.asin(F / R);
  m.paint(S(0x3a4650, SURF.glass));
  flat(m, e, Array.from({ length: 9 }, (_, i) => { const t = Math.PI / 2 - a + (2 * a * i) / 8; return [c + Math.cos(t) * R, cy + Math.sin(t) * R] as Q; }), 0.04);
  m.paint(WHITE); rect(m, e, c - F, c + F, head - 0.05, head + 0.06, 0.07);
  for (const d of [-1, 1]) rect(m, e, c + d * hw - 0.05, c + d * hw + 0.05, head, head + 0.3, 0.07);
  m.paint(S(shade(brick.c, 0.85), brick.s)); seg(m, e, c, head, F + 0.05, rise, 0.25, 0.1, lod ? 5 : 10, !lod);
  m.paint(STONE); box(m, e, c - 1.4, c + 1.4, b + 6.2, b + 6.85, 0.04);
  k.signs.push({ text: 'STRATFORD', p: at(e, c, b + 6.52, 0.06), nx: e.nx, nz: e.nz, w: 2.6, h: 0.5, fg: 0x7d7566, bg: STONE.c, serif: true, lit: false });
  for (const d of [-1, 1]) {
    if (lod) { rect(m, e, c + d * H - 0.15, c + d * H + 0.15, y + 0.9, sh, 0.03); continue; }
    for (let i = 0, v = y + 1.0; v < sh - 0.4; i++, v += 0.42) { const wd = i % 2 ? 0.14 : 0.22; box(m, e, c + d * H - wd, c + d * H + wd, v, v + 0.32, 0.04); }
  }
  if (lod) return;
  k.signs.push({ text: '202 N. Race', p: at(e, c, b + 5.85, 0.04), nx: e.nx, nz: e.nz, w: 1.5, h: 0.26, fg: 0x1e1e1e, bg: brick.c, serif: true, lit: false });
  for (const d of [-1, 1]) {
    const s = c + d * (F + 0.45);
    m.paint(IRON); box(m, e, s - 0.14, s + 0.14, head + 0.25, head + 0.35, 0.45, 0.15, true); box(m, e, s - 0.03, s + 0.03, head, head + 0.06, 0.3);
    m.paint(S(0xfff0d0, SURF.lamp)); box(m, e, s - 0.11, s + 0.11, head - 0.15, head + 0.25, 0.41, 0.19, true);
  }
}

function pergola(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, s0 = 6.0, s1 = 16.5, d = 2.2;
  if (lod === 2) return;
  const y = Math.max(gnd(k, e, s0, 1), gnd(k, e, s1, 1)) + 2.7;
  m.paint(IRON);
  box(m, e, s0, s1, y, y + 0.35, d, d - 0.15, true);
  for (let i = 0; i <= 3; i++) { const s = s0 + 0.1 + ((s1 - s0 - 0.2) * i) / 3; box(m, e, s - 0.07, s + 0.07, gnd(k, e, s, d) - 0.3, y + 1.0, d, d - 0.14, true); box(m, e, s - 0.06, s + 0.06, y + 0.85, y + 1.0, d + 0.2, 0); }
}

export default {
  id: 'osm:way/275614096',
  keepCorrections: true,
  style(st) { st.bands = false; },
  draw(k) {
    const { m, lod, mass: q } = k;
    for (const w of k.detail.walls) {
      const e = w.e;
      m.paint(WHITE); course(m, e, -0.02, e.len + 0.02, q.y1 - 0.35, q.y1, 0.05, lod);
      stacks(k, w); trim(k, w);
      if (lod < 2 && e.len > 10) {
        m.paint(WHITE);
        const list = e.nx < -0.9 ? [0.4, 12.25, 24.25, 36.25, 60.25, e.len - 0.4] : e.nx > 0.9 ? [0.4, 16.3, 32.3, 48.3, 64.3, e.len - 0.4] : [e.nz > 0 ? 5.47 : 0.4, e.len - 0.4];
        for (const s of list) course(m, e, s - 0.06, s + 0.06, gnd(k, e, s) - 0.3, q.y1, 0.12, lod);
      }
      if (e.nz > 0.9) pergola(k, w);
    }
    for (const o of k.doors) if (o.main) entrance(k, o);
  },
  collide(k) {
    for (const o of k.doors) if (o.main) {
      const n = Math.ceil(o.rise / 0.17), out = Math.min(1.2, o.depth) + (n - 1) * 0.32, sw = o.w / 2 + 0.4;
      for (const s of [o.s - sw - 0.5, o.s + sw]) k.m.ebox(o.wall.e, s, s + 0.5, o.ground - 1, o.ground + o.rise + 0.9, 0, out);
    }
  },
} satisfies Site;
