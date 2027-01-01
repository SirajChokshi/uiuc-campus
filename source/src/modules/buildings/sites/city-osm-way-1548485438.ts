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


const CAP = C(0x5c5e60, SURF.metal), ALU = C(0xb4b6b4, SURF.metal), PALE = C(0xd8d4c8), BULK = C(0x6e6862, SURF.concrete);
const DARK = C(0x3a3837, SURF.metal), PLATE = C(0x4e322c), LIGHT = C(0x2a2a2a, SURF.metal);
const RISE = 0.4, RET = 3.4, STEP = 6.4;

function draw(k: MassSite) {
  const walls = k.detail.walls.filter((w) => !w.ring);
  const sw = walls.find((w) => w.front), ew = walls.find((w) => w.e.nx > 0.8);
  if (!sw || !ew) return;
  const s = new F(k, sw.e), e = new F(k, ew.e), top = k.top - k.model.base, hi = top + RISE, T = 0.3;
  const dk = sw.style.wall, rd = ew.style.wall;

  s.use(dk).box(0, s.L, top, hi, -T, 0);
  s.use(CAP).box(0, s.L + 0.04, hi - 0.06, hi + 0.04, -T - 0.04, 0.04);
  e.use(dk).box(T, RET, top, hi, -T, 0);
  e.use(rd).box(RET, STEP, top, hi, -T, 0);
  e.use(CAP).box(0.04, STEP + 0.04, hi - 0.06, hi + 0.04, -T - 0.04, 0.04);
  if (k.lod === 2) return;
  e.use(CAP).b(STEP, e.L, top - 0.1, top + 0.04, 0.04, -0.3, 0, true);
  for (const q of walls) if (q.e.nz < -0.8) new F(k, q.e).use(CAP).b(0, q.e.len, top - 0.1, top + 0.04, 0.04, -0.3, 0, true);

  const door = k.doors.find((d) => d.wall === sw);
  for (const o of openings(k, sw)) {
    const d0 = door ? door.s - 0.75 : o.c - 0.75, d1 = door ? door.s + 0.75 : o.c + 0.75;
    s.use(BULK).b(o.a, d0, 0, o.y0, 0.05).b(d1, o.b, 0, o.y0, 0.05);
    const t = o.y1 - 0.55;
    s.use(C(0xa8a296)).q(o.a, o.b, t, o.y1, 0.01);
    if (k.lod) continue;
    s.use(ALU).b(o.a, o.b, t - 0.07, t, 0.04, -0.14).b(o.a, o.b, o.y1 - 0.06, o.y1, 0.04, -0.14);
    s.b(o.a, d0, o.y0, o.y0 + 0.07, 0.02, -0.14).b(d1, o.b, o.y0, o.y0 + 0.07, 0.02, -0.14);
  }

  for (const o of openings(k, ew)) {
    if (o.i === 2) {
      const t = o.y1 - 0.6;
      e.use(PALE).q(o.a, o.b, t, o.y1, 0.005);
      e.use(DARK).b(o.a, o.b, t - 0.22, t, 0.03, -0.17, 3);
      if (!k.lod) e.b(o.a, o.b, o.y0, o.y0 + 0.08, 0.01, -0.17, 11).b(o.a, o.b, o.y1 - 0.08, o.y1, 0.03, -0.17, 7).b(o.a, o.a + 0.08, o.y0, o.y1, 0.03, -0.17, 13).b(o.b - 0.08, o.b, o.y0, o.y1, 0.03, -0.17, 14);
      e.use(tone(dk, 0.8)).b(o.a - 0.05, o.b + 0.05, o.y0 - 0.1, o.y0, 0.06);
    } else {
      e.use(tone(rd, 0.82)).b(o.a - 0.06, o.b + 0.06, o.y0 - 0.1, o.y0, 0.06);
      if (!k.lod) {
        e.use(tone(rd, 0.85)).b(o.a - 0.15, o.b + 0.15, o.y1, o.y1 + 0.25, 0.02);
        e.use(PLATE);
        for (const x of [o.a - 0.45, o.b + 0.45]) for (const y of [1.3, 2.3, 3.2]) e.c(x, 0.2, y, y + 0.26, 0.03);
      }
    }
  }
  if (!k.lod) for (const x of [3.9, 10.6]) e.use(LIGHT).c(x, 0.3, 3.9, 4.08, 0.4);
}

export default { id: 'osm:way/1548485438', draw } satisfies Site;
