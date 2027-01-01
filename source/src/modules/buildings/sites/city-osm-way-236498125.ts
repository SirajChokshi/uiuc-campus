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


const INK = pl(0x4a4a48), EDGE = pl(0x8e8a82), CAP = pl(0x77756f, SURF.metal), BRICK = pl(0x8a5a48, SURF.brick), STEEL = pl(0x9a9c9c, SURF.metal), BLOCK = pl(0xd6cfbf, SURF.block), DOORC = pl(0xbdbab2), DARK = pl(0x2a2a2a);

function board(f: F, c: number, w: number, y0: number, y1: number) {
  f.flat(INK, c - w / 2 - 0.2, c + w / 2 + 0.2, y0 - 0.15, y1 + 0.15, 0.015);
  if (!f.k.lod) { f.flat(EDGE, c - w / 2 - 0.1, c + w / 2 + 0.1, y0 - 0.08, y0 - 0.03, 0.025); f.flat(EDGE, c - w / 2 - 0.1, c + w / 2 + 0.1, y1 + 0.03, y1 + 0.08, 0.025); }
}
function paint(f: F, text: string, c: number, w: number, y0: number, y1: number, lines?: string[]) {
  if (f.k.lod) return;
  f.k.signs.push({ text, ...(lines ? { lines } : {}), p: f.p(c, (y0 + y1) / 2, 0.04), nx: f.e.nx, nz: f.e.nz, w, h: y1 - y0, fg: 0xb4afa4, bg: 0x3c3c3a, serif: false, lit: false, font: 'condensed' });
}
function chimney(f: F) {
  const k = f.k, s = f.L - 0.5, T = f.T;
  f.blk(BRICK, s - 0.4, s + 0.4, T - 0.6, T + 0.8, -1.0, -0.2, 'fklrt');
  if (k.lod > 1) return;
  f.blk(STEEL, s - 0.55, s + 0.55, T + 1.25, T + 1.33, -1.15, -0.05, 'fklrtd');
  if (!k.lod) for (const a of [-0.35, 0.35]) for (const o of [-0.95, -0.25]) f.blk(STEEL, s + a - 0.03, s + a + 0.03, T + 0.8, T + 1.25, o - 0.03, o + 0.03, 'fklr');
  else f.blk(DARK, s - 0.3, s + 0.3, T + 0.8, T + 1.25, -0.9, -0.3, 'fklr');
}
function west(f: F) {
  const k = f.k, L = f.L, T = f.T;
  board(f, L - 2.9, 5.0, 2.45, 4.05);
  paint(f, 'ELECTRIC & ACETYLENE', L - 2.9, 5.0, 3.5, 4.05); paint(f, 'WELDING', L - 2.9, 5.0, 2.45, 3.5);
  board(f, 6.4, 3.8, 1.9, 3.95); paint(f, 'MACHINE', 6.4, 3.8, 2.95, 3.95); paint(f, 'SHOP', 6.4, 3.8, 1.9, 2.9);
  chimney(f);
  if (k.lod > 1) return;
  f.box(CAP, 0, L, T - 0.1, T + 0.04, 0.05);
  if (k.lod) return;
  for (const [a, b] of [[17.4, 19.6], [20.3, 21.3]]) {
    f.flat(DOORC, a, b, 0.2, 3.0, 0.01);
    f.flat(tone(f.wall, 0.82), a - 0.05, a, 0.2, 3.05, 0.015); f.flat(tone(f.wall, 0.82), b, b + 0.05, 0.2, 3.05, 0.015); f.flat(tone(f.wall, 0.82), a, b, 3.0, 3.05, 0.015);
  }
  f.blk(STEEL, 16.0, 16.6, 3.5, 4.0, 0, 0.2);
  f.blk(STEEL, 16.28, 16.34, 0, 3.5, 0, 0.06, 'flr');
  f.blk(DARK, 11.85, 12.15, 3.6, 3.8, 0, 0.3);
  for (const d of k.doors) if (d.wall === f.w) {
    const g = d.ground + d.rise - f.b;
    f.fine(DARK, d.s - d.w / 2 - 0.08, d.s + d.w / 2 + 0.08, g + d.h, g + d.h + 0.1, 0.06);
  }
}
function step(f: F, s0: number, rise: number) {
  const T = f.T;
  f.blk(BLOCK, s0, f.L, T - 0.5, T + rise, -0.3, 0.01, 'fklrt');
  if (f.k.lod < 2) f.blk(CAP, s0, f.L, T + rise, T + rise + 0.08, -0.34, 0.05, 'fkt');
}
function draw(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.95);
  if (w) west(new F(k, w));
  for (const q of k.detail.walls) {
    if (q.e.nz < 0.5) continue;
    const f = new F(k, q);
    if (k.lod < 2) f.box(CAP, 0, f.L, f.T - 0.1, f.T + 0.04, 0.05);
    if (q.e.nx < -0.3) step(f, 1.5, 0.7); else step(f, 0, 0.7);
  }
}

export default {
  id: 'osm:way/236498125',
  keepCorrections: false,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true, trim: true, noSign: true });
    model.b = { ...model.b, yearBuilt: 1975 };
  },
  draw,
} satisfies Site;
