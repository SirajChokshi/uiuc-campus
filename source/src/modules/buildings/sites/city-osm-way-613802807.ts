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
  c(s: number, w: number, y0: number, y1: number, o1: number, o0 = 0, skip = 0, keep = false) { return this.b(s - w / 2, s + w / 2, y0, y1, o1, o0, skip, keep); }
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
  mould(s0: number, s1: number, prof: Q[], caps = 3) {
    const e = this.e;
    for (let i = 0; i < prof.length - 1; i++) {
      const [oa, ya] = prof[i], [ob, yb] = prof[i + 1], dout = yb - ya, dup = oa - ob;
      this.m.faceTo([this.p(s0, ya, oa), this.p(s1, ya, oa), this.p(s1, yb, ob), this.p(s0, yb, ob)], e.nx * dout, dup, e.nz * dout);
    }
    if (caps & 1) this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    if (caps & 2) this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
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


const ST = C(0xcfc6b2, SURF.dressed), CAP = C(0x55524e, SURF.metal);

function draw(k: MassSite) {
  const walls = k.detail.walls.filter((w) => !w.ring), fw = walls.find((w) => w.front);
  if (!fw) return;
  const f = new F(k, fw.e), L = f.L, top = k.top - k.model.base, br = fw.style.wall, near = k.lod === 0;
  const y = 8.85;
  f.use(ST).b(0.1, L - 0.1, 5.0, 5.25, 0.1, 0, 0, k.lod < 2);
  f.b(0, L, y, y + 0.55, 0.1, 0, 4, k.lod < 2);
  if (near) f.mould(0, L, [[0.1, y + 0.55], [0.2, y + 0.6], [0.2, y + 0.75], [0.12, y + 0.8], [0.12, y + 1.05], [0.32, y + 1.15], [0.34, y + 1.3], [0, y + 1.35]]);
  else f.b(0, L, y + 0.55, y + 1.33, 0.3, 0, 0, k.lod < 2);
  if (k.lod === 2) return;
  f.use(CAP).b(0, L, top - 0.06, top + 0.04, 0.04, -0.3, 0, true);
  for (const w of walls) if (w !== fw) new F(k, w.e).use(CAP).b(0, w.e.len, top - 0.06, top + 0.04, 0.03, -0.3, 0, true);
  for (const x of [0.25, L - 0.25]) {
    f.use(ST).c(x, 0.5, y + 1.33, top + 0.08, 0.08).c(x, 0.4, y - 0.3, y, 0.12, 0, 4).c(x, 0.14, y - 1.2, y - 0.3, 0.1, 0, 4);
    f.x([[x - 0.1, y - 1.2], [x, y - 1.35], [x + 0.1, y - 1.2]], 0, 0.1);
  }
  if (near) {
    f.use(br).b(0, 0.5, 5.25, y - 0.3, 0.06, 0, 12).b(L - 0.5, L, 5.25, y - 0.3, 0.06, 0, 12).b(0.5, L - 0.5, y - 0.3, y, 0.06, 0, 7);
    f.use(tone(br, 0.7));
    for (let i = 0; i < 16; i++) f.c(0.7 + (i * (L - 1.4)) / 15, 0.14, y + 1.5, top - 0.2, 0.012, 0, 15);
  }
  for (const o of openings(k, fw)) {
    f.use(ST).b(o.a - 0.08, o.b + 0.08, o.y0 - 0.12, o.y0, 0.1);
    if (near) f.use(tone(br, 0.85)).b(o.a, o.b, o.y1, o.y1 + 0.22, 0.02);
  }
}

export default { id: 'osm:way/613802807', keepCorrections: true, draw } satisfies Site;
