import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type XZ } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeece6 };
const GLASS: Surf = { s: SURF.glass, c: 0x4a565c };
const STONE: Surf = { s: SURF.dressed, c: 0xd6cfc0 };
const ROOF: Surf = { s: SURF.shingle, c: 0x74777a };
const DARK: Surf = { s: SURF.plain, c: 0x2c2c2c };
const CONC: Surf = { s: SURF.concrete, c: 0xb5b0a6 };
const LOUVER: Surf = { s: SURF.siding, c: 0xeeece6 };
const CROSS: Surf = { s: SURF.plain, c: 0x5a5650 };
const PANEL: Surf = { s: SURF.plain, c: 0xd9d6cf };
const VENT: Surf = { s: SURF.louver, c: 0x6e6b66 };

type Q = [number, number];

class Pen {
  m: MeshBuf; lod: number; e: Edge; brick: Surf;
  constructor(k: MassSite, e: Edge, brick: Surf = k.detail.style.wall) { this.m = k.m; this.lod = k.lod; this.e = e; this.brick = brick; }
  p(s: number, y: number, o = 0) { return at(this.e, s, y, o); }
  flat(S: Surf, pts: Q[], o: number) { this.m.paint(S).faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); }
  rect(S: Surf, s0: number, s1: number, y0: number, y1: number, o: number) { this.m.paint(S).wall(this.e, s0, s1, y0, y1, s0, y0, o); }
  box(S: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (this.lod && o < 0.3) this.rect(S, s0, s1, y0, y1, o); else this.m.paint(S).relief(this.e, s0, s1, y0, y1, o);
  }
  arc(c: number, r: number, y: number, ry = r): Q[] {
    const n = this.lod === 2 ? 2 : this.lod ? 4 : 10;
    return Array.from({ length: n + 1 }, (_, i): Q => [c + Math.cos((i / n) * Math.PI) * r, y + Math.sin((i / n) * Math.PI) * ry]);
  }
  shape(S: Surf, c: number, r: number, y0: number, sp: number, o: number) { this.flat(S, [[c - r, y0], [c + r, y0], ...this.arc(c, r, sp)], o); }
  ring(S: Surf, A: Q[], B: Q[], d: number, c: Q, closed = false) {
    const e = this.e, n = closed ? A.length : A.length - 1;
    this.m.paint(S);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % A.length, P = (q: Q, o: number) => this.p(q[0], q[1], o);
      this.m.faceTo([P(A[i], d), P(A[j], d), P(B[j], d), P(B[i], d)], e.nx, 0, e.nz);
      const ds = (A[i][0] + A[j][0]) / 2 - c[0], dy = (A[i][1] + A[j][1]) / 2 - c[1];
      this.m.faceTo([P(A[i], 0), P(A[j], 0), P(A[j], d), P(A[i], d)], -e.tx * ds, -dy, -e.tz * ds);
      this.m.faceTo([P(B[i], 0), P(B[j], 0), P(B[j], d), P(B[i], d)], e.tx * ds, dy, e.tz * ds);
    }
  }
  win(c: number, w: number, y0: number, y1: number, fill: Surf = GLASS, frame: Surf = WHITE) {
    const r = w / 2, sp = y1 - r, t = 0.07;
    if (this.lod < 2) this.shape(frame, c, r + t, y0, sp, 0.02);
    this.shape(fill, c, r, y0, sp, 0.04);
    if (this.lod === 2) return;
    if (fill === GLASS) this.rect(frame, c - r, c + r, (y0 + sp) / 2, (y0 + sp) / 2 + 0.07, 0.06);
    this.box(STONE, c - r - 0.2, c + r + 0.2, y0 - 0.13, y0, this.lod ? 0.14 : 0.22);
    if (!this.lod) {
      const hood = { s: this.brick.s, c: shade(this.brick.c, 0.82) }, i = r + t, o = i + 0.2;
      this.ring(hood, [[c + i, y0], ...this.arc(c, i, sp), [c - i, y0]], [[c + o, y0], ...this.arc(c, o, sp), [c - o, y0]], 0.16, [c, sp - 0.01]);
    }
  }
  oval(S: Surf, c: number, y: number, rx: number, ry: number, o: number) {
    const n = this.lod ? 8 : 20;
    this.flat(S, Array.from({ length: n }, (_, i): Q => [c + Math.cos((i / n) * 6.2832) * rx, y + Math.sin((i / n) * 6.2832) * ry]), o);
  }
  bar(S: Surf, a: Q, b: Q, t: number, o: number) {
    this.flat(S, [a, b, [b[0], b[1] + t], [a[0], a[1] + t]], o);
    if (!this.lod) this.m.faceTo([this.p(a[0], a[1], 0), this.p(b[0], b[1], 0), this.p(b[0], b[1], o), this.p(a[0], a[1], o)], 0, -1, 0);
  }
}

const mid = (r: XZ[]): XZ => [r.reduce((t, p) => t + p[0], 0) / r.length, r.reduce((t, p) => t + p[1], 0) / r.length];
const face = (k: MassSite, nx: number, nz: number) => k.detail.walls.reduce((a, b) => (b.e.nx * nx + b.e.nz * nz > a.e.nx * nx + a.e.nz * nz ? b : a)).e;
const grow = (r: XZ[], f: number): XZ[] => { const c = mid(r); return r.map(([x, z]) => [c[0] + (x - c[0]) * f, c[1] + (z - c[1]) * f]); };
function frustum(m: MeshBuf, S: Surf, a: XZ[], y0: number, b: XZ[], y1: number) {
  const c = mid(a); m.paint(S);
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    m.faceTo([[a[i][0], y0, a[i][1]], [a[j][0], y0, a[j][1]], [b[j][0], y1, b[j][1]], [b[i][0], y1, b[i][1]]], (a[i][0] + a[j][0]) / 2 - c[0], y1 > y0 ? 0.5 : 0, (a[i][1] + a[j][1]) / 2 - c[1]);
  }
}
function cornice(k: MassSite, y: number, h = 0.4, o = 0.25) {
  if (k.lod === 2) return;
  if (k.lod) { k.m.paint(WHITE).sweep(k.mass.poly[0], [[0, y - h], [o * 0.5, y - h], [o, y - h * 0.4], [o, y], [0, y]]); return; }
  k.m.paint(WHITE).sweep(k.mass.poly[0], [[0, y - h], [0.08, y - h], [0.08, y - h * 0.7], [o * 0.55, y - h * 0.7], [o * 0.55, y - h * 0.45], [o, y - h * 0.3], [o, y], [0, y]]);
}

const porchDoor = (ds: Door[]) => ds.find((o) => o.src.name === 'Sanctuary entrance');
const hallDoor = (ds: Door[]) => ds.find((o) => o.src.name === 'Portico entrance');

function porch(k: MassSite, o: Door, solid: boolean) {
  const e = o.wall.e, m = k.m, g = new Pen(k, e), c = o.s, y = o.ground + o.rise, g0 = o.ground;
  const hw = 2.3, D = 2.3, run = 3.6, s0 = 0.55, s1 = D;
  if (solid) {
    m.ebox(e, c - hw, c + hw, g0 - 1, y, -0.1, D, 1);
    m.ebox(e, c - hw, c + hw, y, y + 0.83, D - 0.3, D, 1);
    for (const d of [-1, 1]) {
      const a = c + d * hw, b = c + d * (hw + run);
      m.faceTo([g.p(a, y, s0), g.p(a, y, s1), g.p(b, g0, s1), g.p(b, g0, s0)], 0, 1, 0);
      m.faceTo([g.p(a, g0 - 1, s1), g.p(b, g0 - 1, s1), g.p(b, g0 + 0.35, s1), g.p(a, y + 0.65, s1)], e.nx, 0, e.nz);
    }
    return;
  }
  m.paint(g.brick).ebox(e, c - hw, c + hw, g0 - 1, y + 0.75, D - 0.3, D, 1);
  m.paint(CONC).ebox(e, c - hw, c + hw, g0 - 1, y, -0.1, D - 0.3, 1);
  m.paint(STONE).ebox(e, c - hw - 0.03, c + hw + 0.03, y + 0.75, y + 0.83, D - 0.33, D + 0.03, 1);
  g.rect(WHITE, c - 0.75, c + 0.75, g0 + 0.5, g0 + 1.5, D + 0.02); g.rect(GLASS, c - 0.65, c + 0.65, g0 + 0.6, g0 + 1.4, D + 0.04);
  const n = 12;
  for (const d of [-1, 1]) {
    const a = c + d * hw, b = c + d * (hw + run);
    m.paint(CONC);
    if (k.lod) m.faceTo([g.p(a, y, s0), g.p(a, y, s1 - 0.25), g.p(b, g0, s1 - 0.25), g.p(b, g0, s0)], 0, 1, 0);
    else for (let i = 0; i < n; i++) {
      const u = a + (d * run * i) / n, v = a + (d * run * (i + 1)) / n;
      m.ebox(e, Math.min(u, v), Math.max(u, v), g0 - 0.6, y - ((y - g0) * (i + 1)) / n, s0, s1 - 0.25, 1);
    }
    const hi = y + 0.55, lo = g0 + 0.25;
    const q: Q[] = [[a, g0 - 1], [b, g0 - 1], [b, lo], [a, hi]];
    g.flat(g.brick, q, s1);
    m.faceTo(q.map(([s, h]) => g.p(s, h, s1 - 0.25)), -e.nx, 0, -e.nz);
    m.faceTo([g.p(b, g0 - 1, s1 - 0.25), g.p(b, g0 - 1, s1), g.p(b, lo, s1), g.p(b, lo, s1 - 0.25)], e.tx * d, 0, e.tz * d);
    m.paint(STONE).faceTo([g.p(a, hi + 0.1, s1 + 0.04), g.p(b, lo + 0.1, s1 + 0.04), g.p(b, lo + 0.1, s1 - 0.29), g.p(a, hi + 0.1, s1 - 0.29)], 0, 1, 0);
    g.flat(STONE, [[a, hi - 0.02], [b, lo - 0.02], [b, lo + 0.1], [a, hi + 0.1]], s1 + 0.04);
    m.paint(g.brick).faceTo([g.p(a, g0 - 1, s0), g.p(b, g0 - 1, s0), g.p(b, g0, s0), g.p(a, y, s0)], -e.nx, 0, -e.nz);
    m.ebox(e, Math.min(a, c + d * (hw + 0.3)), Math.max(a, c + d * (hw + 0.3)), g0 - 1, y - 0.25, -0.1, s0, 1);
  }
  const t = y + o.h + 0.15, cw = 2.33, cd = D + 0.2;
  m.paint(WHITE).ebox(e, c - cw, c + cw, t, t + 0.15, 0, cd, 0);
  m.paint(ROOF).faceTo([g.p(c - cw, t + 0.6, 0), g.p(c + cw, t + 0.6, 0), g.p(c + cw, t + 0.15, cd), g.p(c - cw, t + 0.15, cd)], e.nx, 1, e.nz);
  for (const d of [-1, 1]) {
    m.paint(WHITE).faceTo([g.p(c + d * cw, t + 0.15, 0), g.p(c + d * cw, t + 0.15, cd), g.p(c + d * cw, t + 0.6, 0)], e.tx * d, 0, e.tz * d);
    const s = c + d * (hw - 0.5);
    m.paint(WHITE).ebox(e, s - 0.07, s + 0.07, y + 0.83, t, D - 0.22, D - 0.08, 3);
  }
}

function sanctuary(k: MassSite) {
  const e = face(k, 0, 1), g = new Pen(k, e), c = e.len / 2, B = k.model.base, R = k.detail.roof;
  const o = porchDoor(k.doors);
  if (o) porch(k, o, false);
  const y = B + 7.3, r = 1.0;
  g.oval(WHITE, c, y, r + 0.32, r + 0.32, 0.03); g.oval(GLASS, c, y, r, r, 0.05);
  if (k.lod < 2) for (const d of [-0.4, 0.4]) {
    const h = Math.sqrt(r * r - d * d);
    g.rect(WHITE, c + d - 0.045, c + d + 0.045, y - h, y + h, 0.07); g.rect(WHITE, c - h, c + h, y + d - 0.045, y + d + 0.045, 0.07);
  }
  if (!k.lod) {
    const circle = (q: number) => Array.from({ length: 20 }, (_, i): Q => [c + Math.cos((i / 20) * 6.2832) * q, y + Math.sin((i / 20) * 6.2832) * q]);
    g.ring(WHITE, circle(r), circle(r + 0.32), 0.16, [c, y], true);
    g.ring({ s: g.brick.s, c: shade(g.brick.c, 0.82) }, circle(r + 0.32), circle(r + 0.55), 0.1, [c, y], true);
  }
  g.flat(WHITE, g.arc(c, 0.65, B + 9.5), 0.03); g.flat(GLASS, g.arc(c, 0.5, B + 9.6), 0.05);
  for (const d of [-1, 1]) g.bar(WHITE, [c + d * c, R.eave - 0.4], [c, R.top - 0.4], 0.4, 0.47);
}

function tower(k: MassSite) {
  const B = k.model.base, top = k.mass.y1, r = k.mass.poly[0];
  cornice(k, top, 0.7, 0.45);
  frustum(k.m, ROOF, grow(r, 1.2), top, grow(r, 0.85), top + 0.75);
  k.m.paint(WHITE).cap([grow(r, 1.2)], top, true);
  for (const [nx, nz] of [[0, 1], [-1, 0]]) {
    const e = face(k, nx, nz), g = new Pen(k, e), c = e.len / 2;
    g.win(c, 0.8, B + 3.0, B + 5.0);
    g.win(c - 0.7, 0.7, B + 6.0, B + 7.9); g.win(c + 0.7, 0.7, B + 6.0, B + 7.9);
    if (nz && !k.lod) g.box(STONE, 0.4, 1.1, B + 1.9, B + 2.3, 0.04);
  }
}

function belfry(k: MassSite) {
  const y0 = k.mass.y0;
  cornice(k, k.mass.y1, 0.4, 0.35);
  for (const w of k.detail.walls) {
    const g = new Pen(k, w.e), c = w.e.len / 2;
    for (const d of [-0.7, 0.7]) {
      g.win(c + d, 0.72, y0 + 0.5, y0 + 2.5, PANEL, { s: g.brick.s, c: shade(g.brick.c, 0.7) });
      if (k.lod === 2) continue;
      g.rect(CROSS, c + d - 0.03, c + d + 0.03, y0 + 1.65, y0 + 2.15, 0.06); g.rect(CROSS, c + d - 0.15, c + d + 0.15, y0 + 1.97, y0 + 2.03, 0.06);
    }
  }
}

function bay(k: MassSite) {
  const e = face(k, 0, 1), g = new Pen(k, e), c = e.len / 2, B = k.model.base;
  g.win(c, 0.8, B + 3.0, B + 5.0); g.win(c, 0.8, B + 6.0, B + 7.9);
  cornice(k, k.mass.y1, 0.55, 0.35);
}

function hallGable(k: MassSite) {
  const e = face(k, 0, 1), g = new Pen(k, e), c = e.len / 2;
  g.oval(DARK, c, k.mass.y1 + 2.0, 0.55, 0.8, 0.12); g.oval(GLASS, c, k.mass.y1 + 2.0, 0.46, 0.7, 0.14);
  if (k.lod < 2) g.box(WHITE, 0, e.len, k.mass.y1 - 0.25, k.mass.y1 + 0.05, 0.2);
}

function portico(k: MassSite, o: Door) {
  const g = new Pen(k, o.wall.e), c = o.s, y = o.ground;
  const A = g.arc(c, o.w / 2, y + o.rise + o.h + 0.12, 0.45);
  g.flat(GLASS, A, 0.05);
  if (!k.lod) { const Bq = g.arc(c, o.w / 2 + 0.25, y + o.rise + o.h + 0.12, 0.7); for (let i = 0; i < A.length - 1; i++) g.flat({ s: g.brick.s, c: shade(g.brick.c, 0.75) }, [A[i], A[i + 1], Bq[i + 1], Bq[i]], 0.06); }
}

function cupola(k: MassSite) {
  const m = k.m, r = k.mass.poly[0], y = k.mass.y1, C = mid(r);
  cornice(k, y, 0.25, 0.15);
  frustum(m, ROOF, grow(r, 1.15), y, grow(r, 0.68), y + 0.9);
  const a = grow(r, 0.68);
  frustum(m, LOUVER, a, y + 0.9, a, y + 2.5);
  if (k.lod < 2) for (let i = 0; i < a.length; i++) {
    let q = edgeAB(a[i], a[(i + 1) % a.length]);
    if (q.nx * (q.a[0] - C[0]) + q.nz * (q.a[1] - C[1]) < 0) q = edgeAB(q.b, q.a);
    const g = new Pen(k, q);
    g.rect(VENT, 0.3, q.len - 0.3, y + 1.15, y + 2.25, 0.03);
    if (!k.lod) for (let h = y + 1.3; h < y + 2.2; h += 0.2) g.rect(PANEL, 0.3, q.len - 0.3, h, h + 0.05, 0.05);
  }
  frustum(m, WHITE, grow(r, 0.8), y + 2.5, grow(r, 0.8), y + 2.7);
  m.paint(WHITE).cap([grow(r, 0.8)], y + 2.5, true);
  frustum(m, ROOF, grow(r, 0.8), y + 2.7, grow(r, 0.38), y + 3.1);
  const tier = (f: number, a0: number, a1: number, f1 = f) => frustum(m, WHITE, grow(r, f), y + a0, grow(r, f1), y + a1);
  tier(0.42, 3.0, 4.0); tier(0.5, 4.0, 4.15); tier(0.5, 4.15, 4.3, 0.3); tier(0.3, 4.3, 5.1); tier(0.36, 5.1, 5.25); tier(0.36, 5.25, 5.8, 0.06);
  m.paint(WHITE).box(C[0], y + 5.7, C[1], 0.1, 1.2, 0.1);
  m.box(C[0], y + 6.45, C[1], 0.7, 0.1, 0.1, 1, 0, 0);
}

export default {
  id: 'osm:way/284332681',
  style(st) { st.bands = false; st.cornice = 0; st.trimGiven = false; },
  arrange(_city, model) {
    const o = porchDoor(model.doors!);
    if (o) (model.terraces ??= []).push({ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 1, hd: 1 });
  },
  draw(k) {
    if (k.model.masses.length < 11) return;
    switch (k.mass.part) {
      case 1: sanctuary(k); break;
      case 2: tower(k); break;
      case 3: bay(k); break;
      case 4: cupola(k); break;
      case 6: hallGable(k); break;
      case 7: belfry(k); break;
      case 10: { const d = hallDoor(k.doors); if (d) portico(k, d); break; }
    }
  },
  collide(k) {
    if (k.model.masses.length < 11) return;
    const o = porchDoor(k.doors);
    if (k.mass.part === 1 && o) porch(k, o, true);
  },
} satisfies Site;
