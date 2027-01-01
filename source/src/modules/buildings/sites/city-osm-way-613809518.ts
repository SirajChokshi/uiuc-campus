import { SURF, at, edgeAB, material, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const mat = (m: string, c: string): Surf => material(m, c, { s: SURF.plain, c: 0x808080 });
const tone = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });

class F {
  e: Edge; L: number; m: MeshBuf; y0: number; lod: number; k: MassSite; fine: boolean;
  constructor(k: MassSite, a: XZ, b: XZ) { this.k = k; this.fine = k.close; this.e = edgeAB(a, b); this.L = this.e.len; this.m = k.m; this.y0 = k.model.base; this.lod = k.lod; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.y0 + y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  r(s0: number, s1: number, y0: number, y1: number, d: number) {
    if (s1 - s0 < 0.005 || y1 - y0 < 0.005) return this;
    if (this.lod > 0) { this.m.relief(this.e, s0, s1, this.y0 + y0, this.y0 + y1, d, true); return this; }
    const w = s1 - s0, h = y1 - y0;
    this.q(s0, s1, y0, y1, d);
    if (d < 0.04) return this;
    if (w >= h * 0.8 || d >= 0.2) { this.flat(s0, s1, y1, 0, d); if (y0 > 1) this.flat(s0, s1, y0, 0, d, -1); }
    if (h >= w * 0.8 || d >= 0.2) this.cheek(s0, y0, y1, 0, d, -1).cheek(s1, y0, y1, 0, d, 1);
    return this;
  }
  c(s: number, w: number, y0: number, y1: number, d: number) { return this.r(s - w / 2, s + w / 2, y0, y1, d); }
  b(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.m.ebox(this.e, s0, s1, this.y0 + y0, this.y0 + y1, o0, o1); return this; }
  q(s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(this.e, s0, s1, this.y0 + y0, this.y0 + y1, s0, this.y0 + y0, o); return this; }
  poly(pts: [number, number][], o: number) { this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this; }
  x(pts: [number, number][], o0: number, o1: number) {
    this.poly(pts, o1);
    if (this.lod > 0 || o1 - o0 < 0.06) return this;
    let cs = 0, cy = 0; for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length], ds = (A[0] + B[0]) / 2 - cs, dy = (A[1] + B[1]) / 2 - cy;
      this.m.faceTo([this.p(A[0], A[1], o0), this.p(B[0], B[1], o0), this.p(B[0], B[1], o1), this.p(A[0], A[1], o1)], this.e.tx * ds, dy, this.e.tz * ds);
    }
    return this;
  }
  disc(s: number, y: number, rx: number, ry: number, o0: number, o1: number, n = 12) {
    n = Math.min(n, this.lod ? 6 : 10);
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([s + Math.cos(t) * rx, y + Math.sin(t) * ry]); }
    return this.x(pts, o0, o1);
  }
  mould(s0: number, s1: number, prof: [number, number][], ext0 = 0, ext1 = 0) {
    const e = this.e;
    for (let i = 0; i < prof.length - 1; i++) {
      const [oa, ya] = prof[i], [ob, yb] = prof[i + 1], dout = yb - ya, dup = oa - ob;
      this.m.faceTo([this.p(s0 - ext0 * oa, ya, oa), this.p(s1 + ext1 * oa, ya, oa), this.p(s1 + ext1 * ob, yb, ob), this.p(s0 - ext0 * ob, yb, ob)], e.nx * dout, dup, e.nz * dout);
    }
    if (!ext0) this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    if (!ext1) this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
    return this;
  }
  side(s0: number, s1: number, prof: [number, number][]) {
    const e = this.e; let co = 0, cy = 0;
    for (const [o, y] of prof) { co += o / prof.length; cy += y / prof.length; }
    this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
    for (let i = 0; i < prof.length; i++) {
      const A = prof[i], B = prof[(i + 1) % prof.length];
      if (A[0] <= 0.001 && B[0] <= 0.001) continue;
      const dout = (A[0] + B[0]) / 2 - co;
      this.m.faceTo([this.p(s0, A[1], A[0]), this.p(s1, A[1], A[0]), this.p(s1, B[1], B[0]), this.p(s0, B[1], B[0])], e.nx * dout, (A[1] + B[1]) / 2 - cy, e.nz * dout);
    }
    return this;
  }
  frame(s0: number, s1: number, y0: number, y1: number, t: number, d: number, sill = true) {
    this.r(s0 - t, s0, y0, y1, d).r(s1, s1 + t, y0, y1, d).r(s0 - t, s1 + t, y1, y1 + t, d);
    if (sill) this.r(s0 - t, s1 + t, y0 - t, y0, d);
    return this;
  }
  arch(curve: [number, number][], t: number, o0: number, o1: number, top?: number) {
    const e = this.e;
    for (let i = 0; i < curve.length - 1; i++) {
      const [a, ya] = curve[i], [b, yb] = curve[i + 1], ta = top ?? ya + t, tb = top ?? yb + t;
      this.poly([[a, ya], [b, yb], [b, tb], [a, ta]], o1);
      if (this.lod > 0) continue;
      this.m.faceTo([this.p(a, ya, o0), this.p(b, yb, o0), this.p(b, yb, o1), this.p(a, ya, o1)], e.tx * (ya - yb), -(b - a), e.tz * (ya - yb));
      if (top === undefined) this.m.faceTo([this.p(a, ta, o0), this.p(b, tb, o0), this.p(b, tb, o1), this.p(a, ta, o1)], e.tx * (yb - ya), b - a, e.tz * (yb - ya));
    }
    return this;
  }
  ledge(s0: number, s1: number, y0: number, y1: number, d: number) {
    this.q(s0, s1, y0, y1, d);
    if (this.lod > 0) return this;
    this.m.faceTo([this.p(s0, y1, 0), this.p(s1, y1, 0), this.p(s1, y1, d), this.p(s0, y1, d)], 0, 1, 0);
    this.m.faceTo([this.p(s0, y0, 0), this.p(s1, y0, 0), this.p(s1, y0, d), this.p(s0, y0, d)], 0, -1, 0);
    return this;
  }
  cheek(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
    this.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * dir, 0, this.e.tz * dir); return this;
  }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, up = 1) {
    this.m.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, up, 0); return this;
  }
  g(s: number, o = 0) { const [x, z] = pt2(this.e, s, o); return this.k.groundY(x, z) - this.y0; }
  text(t: string, s: number, y: number, w: number, h: number, o: number, fg: number, bg: number, serif = false, depth = 0.04, font?: string) {
    if (this.lod > 1) return this;
    this.k.signs.push({ text: t, p: this.p(s, y, o + (this.lod ? 0.06 : 0.03) + depth), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif, lit: false, font,
      bare: { depth, layers: depth && !this.lod ? 3 : 0, markColor: 0xe9e6df, shadow: shade(bg, 0.5) } });
    return this;
  }
  beam(a: [number, number, number], b: [number, number, number], w: number) { this.m.beam(this.p(...a), this.p(...b), w); return this; }
  post(s: number, o: number, y0: number, y1: number, r: number, n = 8) { const [x, z] = pt2(this.e, s, o); this.m.cyl(x, this.y0 + y0, z, r, r, y1 - y0, n, false); return this; }
}

function windows(k: MassSite, f: F): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const w of k.detail.walls) {
    if (w.e.nx * f.e.nx + w.e.nz * f.e.nz < 0.95) continue;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      for (let i = 0; i < p.n; i++) for (let r = 0; r < p.rows; r++) {
        const [x, z] = pt2(w.e, p.a + (i + 0.5) * p.bw, 0);
        out.push([(x - f.e.a[0]) * f.e.tx + (z - f.e.a[1]) * f.e.tz, p.win.w, p.base + r * p.win.floorH + p.win.sill - f.y0, p.win.h]);
      }
    }
  }
  return out;
}

const S: [XZ, XZ] = [[-1175.6, -1124.2], [-1158.9, -1119.2]];
const E: [XZ, XZ] = [[-1158.9, -1119.2], [-1148.4, -1154]];
const STEP = 2.3;
const C = 12.98;
const HW = 3.0;
const TOPA = 3.92;
const CRM = "#d6c6ad";
const N = 7.99;

function bareDoor(k: MassSite, o: MassSite['doors'][number]) {
  if (k.col || (o.kind !== 'flush' && o.kind !== 'stoop')) return;
  const m = k.m, f = m.f, e = o.wall.e, y = o.ground + o.rise, seat = o.seat ?? 0, a = o.s - o.w / 2, b = o.s + o.w / 2;
  const [cx, cz] = pt2(e, o.s, seat), R = o.w / 2 + 1;
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const v0 = m.idx[i], q = v0 * 10;
    if (Math.abs(f[q] - cx) > R || Math.abs(f[q + 2] - cz) > R || f[q + 8] !== 0) continue;
    const sf = m.c[v0 * 4 + 3];
    if (sf !== SURF.lamp && sf !== SURF.metal) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1];
      const s = dx * e.tx + dz * e.tz, out = dx * e.nx + dz * e.nz - seat, h = f[v + 1] - y;
      inside = s > a - 0.14 && s < b + 0.57 && h > -0.02 && h < o.h + 0.14 && out > -0.02 && out < 0.27;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = v0;
  }
}

const BRICK = mat('brick_red', '#9c5a42'), DK = tone(BRICK, 0.86), LT = tone(BRICK, 1.08);
const CR = mat('cast_stone', CRM), CRD = tone(CR, 0.92), CRL = tone(CR, 1.06), CRS = tone(CR, 0.82), OLD = mat('brick_brown', '#8a6a5c');
const BLK: Surf = { s: SURF.metal, c: 0x262628 };
const Y0 = 6.75, Y1 = 10.05, B0 = 6.45, B1 = 10.7;

function glass(k: MassSite, f: F, a: number, z: number, y0: number, y1: number, o: number) {
  const st = k.detail.style;
  k.pane(f.e, a, z, f.y0 + y0, f.y0 + y1, o, { ...(st.ground ?? st).win, frame: BLK.c });
}

function entry(k: MassSite, f: F) {
  const o = k.doors.find((q) => q.main);
  if (o) bareDoor(k, o);
  const back = o?.seat || -1, g = o ? o.ground + o.rise - f.y0 : 0, dw = o ? o.w / 2 : 1.1, hd = g + (o ? o.h : 2.4);
  const a = C - HW, z = C + HW, T = TOPA + 0.05, q = back + 0.08, m = back + 0.12, beam = Math.max(hd + 0.5, 3.12);
  f.use({ s: SURF.concrete, c: 0xa8a398 }).flat(a, z, g + 0.07, back, 0.3);
  glass(k, f, a, C - dw, g, hd, q); glass(k, f, C + dw, z, g, hd, q); glass(k, f, a, z, hd, beam, q); glass(k, f, a, z, beam, T, q);
  f.use(BLK);
  f.q(a, z, beam - 0.14, beam + 0.14, m).q(a, z, hd - 0.03, hd + 0.07, m);
  for (const [p, r] of [[a, C - dw], [C + dw, z]]) f.q(p, r, g, g + 0.14, m);
  for (const s of [a + 0.05, (a + C - dw) / 2, (z + C + dw) / 2, z - 0.05]) f.q(s - 0.045, s + 0.045, g, T, m);
  for (const s of [C - dw, C + dw]) f.q(s - 0.07, s + 0.07, g, T, m);
  if (k.lod === 0) {
    f.q(C - 0.1, C + 0.1, g, hd, m).q(C - dw, C + dw, g, g + 0.28, m).q(C - dw, C + dw, hd - 0.14, hd, m);
    f.q(C - dw, C - dw + 0.1, g, hd, m).q(C + dw - 0.1, C + dw, g, hd, m);
    f.use({ s: SURF.metal, c: 0xa8a8a8 });
    for (const s of [C - 0.16, C + 0.16]) f.b(s - 0.02, s + 0.02, g + 0.8, g + 1.4, m, m + 0.06);
  }
  f.use(CRD).cheek(a + 0.01, g, T, back, 0.2, 1).cheek(z - 0.01, g, T, back, 0.2, -1);
  f.use(CRS).flat(a, z, TOPA, back, 0.2, -1);
  if (k.lod === 0) { f.use({ s: SURF.lamp, c: 0xffd9a0 }); for (const s of [C - 1.6, C + 1.6]) f.flat(s - 0.12, s + 0.12, TOPA - 0.02, -0.6, -0.36, -1); }
}

function portal(k: MassSite, f: F) {
  const a = C - HW, z = C + HW, rx = 1.5, ry = 1.2, sp = TOPA - ry, n = k.lod ? 4 : 8, D = 0.2, head = 4.08;
  const curve: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI - (i / n) * Math.PI / 2; curve.push([a + rx + Math.cos(t) * rx, sp + Math.sin(t) * ry]); }
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 - (i / n) * Math.PI / 2; curve.push([z - rx + Math.cos(t) * rx, sp + Math.sin(t) * ry]); }
  f.use(CR).arch(curve, 0, 0, D, head);
  if (k.lod < 2) {
    const grow = (d: number): [number, number][] => curve.map(([s, y]) => { const cx = s < C ? a + rx : z - rx; return [s + ((s - cx) / rx) * d, y + ((y - sp) / ry) * d]; });
    f.use(CRL).arch(curve, 0.1, D, D + 0.07);
    if (!k.lod) f.use(CRD).arch(grow(0.12), 0.05, D, D + 0.03);
  }
  for (const [p, q] of [[a - 0.7, a], [z, Math.min(f.L, z + 0.9)]]) {
    f.use(CR).r(p, q, -0.5, head, D);
    if (k.lod === 2) continue;
    f.use(CRL).r(p - 0.08, q + 0.08, sp - 0.1, sp + 0.12, D + 0.1).r(p - 0.03, q + 0.03, sp - 0.3, sp - 0.1, D + 0.05);
    f.use(CRD).r(p - 0.03, q + 0.03, -0.5, 0.35, D + 0.05);
  }
  f.use(CRL).r(a - 0.75, f.L, head, head + 0.1, D + 0.08);
  f.use(CR).r(a - 0.7, f.L, head + 0.1, 5.35, 0.08);
  f.use(CRL).r(a - 0.7, C - 2.95, head + 0.1, 5.35, 0.2).r(C + 2.95, f.L, head + 0.1, 5.35, 0.2);
}

function front(k: MassSite, f: F) {
  const D = 0.2, n0 = N - 0.98, n1 = N + 0.98;
  entry(k, f); portal(k, f);
  if (k.lod === 2) return;
  for (const [p, q] of [[0, 0.7], [6.3, n0], [n1, C - HW - 0.7]]) {
    f.use(CR).r(p, q, -0.5, 5.35, D);
    if (!k.lod) f.use(CRD).q(p + 0.16, q - 0.16, 0.6, 4.9, D + 0.01);
  }
  f.use(CR).r(0.7, n1, 5.0, 5.35, D).r(0.7, 6.3, -0.5, 0.6, D);
  f.use(CR).r(0.7, 6.3, 2.6, 2.9, 0.08);
  f.use(BLK);
  for (const s of [2.6, 4.4]) f.q(s - 0.05, s + 0.05, 0.6, 4.9, -0.12);
  f.use(BLK).q(N - 0.75, N + 0.75, -0.3, 2.62, 0.02);
  f.use(CR).r(n0, n1, 2.58, 2.74, 0.08).r(n0, N - 0.75, -0.5, 4.0, 0.1).r(N + 0.75, n1, -0.5, 4.0, 0.1);
  glass(k, f, N - 0.58, N + 0.58, 0.45, 2.42, 0.03);
  if (!k.lod) f.use({ s: SURF.metal, c: 0xb0b0b0 }).r(N + 0.38, N + 0.43, 0.95, 1.45, 0.08);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const f = new F(k, ...S), L = f.L, c0 = L / 2 - 3 * STEP, a = c0 - STEP / 2, z = c0 + 6 * STEP + STEP / 2;
  front(k, f);
  if (k.lod === 2) { f.use(CR).mould(0, L, [[0, 5.35], [0.5, 5.5], [0.5, 5.85], [0, 5.9]], 0.001, 0.001); return; }
  f.use(CR).mould(0, L, [[0, 5.3], [0.3, 5.32], [0.32, 5.5], [0.52, 5.6], [0.55, 5.64], [0.55, 5.8], [0.6, 5.84], [0.6, 5.9], [0, 5.95]]);
  if (k.lod === 0) {
    f.use(CRL);
    for (const s of [0.35, 3.5, 6.65, 9.2, C - 1.3, C + 1.3, 16.6]) f.side(s - 0.08, s + 0.08, [[0.3, 5.36], [0.38, 5.36], [0.52, 5.55], [0.52, 5.62], [0.3, 5.62]]);
  }
  const D = 0.24;
  f.use(BRICK).r(0, L, 5.95, B0, D).r(0, L, B1, 14.1, D).r(0, a, B0, B1, D).r(z, L, B0, B1, D);
  for (let i = 1; i < 7; i++) f.c(a + i * STEP, 0.42, B0, B1, D);
  for (let i = 0; i < 7; i++) {
    const c = c0 + i * STEP, p = c - STEP / 2 + (i ? 0.21 : 0), q = c + STEP / 2 - (i < 6 ? 0.21 : 0);
    f.use(LT).frame(p + 0.12, q - 0.12, B0 + 0.12, B1 - 0.12, 0.12, 0.11);
    f.use(DK).r(c - 0.78, c + 0.78, Y0 - 0.14, Y0, 0.16);
    f.use(BLK).q(c - 0.035, c + 0.035, (Y0 + Y1) / 2, Y1, -0.22);
    if (k.lod === 0) {
      f.use(DK).r(c - 0.72, c + 0.72, Y1, Y1 + 0.24, 0.04).r(c - 0.78, c + 0.78, Y1 + 0.26, Y1 + 0.34, 0.08).r(c - 0.84, c + 0.84, Y1 + 0.36, Y1 + 0.44, 0.1);
    }
  }
  f.use(DK);
  for (const y of [11.1, 11.3, 12.9]) f.b(0, L, y, y + 0.1, D, D + 0.08);
  f.b(0, L, 13.75, 13.9, D, D + 0.1).b(0, L, 13.9, 14.15, -0.3, D + 0.16);
  const P0 = L * 0.28, P1 = L * 0.72;
  f.use(BRICK).b(P0, P1, 14.1, 15.3, -0.35, D);
  f.use(DK).b(P0 - 0.08, P1 + 0.08, 15.3, 15.45, -0.4, D + 0.1).b(P0, P1, 15.05, 15.15, D, D + 0.07);
  f.use(LT);
  for (const s of [0.35, L - 0.35]) { f.b(s - 0.35, s + 0.35, 11.45, 14.45, -0.3, D + 0.08); }
  for (const s of [P0 + 0.25, P1 - 0.25]) f.b(s - 0.3, s + 0.3, 11.45, 15.65, -0.35, D + 0.1);
  f.use(DK);
  for (const s of [0.35, L - 0.35]) f.b(s - 0.4, s + 0.4, 14.45, 14.58, -0.35, D + 0.13);
  for (const s of [P0 + 0.25, P1 - 0.25]) f.b(s - 0.35, s + 0.35, 15.65, 15.78, -0.4, D + 0.15);
  if (k.lod === 0) {
    f.use(tone(BRICK, 0.9)).q(P0 + 0.9, P1 - 0.9, 11.7, 12.7, D + 0.01).q(P0 + 0.9, P1 - 0.9, 14.35, 14.9, D + 0.01);
    f.use(DK);
    for (let s = 1.1; s < L - 1; s += 0.45) f.q(s - 0.1, s + 0.1, 13.6, 13.75, D + 0.06);
  }
  const e = new F(k, ...E);
  e.use(mat('painted_brick', '#a89c90')).q(0, e.L, 12.6, 14.0, 0.02);
  for (const s of [11, 24]) { e.use(tone(OLD, 0.95)).r(s - 0.5, s + 0.5, 5.5, 14.9, 0.4); e.use(tone(OLD, 0.8)).b(s - 0.58, s + 0.58, 14.9, 15.1, -0.4, 0.48); }
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const G1 = mat('brick_brown', '#77685f'), G2 = mat('brick_brown', '#807064'), G3 = mat('brick_brown', '#85776f');
  for (const [p, q] of [[0.8, 10.4], [11.6, 23.4]]) {
    const n = k.lod ? 4 : Math.round((q - p) / 0.5), w = (q - p) / n;
    let lo = 8.4;
    for (let i = 0; i < n; i++) {
      const lo2 = Math.min(9.4, Math.max(7.8, lo + (rnd() - 0.5) * 0.5)), s = p + i * w;
      e.use(G1).poly([[s, lo], [s + w, lo2], [s + w, 12.4], [s, 12.4]], 0.012);
      lo = lo2;
    }
    if (k.lod) continue;
    e.use(G3);
    for (const y of [11.0, 9.7]) for (let s = p + 0.7; s < q - 1.2; s += 1.0) {
      if (rnd() < 0.45) continue;
      const h = 0.4 + rnd() * 0.5;
      e.poly([[s, y], [s + 0.2, y + 0.08], [s + 0.18, y + h], [s + 0.03, y + h - 0.1]], 0.02);
      if (rnd() < 0.5) e.poly([[s + 0.15, y + h - 0.2], [s + 0.6, y + h - 0.16], [s + 0.5, y + h], [s + 0.15, y + h]], 0.02);
    }
    e.use(G2);
    for (let i = 0; i < 26; i++) {
      const s = p + 0.5 + rnd() * (q - p - 1), y = 8.6 + rnd() * 3.5, rx = 0.3 + rnd() * 0.8, ry = 0.15 + rnd() * 0.4;
      e.poly([[s - rx, y], [s - rx * 0.2, y - ry], [s + rx, y - ry * 0.3], [s + rx * 0.4, y + ry]], 0.03);
    }
  }
}

export default { id: 'osm:way/613809518', keepCorrections: true, draw } satisfies Site;
