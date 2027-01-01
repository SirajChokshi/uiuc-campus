import * as D from './_city-0-kit.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
type Q = [number, number];

class F {
  k: MassSite; e: Edge; y0: number; gap: number;
  constructor(k: MassSite, e: Edge, y0: number) { this.k = k; this.e = e; this.y0 = y0; this.gap = [0.015, 0.04, 0.1][k.lod] ?? 0.1; }
  get near() { return this.k.lod === 0; }
  p(u: number, v: number, o = 0): P3 { return at(this.e, u, this.y0 + v, o); }
  ux(x: number) { return (x - this.e.a[0]) / this.e.tx; }
  uz(z: number) { return (z - this.e.a[1]) / this.e.tz; }
  face(c: Surf, pts: [number, number, number][], du: number, dv: number, dout: number) {
    const e = this.e;
    this.k.m.paint(c).faceTo(pts.map(([u, v, o]) => this.p(u, v, o)), e.tx * du + e.nx * dout, dv, e.tz * du + e.nz * dout);
  }
  flat(c: Surf, u0: number, u1: number, v0: number, v1: number, o = this.gap) { this.k.m.paint(c).wall(this.e, u0, u1, this.y0 + v0, this.y0 + v1, u0, v0, o); }
  box(c: Surf, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number, back = o0 > 0.02) {
    const m = this.k.m.paint(c), e = this.e, y0 = this.y0 + v0, y1 = this.y0 + v1;
    m.wall(e, u0, u1, y0, y1, u0, v0, o1);
    const q = (a: P3, b: P3, cc: P3, d: P3, x: number, y: number, z: number) => m.faceTo([a, b, cc, d], x, y, z);
    if (back) q(this.p(u0, v0, o0), this.p(u1, v0, o0), this.p(u1, v1, o0), this.p(u0, v1, o0), -e.nx, 0, -e.nz);
    q(this.p(u0, v1, o0), this.p(u1, v1, o0), this.p(u1, v1, o1), this.p(u0, v1, o1), 0, 1, 0);
    q(this.p(u0, v0, o0), this.p(u1, v0, o0), this.p(u1, v0, o1), this.p(u0, v0, o1), 0, -1, 0);
    q(this.p(u0, v0, o0), this.p(u0, v0, o1), this.p(u0, v1, o1), this.p(u0, v1, o0), -e.tx, 0, -e.tz);
    q(this.p(u1, v0, o0), this.p(u1, v0, o1), this.p(u1, v1, o1), this.p(u1, v1, o0), e.tx, 0, e.tz);
  }
  slab(c: Surf, pts: Q[], o0: number, o1: number, sides = true) {
    this.face(c, pts.map(([u, v]) => [u, v, o1]), 0, 0, 1);
    if (!sides) return;
    let cu = 0, cv = 0;
    for (const [u, v] of pts) { cu += u / pts.length; cv += v / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.face(c, [[a[0], a[1], o0], [b[0], b[1], o0], [b[0], b[1], o1], [a[0], a[1], o1]], (a[0] + b[0]) / 2 - cu, (a[1] + b[1]) / 2 - cv, 0);
    }
  }
  cyl(c: Surf, u: number, o: number, v0: number, v1: number, r0: number, r1 = r0, n = 10) {
    const [x, z] = pt2(this.e, u, o);
    this.k.m.paint(c).cyl(x, this.y0 + v0, z, r0, r1, v1 - v0, n);
  }
  bar(c: Surf, a: [number, number, number], b: [number, number, number], w: number) { this.k.m.paint(c).beam(this.p(...a), this.p(...b), w); }
  pane(u0: number, u1: number, v0: number, v1: number, frame: number, o = this.gap, two = true) {
    const win: Win = { ...this.k.detail.style.win, frame };
    this.k.pane(this.e, u0, u1, this.y0 + v0, this.y0 + v1, o, win, two ? undefined : 1);
  }
  glaze(u0: number, u1: number, v0: number, v1: number, frame: number, cols = 1, rows = 2, o = this.gap, mode: number = MODE.punched, wall: Surf = S(frame)) {
    const w = Math.round((u1 - u0) * 10) / 10, h = Math.round((v1 - v0) * 10) / 10, base = this.k.detail.style.win;
    const id = this.k.kit.id(`s${w}|${h}|${frame}|${base.room}|${cols}|${rows}|${mode}`, { mode, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.07, seed: 3, lit: 0.6, room: base.room, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
    this.k.m.paint(wall, id, u1 - u0).wall(this.e, u0, u1, this.y0 + v0, this.y0 + v1, 0, 0, o);
  }
  frame(c: Surf, u0: number, u1: number, v0: number, v1: number, t: number, o: number, d: number, sill = 0.04) {
    if (this.k.lod > 1) return;
    if (!this.near) {
      const q = o + this.gap * 0.5;
      this.flat(c, u0 - t, u0, v0 - t, v1 + t, q); this.flat(c, u1, u1 + t, v0 - t, v1 + t, q);
      this.flat(c, u0, u1, v1, v1 + t, q); this.flat(c, u0, u1, v0 - t, v0, q); return;
    }
    this.box(c, u0 - t, u0, v0, v1, o, o + d, false); this.box(c, u1, u1 + t, v0, v1, o, o + d, false);
    this.box(c, u0 - t, u1 + t, v1, v1 + t, o, o + d, false);
    this.box(c, u0 - t - sill, u1 + t + sill, v0 - t * 0.7, v0, o, o + d + sill, false);
  }
  window(u: number, v: number, w: number, h: number, trim: Surf, frame: number, t = 0.12, d = 0.1) {
    const a = u - w / 2, b = u + w / 2;
    this.pane(a, b, v, v + h, frame, this.gap, w > 1.1);
    if (this.k.lod > 1) return;
    if (!this.near) { this.flat(trim, a - t, b + t, v - t, v + h + t, this.gap * 0.5); return; }
    this.box(trim, a - t, a, v, v + h, 0, d); this.box(trim, b, b + t, v, v + h, 0, d);
    this.box(trim, a - t, b + t, v + h, v + h + t, 0, d);
    this.box(trim, a - t - 0.04, b + t + 0.04, v - t, v, 0, d + 0.05);
  }
}
const wallFacing = (k: MassSite, nx: number, nz: number): Wall | undefined =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];
const arc = (u: number, v: number, r: number, n: number, a0 = 0, a1 = Math.PI, rv = r): Q[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [u + Math.cos(t) * r, v + Math.sin(t) * rv] as Q; });

const WHITE = S(0xf1f1ed), FR = 0xf2f2ee, GOLD = S(0xd8b56a), SOLDIER = S(0x55504e, SURF.brick_charcoal);
const NAVY = S(0x3a4f72, SURF.siding), SAGE = S(0x7d8f8c, SURF.siding), PALE = S(0xdcdddd, SURF.siding);
const BRICK = S(0x4b4746, SURF.brick_charcoal), TAN = S(0xa89a84, SURF.block), STONE = S(0xbdbab3, SURF.stone);
const G = 3.6, TOP = 10.8, L = 16.5, U = 11.45, DP = 3.2, PIER = 14.45, CEIL = 2.95;

function lights(f: F, wall: Wall, u: number, v: number, n: number, h: number, o: number, t: number) {
  const lw = 0.68, gap = 0.1, w = n * lw + (n - 1) * gap, a = u - w / 2, tr = h * 0.72;
  const op = D.opening(wall, a, a + w, f.y0 + v, f.y0 + v + h, o);
  D.casing(f.k, op, { width: t || 0.06, d: 0.07, closed: true, color: WHITE });
  if (f.k.lod > 0) {
    f.glaze(a, a + w, v, v + h, FR, n, 2, o + f.gap);
    return op;
  }
  for (let i = 0; i < n; i++) {
    const x = a + i * (lw + gap);
    f.glaze(x, x + lw, v, v + tr, FR, 1, 1, o + f.gap);
    f.glaze(x, x + lw, v + tr, v + h, FR, 2, 2, o + f.gap);
    f.box(WHITE, x, x + lw, v + tr - 0.05, v + tr + 0.05, o, o + 0.05, false);
    if (i) f.box(WHITE, x - gap, x, v, v + h, o, o + 0.05, false);
  }
  return op;
}

const DIGITS: Record<string, Q[][]> = {
  '2': [[[0.05, 0.75], [0.2, 0.95], [0.5, 1], [0.8, 0.95], [0.95, 0.75], [0.85, 0.55], [0.05, 0], [1, 0]]],
  '1': [[[0.15, 0.78], [0.55, 1]], [[0.55, 1], [0.55, 0]]],
  '4': [[[0.75, 0], [0.75, 1]], [[0.72, 1], [0, 0.3]], [[0, 0.3], [1, 0.3]]],
};
function digit(f: F, ch: string, u: number, v: number) {
  const W = 0.32, H = 0.46, t = 0.045;
  for (const line of DIGITS[ch]) for (let i = 0; i + 1 < line.length; i++) {
    const ax = u + (line[i][0] - 0.5) * W, ay = v + line[i][1] * H, bx = u + (line[i + 1][0] - 0.5) * W, by = v + line[i + 1][1] * H;
    const l = Math.hypot(bx - ax, by - ay), dx = ((bx - ax) / l) * t, dy = ((by - ay) / l) * t;
    f.slab(GOLD, [[ax - dx * 0.35 - dy, ay - dy * 0.35 + dx], [bx + dx * 0.35 - dy, by + dy * 0.35 + dx], [bx + dx * 0.35 + dy, by + dy * 0.35 - dx], [ax - dx * 0.35 + dy, ay - dy * 0.35 - dx]], 0.04, 0.09, f.near);
  }
}

function stones(f: F, a: number, b: number, o: number) {
  if (!f.near) return;
  const tones = [0xd4d1ca, 0xb4b2ac, 0xc6c2ba, 0xa3a19c, 0xcdc8be, 0xbcb8b0];
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let v = 0.75; v < TOP - 0.2; v += 0.16) {
    for (let u = a; u < b - 0.05;) {
      const w = Math.min(b - u, 0.2 + r() * 0.4), tone = tones[Math.floor(r() * tones.length)];
      f.flat(S(tone, SURF.stone), u + 0.008, u + w - 0.008, v + 0.008, v + 0.152, o + 0.006);
      u += w;
    }
  }
}

function front(k: MassSite) {
  const w = wallFacing(k, 0, 1); if (!w) return;
  const f = new F(k, w.e, k.model.base), lod = k.lod, s1 = 2.2, s2 = 5.0, s3 = 6.9, s4 = 9.9, d1 = 0.45, d2 = 0.4;
  const skin = (c: Surf, a: number, b: number, v0: number, v1: number) => f.flat(c, a, b, v0, v1, 0.04);
  const gy = Math.max(0, ...[[U, 0], [U, -DP], [L, 0], [L, -DP], [14, -1.5]].map(([a, b]) => k.groundY(...pt2(w.e, a, b)) - k.model.base)) + 0.03;
  skin(NAVY, 0, s1, G, 7.2); skin(PALE, 0, s1, 7.2, TOP);
  skin(PALE, s2, s3, G, TOP);
  skin(NAVY, s4, L, G, 7.2); skin(PALE, s4, L, 7.2, TOP);
  f.box(BRICK, s1, s2, -0.3, G, 0, d1); f.box(TAN, s1 - 0.02, s2 + 0.02, -0.3, 0.45, 0, d1 + 0.02);
  f.box(SAGE, s1, s2, G, TOP + 0.3, 0, d1);
  f.box(STONE, s3, s4, -0.3, TOP + 0.3, 0, d2); f.box(TAN, s3 - 0.02, s4 + 0.02, -0.3, 0.75, 0, d2 + 0.03);
  stones(f, s3, s4, d2);
  f.box(BRICK, PIER, L, -0.3, CEIL, -0.5, 0);
  f.box(BRICK, L - 0.5, L, -0.3, CEIL, -0.9, -0.5);
  f.box(TAN, PIER - 0.02, L + 0.02, -0.3, 0.45, -0.52, 0.02); f.box(TAN, L - 0.52, L + 0.02, -0.3, 0.45, -0.92, -0.5);
  f.box(BRICK, U, L, CEIL, G, -0.4, 0);
  f.box(BRICK, L - 0.4, L, CEIL, G, -DP, -0.4);
  f.face(S(0xffffff), [[U, G - 0.25, -0.1], [L - 0.1, G - 0.25, -0.1], [L - 0.1, G - 0.25, -DP], [U, G - 0.25, -DP]], 0, -1, 0);
  f.box(S(0xb9b8b3, SURF.concrete), U, L + 0.05, -0.4, gy + 0.04, -DP, 0.05);
  if (lod < 2) { f.box(WHITE, 0, s1, G - 0.25, G + 0.15, 0, 0.1); f.box(WHITE, s2, s3, G - 0.25, G + 0.15, 0, 0.1); f.box(WHITE, s4, L + 0.1, G - 0.25, G + 0.15, -0.4, 0.1, true);
  f.box(WHITE, s1 - 0.06, s2 + 0.06, G - 0.25, G + 0.15, 0, d1 + 0.06); }
  if (lod < 2) {
    for (const u of [0, s2, L - 0.16]) f.box(WHITE, u, u + 0.16, G + 0.15, TOP, 0.04, 0.08, false);
    for (const u of [s1, s2 - 0.16]) f.box(WHITE, u, u + 0.16, G + 0.15, TOP + 0.3, d1, d1 + 0.04, false);
    f.box(S(0x55585c, SURF.metal), s1 - 0.05, s2 + 0.05, TOP + 0.28, TOP + 0.38, 0, d1 + 0.06);
    f.box(S(0x55585c, SURF.metal), s3 - 0.05, s4 + 0.05, TOP + 0.28, TOP + 0.38, 0, d2 + 0.06);
    f.box(SOLDIER, U, PIER, CEIL, CEIL + 0.22, 0, 0.03);
    f.box(SOLDIER, L, L + 0.03, CEIL, CEIL + 0.22, -DP, -0.9);
    if (f.near) for (let u = s1 + 0.5; u < s2 - 0.3; u += 0.45) f.box(SAGE, u, u + 0.06, G + 0.15, TOP + 0.28, d1, d1 + 0.012, false);
  }
  for (const fl of [G, 7.2]) {
    lights(f, w, 1.1, fl + 0.75, 1, 2.0, 0.04, 0.14);
    lights(f, w, 3.6, fl + 0.75, 2, 2.0, d1 + 0.015, 0.14);
    lights(f, w, 5.95, fl + 0.75, 1, 2.0, 0.04, 0.12);
    lights(f, w, 13.0, fl + 0.75, 3, 2.0, 0.04, 0.16);
  }
  for (const fl of [0, G, 7.2]) {
    const v = fl + (fl ? 0.55 : 1.05), h = fl ? 2.45 : 2.2;
    const op = lights(f, w, 8.4, v, 3, h, d2 + 0.01, 0);
    D.head(k, { ...op, y1: op.y1 + 0.06 }, { kind: 'soldier', h: 0.22, d: 0.06, ext: 0.1, color: SOLDIER });
  }
  lights(f, w, 1.1, 0.75, 1, 2.0, 0, 0); lights(f, w, 3.6, 0.75, 1, 2.0, d1, 0); lights(f, w, 5.95, 0.75, 1, 2.0, 0, 0);
  f.glaze(13.85, 14.3, gy + 0.1, gy + 2.3, FR, 1, 1, -DP + f.gap);
  if (lod < 2) {
    ['2', '1', '4'].forEach((ch, i) => digit(f, ch, 15.4, 6.05 - i * 0.8));
    f.box(S(0x9a9c9e, SURF.metal), 15.0, 16.1, 0.9, 2.0, -DP, -DP + 0.12, false);
    f.box(S(0xfff1d0, SURF.lamp), 13.8, 14.2, G - 0.32, G - 0.25, -1.8, -1.4);
    f.box(S(0x2a2a2a), 12.5, 13.7, gy + 0.04, gy + 0.06, -DP + 0.1, -DP + 0.9);
  }
  const east = wallFacing(k, 1, 0); if (!east) return;
  const e = new F(k, east.e, k.model.base);
  e.flat(NAVY, 0, 5.2, G, 7.2, 0.04); e.flat(PALE, 0, 5.2, 7.2, TOP, 0.04);
  if (lod < 2) e.box(WHITE, 0.4, 5.2, G - 0.25, G + 0.15, -0.4, 0.1, true);
  if (lod < 2) e.box(WHITE, 0, 0.16, G + 0.15, TOP, 0.04, 0.08, false);
  for (const fl of [G, 7.2]) lights(e, east, 2.4, fl + 0.75, 2, 2.0, 0.04, 0.14);
}

export default {
  id: 'osm:way/546353369',
  keepCorrections: true,
  draw(k) {
    D.budget(k, Infinity);
    if (k.mass.part === 0) front(k);
    const side = D.wallsFacing(k, 'E');
    if (k.mass.part === 0) D.casing(k, D.windows(k, side, { where: (o) => o.s > 5.4 && o.s < 20 }), { width: 0.13, closed: true, color: WHITE });
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const w = wallFacing(k, 0, 1); if (!w) return;
    const f = new F(k, w.e, k.model.base);
    f.box(BRICK, PIER, L, -0.3, CEIL, -0.5, 0);
    f.box(BRICK, L - 0.5, L, -0.3, CEIL, -0.9, -0.5);
    f.box(BRICK, 2.2, 5.0, -0.3, G, 0, 0.45);
    f.box(STONE, 6.9, 9.9, -0.3, G, 0, 0.4);
  },
} satisfies Site;
