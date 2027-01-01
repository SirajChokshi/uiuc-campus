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


const STONE = C(0xa39a8a, SURF.stone), STONE_D = tone(STONE, 0.86), CAP = C(0x4c4a48, SURF.metal);

function draw(k: MassSite) {
  const w = k.detail.walls.find((q) => q.front && !q.ring);
  if (!w) return;
  const f = new F(k, w.e), L = f.L, top = k.top - k.model.base;
  const BR = w.style.wall, BR_D = tone(BR, 0.8), BR_L = tone(BR, 1.1);
  const bay = (L - 0.4) / 4, D = 0.16, foot = 5.4, belt = 8.4, crown = 11.45;

  f.use(CAP).b(-0.04, L + 0.04, top - 0.1, top + 0.04, 0.24, -0.34, 0, k.lod < 2);
  if (k.lod < 2) for (const o of k.detail.walls) if (o !== w && !o.ring) new F(k, o.e).use(CAP).b(0, o.e.len, top - 0.08, top + 0.04, 0.05, -0.32, 0, true);
  f.use(STONE).b(0, L, belt, belt + 0.2, D + 0.06, 0, 0, k.lod < 2);
  if (k.lod === 2) { f.use(BR_D).q(0.3, L - 0.3, crown + 0.45, crown + 1.15, 0.05); return; }

  const rows: [number, number, number][] = [[foot, belt, 5.75], [belt + 0.2, crown, 8.85]];
  for (const [y0, y1, sill] of rows) {
    const head = sill + 2.0, ceil = y1 - 0.12;
    f.use(BR);
    let prev = 0;
    for (let i = 0; i < 4; i++) {
      const c = 0.2 + bay * (i + 0.5), a = c - 1.2, b = c + 1.2;
      if (k.lod) { f.use(BR_D).q(a, b, head, ceil, 0.03); }
      else {
        f.use(BR).b(prev, a, y0, y1, D, 0, 12).b(a, b, ceil, y1, D, 0, 7);
        prev = b;
        f.use(BR_L).b(a, a + 0.1, y0, ceil, 0.08, 0, 13).b(b - 0.1, b, y0, ceil, 0.08, 0, 14);
        f.b(a + 0.1, b - 0.1, ceil - 0.1, ceil, 0.1, 0, 7);
        f.use(BR).b(a + 0.1, b - 0.1, ceil - 0.2, ceil - 0.1, 0.06, 0, 7);
        f.use(BR_D).b(c - 1.0, c + 1.0, head, head + 0.22, 0.025, 0, 3);
      }
      f.use(i < 2 ? C(0x5e4034) : C(0x4a3a30)).c(c, 0.2, sill, head, 0.01, -0.2, 12);
      f.use(STONE).mould(c - 1.1, c + 1.1, [[0, sill - 0.16], [0.12, sill - 0.16], [0.12, sill - 0.02], [0, sill + 0.02]]);
    }
    if (!k.lod) f.use(BR).b(prev, L, y0, y1, D, 0, 12);
  }
  f.use(BR);
  if (!k.lod) f.b(0, L, crown, top - 0.1, D, 0, 12);
  const o = k.lod ? 0 : D;
  f.use(BR_D).b(0, L, crown + 0.12, crown + 0.24, o + 0.06, o);
  f.use(BR_L).b(0, L, top - 0.3, top - 0.2, o + 0.04, o);
  const n = 40, pitch = (L - 0.5) / n, y = crown + 0.4;
  if (k.lod) {
    f.use(BR_D).q(0.25, L - 0.25, y + 0.3, y + 0.62, 0.03).q(0.25, L - 0.25, y, y + 0.12, 0.03);
    return;
  }
  for (let i = 0; i < n; i++) {
    const s = 0.25 + (i + 0.5) * pitch;
    const up = i % 2 ? 0 : 0.16;
    f.use(tone(BR, 0.5)).c(s, pitch * 0.55, y + 0.7 + up * 0.6, y + 0.84 + up * 0.6, o + 0.012, o, 15);
    f.use(BR_L).c(s, pitch, y + 0.36 + up, y + 0.54 + up, o + 0.12, o);
    f.use(tone(BR, 0.5)).c(s, pitch * 0.55, y + 0.06, y + 0.24, o + 0.012, o, 15);
  }
  f.use(STONE_D);
  for (let s = 0.9; s < L - 0.3; s += 1.3) f.q(s, s + 0.03, belt, belt + 0.2, D + 0.065);
}

export default { id: 'osm:way/613802802', draw } satisfies Site;
