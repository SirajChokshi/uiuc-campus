import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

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
}


const BLACK = C(0x1c1c1e, SURF.dressed), STEEL = C(0x3a3c3c, SURF.metal), COPING = C(0x55524e, SURF.metal), SILL = C(0xbdb6a6, SURF.dressed);
const SILL_Y = 5.7, HEAD = 7.7, T = 0.09;
const stripes = (top: number) => [5.3, 5.52, 8.15, 8.37, top - 0.5];

function corner(f: F, a: number, b: number, g0: number, g1: number, n: number, top: number, skip: number) {
  f.use(BLACK);
  stripes(top).forEach((y, i) => {
    if (f.lod === 2 && i % 2) return;
    f.b(a, b, y, y + (f.lod === 2 ? 0.18 : T), 0.025, 0, skip);
  });
  f.use(COPING).b(a, b, top - 0.24, top + 0.04, 0.05, -0.32, skip, f.lod < 2);
  if (f.lod === 2) return;
  f.use(SILL).b(g0 - 0.03, g1 + 0.03, SILL_Y - 0.08, SILL_Y, 0.06, 0, 0, true);
  if (f.lod) return;
  f.use(STEEL);
  const step = (g1 - g0) / n;
  for (let i = 0; i <= n; i++) f.c(g0 + i * step, 0.08, SILL_Y, HEAD, 0.01, -0.14, 12);
  f.b(g0, g1, (SILL_Y + HEAD) / 2 - 0.03, (SILL_Y + HEAD) / 2 + 0.03, -0.06, -0.14, 3);
  f.b(g0, g1, HEAD - 0.07, HEAD, 0.01, -0.14, 7);
}

function draw(k: MassSite) {
  const walls = k.detail.walls.filter((w) => !w.ring);
  const south = walls.find((w) => w.e.len > 20 && w.e.nz > 0.8), east = walls.find((w) => w.e.nx > 0.85), cut = walls.find((w) => w.e.len < 3 && w.e.nz > 0.5);
  if (!south || !east || !cut) return;
  const top = k.top - k.model.base;
  const s = new F(k, south.e), m = new F(k, cut.e), e = new F(k, east.e);
  corner(s, 21.3, s.L, s.L - 1.05, s.L - 0.1, 1, top, 2);
  corner(m, 0, m.L, 0.1, m.L - 0.1, 2, top, 3);
  corner(e, 0, e.L, 0.1, e.L - 0.7, 4, top, 1);
  if (k.lod === 2) return;
  if (!k.lod) for (const [f, g] of [[s, m], [m, e]]) {
    f.use(BLACK);
    for (const y of stripes(top)) f.m.faceTo([f.p(f.L, y, 0.025), g.p(0, y, 0.025), g.p(0, y + T, 0.025), f.p(f.L, y + T, 0.025)], f.e.nx + g.e.nx, 0, f.e.nz + g.e.nz);
    f.use(COPING).m.faceTo([f.p(f.L, top - 0.24, 0.05), g.p(0, top - 0.24, 0.05), g.p(0, top + 0.04, 0.05), f.p(f.L, top + 0.04, 0.05)], f.e.nx + g.e.nx, 0, f.e.nz + g.e.nz);
  }
  s.use(tone(south.style.wall, 0.85)).b(0, 21.3, top - 0.08, top + 0.04, 0.03, -0.32, 2, true);
  s.use(SILL);
  for (let i = 0; i < 7; i++) s.c(0.4 + 2.9 * (i + 0.5), 1.05, 5.62, 5.7, 0.06);
  for (let i = 0; i < 3; i++) s.c(0.4 + 2.9 * (i + 0.5), 1.05, 0.72, 0.8, 0.06);
}

export default { id: 'osm:way/613546685', draw } satisfies Site;
