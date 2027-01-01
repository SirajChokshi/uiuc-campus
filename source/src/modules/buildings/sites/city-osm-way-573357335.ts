import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xe4ded2 };
const GLASS: Surf = { s: SURF.glass, c: 0x7d8874 };
const FRAME: Surf = { s: SURF.plain, c: 0xe8e4da };
const LOUVER: Surf = { s: SURF.louver, c: 0xd8d4cc };
const DARK: Surf = { s: SURF.plain, c: 0x2e2c2b };
const RIB: Surf = { s: SURF.metal, c: 0xa9a69f };
const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };

type Q = [number, number];

class Pen {
  m: MeshBuf; lod: number; e: Edge; brick: Surf; dim: Surf; deep: Surf;
  constructor(k: MassSite, e: Edge, brick: Surf) {
    this.m = k.m; this.lod = k.lod; this.e = e; this.brick = brick;
    this.dim = { s: brick.s, c: shade(brick.c, 0.82) };
    this.deep = { s: brick.s, c: shade(brick.c, 0.5) };
  }
  p(s: number, y: number, o = 0) { return at(this.e, s, y, o); }
  flat(S: Surf, pts: Q[], o: number) { this.m.paint(S).faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); }
  rect(S: Surf, s0: number, s1: number, y0: number, y1: number, o: number) { this.m.paint(S).wall(this.e, s0, s1, y0, y1, s0, y0, o); }
  box(S: Surf, s0: number, s1: number, y0: number, y1: number, o: number, o0 = 0) {
    if (this.lod === 2 || (this.lod === 1 && o < 0.3)) { this.rect(S, s0, s1, y0, y1, o); return; }
    if (o0 > 0) this.m.paint(S).ebox(this.e, s0, s1, y0, y1, o0, o);
    else this.m.paint(S).relief(this.e, s0, s1, y0, y1, o, this.lod === 1 && o < 0.15);
  }
  slab(S: Surf, pts: Q[], o0: number, o1: number, back = false) {
    this.flat(S, pts, o1);
    const n = pts.length;
    let cs = 0, cy = 0;
    for (const [s, y] of pts) { cs += s / n; cy += y / n; }
    for (let i = 0; i < n; i++) {
      const [a, b] = pts[i], [c, d] = pts[(i + 1) % n];
      const ds = (a + c) / 2 - cs, dy = (b + d) / 2 - cy;
      this.m.faceTo([this.p(a, b, o0), this.p(c, d, o0), this.p(c, d, o1), this.p(a, b, o1)], this.e.tx * ds, dy, this.e.tz * ds);
    }
    if (back) this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o0)), -this.e.nx, 0, -this.e.nz);
  }
  bar(S: Surf, a: Q, b: Q, t: number, o0: number, o1: number) {
    const q: Q[] = [[a[0], a[1]], [b[0], b[1]], [b[0], b[1] + t], [a[0], a[1] + t]];
    if (this.lod) this.flat(S, q, o1); else this.slab(S, q, o0, o1);
  }
  arch(c: number, hw: number, spring: number, rise: number, n = this.lod === 2 ? 1 : this.lod ? 2 : 6): Q[] {
    const R = (hw * hw + rise * rise) / (2 * hw), cx = c - hw + R, end = Math.acos((hw - R) / R);
    const left: Q[] = [];
    for (let i = 0; i <= n; i++) { const t = Math.PI + ((end - Math.PI) * i) / n; left.push([cx + Math.cos(t) * R, spring + Math.sin(t) * R]); }
    left[n] = [c, spring + rise];
    return [...left, ...left.slice(0, n).reverse().map(([s, y]): Q => [2 * c - s, y])];
  }
  ring(S: Surf, c: number, hw: number, spring: number, rise: number, t: number, o0: number, o1: number) {
    const A = this.arch(c, hw, spring, rise), B = this.arch(c, hw + t, spring, rise + t * 1.15);
    for (let i = 0; i < A.length - 1; i++) {
      const q: Q[] = [A[i], A[i + 1], B[i + 1], B[i]];
      this.flat(S, q, o1);
      if (this.lod) continue;
      const ds = (A[i][0] + A[i + 1][0]) / 2 - c, dy = (A[i][1] + A[i + 1][1]) / 2 - spring;
      this.m.faceTo([this.p(...A[i], o0), this.p(...A[i + 1], o0), this.p(...A[i + 1], o1), this.p(...A[i], o1)], -this.e.tx * ds, -dy, -this.e.tz * ds);
      this.m.faceTo([this.p(...B[i], o0), this.p(...B[i + 1], o0), this.p(...B[i + 1], o1), this.p(...B[i], o1)], this.e.tx * ds, dy, this.e.tz * ds);
    }
  }
  lancet(c: number, w: number, y0: number, y1: number, bars = 1, fill: Surf = GLASS, sill = true) {
    const hw = w / 2, rise = Math.min(w * 0.8, (y1 - y0) * 0.45), sp = y1 - rise, t = Math.min(0.12, w * 0.16);
    this.flat(fill, [[c - hw, y0], [c + hw, y0], ...this.arch(c, hw, sp, rise).reverse()], 0.03);
    if (this.lod === 2) return;
    if (this.lod === 1) { this.flat(FRAME, [[c - hw - t, y0], [c + hw + t, y0], ...this.arch(c, hw + t, sp, rise + t).reverse()], 0.015); if (sill) this.rect(STONE, c - hw - 0.2, c + hw + 0.2, y0 - 0.14, y0, 0.1); return; }
    this.ring(FRAME, c, hw, sp, rise, t, 0, 0.09);
    this.box(FRAME, c - hw - t, c - hw, y0, sp, 0.09); this.box(FRAME, c + hw, c + hw + t, y0, sp, 0.09);
    if (!this.lod) {
      this.ring(this.dim, c, hw + t, sp, rise + t * 1.15, 0.16, 0, 0.13);
      this.box(this.dim, c - hw - t - 0.12, c - hw - t, y0, sp, 0.13); this.box(this.dim, c + hw + t, c + hw + t + 0.12, y0, sp, 0.13);
      for (let i = 1; i <= bars; i++) { const y = y0 + ((sp - y0) * i) / (bars + 0.3); this.rect(FRAME, c - hw, c + hw, y - 0.04, y + 0.04, 0.05); }
    }
    if (sill) this.box(STONE, c - hw - t - 0.12, c + hw + t + 0.12, y0 - 0.14, y0, 0.2);
  }
  blind(c: number, w: number, y0: number, y1: number) {
    const hw = w / 2, rise = Math.min(w * 0.75, y1 - y0), sp = y1 - rise;
    if (this.lod === 2) return;
    this.flat(this.dim, [[c - hw, y0], [c + hw, y0], ...this.arch(c, hw, sp, rise).reverse()], 0.02);
    if (this.lod) return;
    this.ring(this.brick, c, hw, sp, rise, 0.18, 0, 0.12);
    if (sp - y0 > 0.05) { this.box(this.brick, c - hw - 0.18, c - hw, y0, sp, 0.12); this.box(this.brick, c + hw, c + hw + 0.18, y0, sp, 0.12); }
  }
  stage(s0: number, s1: number, y0: number, y1: number, o: number, back: number, cap = 0.45) {
    if (this.lod === 2) { this.rect(STONE, s0, s1, y1 - 0.1, y1 + cap * 0.7, o); return; }
    this.box(this.brick, s0, s1, y0, y1, o);
    this.m.paint(STONE);
    const a = s0 - 0.04, b = s1 + 0.04, f = o + 0.05, yb = y1 - 0.12;
    this.rect(STONE, a, b, yb, y1 + 0.04, f);
    this.m.faceTo([this.p(a, y1 + 0.04, f), this.p(b, y1 + 0.04, f), this.p(b, y1 + cap, back), this.p(a, y1 + cap, back)], this.e.nx, 1, this.e.nz);
    if (this.lod === 2) return;
    for (const [s, k] of [[a, -1], [b, 1]]) this.m.faceTo([this.p(s, yb, back), this.p(s, yb, f), this.p(s, y1 + 0.04, f), this.p(s, y1 + cap, back)], this.e.tx * k, 0, this.e.tz * k);
  }
  diaper(s0: number, s1: number, top: (s: number) => number, rows: number, pitch = 0.4) {
    if (this.lod) return;
    const n = Math.floor((s1 - s0) / pitch);
    for (let i = 0; i <= n; i++) for (let r = 0; r < rows; r++) {
      if ((i + r) % 2) continue;
      const s = s0 + i * pitch, y = top(s) - r * pitch * 0.8;
      this.m.paint(this.deep).relief(this.e, s - 0.12, s + 0.12, y - 0.12, y + 0.12, 0.1);
    }
  }
  disc(S: Surf, c: number, y: number, r: number, o: number, n = 10) {
    this.flat(S, Array.from({ length: n }, (_, i): Q => [c + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r]), o);
  }
}

const centre = (r: XZ[]): XZ => [r.reduce((t, p) => t + p[0], 0) / r.length, r.reduce((t, p) => t + p[1], 0) / r.length];
const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.reduce((a, b) => (b.e.nx * nx + b.e.nz * nz > a.e.nx * nx + a.e.nz * nz ? b : a)).e;

function floorOf(k: MassSite) {
  const d = k.model.doors!;
  return d.length ? Math.max(...d.map((o) => o.ground + o.rise)) : k.model.base + 0.8;
}

function front(k: MassSite) {
  const e = facing(k, 0, 1), B = k.model.base, R = k.detail.roof, g = new Pen(k, e, k.detail.style.wall);
  const L = e.len, mid = L / 2, eave = k.mass.y1, peak = R.top, slope = (peak - eave) / mid;
  const lift = 0.6, shoulder = 1.4, knee = eave + lift + shoulder * slope;
  const line = (s: number) => Math.max(knee, peak + lift - Math.abs(s - mid) * slope);
  const floor = floorOf(k), foot = Math.min(k.mass.foot, B) - 0.5;

  for (const side of [-1, 1]) {
    const X = (d: number) => (side < 0 ? d : L - d);
    const lo = (a: number, b: number): [number, number] => (side < 0 ? [a, b] : [L - b, L - a]);
    g.slab(g.brick, [[X(0), eave - 0.05], [X(shoulder), eave - 0.05], [X(shoulder), knee], [X(0), knee]], -0.45, 0.06, true);
    g.slab(g.brick, [[X(shoulder), eave + shoulder * slope - 0.3], [X(mid), peak - 0.3], [X(mid), peak + lift], [X(shoulder), knee]], -0.45, 0.06, true);
    const [a, b] = lo(-0.08, shoulder);
    g.box(STONE, a, b, knee, knee + 0.2, 0.14);
    if (k.lod < 2) k.m.paint(STONE).ebox(e, a, b, knee, knee + 0.2, -0.5, 0.14);
    g.bar(STONE, [X(shoulder), knee], [X(mid), peak + lift], 0.24, -0.5, 0.14);
    if (k.lod < 2) g.diaper(...lo(1.5, mid - 2.8), (s) => line(s) - 0.7, 6);
    const [c0, c1] = lo(-0.15, 0.95);
    g.stage(c0, c1, foot, floor + 2.0, 0.75, 0.45);
    g.stage(c0 + 0.05, c1 - 0.05, floor + 2.0, floor + 4.8, 0.45, 0.2);
    g.stage(c0 + 0.1, c1 - 0.1, floor + 4.8, eave - 0.3, 0.2, 0, 0.3);
    const [d0, d1] = lo(mid - 4.05, mid - 3.45);
    g.stage(d0, d1, foot, floor + 3.2, 0.4, 0.15, 0.35);
    g.box(g.brick, d0 + 0.05, d1 - 0.05, floor + 3.2, line(X(mid - 4.05)) - 0.4, 0.15);
    const [f0, f1] = lo(mid - 3.45, mid - 2.5);
    g.box(g.dim, f0, f1, floor + 4.6, floor + 4.85, 0.1);
  }

  for (const o of k.doors) {
    if (o.wall.e !== e) continue;
    const c = o.s, y = o.ground + o.rise, hw = o.w / 2, head = y + o.h;
    g.box(STONE, c - hw - 0.22, c - hw, y, head, 0.24); g.box(STONE, c + hw, c + hw + 0.22, y, head, 0.24);
    g.box(STONE, c - hw - 0.45, c + hw + 0.45, head, head + 0.32, 0.28);
    const sp = head + 0.32, rise = 1.3;
    g.flat(GLASS, g.arch(c, hw, sp, rise), 0.04);
    g.ring(STONE, c, hw, sp, rise, 0.26, 0, 0.22);
    if (k.lod === 2) continue;
    const band = head + 2.55;
    g.box(STONE, c - 1.35, c + 1.35, band, band + 0.16, 0.16);
    g.box(g.dim, c - 1.3, c + 1.3, band - 0.22, band, 0.08);
    g.blind(c, 1.7, band + 0.16, band + 1.5);
  }
}

function tower(k: MassSite) {
  const B = k.model.base, top = k.mass.y1, floor = floorOf(k), foot = Math.min(k.mass.foot, B) - 0.5;
  const nave = k.model.masses.find((q) => q.part === 0)!, nd = k.model.detail![k.model.masses.indexOf(nave)];
  const S = facing(k, 0, 1);
  const fe = nd.walls.find((w) => w.e.nz > 0.9)!.e;
  const out = (S.a[0] - fe.a[0]) * fe.nx + (S.a[1] - fe.a[1]) * fe.nz;

  if (k.lod < 2) {
    k.m.paint(STONE).sweep(k.mass.poly[0], [[0, top - 0.3], [0.14, top - 0.22], [0.14, top + 0.02], [-0.3, top + 0.06]]);
    k.m.paint({ s: k.detail.style.wall.s, c: shade(k.detail.style.wall.c, 0.8) }).sweep(k.mass.poly[0], [[0, top - 0.75], [0.07, top - 0.7], [0.07, top - 0.3]]);
  }

  for (const w of k.detail.walls) {
    const e = w.e, g = new Pen(k, e, k.detail.style.wall), L = e.len, c = L / 2;
    if (e.nz > 0.9) {
      const hw = 0.95, sp = floor + 3.0, rise = 1.55;
      g.flat(GLASS, [[c - hw, floor + 0.2], [c + hw, floor + 0.2], ...g.arch(c, hw, sp, rise).reverse()], 0.03);
      if (k.lod < 2) {
        for (let i = 1; i <= 3; i++) g.rect(FRAME, c - hw, c + hw, floor + 0.2 + i * 0.95 - 0.05, floor + 0.2 + i * 0.95 + 0.05, 0.05);
        g.ring(g.dim, c, hw, sp, rise, 0.3, 0, 0.3);
        g.ring(g.brick, c, hw + 0.3, sp, rise + 0.345, 0.3, 0, 0.42);
        for (const sd of [-1, 1]) {
          const r = (a: number, b: number): [number, number] => (sd < 0 ? [c - b, c - a] : [c + a, c + b]);
          g.box(g.dim, ...r(hw, hw + 0.3), floor, sp, 0.3);
          g.box(g.brick, ...r(hw + 0.3, hw + 0.6), floor, sp, 0.42);
          g.box(g.brick, ...r(hw + 0.25, hw + 0.7), sp - 0.5, sp, 0.5);
          const A = g.arch(c, hw + 0.6, sp, rise + 0.69), half = (A.length - 1) / 2;
          const gw = hw + 0.7, g0 = sp + 0.8, g1 = sp + rise + 1.7;
          const G = (s: number) => g1 - (Math.abs(s - c) / gw) * (g1 - g0);
          for (let i = sd < 0 ? 0 : half; i < (sd < 0 ? half : 2 * half); i++) {
            const [a, b] = [A[i], A[i + 1]];
            g.flat(g.brick, [a, b, [b[0], G(b[0])], [a[0], G(a[0])]], 0.42);
          }
          g.rect(g.brick, ...r(hw + 0.6, gw), sp, G(c + sd * (hw + 0.6)), 0.42);
          g.bar(STONE, [c + sd * (gw + 0.08), G(c + sd * (gw + 0.08))], [c, g1], 0.75, 0, 0.54);
          if (!k.lod) k.m.paint(g.brick).faceTo([g.p(c + sd * gw, sp, 0), g.p(c + sd * gw, sp, 0.42), g.p(c + sd * gw, g0, 0.42), g.p(c + sd * gw, g0, 0)], e.tx * sd, 0, e.tz * sd);
        }
      } else {
        g.flat(STONE, [[c - 1.7, sp + 0.8], [c + 1.7, sp + 0.8], [c, sp + rise + 2.4]], 0.02);
      }
      const t0 = B + 9.5;
      g.box(STONE, c - 1.6, c + 1.6, t0 - 0.18, t0, 0.22);
      g.diaper(c - 1.4, c + 1.4, () => t0 - 0.45, 2);
      g.lancet(c, 0.5, t0, t0 + 3.0, 2, GLASS, false);
      g.lancet(c - 0.95, 0.42, t0, t0 + 2.3, 1, GLASS, false);
      g.lancet(c + 0.95, 0.42, t0, t0 + 2.3, 1, GLASS, false);
      const u0 = B + 13.6;
      g.box(STONE, c - 0.95, c + 0.95, u0 - 0.16, u0, 0.2);
      g.lancet(c - 0.42, 0.42, u0, u0 + 1.5, 0, GLASS, false);
      g.lancet(c + 0.42, 0.42, u0, u0 + 1.5, 0, GLASS, false);
      for (const sd of [-1, 1]) {
        const r = (wd: number, ext: number): [number, number] => (sd < 0 ? [-ext, wd] : [L - wd, L + ext]);
        g.stage(...r(0.85, 0.5), foot, B + 6.6, 0.55, 0.32, 0.6);
        g.stage(...r(0.8, 0.32), B + 6.6, B + 10.4, 0.32, 0.16, 0.55);
        g.stage(...r(0.75, 0.16), B + 10.4, B + 13.9, 0.16, 0, 0.5);
        if (k.lod < 2) g.box(STONE, ...r(0.9, 0.55), foot, floor + 0.25, 0.6);
      }
      continue;
    }
    if (e.nz < -0.9) {
      continue;
    }
    const east = e.nx > 0, X = (d: number) => (east ? d : L - d);
    const r = (a: number, b: number): [number, number] => (east ? [a, b] : [L - b, L - a]);
    const wc = X(out * 0.58);
    g.lancet(wc, 0.6, floor + 1.0, B + 5.3, 2);
    g.lancet(wc, 0.6, B + 6.8, B + 9.3, 1);
    g.lancet(wc, 0.55, B + 10.6, B + 12.6, 1);
    g.lancet(c - 0.42, 0.42, B + 13.6, B + 15.1, 0);
    g.lancet(c + 0.42, 0.42, B + 13.6, B + 15.1, 0);
    if (k.lod < 2) for (const y of [B + 6.2, B + 10.1]) g.box(STONE, ...r(0.6, out), y, y + 0.16, 0.1);
    g.stage(...r(-0.5, 0.7), foot, B + 6.6, 0.5, 0.32, 0.6);
    g.stage(...r(-0.3, 0.65), B + 6.6, B + 10.4, 0.32, 0.16, 0.55);
    g.stage(...r(-0.15, 0.6), B + 10.4, B + 13.9, 0.16, 0, 0.5);
  }
}

function belfry(k: MassSite) {
  const y0 = k.mass.y0, y1 = k.mass.y1, C = centre(k.mass.poly[0]), brick = k.detail.style.wall;
  const slate: Surf = { s: SURF.slate, c: 0x5f5b57 };
  for (const w of k.detail.walls) {
    const e = w.e, g = new Pen(k, e, brick), L = e.len, c = L / 2, main = L > 2;
    const rise = main ? 3.6 : 2.2, apex = y1 + rise;
    g.slab(brick, [[0, y1 - 0.02], [L, y1 - 0.02], [c, apex]], -0.35, 0.02, true);
    const A = g.p(-0.12, y1 - 0.1, 0.22), Bp = g.p(L + 0.12, y1 - 0.1, 0.22), T = g.p(c, apex + 0.12, 0.22);
    const back = (p: P3, d: number): P3 => [p[0] - e.nx * d, p[1], p[2] - e.nz * d];
    const Tb: P3 = [C[0] + (T[0] - C[0]) * 0.3, apex - 0.3, C[1] + (T[2] - C[1]) * 0.3];
    k.m.paint(slate);
    k.m.faceTo([A, T, Tb, back(A, 1.6)], -e.tx, 1, -e.tz);
    k.m.faceTo([Bp, T, Tb, back(Bp, 1.6)], e.tx, 1, e.tz);
    if (k.lod === 2) {
      if (main) g.rect(LOUVER, c - 0.65, c + 0.65, y0 + 0.3, y1, 0.04);
      continue;
    }
    g.bar(DARK, [-0.12, y1 - 0.25], [c, apex - 0.05], 0.25, 0, 0.24);
    g.bar(DARK, [L + 0.12, y1 - 0.25], [c, apex - 0.05], 0.25, 0, 0.24);
    if (main) {
      const hw = 0.65, sp = y1 - 0.5, r = 1.05;
      g.flat(FRAME, [[c - hw, y0 + 0.25], [c + hw, y0 + 0.25], ...g.arch(c, hw, sp, r).reverse()], 0.03);
      g.rect(LOUVER, c - hw + 0.1, c + hw - 0.1, y0 + 0.35, sp - 0.1, 0.05);
      if (!k.lod) {
        for (let y = y0 + 0.5; y < sp - 0.15; y += 0.24) g.rect(DARK, c - hw + 0.1, c + hw - 0.1, y, y + 0.07, 0.06);
        g.rect(FRAME, c - 0.05, c + 0.05, y0 + 0.3, sp, 0.08);
        g.ring(g.dim, c, hw, sp, r, 0.2, 0, 0.12);
        g.box(g.dim, c - hw - 0.2, c - hw, y0 + 0.25, sp, 0.12); g.box(g.dim, c + hw, c + hw + 0.2, y0 + 0.25, sp, 0.12);
        for (const [ds, dy] of [[-0.95, 0.3], [0.95, 0.3], [-0.7, 0.9], [0.7, 0.9], [-0.6, 1.6], [0.6, 1.6], [-0.3, 2.2], [0.3, 2.2], [0, 2.7], [-0.45, 0.75], [0.45, 0.75]])
          k.m.paint(g.deep).relief(e, c + ds - 0.1, c + ds + 0.1, y1 + dy - 0.1, y1 + dy + 0.1, 0.08);
      }
      g.disc(g.deep, c, y1 + 1.35, 0.42, 0.05);
      g.disc(GLASS, c, y1 + 1.35, 0.3, 0.07);
    } else {
      g.blind(c, 0.55, y0 + 1.2, y1 + 0.5);
      g.box(STONE, c - 0.4, c + 0.4, y0 + 1.6, y0 + 1.85, 0.16);
      g.box(STONE, c - 0.4, c + 0.4, y0 + 3.1, y0 + 3.35, 0.16);
    }
  }
}

function spire(k: MassSite) {
  const R = k.detail.roof, C = centre(k.mass.poly[0]), tip = R.top, m = k.m;
  if (k.lod < 2) {
    m.paint(RIB);
    for (const [x, z] of k.mass.poly[0]) m.beam([x, R.eave, z], [C[0], tip, C[1]], k.lod ? 0.16 : 0.11);
  }
  m.paint(WHITE);
  m.cyl(C[0], tip - 1.2, C[1], 0.3, 0.2, 1.7, 8);
  m.box(C[0], tip + 0.4, C[1], 0.24, 1.9, 0.24);
  m.box(C[0], tip + 1.5, C[1], 1.3, 0.24, 0.24, 1, 0, 0);
}

export default {
  id: 'osm:way/573357335',
  style(st, { mass }) {
    st.bands = false;
    if (mass.part === 2 || mass.part === 3) { st.cornice = 0; st.trimGiven = false; st.plinthH = 0; }
  },
  draw(k) {
    if (k.model.masses.length < 5) return;
    switch (k.mass.part) {
      case 0: front(k); break;
      case 2: tower(k); break;
      case 3: belfry(k); break;
      case 4: spire(k); break;
    }
  },
} satisfies Site;
