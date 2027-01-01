import { SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });

class Frame {
  e: Edge; m: MeshBuf; base: number; lod: number;
  constructor(k: MassSite, e: Edge) { this.e = e; this.m = k.m; this.base = k.model.base; this.lod = k.lod; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.base + y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  q(s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.m.wall(this.e, s0, s1, this.base + y0, this.base + y1, s0, y0, o);
    return this;
  }
  h(s0: number, s1: number, y: number, o0: number, o1: number, up = 1) {
    this.m.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, up, 0);
    return this;
  }
  c(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
    this.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * dir, 0, this.e.tz * dir);
    return this;
  }
  b(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    this.q(s0, s1, y0, y1, o1);
    if (this.lod > 1) return this;
    if (!(skip & 1)) this.h(s0, s1, y0, o0, o1, -1);
    if (!(skip & 2)) this.h(s0, s1, y1, o0, o1, 1);
    if (!(skip & 4)) this.c(s0, y0, y1, o0, o1, -1);
    if (!(skip & 8)) this.c(s1, y0, y1, o0, o1, 1);
    return this;
  }
  poly(pts: [number, number][], o: number) { this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this; }
  mould(s0: number, s1: number, prof: [number, number][]) {
    const e = this.e;
    for (let i = 0; i < prof.length - 1; i++) {
      const [oa, ya] = prof[i], [ob, yb] = prof[i + 1];
      this.m.faceTo([this.p(s0, ya, oa), this.p(s1, ya, oa), this.p(s1, yb, ob), this.p(s0, yb, ob)], e.nx * (yb - ya), oa - ob, e.nz * (yb - ya));
    }
    this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
    return this;
  }
}

const WHITE = paint(0xe9e5dc), STONE = paint(0xcfc6b4, SURF.dressed), STONE_D = paint(0xb5ab98, SURF.dressed);
const SCREEN = paint(0x2a2c2b), ROOF = paint(0xa8a398), WOOD = paint(0x6a3f28, SURF.wood), FAN = paint(0x2b3034, SURF.glass);
const STACKS = [2.2, 13.8], INNER = [5.5, 10.5];
const PORCH: [number, number][] = [[4.0, 6.75], [7.2, 9.95]];

function slab(f: Frame, pts: [number, number][], o0: number, o1: number) {
  f.poly(pts, o1);
  if (f.lod > 0) return;
  let cs = 0, cy = 0;
  for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i], B = pts[(i + 1) % pts.length], ds = (A[0] + B[0]) / 2 - cs, dy = (A[1] + B[1]) / 2 - cy;
    f.m.faceTo([f.p(A[0], A[1], o0), f.p(B[0], B[1], o0), f.p(B[0], B[1], o1), f.p(A[0], A[1], o1)], f.e.tx * ds, dy, f.e.tz * ds);
  }
}

function glaze(k: MassSite, f: Frame, c: number, w: number, y0: number, y1: number, cols: number, rows: number) {
  const a = c - w / 2, b = c + w / 2, o = k.lod ? 0.06 : 0.02;
  k.pane(f.e, a, b, f.base + y0, f.base + y1, o, { ...k.detail.style.win, frame: 0xf0eee8 }, 1);
  if (k.lod > 1) return;
  f.use(WHITE);
  for (let i = 1; i < cols; i++) { const x = a + (w * i) / cols; f.q(x - 0.04, x + 0.04, y0, y1, o + 0.02); }
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; f.q(a, b, y - 0.035, y + 0.035, o + 0.02); }
  if (k.lod === 0) f.b(a - 0.08, a, y0, y1, 0, 0.07, 3).b(b, b + 0.08, y0, y1, 0, 0.07, 3).b(a - 0.08, b + 0.08, y1, y1 + 0.08, 0, 0.07);
}

function porch(k: MassSite, f: Frame, c: number) {
  const near = f.lod === 0, a = c - 1.65, b = c + 1.65, D = 0.22;
  f.use(WHITE).b(a, b, 3.55, 3.85, 0, 0.16);
  if (near) for (const s of [a + 0.18, b - 0.18]) f.b(s - 0.14, s + 0.14, 3.2, 3.55, 0, 0.13, 2);
  glaze(k, f, c, 2.6, 1.7, 3.45, 3, 2);
  const win = { ...k.detail.style.win, frame: 0xf0eee8 }, pitch = (b - a) / 4;
  PORCH.forEach(([y0, y1], row) => {
    f.use(WHITE).b(a - 0.08, b + 0.08, y0 - 0.15, y0, 0, D + 0.06);
    f.use(row ? WHITE : SCREEN).b(a, b, y0, y1, 0, D - 0.05, 3);
    f.use(WHITE).b(a - 0.05, b + 0.05, y1, y1 + 0.3, 0, D + 0.04);
    for (let i = 0; i <= 4; i++) { const s = a + i * pitch, t = i % 4 ? 0.04 : 0.07; f.b(s - t, s + t, y0, y1, D - 0.05, D, 3); }
    if (row) for (let i = 0; i < 4; i++) {
      const s0 = a + i * pitch + 0.05, s1 = a + (i + 1) * pitch - 0.05;
      k.pane(f.e, s0, s1, f.base + y0 + 0.1, f.base + y1 - 0.08, D - 0.04, win, 1);
      if (near) f.use(WHITE).q(s0, s1, y0 + 1.35, y0 + 1.42, D - 0.02);
    }
  });
}

function oriel(k: MassSite, f: Frame, c: number) {
  const near = f.lod === 0, a = c - 1.2, b = c + 1.2, y0 = 4.7, y1 = 6.45, D = 0.35;
  const win = { ...k.detail.style.win, frame: 0xf0eee8 };
  const lights = [[a + 0.12, a + 0.72], [a + 0.82, b - 0.82], [b - 0.72, b - 0.12]];
  f.use(WHITE).b(a, b, y0, y1, 0, D).b(a - 0.1, b + 0.1, y1, y1 + 0.12, 0, D + 0.08);
  const e = f.e, A = f.p(a - 0.1, y1 + 0.12, D + 0.08), B = f.p(b + 0.1, y1 + 0.12, D + 0.08), C = f.p(b - 0.4, y1 + 0.4, 0), E = f.p(a + 0.4, y1 + 0.4, 0);
  f.use(ROOF);
  f.m.faceTo([A, B, C, E], e.nx, 1, e.nz);
  f.m.faceTo([f.p(a - 0.1, y1 + 0.12, 0), A, E], -e.tx, 1, -e.tz);
  f.m.faceTo([B, f.p(b + 0.1, y1 + 0.12, 0), C], e.tx, 1, e.tz);
  for (const [s0, s1] of lights) k.pane(f.e, s0, s1, f.base + y0 + 0.18, f.base + y1 - 0.12, D + 0.01, win, 1);
  if (!near) return;
  f.use(WHITE);
  for (const [s0, s1] of lights) sash(f, s0, s1, y0 + 0.18, y1 - 0.12, D + 0.025, true);
  for (const s of [c - 0.43, c + 0.43]) f.mould(s - 0.06, s + 0.06, [[0, y0 - 0.35], [0.1, y0 - 0.32], [D - 0.03, y0 - 0.08], [D - 0.03, y0], [0, y0]]);
}

function sash(f: Frame, s0: number, s1: number, y0: number, y1: number, o: number, rail: boolean) {
  const m = (y0 + y1) / 2;
  if (rail) f.q(s0, s1, m - 0.03, m + 0.03, o);
  for (const i of [1, 2]) { const y = m + ((y1 - m) * i) / 3; f.q(s0, s1, y - 0.015, y + 0.015, o); }
  const n = s1 - s0 > 0.9 ? 4 : s1 - s0 > 0.7 ? 3 : 2;
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; f.q(s - 0.015, s + 0.015, m, y1, o); }
}

function entry(f: Frame, c: number, g: number, hw: number, h: number) {
  const near = f.lod === 0, top = g + h, spring = top + 0.3, W = hw + 0.8;
  for (const dir of [-1, 1]) {
    const x = (d: number) => c + dir * (hw + d), box = (d0: number, d1: number, y0: number, y1: number, o: number) => f.b(Math.min(x(d0), x(d1)), Math.max(x(d0), x(d1)), y0, y1, 0, o);
    f.use(STONE_D); box(0.02, 0.7, g - 0.5, spring, 0.22);
    f.use(STONE); box(0.06, 0.3, g, top, 0.36); box(0.4, 0.64, g, top, 0.36);
    box(0.0, 0.72, g - 0.5, g + 0.25, 0.42);
    box(0.0, 0.76, top, spring, 0.46);
    if (near) { box(0.03, 0.33, top - 0.15, top, 0.4); box(0.37, 0.67, top - 0.15, top, 0.4); }
  }
  f.use(STONE).b(c - hw - 0.02, c + hw + 0.02, top, spring, 0, 0.3, 12);
  const n = near ? 10 : 5, r = hw - 0.05, ring = (rr: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI; return [c + Math.cos(t) * rr, spring + Math.sin(t) * rr * 0.85] as [number, number]; });
  const apex = spring + 1.2;
  f.use(STONE_D); slab(f, [[c + W, spring], [c, apex], [c - W, spring]], 0, 0.3);
  f.use(STONE); slab(f, ring(r + 0.2), 0.3, 0.36);
  f.use(FAN).poly(ring(r), 0.38);
  if (near) {
    f.use(WOOD);
    for (let i = 1; i < 6; i++) { const t = (i / 6) * Math.PI, u = Math.cos(t), v = Math.sin(t) * 0.85; f.poly([[c - v * 0.03, spring + u * 0.03], [c + u * r - v * 0.03, spring + v * r + u * 0.03], [c + u * r + v * 0.03, spring + v * r - u * 0.03], [c + v * 0.03, spring - u * 0.03]], 0.4); }
    f.use(STONE); slab(f, [[c - 0.1, spring + 0.63], [c + 0.1, spring + 0.63], [c + 0.14, spring + 0.93], [c - 0.14, spring + 0.93]], 0.36, 0.44);
  }
  f.use(STONE);
  for (const dir of [-1, 1]) {
    const pts: [number, number][] = [[c + dir * (W + 0.15), spring - 0.05], [c + dir * (W + 0.15), spring + 0.17], [c, apex + 0.25], [c, apex]];
    slab(f, pts, 0, 0.55);
    if (!near) f.m.faceTo([f.p(pts[1][0], pts[1][1], 0), f.p(pts[2][0], pts[2][1], 0), f.p(pts[2][0], pts[2][1], 0.55), f.p(pts[1][0], pts[1][1], 0.55)], f.e.tx * dir, 1, f.e.tz * dir);
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const w = k.detail.walls.find((x) => x.front && !x.ring);
  if (!w) return;
  const f = new Frame(k, w.e), L = w.e.len;
  const door = k.doors.find((d) => d.wall === w);
  const c = door ? door.s : 8, g = door ? door.ground + door.rise - k.model.base : 0.41, hw = door ? door.w / 2 : 0.85, h = door ? door.h : 2.6;
  for (const x of INNER) {
    glaze(k, f, x, 0.95, 0.65, 1.3, 1, 1);
    for (const y of [1.7, 8.2]) glaze(k, f, x, 1.15, y, y + 1.7, 1, 2);
  }
  for (const y of [5.45, 9.1]) for (const x of [7.5, 8.5]) glaze(k, f, x, 0.7, y, y + 0.75, 2, 2);
  if (k.lod === 2) {
    for (const x of STACKS) glaze(k, f, x, 2.6, 1.7, 3.45, 1, 1);
    for (const x of STACKS) { f.use(WHITE).q(x - 1.7, x + 1.7, 3.85, 10.25, 0.2); f.use(SCREEN); for (const [y0, y1] of PORCH) f.q(x - 1.6, x + 1.6, y0, y1, 0.3); }
    f.use(STONE).q(c - 1.5, c + 1.5, 0.3, 3.4, 0.4);
    return;
  }
  for (const x of STACKS) porch(k, f, x);
  for (const x of INNER) oriel(k, f, x);
  entry(f, c, g, hw, h);
  f.use(STONE).b(0, c - hw - 0.6, 1.55, 1.7, 0, 0.06).b(c + hw + 0.6, L, 1.55, 1.7, 0, 0.06);
  f.b(-0.05, L + 0.05, 10.5, 10.7, 0, 0.06).b(-0.06, L + 0.06, 11.12, 11.24, -0.4, 0.08);
  const sill = (x: number, half: number, y: number) => f.b(x - half - 0.08, x + half + 0.08, y - 0.12, y, 0, 0.12);
  for (const x of INNER) { sill(x, 0.48, 0.65); sill(x, 0.58, 8.2); }
  for (const y of [5.45, 9.1]) for (const x of [7.5, 8.5]) sill(x, 0.35, y);
  if (k.lod === 0) { f.use(WHITE); for (const x of INNER) for (const y of [1.7, 8.2]) sash(f, x - 0.55, x + 0.55, y, y + 1.7, 0.045, false); }
}

export default {
  id: 'osm:way/613892709',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true, noLamp: true, noSign: true }); },
  draw,
} satisfies Site;
