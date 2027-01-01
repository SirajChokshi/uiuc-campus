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
  id: 'osm:way/402050769',
  keepCorrections: false,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', cornice: true, bands: true, noSign: true }); },
  draw(k) {
    const f = faceOf(k, 'S');
    if (!f) return;
    const L = f.L, T = f.top, W = pl(0xeceae4), G = pl(0xd6d2c8), S = pl(0xd8ccb4, SURF.stone), C = pl(0xe4dfd2);
    f.solid(W, 0, L, T - 1.5, T - 0.4, 0, 0.14);
    f.solid(W, -0.25, L + 0.1, T - 0.4, T + 0.05, -0.4, 0.65);
    f.solid(C, 0.25, L - 0.25, 3.1, 3.7, 0, 0.12);
    const d = D.mainDoor(k), ds = d ? d.s : L - 1.5, hw = d ? d.w / 2 : 0.5;
    const win = { ...k.detail.style.win, frame: 0x6a625a };
    k.pane(f.e, 0.6, ds - hw - 0.25, f.b + 0.65, f.b + 2.95, 0.03, win);
    f.box(C, 0.4, ds - hw - 0.1, -0.3, 0.65, 0.1);
    if (k.lod > 1) return;
    f.box(G, 0, L, T - 1.65, T - 1.5, 0.22);
    f.box(G, -0.1, L + 0.05, T - 0.55, T - 0.4, 0.42);
    f.row(G, 0.1, L - 0.1, T - 0.68, T - 0.55, 0.24, 0.11, 0.12, 0.14);
    for (const s of [0.2, 0.55, L / 2 - 0.18, L / 2 + 0.18, L - 0.55, L - 0.2]) {
      f.box(W, s - 0.1, s + 0.1, T - 1.0, T - 0.4, 0.42, 0.14);
      f.box(W, s - 0.09, s + 0.09, T - 1.45, T - 1.0, 0.2, 0.14);
      f.fine(W, s - 0.07, s + 0.07, T - 1.95, T - 1.65, 0.18);
    }
    for (const c of [L * 0.3, L * 0.7]) f.fine(G, c - 0.8, c + 0.8, T - 1.35, T - 0.9, 0.03, 0.14);
    f.row(f.tone(0.9), 0.05, L - 0.05, T - 1.9, T - 1.7, 0.4, 0.2, 0.07);
    const w = f.wins();
    if (w.length) {
      f.box(S, 0.15, L - 0.15, w[0].y0 - 0.22, w[0].y0, 0.12);
      for (const x of w) {
        const sp = x.y1 - x.hw;
        f.arch(f.tone(0.85), x.s, sp, x.hw, x.hw, 0.24, 0.07);
        for (const s of [x.s0 - 0.12, x.s1]) f.fine(f.tone(0.9), s, s + 0.12, x.y0, sp, 0.05);
        f.poly(S, [[x.s - 0.1, x.y1 - 0.08], [x.s + 0.1, x.y1 - 0.08], [x.s + 0.17, x.y1 + 0.5], [x.s - 0.17, x.y1 + 0.5]], 0.16);
        f.fine(S, x.s - 0.1, x.s + 0.1, x.y1 - 0.05, x.y1 + 0.45, 0.15);
      }
    }
    f.box(C, 0.2, L - 0.2, 3.7, 3.85, 0.25);
    f.box(C, 0.35, 0.6, -0.3, 3.1, 0.12); f.box(C, ds - hw - 0.25, ds - hw - 0.02, -0.3, 3.1, 0.12);
    f.box(C, ds + hw + 0.02, L - 0.25, -0.3, 3.1, 0.12);
    f.box(C, 0.6, L - 0.25, 2.95, 3.1, 0.1);
    f.box(C, ds - hw - 0.02, ds + hw + 0.02, 2.35, 2.45, 0.1);
    k.pane(f.e, ds - hw, ds + hw, f.b + 2.45, f.b + 2.95, 0.03, win);
    f.row(pl(0xcfc8b8), 0.6, ds - hw - 0.3, 0.12, 0.5, 1.1, 0.85, 0.03, 0.1);
  },
} satisfies Site;
