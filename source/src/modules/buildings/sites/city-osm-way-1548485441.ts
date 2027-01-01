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


const ST = C(0xd6cfc2, SURF.dressed), ST_D = tone(ST, 0.86), GREEN = C(0x5e7550), LINE = C(0xe4e0d4), IRON = C(0x33363c, SURF.metal), CAP = C(0x4a4a4a, SURF.metal);

function draw(k: MassSite) {
  const walls = k.detail.walls.filter((w) => !w.ring);
  const sw = walls.find((w) => w.front), ew = walls.find((w) => w.e.nx > 0.8);
  if (!sw || !ew) return;
  const f = new F(k, sw.e), e = new F(k, ew.e), L = f.L, top = k.top - k.model.base, near = k.lod === 0;
  const lo = 5.0, cr = 11.9;

  f.use(ST);
  if (near) f.mould(0, L, [[0, lo], [0.1, lo], [0.1, lo + 0.35], [0.3, lo + 0.42], [0.32, lo + 0.56], [0, lo + 0.6]]);
  else f.b(0, L, lo + 0.3, lo + 0.6, 0.3, 0, 0, k.lod < 2);
  if (near) f.mould(0, L + 0.2, [[0, cr], [0.12, cr], [0.14, cr + 0.25], [0.5, cr + 0.32], [0.55, cr + 0.55], [0, cr + 0.62]]);
  else f.b(0, L + 0.2, cr + 0.25, cr + 0.6, 0.5, 0, 0, k.lod < 2);
  f.use(sw.style.wall).box(L - 1.3, L, top, top + 0.35, -0.3, 0);
  for (const x of [0.5, L - 0.5]) {
    f.use(ST).c(x, 0.5, lo + 0.6, cr - 0.55, 0.16, 0, 12, k.lod < 2);
    if (k.lod === 2) continue;
    f.c(x, 0.62, lo + 0.6, lo + 1.0, 0.22, 0, 8).c(x, 0.66, cr - 0.75, cr - 0.45, 0.26).c(x, 0.72, cr - 0.45, cr - 0.35, 0.28);
    if (near) {
      f.use(ST_D);
      for (const d of [-0.24, 0.24]) { const pts: Q[] = []; for (let i = 0; i < 8; i++) pts.push([x + d + Math.cos(i * 0.785) * 0.11, cr - 0.66 + Math.sin(i * 0.785) * 0.11]); f.x(pts, 0.26, 0.3); }
    }
  }
  if (k.lod === 2) return;
  f.use(ST).b(0.83, L - 0.83, 8.25, 8.45, 0.14).b(0, L, top - 0.1, top + 0.03, 0.05, -0.3, 0, true);
  for (const o of openings(k, sw)) {
    f.use(ST).frame(o.a - 0.14, o.b + 0.14, o.y0, o.y1 + 0.14, 0.14, 0.1);
    if (near) f.use(IRON).c(o.c, 0.09, o.y0, o.y1, -0.06, -0.17, 12).b(o.a, o.b, (o.y0 + o.y1) / 2 - 0.04, (o.y0 + o.y1) / 2 + 0.04, -0.07, -0.17, 3);
  }
  if (near) {
    f.use(ST);
    for (let i = 0; i < 12; i++) f.c(((i + 0.5) * L) / 12, 0.18, lo + 0.12, lo + 0.4, 0.26, 0.1, 4);
    for (let i = 0; i < 10; i++) f.c(((i + 0.5) * L) / 10, 0.24, cr + 0.1, cr + 0.32, 0.45, 0.12, 4);
    for (let i = 0; i < 24; i++) f.c(((i + 0.5) * L) / 24, 0.1, top - 0.25, top - 0.1, 0.05, 0, 4);
  }
  e.use(sw.style.wall).q(0, 0.6, 5.6, top, 0.015);
  e.use(ST).b(0, 0.6, cr + 0.25, cr + 0.6, 0.3, 0, 1, true).b(0, 0.6, lo + 0.35, lo + 0.6, 0.2, 0, 1, true);
  e.use(GREEN).q(0, 0.6, 4.4, lo + 0.35, 0.015);
  if (near) { e.use(LINE).frame(0.08, 0.52, 0.8, 5.2, 0.05, 0.04, 0.015); for (const y of [1.6, 2.4, 3.2, 4.0]) e.q(0.1, 0.5, y, y + 0.05, 0.03); }
  for (const w of walls) if (w !== sw) new F(k, w.e).use(CAP).b(w === ew ? 0.6 : 0, w.e.len, top - 0.08, top + 0.04, 0.03, -0.3, 0, true);
}

export default { id: 'osm:way/1548485441', draw } satisfies Site;
