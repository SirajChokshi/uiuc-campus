import { SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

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
  disc(s: number, y: number, r: number, o: number, n = 10) {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([s + Math.cos(t) * r, y + Math.sin(t) * r]); }
    return this.poly(pts, o);
  }
}

const BLACK = paint(0x1c1c1e, SURF.metal), CLOTH = paint(0x1e1e21), CLOTH_D = paint(0x141416), PIPE = paint(0xcfcfcf), STONE = paint(0xcfc6b4, SURF.dressed), STONE_D = paint(0xa79e8c, SURF.dressed), DECK = paint(0x8d8a84, SURF.concrete);

function chicago(f: Frame, a: number, b: number, y0: number, y1: number) {
  const near = f.lod === 0, side = (b - a) * 0.27, t = y1 - 0.65;
  const bar = (s0: number, s1: number, p: number, q: number) => (near ? f.b(s0, s1, p, q, -0.35, -0.12) : f.q(s0, s1, p, q, 0.04));
  f.use(BLACK);
  bar(a + side - 0.1, a + side + 0.1, y0, y1); bar(b - side - 0.1, b - side + 0.1, y0, y1);
  bar(a, b, t - 0.08, t + 0.08);
  const m = (y0 + t) / 2;
  bar(a, a + side, m - 0.04, m + 0.04); bar(b - side, b, m - 0.04, m + 0.04);
  if (near) { bar(a, b, y0, y0 + 0.1); bar(a, b, y1 - 0.1, y1); }
  f.use(STONE).b(a - 0.25, b + 0.25, y1 + 0.15, y1 + 0.32, 0, 0.12).b(a - 0.2, a, y0, y1 + 0.15, 0, 0.06, 2).b(b, b + 0.2, y0, y1 + 0.15, 0, 0.06, 2);
}

function draw(k: MassSite) {
  if (k.index !== 0 || k.lod === 2) return;
  const west = k.detail.walls.find((w) => w.front), north = k.detail.walls.find((w) => w.side === 'N');
  if (!west || !north) return;
  const near = k.lod === 0;
  const f = new Frame(k, west.e);
  chicago(f, 1.5, 5.3, 5.7, 8.28); chicago(f, 7.7, 11.5, 5.7, 8.28);
  f.use(STONE_D).disc(6.5, 7.4, 0.38, 0.03, near ? 14 : 8);
  f.use(STONE).disc(6.5, 7.4, 0.28, 0.05, near ? 14 : 8);
  if (near) f.use(STONE_D).disc(6.5, 7.4, 0.14, 0.07, 10);

  const g = new Frame(k, north.e), L = north.e.len, e = north.e;
  chicago(g, 24.54, 26.94, 5.7, 8.22);
  g.use(STONE).b(23.7, 24.29, 0, 3.9, 0, 0.2, 1).b(27.49, L, 0, 3.9, 0, 0.2, 1).b(23.64, L, 3.9, 4.3, 0, 0.28).b(24.29, 27.49, 0.48, 0.6, 0, 0.12, 12);
  g.use(BLACK).b(24.29, 27.49, 3.4, 3.9, 0, 0.03, 14);

  const a = 24.2, b = 27.58, n = near ? 6 : 3, R = 1.0, top = 3.95, low = 2.95;
  const pt = (i: number): [number, number] => { const t = (i / n) * Math.PI / 2; return [0.05 + R * Math.sin(t), low + 0.25 + (top - low - 0.25) * Math.cos(t)]; };
  for (let i = 0; i < n; i++) {
    const [o0, y0] = pt(i), [o1, y1] = pt(i + 1), q = [g.p(a, y0, o0), g.p(b, y0, o0), g.p(b, y1, o1), g.p(a, y1, o1)];
    g.use(CLOTH); g.m.faceTo(q, e.nx, 1, e.nz);
    g.use(CLOTH_D); g.m.faceTo(q, -e.nx, -1, -e.nz);
  }
  const out = 0.05 + R;
  g.use(CLOTH).q(a, b, low, low + 0.25, out);
  g.use(CLOTH_D); g.m.faceTo([g.p(a, low, out - 0.01), g.p(b, low, out - 0.01), g.p(b, low + 0.25, out - 0.01), g.p(a, low + 0.25, out - 0.01)], -e.nx, 0, -e.nz);
  if (near) g.use(PIPE).q(a, b, low, low + 0.03, out + 0.01);
  const cap = [g.p(a, low, 0.05), g.p(a, top, 0.05), ...Array.from({ length: n }, (_, i) => g.p(a, pt(i + 1)[1], pt(i + 1)[0])), g.p(a, low, out)];
  g.use(CLOTH);
  for (const [s, d] of [[a, -1], [b, 1]]) {
    const c = cap.map((p): P3 => [p[0] + e.tx * (s - a), p[1], p[2] + e.tz * (s - a)]);
    g.m.faceTo(c, e.tx * d, 0, e.tz * d); g.m.faceTo(c, -e.tx * d, 0, -e.tz * d);
  }

  const s0 = 21.7, s1 = 23.5, y = 4.75, D = 0.8;
  g.use(DECK).b(s0, s1, y - 0.15, y, 0, D);
  g.use(BLACK).b(s0, s1, y + 0.98, y + 1.04, D - 0.06, D).b(s0, s0 + 0.06, y + 0.98, y + 1.04, 0, D - 0.06).b(s1 - 0.06, s1, y + 0.98, y + 1.04, 0, D - 0.06);
  const bars = near ? 12 : 4;
  for (let i = 0; i <= bars; i++) { const s = s0 + 0.03 + ((s1 - s0 - 0.06) * i) / bars; if (near) g.b(s - 0.02, s + 0.02, y, y + 0.98, D - 0.05, D - 0.01, 3); else g.q(s - 0.04, s + 0.04, y, y + 0.98, D); }
  if (near) for (const s of [s0 + 0.03, s1 - 0.03]) for (let i = 1; i < 5; i++) g.b(s - 0.02, s + 0.02, y, y + 0.98, i * 0.16, i * 0.16 + 0.04, 3);
}

export default {
  id: 'osm:way/613546696',
  draw,
} satisfies Site;
