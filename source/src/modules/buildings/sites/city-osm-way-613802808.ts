import { SURF, TRIM, at, shade, type City, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf } from './_api.ts';

const C = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const tone = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });
type Q = [number, number];

class F {
  e: Edge; L: number; m: MeshBuf; y0: number; lod: number;
  constructor(k: MassSite, e: Edge) { this.e = e; this.L = e.len; this.m = k.m; this.y0 = k.model.base; this.lod = k.lod; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.y0 + y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  q(s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(this.e, s0, s1, this.y0 + y0, this.y0 + y1, s0, this.y0 + y0, o); return this; }
  h(s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { this.m.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, up, 0); return this; }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number) { this.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * d, 0, this.e.tz * d); return this; }
  b(s0: number, s1: number, y0: number, y1: number, o1: number, o0 = 0, skip = 0, keep = false) {
    if (s1 - s0 < 0.004 || y1 - y0 < 0.004) return this;
    this.q(s0, s1, y0, y1, o1);
    if (this.lod > 0 && !keep) return this;
    if (!(skip & 1)) this.side(s0, y0, y1, o0, o1, -1);
    if (!(skip & 2)) this.side(s1, y0, y1, o0, o1, 1);
    if (!(skip & 4)) this.h(s0, s1, y1, o0, o1, 1);
    if (!(skip & 8)) this.h(s0, s1, y0, o0, o1, -1);
    return this;
  }
  c(s: number, w: number, y0: number, y1: number, o1: number, o0 = 0, skip = 0, keep = false) { return this.b(s - w / 2, s + w / 2, y0, y1, o1, o0, skip, keep); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    this.b(s0, s1, y0, y1, o1, o0, 0, true);
    this.m.faceTo([this.p(s0, y0, o0), this.p(s1, y0, o0), this.p(s1, y1, o0), this.p(s0, y1, o0)], -this.e.nx, 0, -this.e.nz);
    return this;
  }
  frame(s0: number, s1: number, y0: number, y1: number, t: number, o1: number, o0 = 0) {
    if (this.lod > 0) return this;
    this.b(s0, s1, y0, y0 + t, o1, o0).b(s0, s1, y1 - t, y1, o1, o0);
    return this.b(s0, s0 + t, y0 + t, y1 - t, o1, o0, 12).b(s1 - t, s1, y0 + t, y1 - t, o1, o0, 12);
  }
  poly(pts: Q[], o: number) { this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this; }
  x(pts: Q[], o0: number, o1: number) {
    this.poly(pts, o1);
    if (this.lod > 0) return this;
    let cs = 0, cy = 0;
    for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length], ds = (A[0] + B[0]) / 2 - cs, dy = (A[1] + B[1]) / 2 - cy;
      this.m.faceTo([this.p(A[0], A[1], o0), this.p(B[0], B[1], o0), this.p(B[0], B[1], o1), this.p(A[0], A[1], o1)], this.e.tx * ds, dy, this.e.tz * ds);
    }
    return this;
  }
}


const CREAM = C(0xd8cbae, SURF.dressed), CREAM_D = tone(CREAM, 0.86), CREAM_L = tone(CREAM, 1.05), CARVE = C(0xbfae8c, SURF.dressed), CARVE_D = tone(CARVE, 0.6);
const IRON = C(0x24272b, SURF.metal), LEDGE = C(0x2c2f33, SURF.metal), FIXTURE = C(0x4a4644, SURF.metal), CONDUIT = C(0x8c8a86, SURF.metal);

function arrange(city: City, model: Model) {
  for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    p.win = { ...p.win, w: 2.7, h: 2.9, sill: 0.35, group: 1, cols: 3, rows: 1, trimBits: p.win.trimBits & ~TRIM.rail, frameW: 0.08, barred: true };
    p.id = city.addStyle(p.win);
  }
}

function dentils(f: F, s0: number, s1: number, y: number, o: number) {
  f.use(CREAM_L).b(s0, s1, y, y + 0.07, o + 0.07, o, 3).b(s0, s1, y + 0.2, y + 0.27, o + 0.07, o, 3);
  if (f.lod) { f.use(CREAM_D).q(s0, s1, y + 0.07, y + 0.2, o + 0.03); return; }
  f.use(tone(CREAM, 0.78)).q(s0, s1, y + 0.07, y + 0.2, o + 0.005);
  const n = Math.max(1, Math.round((s1 - s0) / 0.22)), pitch = (s1 - s0) / n;
  f.use(CREAM_L);
  for (let i = 0; i < n; i++) f.c(s0 + (i + 0.5) * pitch, pitch * 0.58, y + 0.07, y + 0.2, o + 0.06, o, 12);
}

function tablet(f: F, s0: number, s1: number, y0: number, y1: number, o: number, t = 0.1) {
  if (f.lod) return;
  f.use(CREAM_D).q(s0 + t, s1 - t, y0 + t, y1 - t, o + 0.006);
  f.use(CREAM_L).frame(s0, s1, y0, y1, t, o + 0.05, o);
}

function number115(f: F, c: number, y: number, o: number) {
  const h = 0.32, t = 0.055, d = o + 0.04;
  f.use(C(0x9a8a6c, SURF.dressed));
  for (const s of [c - 0.32, c - 0.06]) f.c(s, t, y, y + h, d, o).b(s - 0.08, s - t / 2, y + h - 0.08, y + h - 0.03, d, o, 2);
  const s = c + 0.16, r = s + 0.19, m = y + h * 0.52;
  f.b(s, r, y + h - t, y + h, d, o).b(s, s + t, m, y + h - t, d, o, 12).b(s, r, m - t / 2, m + t / 2, d, o);
  f.b(r - t, r, y + t, m - t / 2, d, o, 12).b(s, r, y, y + t, d, o);
}

function console_(f: F, c: number, y0: number, y1: number) {
  const H = y1 - y0, o = 0.14;
  f.use(CARVE);
  if (f.lod) { f.poly([[c - 0.08, y0], [c + 0.08, y0], [c + 0.2, y1], [c - 0.2, y1]], o + 0.1); return; }
  const neck = y1 - 0.36;
  f.x([[c - 0.11, y0], [c + 0.11, y0], [c + 0.22, neck], [c - 0.22, neck]], o, o + 0.13);
  f.x([[c - 0.22, neck - 0.02], [c + 0.22, neck - 0.02], [c + 0.26, neck + 0.1], [c - 0.26, neck + 0.1]], o, o + 0.16);
  const head: Q[] = [];
  for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; head.push([c + Math.cos(t) * 0.16, y1 - 0.17 + Math.sin(t) * 0.17]); }
  f.x(head, o, o + 0.22);
  f.use(tone(CARVE, 1.08)).x([[c - 0.07, y1 - 0.27], [c + 0.07, y1 - 0.27], [c + 0.08, y1 - 0.1], [c - 0.08, y1 - 0.1]], o + 0.22, o + 0.26);
  f.use(CARVE_D);
  f.q(c - 0.06, c - 0.02, y1 - 0.17, y1 - 0.14, o + 0.265).q(c + 0.02, c + 0.06, y1 - 0.17, y1 - 0.14, o + 0.265);
  f.q(c - 0.012, c + 0.012, y0 + 0.15, neck - 0.12, o + 0.135);
  const n = Math.floor((H - 0.7) / 0.2);
  for (let i = 0; i < n; i++) {
    const y = y0 + 0.2 + i * 0.2, hw = 0.09 + (0.09 * (y - y0)) / (neck - y0);
    f.poly([[c, y], [c + hw, y + 0.1], [c + hw, y + 0.14], [c, y + 0.05]], o + 0.136);
    f.poly([[c, y], [c, y + 0.05], [c - hw, y + 0.14], [c - hw, y + 0.1]], o + 0.136);
  }
}

function draw(k: MassSite) {
  const w = k.detail.walls.find((q) => q.front && !q.ring);
  if (!w) return;
  const f = new F(k, w.e), L = f.L, c = L / 2, top = k.top - k.model.base;
  const g0 = c - 1.35, g1 = c + 1.35, sill = 3.95, head = 6.85;
  const pl = g0 - 0.32, pr = g1 + 0.32, PW = 0.64;
  const O = 0.12, P = 0.26;
  const D1 = 7.95, D2 = top - 0.45, SIDE = 7.6;

  f.use(CREAM);
  f.b(g0, g1, head, top, O, 0, 3, k.lod < 2);
  f.b(0, pl, SIDE, top, O, 0, 2, k.lod < 2).b(pr, L, SIDE, top, O, 0, 1, k.lod < 2);
  f.b(0, 0.26, sill, SIDE, O, 0, 12);
  for (const p of [pl, pr]) {
    f.use(CREAM).c(p, PW - 0.1, sill, head - 0.25, 0.14, 0, 12, k.lod < 2);
    if (k.lod === 2) f.c(p, PW, head - 0.25, top + 0.3, P);
    else f.box(p - PW / 2, p + PW / 2, head - 0.25, top + 0.22, -0.3, P);
  }
  if (k.lod === 2) return;
  f.use(CREAM_L).b(0, L, top - 0.12, top + 0.03, O + 0.08, -0.32, 0, true);
  for (const p of [pl, pr]) {
    f.use(CREAM_L).c(p, PW + 0.1, top + 0.12, top + 0.22, P + 0.06, -0.3, 0, true).c(p, PW + 0.18, top + 0.22, top + 0.36, P + 0.1, -0.36, 0, true);
    if (k.lod === 0) f.m.faceTo([f.p(p - PW / 2 - 0.09, top + 0.22, -0.36), f.p(p + PW / 2 + 0.09, top + 0.22, -0.36), f.p(p + PW / 2 + 0.09, top + 0.36, -0.36), f.p(p - PW / 2 - 0.09, top + 0.36, -0.36)], -f.e.nx, 0, -f.e.nz);
    dentils(f, p - PW / 2 - 0.03, p + PW / 2 + 0.03, D1 + 0.12, P);
    tablet(f, p - 0.2, p + 0.2, head - 0.1, D1, P, 0.07);
    tablet(f, p - 0.2, p + 0.2, D1 + 0.52, top, P, 0.07);
  }
  f.use(CREAM_L).b(g0, g1, head, head + 0.1, O + 0.06, O, 3);
  tablet(f, g0 + 0.1, g1 - 0.1, head + 0.2, D1 - 0.1, O, 0.08);
  dentils(f, g0, g1, D1, O);
  tablet(f, g0 + 0.14, g1 - 0.14, D1 + 0.42, D2 - 0.14, O, 0.12);
  dentils(f, g0, g1, D2, O);
  for (const [a, b] of [[0, pl - PW / 2], [pr + PW / 2, L]]) {
    dentils(f, a, b, SIDE, O);
    dentils(f, a, b, D2, O);
    tablet(f, a + 0.14, b - 0.14, SIDE + 0.45, D2 - 0.16, O, 0.1);
  }
  console_(f, pl, sill + 0.6, head - 0.27);
  console_(f, pr, sill + 0.6, head - 0.27);

  f.use(LEDGE).b(0.05, L - 0.05, sill - 0.1, sill, 0.5, 0, 0, true);
  f.use(C(0x262b33, SURF.panel)).b(0.2, L - 0.2, 3.3, sill - 0.1, 0.04, 0, 12);
  if (k.lod) return;
  number115(f, c, head + 0.44, O + 0.006);
  f.use(IRON);
  for (const s of [c - 0.45, c + 0.45]) f.c(s, 0.1, sill, head, 0.02, -0.16, 12);
  f.b(g0, g1, sill, sill + 0.08, 0.02, -0.16, 11).b(g0, g1, head - 0.08, head, 0.02, -0.16, 7);
  f.b(g0, g0 + 0.07, sill, head, 0.02, -0.16, 13).b(g1 - 0.07, g1, sill, head, 0.02, -0.16, 14);
  for (const s of [(0.26 + pl - PW / 2) / 2, (pr + PW / 2 + L) / 2]) {
    f.use(FIXTURE).c(s, 0.2, 5.2, 6.3, 0.14);
    f.use(C(0x6a6662, SURF.metal)).c(s, 0.08, 5.25, 6.25, 0.17, 0.14);
    f.use(CONDUIT).c(s, 0.03, sill, 5.2, 0.05, 0, 12);
  }
}

export default { id: 'osm:way/613802808', arrange, draw } satisfies Site;
