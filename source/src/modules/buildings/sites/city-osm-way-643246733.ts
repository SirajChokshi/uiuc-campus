import { SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const pl = (c: number, s: number = SURF.plain): Surf => ({ s, c });

class Face {
  k: MassSite; w: Wall; e: Edge; L: number; b: number; top: number; wall: Surf;
  constructor(k: MassSite, w: Wall) {
    this.k = k; this.w = w;
    this.e = w.e; this.L = w.e.len; this.b = k.model.base; this.top = k.top - this.b; this.wall = w.style.wall;
  }
  box(f: Surf, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) {
    const m = this.k.m.paint(f), a = this.b + y0, c = this.b + y1;
    if (this.k.lod > 0) m.wall(this.e, s0, s1, a, c, s0, a, o + Math.max(d, 0.08));
    else if (o) m.ebox(this.e, s0, s1, a, c, o, o + d);
    else m.relief(this.e, s0, s1, a, c, d);
    return this;
  }
  solid(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    this.k.m.paint(f).ebox(this.e, s0, s1, this.b + y0, this.b + y1, o0, o1); return this;
  }
  flat(f: Surf, s0: number, s1: number, y0: number, y1: number, o = 0.03) {
    this.k.m.paint(f).wall(this.e, s0, s1, this.b + y0, this.b + y1, s0, this.b + y0, o); return this;
  }
  fine(f: Surf, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) { return this.k.lod ? this : this.box(f, s0, s1, y0, y1, d, o); }
  frame(f: Surf, s0: number, s1: number, y0: number, y1: number, t: number, d: number) {
    this.box(f, s0, s1, y0, y0 + t, d); this.box(f, s0, s1, y1 - t, y1, d);
    this.box(f, s0, s0 + t, y0 + t, y1 - t, d); return this.box(f, s1 - t, s1, y0 + t, y1 - t, d);
  }
  row(f: Surf, s0: number, s1: number, y0: number, y1: number, pitch: number, w: number, d: number, o = 0) {
    if (this.k.lod) return this;
    const n = Math.max(1, Math.round((s1 - s0) / pitch));
    for (let i = 0; i < n; i++) { const c = s0 + ((i + 0.5) * (s1 - s0)) / n; this.box(f, c - w / 2, c + w / 2, y0, y1, d, o); }
    return this;
  }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.b + y, o); }
  poly(f: Surf, pts: [number, number][], o = 0.03) {
    this.k.m.paint(f).faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this;
  }
  arch(f: Surf, c: number, y: number, hw: number, rise: number, t: number, d: number) {
    const n = this.k.lod ? 5 : 10, m = this.k.m.paint(f), o = this.k.lod ? Math.max(d, 0.08) : d;
    const q = (i: number, g: number, oo: number) => { const a = (Math.PI * i) / n; return this.p(c + Math.cos(a) * (hw + g), y + Math.sin(a) * (rise + g), oo); };
    for (let i = 0; i < n; i++) {
      m.faceTo([q(i, 0, o), q(i + 1, 0, o), q(i + 1, t, o), q(i, t, o)], this.e.nx, 0, this.e.nz);
      if (this.k.lod) continue;
      const a = (Math.PI * (i + 0.5)) / n, dx = this.e.tx * Math.cos(a), dz = this.e.tz * Math.cos(a);
      m.faceTo([q(i, t, 0), q(i + 1, t, 0), q(i + 1, t, o), q(i, t, o)], dx, Math.sin(a), dz);
      m.faceTo([q(i, 0, 0), q(i + 1, 0, 0), q(i + 1, 0, o), q(i, 0, o)], -dx, -Math.sin(a), -dz);
    }
    return this;
  }
  wins() { return D.windows(this.k, this.w, { all: true }).map((o) => ({ o, s: o.s, s0: o.s0, s1: o.s1, y0: o.y0 - this.b, y1: o.y1 - this.b, hw: o.width / 2 })); }
  tone(t: number): Surf { return { s: this.wall.s, c: shade(this.wall.c, t) }; }
}

function faceOf(k: MassSite, side: string): Face | undefined {
  const w = D.wallsFacing(k, side, { min: 1 }).sort((a, b) => b.e.len - a.e.len)[0];
  return w ? new Face(k, w) : undefined;
}

export default {
  id: 'osm:way/643246733',
  keepCorrections: false,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true, noSign: true }); model.b = { ...model.b, yearBuilt: 1975 }; },
  draw(k) {
    const f = faceOf(k, 'S');
    if (!f || k.mass.part > 1) return;
    const L = f.L, T = f.top;
    if (k.mass.part === 0) {
      const K = pl(0x262322), y0 = 5.0, A = pl(0xc8c8c4);
      const win = { ...k.detail.style.win, frame: 0x9a9a96 };
      k.pane(f.e, 0.5, 3.9, f.b + 0.6, f.b + 3.0, 0.03, win);
      f.box(pl(0xe2e2de), 0.5, 3.9, -0.2, 0.6, 0.08);
      f.box(A, 0.5, 3.9, 2.4, 2.48, 0.07);
      for (const s of [1.63, 2.77]) f.box(A, s - 0.04, s + 0.04, 0.6, 3.0, 0.07);
      f.box(K, 0, L, T - 0.12, T, 0.06);
      if (k.lod < 2) {
        f.box(K, 0, L, T - 0.62, T - 0.54, 0.04);
        for (const s of [0.12, L - 0.2]) f.flat(K, s, s + 0.08, y0, T - 0.62);
      }
      for (let i = 0; i < 4; i++) {
        const c = L * (0.245 + i * 0.17), a = c - 0.38, b = c + 0.38;
        f.solid(f.wall, a, b, y0, T + 0.15, -0.5, 0.32);
        f.solid(K, a + 0.12, b - 0.12, T + 0.15, T + 0.32, -0.4, 0.26);
        for (const s of [a + 0.08, b - 0.2]) f.flat(K, s, s + 0.12, y0, T + 0.15, 0.34);
        if (k.lod < 2) {
          f.solid(K, a - 0.02, b + 0.02, T - 0.1, T + 0.12, 0.2, 0.36);
          f.box(K, c - 0.06, c + 0.06, T - 0.5, T - 0.1, 0.03, 0.32);
          f.box(f.tone(1.08), c - 0.1, c + 0.1, y0, T - 0.5, 0.08, 0.32);
        }
      }
      return;
    }
    if (k.lod > 1) return;
    const w = f.wins();
    D.sill(k, w.map((x) => x.o), { kind: 'stone', h: 0.14, d: 0.08, color: 0xcfc4ae });
    f.box(f.tone(0.8), 0, L, T - 0.15, T, 0.05);
    f.frame(f.tone(1.06), 0.9, L - 0.9, 8.5, 9.6, 0.22, 0.08);
    f.flat(f.tone(0.88), 1.12, L - 1.12, 8.72, 9.38, 0.015);
    f.box(f.tone(0.92), 0, L, 5.15, 5.35, 0.05);
  },
} satisfies Site;
