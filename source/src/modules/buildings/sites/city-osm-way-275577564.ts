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


const CREAM = pl(0xece6d8), CREAM2 = pl(0xd9d2c2), STONE = pl(0xd6c4ae, SURF.stone), DARK = pl(0x2e2a28), MAUVE = pl(0x8a6a68);
const PENT = pl(0x9a8478, SURF.seam), LAT = pl(0x9c7466), CAP = pl(0x4a4442);

function cornice(f: F) {
  const k = f.k, L = f.L, T = f.T, y = T - 0.55;
  if (k.lod > 1) {
    f.face(PENT, [[0, y, 0], [L, y, 0], [L, y - 0.5, 0.6], [0, y - 0.5, 0.6]], 0, 1, 1);
    f.flat(CREAM, 0.1, L - 0.1, y - 1.2, y - 0.5, 0.1);
    return;
  }
  f.blk(CREAM, 0.1, L - 0.1, y - 1.2, y - 0.5, 0, 0.1, k.lod ? 'f' : 'flr');
  f.face(PENT, [[0, y, 0], [L, y, 0], [L, y - 0.5, 0.72], [0, y - 0.5, 0.72]], 0, 1, 1);
  for (const [s, n] of [[0, -1], [L, 1]]) f.face(CREAM2, [[s, y, 0], [s, y - 0.5, 0.72], [s, y - 0.72, 0.72], [s, y - 0.72, 0]], n, 0, 0);
  f.mould(CREAM, 0, L, y - 0.5, [[0.74, 0], [0.74, 0.1], [0.6, 0.17], [0.1, 0.17]]);
  f.mould(CREAM2, 0.08, L - 0.08, y - 1.12, [[0.1, 0], [0.17, 0], [0.17, 0.07], [0, 0.14]]);
  if (k.lod) return;
  f.row(CREAM2, 0.2, L - 0.2, y - 0.86, y - 0.72, 0.3, 0.13, 0.3, 0.1);
  for (const s of D.spaced(0.1, L - 0.1, 0.6)) {
    f.face(tone(PENT, 0.72), [[s, y + 0.02, 0], [s + 0.14, y + 0.02, 0], [s + 0.14, y - 0.48, 0.72], [s, y - 0.48, 0.72]], 0, 1, 1);
    f.face(tone(PENT, 1.2), [[s - 0.08, y + 0.02, 0], [s, y + 0.02, 0], [s, y - 0.48, 0.72], [s - 0.08, y - 0.48, 0.72]], 0, 1, 1);
  }
  f.flat(CREAM2, 0, L, y, T - 0.08, 0.02);
  f.flat(LAT, 0, L, y + 0.2, y + 0.26, 0.035);
  for (const s of D.spaced(0, L, 0.36)) f.flat(LAT, s - 0.035, s + 0.035, y + 0.04, T - 0.1, 0.04);
  f.blk(CAP, 0, L + 0.03, T - 0.08, T + 0.02, -0.3, 0.05, 'frtd');
}

function upper(f: F) {
  const k = f.k, w = f.wins().filter((x) => x.y0 > 4);
  if (!w.length) return;
  const y0 = w[0].y0, y1 = w[0].y1, rise = 0.2, sp = y1 - rise;
  f.box(STONE, 0, f.L, y0 - 0.24, y0, 0.08);
  if (k.lod > 1) { f.flat(STONE, 0.2, f.L - 0.2, sp, sp + 0.24, 0.1); return; }
  let s = 0.15;
  for (const x of w) {
    f.box(STONE, s, x.s0, sp, sp + 0.24, 0.06);
    s = x.s1;
    if (!k.lod) for (const g of [-1, 1]) for (let j = 0; j < 4; j++) {
      const t0 = (j / 4) * (Math.PI / 2), t1 = ((j + 1) / 4) * (Math.PI / 2);
      const a = x.s + g * x.hw * Math.cos(t0), b = x.s + g * x.hw * Math.cos(t1);
      f.poly(f.wall, [[a, sp + rise * Math.sin(t0)], [b, sp + rise * Math.sin(t1)], [b, y1 + 0.02], [a, y1 + 0.02]], 0.01);
    }
    f.arch(STONE, x.s, sp, x.hw, rise, 0.24, 0.06);
    if (!k.lod) f.flat(DARK, x.s0, x.s1, y0 + 0.68, y0 + 0.8, -0.14);
  }
  f.box(STONE, s, f.L - 0.15, sp, sp + 0.24, 0.06);
}

function front(f: F) {
  const k = f.k, L = f.L, M = L / 2, H = 2.75, top = 3.85;
  if (k.lod > 1) { f.flat(CREAM, 0.15, L - 0.15, top, 4.2, 0.12); return; }
  f.mould(CREAM, 0.1, L - 0.1, 4.25, [[0, 0], [0.2, 0], [0.2, 0.1], [0.12, 0.18], [0.12, 0.42], [0, 0.42]]);
  for (const [a, b] of [[0.15, 0.45], [L - 0.45, L - 0.15]]) f.box(CREAM, a, b, -0.5, top, 0.12);
  f.box(CREAM, M - 0.3, M + 0.3, -0.5, top, 0.08);
  f.flat(MAUVE, M - 0.1, M + 0.1, -0.5, top, k.lod ? 0.12 : 0.1);
  for (const g of [0, 1]) {
    const R = (a: number, b: number): Q => (g ? [L - b, L - a] : [a, b]);
    const [a, b] = R(0.45, M - 0.3);
    f.box(CREAM, a, b, H, H + 0.22, 0.08);
    f.box(CREAM, a, b, top - 0.12, top, 0.07);
    const [c, d] = R(1.75, 2.05);
    f.box(CREAM, c, d, -0.5, H, 0.08);
    if (!k.lod) {
      const [e0, e1] = R(0.45, 0.55), [g0, g1] = R(M - 0.4, M - 0.3);
      f.fine(CREAM, e0, e1, H + 0.22, top - 0.12, 0.06); f.fine(CREAM, g0, g1, H + 0.22, top - 0.12, 0.06);
      const [r0, r1] = R(0.45, 1.75);
      f.blk(CREAM2, r0, r1, H - 0.04, H, -1.1, 0, 'd');
      const d0 = k.doors.find((o) => o.wall === f.w && o.s > r0 && o.s < r1);
      if (d0) { const g0 = d0.ground + d0.rise - f.b; f.blk(pl(0xa8a49a, SURF.concrete), r0, r1, g0 - 0.5, g0 + 0.01, -1.1, 0.05, 'ft'); }
    }
  }
  if (k.lod) return;
  const low = f.wins().filter((v) => v.y0 < 3);
  for (let i = 0; i + 1 < low.length; i += 2) {
    const [p, q] = [low[i], low[i + 1]], a = i ? M + 0.3 : 2.05, b = i ? L - 2.05 : M - 0.3;
    f.blk(CREAM, a, p.s0, p.y0, H, 0, 0.06, 'fr'); f.blk(CREAM, p.s1, q.s0, p.y0, H, 0, 0.06, 'flr'); f.blk(CREAM, q.s1, b, p.y0, H, 0, 0.06, 'fl');
    for (const x of [p, q]) f.blk(CREAM, x.s0, x.s1, x.y1, H, 0, 0.06, 'fd');
    f.fine(CREAM, a, b, p.y0 - 0.1, p.y0, 0.11);
  }
}

function elm(f: F) {
  const k = f.k;
  if (k.lod > 1) return;
  f.box(STONE, 0, f.L, f.T - 0.32, f.T - 0.1, 0.04);
  f.box(STONE, 0, f.L, 4.26, 4.5, 0.06);
  if (!k.lod) f.blk(CAP, -0.03, f.L, f.T - 0.1, f.T + 0.02, -0.3, 0.06, 'ftd');
  for (const x of f.wins()) {
    const sp = x.y1 - x.hw;
    f.arch(tone(f.wall, 0.82), x.s, sp, x.hw, x.hw, 0.22, 0.04);
    f.poly(STONE, [[x.s - 0.08, x.y1 - 0.02], [x.s + 0.08, x.y1 - 0.02], [x.s + 0.12, x.y1 + 0.3], [x.s - 0.12, x.y1 + 0.3]], k.lod ? 0.1 : 0.07);
  }
}

function draw(k: MassSite) {
  const f = facing(k, 'W'), s = facing(k, 'S');
  if (f) { cornice(f); upper(f); front(f); }
  if (s) elm(s);
}

export default {
  id: 'osm:way/275577564',
  keepCorrections: false,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', cornice: true, bands: true, trim: true, noSign: true });
    model.b = { ...model.b, yearBuilt: 1990 };
  },
  draw,
} satisfies Site;
