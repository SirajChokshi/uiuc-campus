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


const STONE = C(0xcfc6b2, SURF.dressed), IRON = C(0x1e1e20, SURF.metal), CAP = C(0x6a6662, SURF.metal), RED = C(0x6e332c), SHED = C(0x4a4c50, SURF.panel);
const diamond = (f: F, c: number, y: number, r: number) => f.poly([[c - r, y], [c, y - r], [c + r, y], [c, y + r]], 0.02);

function upper(f: F, o: Opening, br: Surf, front: boolean) {
  f.use(STONE).b(o.a - 0.1, o.b + 0.1, o.y0 - 0.12, o.y0, 0.16);
  if (f.lod) return;
  if (front) {
    f.c(o.a - 0.1, 0.2, o.y1, o.y1 + 0.22, 0.03).c(o.b + 0.1, 0.2, o.y1, o.y1 + 0.22, 0.03);
    for (const d of [-0.45, -0.15, 0.15, 0.45]) diamond(f, o.c + d, o.y1 + 0.55, 0.09);
    f.use(tone(br, 0.85)).frame(o.a - 0.05, o.b + 0.05, o.y1 + 0.35, o.y1 + 0.75, 0.06, 0.025);
  }
  f.use(tone(br, 1.15)).q(o.a, o.b, o.y1, o.y1 + 0.22, 0.015);
  f.use(IRON).b(o.a, o.b, (o.y0 + o.y1) / 2 - 0.04, (o.y0 + o.y1) / 2 + 0.04, -0.08, -0.17, 3);
}

function draw(k: MassSite) {
  const walls = k.detail.walls.filter((w) => !w.ring);
  const sw = walls.find((w) => w.front), ww = walls.find((w) => w.e.nx < -0.8);
  if (!sw || !ww) return;
  const s = new F(k, sw.e), w = new F(k, ww.e), top = k.top - k.model.base, br = sw.style.wall;

  w.use(RED).box(0, w.L + 0.45, top - 0.35, top, 0, 0.45);
  s.use(SHED).box(s.L - 3.6, s.L - 0.4, top, top + 1.5, -27, -22);
  s.use(STONE).b(-0.1, s.L, 4.36, 4.6, 0.12, 0, 0, k.lod < 2);
  w.use(STONE).b(0, w.L, 4.42, 4.6, 0.1, 0, 0, k.lod < 2);
  if (k.lod === 2) return;
  s.use(STONE);
  for (let i = 0; i < 22; i++) s.c(((i + 0.5) * s.L) / 22, 0.18, top - 0.6, top - 0.42, 0.02, 0, 15);
  for (const o of walls) if (o !== sw && o !== ww) new F(k, o.e).use(CAP).b(0, o.e.len, top - 0.08, top + 0.04, 0.03, -0.3, 0, true);

  for (const o of openings(k, sw)) upper(s, o, br, true);
  for (const o of openings(k, ww)) {
    if (o.y0 > 4) { upper(w, o, br, false); continue; }
    if (k.lod) continue;
    const n = o.b - o.a > 3.5 ? 3 : o.b - o.a > 2 ? 2 : 1;
    w.use(n === 2 ? RED : IRON);
    for (let i = 1; i < n; i++) w.c(o.a + ((o.b - o.a) * i) / n, 0.1, o.y0, o.y1, -0.02, -0.14, 12);
    if (n === 2) w.b(o.a, o.b, o.y0, o.y0 + 0.5, -0.08, -0.14, 11);
    if (n > 1) w.b(o.a, o.b, o.y1 - 0.75, o.y1 - 0.67, -0.04, -0.14, 3);
    if (n > 1) w.use(STONE).c(o.a - 0.2, 0.4, -0.2, 0.6, 0.04).c(o.b + 0.2, 0.4, -0.2, 0.6, 0.04);
  }
}

export default { id: 'osm:way/613809529', keepCorrections: true, draw } satisfies Site;
