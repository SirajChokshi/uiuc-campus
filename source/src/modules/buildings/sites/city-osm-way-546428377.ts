import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';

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

interface Opening { c: number; a: number; b: number; y0: number; y1: number; i: number }
function openings(k: MassSite, w: Wall): Opening[] {
  const out: Opening[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, y0 = p.base + p.win.sill - k.model.base;
      out.push({ c, a: c - p.win.w / 2, b: c + p.win.w / 2, y0, y1: y0 + p.win.h, i: p.index });
    }
  }
  return out;
}


const STONE = C(0xc4b49c, SURF.dressed), CAP = C(0x4c4846, SURF.metal);

function ring(f: F, c: number, y: number, r: number, t: number, d: number, n: number) {
  const P = (i: number, R: number): Q => [c - Math.cos((i / n) * Math.PI) * R, y + Math.sin((i / n) * Math.PI) * R];
  for (let i = 0; i < n; i++) {
    const A = P(i, r), B = P(i + 1, r), A2 = P(i, r + t), B2 = P(i + 1, r + t);
    f.poly([A, B, B2, A2], d);
    if (f.lod) continue;
    const m = P(i + 0.5, 1), ds = m[0] - c, dy = m[1] - y;
    f.m.faceTo([f.p(A2[0], A2[1], 0), f.p(B2[0], B2[1], 0), f.p(B2[0], B2[1], d), f.p(A2[0], A2[1], d)], f.e.tx * ds, dy, f.e.tz * ds);
    f.m.faceTo([f.p(A[0], A[1], 0), f.p(B[0], B[1], 0), f.p(B[0], B[1], d), f.p(A[0], A[1], d)], -f.e.tx * ds, -dy, -f.e.tz * ds);
  }
}

function draw(k: MassSite) {
  const walls = k.detail.walls.filter((w) => !w.ring), fw = walls.find((w) => w.front);
  if (!fw) return;
  const f = new F(k, fw.e), L = f.L, top = k.top - k.model.base, br = fw.style.wall, near = k.lod === 0;
  f.use(tone(br, 0.9));
  if (k.lod === 2) { f.b(0, L, top - 0.4, top, 0.2); return; }
  f.b(0, L, top - 0.3, top, 0.2, -0.3, 0, true).b(0, L, top - 0.45, top - 0.3, 0.14, 0, 4, true).b(0, L, top - 0.95, top - 0.82, 0.16, 0, 0, true);
  for (const w of walls) if (w !== fw) new F(k, w.e).use(CAP).b(0, w.e.len, top - 0.08, top + 0.04, 0.03, -0.3, 0, true);
  if (near) {
    f.b(0, L, top - 0.58, top - 0.45, 0.11, 0, 4);
    f.use(br).b(0, 0.4, 5.2, top - 0.95, 0.08, 0, 4).b(L - 0.4, L, 5.2, top - 0.95, 0.08, 0, 4).b(0.4, L - 0.4, top - 1.3, top - 0.95, 0.08, 0, 7).b(0.4, L - 0.4, 5.2, 5.4, 0.08, 0, 3);
  }
  for (const o of openings(k, fw)) {
    const r = (o.b - o.a) / 2, y = o.y1 - r;
    f.use(STONE).b(o.a - 0.12, o.b + 0.12, o.y0 - 0.14, o.y0, 0.12);
    f.use(tone(br, 1.12));
    ring(f, o.c, y, r, 0.26, 0.06, near ? 10 : 5);
    if (near) f.b(o.a - 0.14, o.a, o.y0, y, 0.05, 0, 12).b(o.b, o.b + 0.14, o.y0, y, 0.05, 0, 12);
    f.use(STONE).x([[o.c - 0.1, o.y1 - 0.05], [o.c + 0.1, o.y1 - 0.05], [o.c + 0.16, o.y1 + 0.34], [o.c - 0.16, o.y1 + 0.34]], 0, 0.12);
  }
}

export default { id: 'osm:way/546428377', draw } satisfies Site;
