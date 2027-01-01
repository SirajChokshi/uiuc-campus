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

const RED = paint(0x7a4a3c), RED_D = paint(0x5e382c), STONE = paint(0xcfc6b2, SURF.dressed), PALE = paint(0xc9c7c0), PALE_D = paint(0xa9a7a0), DARK = paint(0x2a2a2c), GLASS = paint(0x262a2e, SURF.glass);

function crown(f: Frame, a: number, b: number) {
  f.use(RED).b(a, b, 9.55, 9.95, 0, 0.08, 2);
  f.use(RED).mould(a, b, [[0, 9.95], [0.3, 9.98], [0.42, 10.1], [0.42, 10.3], [0, 10.34]]);
  f.use(RED).b(a, b, 9.0, 9.12, 0, 0.05).b(a, b, 5.3, 5.42, 0, 0.05).b(a, b, 10.62, 10.74, -0.3, 0.06);
  if (f.lod > 0) return;
  f.use(RED_D);
  const n = Math.round((b - a) / 0.75);
  for (let i = 0; i < n; i++) { const s = a + ((i + 0.5) * (b - a)) / n; f.b(s - 0.08, s + 0.08, 9.75, 9.97, 0.08, 0.3, 2); }
}

function draw(k: MassSite) {
  if (k.index !== 0 || k.lod === 2) return;
  const south = k.detail.walls.find((w) => w.side === 'S'), west = k.detail.walls.find((w) => w.front);
  if (!south || !west) return;
  const near = k.lod === 0;
  const f = new Frame(k, south.e), L = south.e.len;
  crown(f, -0.3, L);
  f.use(STONE); for (const c of [2.6, 7.0, 11.4, 15.8]) f.b(c - 1.2, c + 1.2, 5.76, 5.9, 0, 0.1);

  f.use(DARK).b(0, 4.85, 4.6, 5.1, 0, 0.12);
  f.use(PALE).b(0.2, 4.6, 0.9, 1.0, 0, 0.06).b(4.6, 4.8, 0, 4.6, 0, 0.05, 3);
  if (near) {
    f.use(PALE_D).q(0.4, 4.4, 3.25, 4.4, 0.02);
    f.use(PALE).q(0.46, 4.34, 3.31, 4.34, 0.03);
  }

  f.use(DARK).q(17.0, 18.0, 0, 2.8, 0.02);
  f.use(GLASS).q(17.12, 17.88, 1.7, 2.68, 0.03);
  f.use(DARK).q(17.12, 17.88, 2.3, 2.38, 0.04);

  const g = new Frame(k, west.e);
  crown(g, 0, west.e.len + 0.3);
  g.use(STONE).b(1.25, 5.65, 5.76, 5.9, 0, 0.1);
}

export default {
  id: 'osm:way/613546688',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', noLamp: 'all' }); },
  draw,
} satisfies Site;
