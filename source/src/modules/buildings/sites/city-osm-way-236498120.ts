import { MODE, SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const pl = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const tone = (f: Surf, t: number): Surf => ({ s: f.s, c: shade(f.c, t) });
type Q = [number, number];

class F {
  k: MassSite; e: Edge; b: number; L: number; T: number; wall: Surf; w: Wall;
  constructor(k: MassSite, w: Wall) { this.k = k; this.w = w; this.e = w.e; this.b = k.model.base; this.L = w.e.len; this.T = k.top - this.b; this.wall = w.style.wall; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.b + y, o); }
  flat(f: Surf, s0: number, s1: number, y0: number, y1: number, o = 0.03) {
    this.k.m.paint(f).wall(this.e, s0, s1, this.b + y0, this.b + y1, s0, this.b + y0, o);
  }
  face(f: Surf, q: P3[], ns: number, ny: number, no: number) {
    const e = this.e;
    this.k.m.paint(f).faceTo(q.map(([s, y, o]) => this.p(s, y, o)), e.tx * ns + e.nx * no, ny, e.tz * ns + e.nz * no);
  }
  poly(f: Surf, q: Q[], o = 0.03) { this.face(f, q.map(([s, y]) => [s, y, o] as P3), 0, 0, 1); }
  blk(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, faces = 'flrtd') {
    if (faces.includes('f')) this.flat(f, s0, s1, y0, y1, o1);
    if (faces.includes('k')) this.face(f, [[s0, y0, o0], [s1, y0, o0], [s1, y1, o0], [s0, y1, o0]], 0, 0, -1);
    if (faces.includes('l')) this.face(f, [[s0, y0, o0], [s0, y0, o1], [s0, y1, o1], [s0, y1, o0]], -1, 0, 0);
    if (faces.includes('r')) this.face(f, [[s1, y0, o0], [s1, y0, o1], [s1, y1, o1], [s1, y1, o0]], 1, 0, 0);
    if (faces.includes('t')) this.face(f, [[s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1]], 0, 1, 0);
    if (faces.includes('d')) this.face(f, [[s0, y0, o0], [s1, y0, o0], [s1, y0, o1], [s0, y0, o1]], 0, -1, 0);
  }
  box(f: Surf, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) {
    if (this.k.lod) this.flat(f, s0, s1, y0, y1, o + Math.max(d, 0.07)); else this.blk(f, s0, s1, y0, y1, o, o + d);
  }
  fine(f: Surf, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) { if (!this.k.lod) this.blk(f, s0, s1, y0, y1, o, o + d); }
  row(f: Surf, s0: number, s1: number, y0: number, y1: number, pitch: number, w: number, d: number, o = 0) {
    if (this.k.lod) return;
    const n = Math.max(1, Math.round((s1 - s0) / pitch));
    for (let i = 0; i < n; i++) { const c = s0 + ((i + 0.5) * (s1 - s0)) / n; this.blk(f, c - w / 2, c + w / 2, y0, y1, o, o + d, this.k.close ? 'flrd' : 'f'); }
  }
  mould(f: Surf, s0: number, s1: number, y: number, sec: Q[]) {
    if (this.k.lod > 1) { const o = Math.max(...sec.map((p) => p[0])), d = Math.max(...sec.map((p) => p[1])); sec = [[0, 0], [o, 0], [o, d * 0.4], [0, d]]; }
    const q = (s: number, [o, d]: Q): P3 => [s, y - d, o];
    for (let i = 0; i < sec.length - 1; i++) {
      const a = sec[i], b = sec[i + 1];
      this.face(f, [q(s0, a), q(s1, a), q(s1, b), q(s0, b)], 0, b[0] - a[0], b[1] - a[1]);
    }
    if (this.k.lod < 2) { this.face(f, sec.map((p) => q(s0, p)), -1, 0, 0); this.face(f, sec.map((p) => q(s1, p)), 1, 0, 0); }
  }
  arch(f: Surf, c: number, y: number, hw: number, rise: number, t: number, d: number, o = 0) {
    const n = this.k.lod ? 4 : 10, out = o + (this.k.lod ? Math.max(d, 0.07) : d);
    const q = (i: number, g: number, oo: number): P3 => { const a = (Math.PI * i) / n; return [c + Math.cos(a) * (hw + g), y + Math.sin(a) * (rise + g), oo]; };
    for (let i = 0; i < n; i++) {
      this.face(f, [q(i, 0, out), q(i + 1, 0, out), q(i + 1, t, out), q(i, t, out)], 0, 0, 1);
      if (this.k.lod) continue;
      const a = (Math.PI * (i + 0.5)) / n;
      this.face(f, [q(i, t, o), q(i + 1, t, o), q(i + 1, t, out), q(i, t, out)], Math.cos(a), Math.sin(a), 0);
      this.face(f, [q(i, 0, o), q(i + 1, 0, o), q(i + 1, 0, out), q(i, 0, out)], -Math.cos(a), -Math.sin(a), 0);
    }
  }
  wins() { return D.windows(this.k, this.w, { all: true }).map((o) => ({ o, s: o.s, s0: o.s0, s1: o.s1, y0: o.y0 - this.b, y1: o.y1 - this.b, hw: o.width / 2 })).sort((a, b) => a.s - b.s); }
}

function facing(k: MassSite, side: string) {
  const w = D.wallsFacing(k, side, { min: 1 }).sort((a, b) => b.e.len - a.e.len)[0];
  return w ? new F(k, w) : undefined;
}


const BLACK = pl(0x26272a), BLACK2 = pl(0x3a3b3e), WHITE = pl(0xe8e6e0), CAP = pl(0xc4c2bc, SURF.metal), BRK = pl(0x8a5a4c, SURF.brick), PIPE = pl(0x3a3634, SURF.metal);

function shutter(f: F, s0: number, s1: number, y0: number, y1: number) {
  f.box(BLACK, s0, s1, y0, y1, 0.05);
  if (f.k.close) for (let y = y0 + 0.1; y < y1 - 0.08; y += 0.12) f.flat(BLACK2, s0 + 0.04, s1 - 0.04, y, y + 0.04, 0.06);
}

function front(f: F) {
  const k = f.k, L = f.L, T = f.T;
  if (k.lod > 1) { f.flat(CAP, 0, L, T - 0.15, T, 0.08); return; }
  f.box(CAP, -0.05, L, T - 0.14, T + 0.04, 0.06);
  if (!k.lod) {
    f.blk(CAP, -0.05, L, T, T + 0.04, -0.35, 0, 't');
    f.blk(f.wall, 0, L, T - 0.36, T - 0.14, 0, 0.04, 'fd');
    f.blk(tone(f.wall, 0.88), 0, L, T - 0.5, T - 0.36, 0, 0.02, 'fd');
  }
  for (const x of f.wins().filter((v) => v.y0 > 4.3)) {
    shutter(f, x.s0 - 0.24, x.s0 - 0.03, x.y0 - 0.03, x.y1 + 0.03);
    shutter(f, x.s1 + 0.03, x.s1 + 0.24, x.y0 - 0.03, x.y1 + 0.03);
    f.box(BRK, x.s0 - 0.06, x.s1 + 0.06, x.y0 - 0.12, x.y0, 0.08);
    if (!k.lod) {
      f.blk(tone(f.wall, 0.9), x.s0 - 0.08, x.s1 + 0.08, x.y1, x.y1 + 0.22, 0, 0.025, 'fd');
      f.flat(WHITE, x.s0, x.s0 + 0.05, x.y0, x.y1, 0.01); f.flat(WHITE, x.s1 - 0.05, x.s1, x.y0, x.y1, 0.01);
      f.flat(WHITE, x.s0, x.s1, x.y1 - 0.05, x.y1, 0.012); f.flat(WHITE, x.s0, x.s1, x.y0, x.y0 + 0.05, 0.012);
    }
  }
}

function plain(f: F, cap: Surf) {
  const k = f.k;
  if (k.lod > 1) return;
  f.box(cap, 0, f.L, f.T - 0.14, f.T + 0.04, 0.05);
  if (k.lod) return;
  for (const x of f.wins()) {
    f.fine(BRK, x.s0 - 0.08, x.s1 + 0.08, x.y0 - 0.12, x.y0, 0.08);
    f.blk(tone(f.wall, 0.85), x.s0 - 0.1, x.s1 + 0.1, x.y1, x.y1 + 0.22, 0, 0.03, 'fd');
  }
}

function draw(k: MassSite) {
  if (k.mass.part === 0) {
    const f = facing(k, 'W');
    if (f) front(f);
    for (const s of ['N', 'E', 'S']) { const g = facing(k, s); if (g) plain(g, CAP); }
    const g = facing(k, 'N');
    if (g && !k.lod) for (const s of [0.4, g.L - 6]) g.blk(PIPE, s, s + 0.1, -0.3, g.T - 0.14, 0.03, 0.13, 'flr');
  } else for (const s of ['N', 'E', 'S']) { const g = facing(k, s); if (g) plain(g, PIPE); }
}

export default {
  id: 'osm:way/236498120',
  keepCorrections: false,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true, trim: true, noSign: true });
    model.b = { ...model.b, yearBuilt: 1990 };
  },
  draw,
} satisfies Site;
