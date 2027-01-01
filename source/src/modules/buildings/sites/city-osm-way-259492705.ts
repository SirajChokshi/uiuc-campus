import { MODE, SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win } from './_api.ts';

const X0 = 284.5, X1 = 340, Z0 = -869.5, Z1 = -826.5;
const STONE: Surf = { s: SURF.stone, c: 0xd8cfbb };
const DRESS: Surf = { s: SURF.stucco, c: 0xd8cfbb };
const FRIEZE: Surf = { s: SURF.stucco, c: 0xd0c6b0 };
const WHITE: Surf = { s: SURF.plain, c: 0xe9e8e2 };
const ROOF: Surf = { s: SURF.seam, c: 0x858a90 };
const GUTTER: Surf = { s: SURF.metal, c: 0x7d8186 };
const SOFFIT: Surf = { s: SURF.panel, c: 0x8a8076 };
const LOUVRE: Surf = { s: SURF.louver, c: 0x857e74 };
const dim = (f: Surf, k: number): Surf => ({ s: f.s, c: shade(f.c, k) });

const BASE = 2.9, CAP = 7.0;

class Face {
  k: MassSite; e: Edge; y: number; win: Win;
  constructor(k: MassSite, e: Edge, y: number, win: Win) { this.k = k; this.e = e; this.y = y; this.win = win; }
  get lod() { return this.k.lod; }
  p(s: number, h: number, o: number): P3 { return at(this.e, s, this.y + h, o); }
  quad(f: Surf, a: number, b: number, lo: number, hi: number, o: number) {
    if (b - a < 0.005 || hi - lo < 0.005) return;
    this.k.m.paint(f, 0, this.k.gr).wall(this.e, a, b, this.y + lo, this.y + hi, a, lo, o);
  }
  box(f: Surf, a: number, b: number, lo: number, hi: number, o0: number, o1: number, under = true) {
    if (b - a < 0.005 || hi - lo < 0.005) return;
    this.quad(f, a, b, lo, hi, o1);
    if (this.lod > 1) return;
    const m = this.k.m.paint(f), e = this.e;
    m.faceTo([this.p(a, hi, o0), this.p(b, hi, o0), this.p(b, hi, o1), this.p(a, hi, o1)], 0, 1, 0);
    if (under) m.faceTo([this.p(a, lo, o0), this.p(b, lo, o0), this.p(b, lo, o1), this.p(a, lo, o1)], 0, -1, 0);
    if (this.lod > 0 && o1 - o0 < 0.1) return;
    m.faceTo([this.p(a, lo, o0), this.p(a, lo, o1), this.p(a, hi, o1), this.p(a, hi, o0)], -e.tx, 0, -e.tz);
    m.faceTo([this.p(b, lo, o0), this.p(b, lo, o1), this.p(b, hi, o1), this.p(b, hi, o0)], e.tx, 0, e.tz);
  }
  bar(f: Surf, s0: number, h0: number, s1: number, h1: number, w: number, o: number) {
    const L = Math.hypot(s1 - s0, h1 - h0) || 1, ds = (-(h1 - h0) / L) * w / 2, dh = ((s1 - s0) / L) * w / 2;
    this.k.m.paint(f).faceTo([this.p(s0 - ds, h0 - dh, o), this.p(s1 - ds, h1 - dh, o), this.p(s1 + ds, h1 + dh, o), this.p(s0 + ds, h0 + dh, o)], this.e.nx, 0, this.e.nz);
  }
  vbar(f: Surf, s: number, lo: number, hi: number, w: number, o: number, d = 0.06) {
    if (this.lod === 0) this.box(f, s - w / 2, s + w / 2, lo, hi, o - d, o); else this.quad(f, s - w / 2, s + w / 2, lo, hi, o);
  }
  hbar(f: Surf, a: number, b: number, h: number, w: number, o: number, d = 0.06) {
    if (this.lod === 0) this.box(f, a, b, h - w / 2, h + w / 2, o - d, o); else this.quad(f, a, b, h - w / 2, h + w / 2, o);
  }
  arch(f: Surf, c: number, h: number, r0: number, r1: number, o: number, d = 0) {
    const n = this.lod === 0 ? 16 : this.lod === 1 ? 8 : 5, m = this.k.m.paint(f), e = this.e;
    for (let i = 0; i < n; i++) {
      const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n;
      const P = (t: number, r: number, q: number) => this.p(c + Math.cos(t) * r, h + Math.sin(t) * r, q);
      m.faceTo([P(t0, r0, o), P(t0, r1, o), P(t1, r1, o), P(t1, r0, o)], e.nx, 0, e.nz);
      if (d > 0 && this.lod === 0) {
        const tm = (t0 + t1) / 2, cs = Math.cos(tm), sn = Math.sin(tm);
        m.faceTo([P(t0, r0, o - d), P(t1, r0, o - d), P(t1, r0, o), P(t0, r0, o)], -e.tx * cs, -sn, -e.tz * cs);
        m.faceTo([P(t0, r1, o - d), P(t1, r1, o - d), P(t1, r1, o), P(t0, r1, o)], e.tx * cs, sn, e.tz * cs);
      }
    }
  }
  glass(a: number, b: number, lo: number, hi: number, o: number) {
    this.k.pane(this.e, a, b, this.y + lo, this.y + hi, o, this.win, MODE.punched, WHITE);
  }
  sheet(key: string, a: number, b: number, lo: number, hi: number, o: number, c: number, dw: number, dh: number) {
    const w = b - a, h = hi - lo, fr = WHITE.c;
    const id = this.k.kit.id(`campbell-${key}-${w.toFixed(2)}-${h.toFixed(2)}`, { ...this.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 1, rows: 1, trim: fr, trimBits: 0, frame: fr, frameW: 0.04, seed: 3, lit: 1, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: 0.25 });
    const m = this.k.m.paint(WHITE, id, w);
    const part = (s0: number, s1: number, h0: number, h1: number) => m.wall(this.e, s0, s1, this.y + h0, this.y + h1, s0 - a, h0 - lo, o);
    part(a, c - dw, lo, hi); part(c + dw, b, lo, hi); part(c - dw, c + dw, dh, hi);
  }
  unlamp(c: number, door: [number, number, number], d: number) {
    const m = this.k.m, e = this.e, s = c + door[0] / 2 + 0.45, h = door[2] + 1.8;
    for (let i = 0; i < m.nv; i++) {
      const j = i * 10, y = m.f[j + 1] - this.y;
      if (y < h - 0.01 || y > h + 0.37) continue;
      const dx = m.f[j] - e.a[0], dz = m.f[j + 2] - e.a[1], u = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz + d;
      if (Math.abs(u - s) > 0.11 || o < -0.01 || o > 0.26) continue;
      const q = this.p(s, h, -d - 0.05);
      m.f[j] = q[0]; m.f[j + 1] = q[1]; m.f[j + 2] = q[2];
    }
  }
}

function tracery(f: Face, c: number, R: number, r: number, lo: number, spring: number, o: number, door?: [number, number]) {
  const W = 0.13, w = 0.075, near = f.lod < 2;
  f.arch(WHITE, c, spring, R - W, R, o + 0.02, 0.08);
  f.vbar(WHITE, c - R + W / 2, lo, spring, W, o + 0.02, 0.08);
  f.vbar(WHITE, c + R - W / 2, lo, spring, W, o + 0.02, 0.08);
  f.hbar(WHITE, c - R, c + R, spring, 0.16, o + 0.03, 0.08);
  if (!near) return;
  f.arch(WHITE, c, spring, r - 0.1, r, o + 0.01, 0.06);
  const head = door ? door[1] : lo;
  for (const s of [-1, 1]) f.vbar(WHITE, c + s * (r - 0.05), lo, spring, 0.1, o + 0.01);
  f.vbar(WHITE, c, Math.max(lo, head), spring + r - 0.05, w, o);
  const rows = Math.max(2, Math.round((spring - lo) / 0.82));
  for (let i = 1; i < rows; i++) {
    const h = lo + ((spring - lo) * i) / rows;
    if (h > head + 0.15) f.hbar(WHITE, c - r + 0.08, c + r - 0.08, h, w, o);
  }
  if (f.lod === 0) for (const t of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
    f.bar(WHITE, c + Math.cos(t) * (r - 0.05), spring + Math.sin(t) * (r - 0.05), c + Math.cos(t) * (R - 0.08), spring + Math.sin(t) * (R - 0.08), w, o);
  }
}

function pavilion(f: Face, brick: Surf, a: number, b: number, wins: number[], top: number, out: number, wrapA = 0, wrapB = 0) {
  const hw = 0.72, sill = 2.05, head = 6.25, back = 0.03;
  const A = a - wrapA, B = b + wrapB;
  f.quad(STONE, a, b, -0.6, CAP, back);
  f.quad(FRIEZE, a, b, CAP, top, back);
  let s = A;
  const cuts = [...wins.map((c) => [c - hw, c + hw]), [B, B]];
  for (const [c0, c1] of cuts) {
    f.box(STONE, s, c0, -0.6, BASE, 0, out + 0.04, false);
    f.box(brick, s, c0, BASE, CAP, 0, out, false);
    if (f.lod < 2) {
      f.box(DRESS, s - (s === A ? 0.04 * +!!wrapA : 0.03), c0 + (c0 === B ? 0.04 * +!!wrapB : 0.03), CAP - 0.02, CAP + 0.14, 0, out + 0.05);
      f.box(DRESS, s, c0, BASE - 0.12, BASE, 0, out + 0.08);
    }
    if (f.lod === 0) {
      const n = Math.max(1, Math.round((c0 - s) / 2.6));
      for (let i = 0; i < n; i++) {
        const m = s + ((c0 - s) * (i + 0.5)) / n;
        for (const d of [-0.16, 0.16]) f.box(DRESS, m + d - 0.07, m + d + 0.07, CAP + 0.14, top, 0, out + 0.02, false);
      }
    }
    s = c1;
  }
  for (const c of wins) {
    f.glass(c - hw, c + hw, sill, head, back + 0.03);
    if (f.lod === 2) continue;
    const o = back + 0.08;
    f.vbar(WHITE, c, sill, head, 0.09, o);
    for (const t of [1 / 3, 2 / 3]) f.hbar(WHITE, c - hw, c + hw, sill + (head - sill) * t, 0.1, o);
    if (f.lod === 0) {
      const g = back + 0.05, l = c - hw + 0.08, r = c + hw - 0.08;
      f.quad(dim(DRESS, 0.93), l, r, 0.55, sill - 0.2, back + 0.01);
      f.box(DRESS, l, r, 0.5, 0.6, back, g); f.box(DRESS, l, r, sill - 0.25, sill - 0.15, back, g);
      f.box(DRESS, l, l + 0.1, 0.6, sill - 0.25, back, g); f.box(DRESS, r - 0.1, r, 0.6, sill - 0.25, back, g);
    }
  }
}

function downpipe(f: Face, s: number, top: number, o: number, reach: number) {
  if (f.lod > 0) return;
  f.box(GUTTER, s - 0.07, s + 0.07, -0.3, top - 0.9, o, o + 0.12, false);
  f.k.m.paint(GUTTER).beam(f.p(s, top - 0.95, o + 0.06), f.p(s, top - 0.05, reach - 0.25), 0.13);
}

function lobby(f: Face, c: number, hw: number, d: number, top: number, door: [number, number, number]) {
  const g = -d + 0.03, o = g + 0.08, spring = 4.55, head = 7.1;
  const R = hw / 3, dw = door[0] / 2 + 0.1, dh = door[1] + 0.1;
  f.unlamp(c, door, d);
  f.sheet('lobby', c - hw, c + hw, door[2], head, g, c, dw, dh);
  for (let i = -1; i <= 1; i++) {
    const m = c + i * 2 * R, a = m - R, b = m + R;
    if (i === 0) {
      f.quad(WHITE, m - dw, m + dw, -0.5, door[2], g);
      f.hbar(WHITE, m - dw, m + dw, dh + 0.04, 0.12, o + 0.14, 0.2);
      for (const s of [-1, 1]) f.vbar(WHITE, m + s * (dw - 0.02), door[2], dh, 0.16, o + 0.14, 0.2);
    }
    f.quad(dim(DRESS, 0.8), a, b, -0.5, door[2] + 0.12, g + 0.01);
    tracery(f, m, R, Math.max(R * 0.62, door[0] / 2 + 0.12), door[2] + 0.1, spring, o, i === 0 ? [door[0], door[1] + 0.1] : undefined);
    if (f.lod < 2) {
      const r = Math.max(R * 0.62, door[0] / 2 + 0.12);
      for (const q of [-r + 0.05, 0, r - 0.05]) f.vbar(WHITE, m + q, spring + Math.sqrt(R * R - q * q) - 0.08, head, 0.08, o);
      if (i < 1) f.vbar(WHITE, b, spring, head, 0.14, o + 0.02);
    }
  }
  f.hbar(WHITE, c - hw, c + hw, head - 0.06, 0.12, o + 0.02);
  f.box(LOUVRE, c - hw, c + hw, head, top, 0, 0.06);
  if (f.lod === 0) for (let i = 0; i <= 6; i++) f.vbar(dim(LOUVRE, 0.8), c - hw + (i * 2 * hw) / 6, head, top, 0.1, 0.1, 0.05);
  for (const [s, k] of [[c - hw + 0.03, 1], [c + hw - 0.03, -1]]) {
    f.k.m.paint(dim(STONE, 0.9)).faceTo([f.p(s, -0.5, -d), f.p(s, -0.5, 0.2), f.p(s, BASE, 0.2), f.p(s, BASE, -d)], f.e.tx * k, 0, f.e.tz * k);
  }
}

function westEntry(f: Face, brick: Surf, c: number, hw: number, d: number, top: number, door: [number, number, number]) {
  const g = -d + 0.03, o = g + 0.08, R = 1.65, spring = 4.35, head = 7.2;
  const dw = door[0] / 2 + 0.1, dh = door[1] + 0.1;
  f.unlamp(c, door, d);
  f.sheet('west', c - R, c + R, door[2], spring + R, g, c, dw, dh);
  f.hbar(WHITE, c - dw, c + dw, dh + 0.04, 0.12, o + 0.14, 0.2);
  for (const s of [-1, 1]) f.vbar(WHITE, c + s * (dw - 0.02), door[2], dh, 0.16, o + 0.14, 0.2);
  tracery(f, c, R, dw + 0.1, door[2], spring, o, [door[0], dh]);
  const n = f.lod === 0 ? 16 : 6, fill = dim(brick, 0.97);
  for (let i = 0; i < n; i++) {
    const s0 = -R + (2 * R * i) / n, s1 = -R + (2 * R * (i + 1)) / n;
    const H = (s: number) => spring + Math.sqrt(Math.max(0, R * R - s * s));
    f.k.m.paint(fill).faceTo([f.p(c + s0, H(s0), g + 0.02), f.p(c + s1, H(s1), g + 0.02), f.p(c + s1, spring + R + 0.01, g + 0.02), f.p(c + s0, spring + R + 0.01, g + 0.02)], f.e.nx, 0, f.e.nz);
  }
  f.arch(DRESS, c, spring, R, R + 0.38, o + 0.08, 0.14);
  for (const s of [-1, 1]) {
    const a = s < 0 ? c - R - 0.38 : c + R;
    f.box(DRESS, a, a + 0.38, -0.5, spring, -d, o + 0.08, false);
    const b0 = s < 0 ? c - hw : c + R + 0.38, b1 = s < 0 ? c - R - 0.38 : c + hw;
    f.quad(STONE, b0, b1, -0.5, BASE, g);
    const q = c + s * (hw - 0.03);
    f.k.m.paint(dim(STONE, 0.9)).faceTo([f.p(q, -0.5, -d), f.p(q, -0.5, 0.2), f.p(q, BASE, 0.2), f.p(q, BASE, -d)], -f.e.tx * s, 0, -f.e.tz * s);
  }
  f.box(DRESS, c - hw, c + hw, 6.5, 6.65, -d, -d + 0.1);
  f.quad(DRESS, c - hw, c + hw, 6.65, head, -d + 0.04);
  f.quad(FRIEZE, c - hw, c + hw, head, top, 0.03);
  if (f.lod === 0) f.k.signs.push({ text: 'CAMPBELL HALL', p: f.p(c, 6.93, -d + 0.06), nx: f.e.nx, nz: f.e.nz, w: 3.8, h: 0.42, fg: 0x4a4036, bg: DRESS.c, serif: true, lit: false });
}

function roof(k: MassSite, y: number) {
  const m = k.m, over = 1.2, pitch = 0.58, th = 0.22;
  const x0 = X0 - over, x1 = X1 + over, z0 = Z0 - over, z1 = Z1 + over, e = y + th;
  const up = (p: P3[]) => m.paint(ROOF).faceTo(p, 0, 1, 0);
  const P = (x: number, z: number, h: number): P3 => [x, e + h, z];
  const ring: [number, number][] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
  const inner: [number, number][] = [[X0, Z1], [X1, Z1], [X1, Z0], [X0, Z0]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, A = ring[i], B = ring[j], a = inner[i], b = inner[j];
    m.paint(SOFFIT).faceTo([[a[0], y, a[1]], [b[0], y, b[1]], [B[0], y, B[1]], [A[0], y, A[1]]], 0, -1, 0);
    const ed = edgeAB(A, B);
    m.paint(GUTTER).wall(ed, 0, ed.len, y - 0.04, e + 0.02, 0, 0);
  }
  const run = 5.2, rise = run * pitch;
  const rim: [number, number][] = [[x0 + run, z1 - run], [x1 - run, z1 - run], [x1 - run, z0 + run], [x0 + run, z0 + run]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    up([P(...ring[i], 0), P(...ring[j], 0), P(...rim[j], rise), P(...rim[i], rise)]);
    const ed = edgeAB(rim[j], rim[i]);
    m.paint({ s: SURF.metal, c: 0x5d6064 }).wall(ed, 0, ed.len, y, e + rise, 0, 0);
  }
  const hx1 = 315.5, hz0 = -839.6, half = (z1 - hz0) / 2, hr = half * pitch, zc = z1 - half, lift = 0.04;
  const Q = (x: number, z: number, h: number): P3 => [x, e + h + lift, z];
  const r0 = Q(x0 + half, zc, hr), r1 = Q(hx1 - half, zc, hr);
  up([Q(x0, z1, 0), Q(hx1, z1, 0), r1, r0]);
  up([Q(hx1, hz0, 0), Q(x0, hz0, 0), r0, r1]);
  up([Q(x0, hz0, 0), Q(x0, z1, 0), r0]);
  up([Q(hx1, z1, 0), Q(hx1, hz0, 0), r1]);
  if (k.lod < 2) {
    const cap = dim(ROOF, 0.85);
    m.paint({ s: SURF.metal, c: cap.c });
    m.beam(r0, r1, 0.22);
    if (k.lod === 0) {
      for (const [c, r] of [[Q(x0, z1, 0), r0], [Q(hx1, z1, 0), r1], [Q(hx1, hz0, 0), r1]] as [P3, P3][]) m.beam(c, r, 0.18);
      for (const i of [1, 2, 3]) m.beam(P(...ring[i], 0), P(...rim[i], rise), 0.18);
    }
  }
  if (k.lod < 2) {
    m.paint({ s: SURF.metal, c: 0xa9aaa6 });
    m.box(323, y, -861.5, 2.2, 1.3, 1.6); m.box(327.5, y, -861, 1.6, 1.1, 1.6); m.box(318, y, -836.5, 1.4, 1, 1.4);
    m.paint({ s: SURF.metal, c: 0x8d9094 }).cyl(316.5, y, -835, 0.12, 0.06, 9, 6);
  }
}

function main(k: MassSite) {
  const y = k.mass.y0, top = k.mass.y1 - y, brick = k.detail.style.wall;
  const win: Win = { ...k.detail.style.win, frame: WHITE.c };
  roof(k, k.mass.y1);
  const S = new Face(k, edgeAB([X0, Z1], [X1, Z1]), y, win);
  const W = new Face(k, edgeAB([X0, Z0], [X0, Z1]), y, win);
  const doorAt = (f: Face, s: number): [number, number, number] => {
    const d = k.doors.find((o) => o.wall.e.nx * f.e.nx + o.wall.e.nz * f.e.nz > 0.9 && Math.abs(o.s - s) < 1);
    return d ? [d.w, d.ground + d.rise + d.h - y, d.ground + d.rise - y] : [2, 2.6, 0];
  };
  const out = 0.16;
  const l0 = 295.4 - X0, l1 = 306.2 - X0, end = 308.4 - X0;
  pavilion(S, brick, 0, l0, [2.3, 8.4], top, out, out);
  pavilion(S, brick, l1, end, [], top, out);
  S.quad(STONE, l1 + 0.9, end, BASE, CAP, out + 0.02);
  lobby(S, (l0 + l1) / 2, (l1 - l0) / 2, 0.9, top, doorAt(S, (l0 + l1) / 2));
  downpipe(S, 5.3, top, out + 0.04, 1.2);
  const w0 = -839.8 - Z0, r0 = -835.6 - Z0, r1 = -830.8 - Z0, L = Z1 - Z0;
  pavilion(W, brick, w0, r0, [(w0 + r0) / 2], top, out);
  pavilion(W, brick, r1, L, [(r1 + L) / 2], top, out, 0, out);
  westEntry(W, brick, (r0 + r1) / 2, (r1 - r0) / 2, 1.0, top, doorAt(W, (r0 + r1) / 2));
  if (k.lod === 0) {
    const bw = 28.9 / 11;
    for (const i of [3, 7]) downpipe(W, 0.4 + i * bw, top, 0.05, 1.2);
  }
}

function wing(k: MassSite) {
  if (k.lod > 0) return;
  const y = k.mass.y0, top = k.mass.y1 - y, win = k.detail.style.win;
  const S = new Face(k, edgeAB([307, -800.5], [320, -800.5]), y, win);
  for (const s of [3.2, 9.8]) downpipe(S, s, top - 0.3, 0.05, 0.6);
}

export default {
  id: 'osm:way/259492705',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 0) main(k);
    else if (k.mass.part === 1) wing(k);
  },
} satisfies Site;
