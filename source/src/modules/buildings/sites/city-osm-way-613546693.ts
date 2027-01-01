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

const STONE = paint(0xcfc6b2, SURF.dressed), RED = paint(0x7a4a3c), RED_D = paint(0x5e382c);

function draw(k: MassSite) {
  if (k.index !== 0 || k.lod === 2) return;
  const w = k.detail.walls.find((x) => x.front);
  if (!w) return;
  const f = new Frame(k, w.e), L = w.e.len, brick = w.style.wall;
  f.use(brick).b(0, 0.55, 4.9, 8.0, 0, 0.1, 3).b(5.65, L, 4.9, 8.0, 0, 0.1, 3).b(0, L, 8.0, 8.6, 0, 0.1).b(0, L, 4.75, 5.05, 0, 0.1);
  f.use(STONE).b(0.55, 5.65, 5.05, 5.2, 0, 0.12, 12);
  f.use(RED).b(0, L, 8.3, 8.4, 0.1, 0.14).b(0, L, 8.75, 9.1, 0, 0.08, 2);
  f.mould(0, L, [[0, 9.1], [0.28, 9.13], [0.4, 9.25], [0.4, 9.42], [0, 9.46]]);
  f.b(0, L, 9.72, 9.84, -0.3, 0.06);
  if (k.lod > 0) return;
  f.use(RED_D);
  for (let i = 0; i < 8; i++) { const s = ((i + 0.5) * L) / 8; f.b(s - 0.08, s + 0.08, 8.92, 9.12, 0.08, 0.28, 2); }
}

export default {
  id: 'osm:way/613546693',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', bands: true }); },
  draw,
} satisfies Site;
