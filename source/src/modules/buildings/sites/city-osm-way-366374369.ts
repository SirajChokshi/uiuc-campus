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


const STONE = pl(0xc8c0b2, SURF.dressed), STONE2 = pl(0xb4ac9e, SURF.dressed), BUFF = pl(0xd8ae80, SURF.brick3), BUFF2 = pl(0xc9a07a, SURF.brick3), CAP = pl(0x8e8a84, SURF.concrete);

function stop(f: F, c: number, y: number, hw: number, h: number) {
  const k = f.k, d = 0.2;
  f.poly(STONE, [[c - hw, y], [c + hw, y], [c + hw * 0.35, y - h], [c - hw * 0.35, y - h]], k.lod ? 0.14 : d);
  if (k.lod) return;
  for (const g of [-1, 1]) f.face(STONE2, [[c + g * hw, y, 0], [c + g * hw, y, d], [c + g * hw * 0.35, y - h, d], [c + g * hw * 0.35, y - h, 0]], g, -0.3, 0);
  f.blk(STONE, c - hw - 0.03, c + hw + 0.03, y, y + 0.1, 0, d + 0.03);
  if (k.close) f.blk(STONE2, c - 0.05, c + 0.05, y - h * 0.75, y - 0.08, d, d + 0.03);
}

function pier(f: F, c: number, hw: number, y: number, belt: number) {
  const k = f.k, T = f.T;
  if (k.lod) { f.flat(tone(f.wall, 0.85), c + hw - 0.08, c + hw, y, T, 0.08); return; }
  f.blk(f.wall, c - hw, c + hw, y + 0.1, T - 0.3, 0, 0.14, 'flr');
  f.blk(BUFF2, c - hw - 0.02, c + hw + 0.02, belt, belt + 0.16, 0, 0.18);
  f.blk(f.wall, c - hw - 0.03, c + hw + 0.03, T - 0.3, T - 0.2, 0, 0.18, 'flrd');
  f.blk(f.wall, c - hw - 0.06, c + hw + 0.06, T - 0.2, T - 0.08, 0, 0.22, 'flrd');
  f.blk(CAP, c - hw - 0.08, c + hw + 0.08, T - 0.08, T + 0.06, -0.3, 0.24);
}

const TRIM = pl(0xb4aea4), TRIM2 = pl(0xa29c92), IRON = pl(0x2c2c2e);

function front(f: F) {
  const k = f.k, L = f.L, H = 2.8, top = 3.9, r0 = 4.9, r1 = 7.5;
  if (k.lod > 1) { f.flat(TRIM, 0.1, L - 0.1, top - 0.1, top + 0.25, 0.12); return; }
  f.mould(TRIM, 0.1, L - 0.1, top + 0.3, [[0, 0], [0.2, 0.02], [0.2, 0.12], [0.12, 0.18], [0.12, 0.4], [0, 0.4]]);
  f.box(TRIM, 0.15, L - 0.15, H, H + 0.18, 0.08);
  for (const [a, b] of [[0.15, 0.45], [r0 - 0.25, r0], [r1, r1 + 0.25], [L - 0.45, L - 0.15]]) f.box(TRIM, a, b, -0.5, H, 0.1);
  const n = 5, w = (L - 0.6) / n;
  for (let i = 0; i <= n; i++) { const c = 0.3 + i * w; f.box(TRIM, c - 0.15 + (i ? 0.05 : 0), c + 0.15 - (i < n ? 0.05 : 0), H + 0.18, top - 0.1, 0.08); }
  if (k.lod) return;
  const low = f.wins().filter((x) => x.y0 < 3);
  if (low.length) {
    const y0 = low[0].y0, y1 = low[0].y1;
    let s = 0.45;
    for (const x of low) { f.blk(TRIM, s, x.s0, y0, H, 0, 0.07, 'flr'); f.blk(TRIM, x.s0, x.s1, y1, H, 0, 0.07, 'fd'); s = x.s1; }
    f.blk(TRIM, s, r0 - 0.25, y0, H, 0, 0.07, 'fl');
    f.fine(TRIM, 0.45, r0 - 0.25, y0 - 0.1, y0, 0.12);
    f.fine(TRIM2, 0.45, r0 - 0.25, -0.5, 0.2, 0.05);
  }
  const d = k.doors.find((o) => o.wall === f.w && o.s > r0 && o.s < r1);
  if (d) {
    const g = d.ground + d.rise - f.b, o = d.seat ?? -1.4;
    f.blk(TRIM2, r0, r1, H - 0.04, H, o, 0, 'd');
    f.blk(pl(0xa8a49a, SURF.concrete), r0, r1, g - 0.6, g + 0.01, o, 0.05, 'ft');
    f.blk(TRIM, r0, r1, g + d.h, H, o, o + 0.06, 'fd');
    f.blk(TRIM, d.s - d.w / 2 - 0.12, d.s - d.w / 2, g, g + d.h, o, o + 0.06, 'flr'); f.blk(TRIM, d.s + d.w / 2, d.s + d.w / 2 + 0.12, g, g + d.h, o, o + 0.06, 'flr');
    k.m.paint(IRON).beam(f.p(r0 + 0.08, g + 0.85, -0.1), f.p(r0 + 0.08, g + 1.0, o + 0.1), 0.05);
  }
  const e = k.doors.find((o) => o.wall === f.w && o.s > r1);
  if (e) {
    const g = e.ground + e.rise - f.b, a = e.s - e.w / 2, b = e.s + e.w / 2;
    f.blk(TRIM, r1 + 0.25, L - 0.45, g + e.h, H, 0, 0.07, 'fd');
    f.blk(TRIM, a - 0.14, a, g, g + e.h, 0, 0.07, 'flr'); f.blk(TRIM, b, b + 0.14, g, g + e.h, 0, 0.07, 'flr');
  }
}

function draw(k: MassSite) {
  const f = facing(k, 'W');
  if (!f) return;
  front(f);
  if (k.lod > 1) return;
  const w = f.wins().filter((x) => x.y0 > 4);
  if (w.length < 4) return;
  const L = f.L, T = f.T, y0 = w[0].y0, y1 = w[0].y1, belt = y1 + 0.65;
  f.box(BUFF2, 0, L, belt, belt + 0.16, 0.04);
  if (!k.lod) f.blk(CAP, 0, L, T - 0.08, T + 0.02, -0.3, 0.04, 'ftd');
  for (const x of w) {
    const j = 0.24;
    f.box(STONE, x.s0 - j, x.s0, y0, y1 + 0.06, 0.05); f.box(STONE, x.s1, x.s1 + j, y0, y1 + 0.06, 0.05);
    f.box(STONE, x.s0 - 0.1, x.s1 + 0.1, y0 - 0.15, y0, 0.1);
    const n = k.lod ? 2 : 5, h = 0.42 / n;
    for (let i = 0; i < n; i++) { const hw = x.hw * (1 - (i / n) * 0.75); f.box(BUFF, x.s - hw, x.s + hw, y1 + i * h, y1 + (i + 1) * h, 0.035); }
    if (k.close) for (const s of [x.s0 - j + 0.08, x.s1 + 0.08]) f.flat(STONE2, s, s + 0.08, y0 + 0.15, y1 - 0.1, 0.06);
  }
  const mid = (y0 + y1) / 2;
  for (const c of [0.3, L - 0.3]) { pier(f, c, 0.2, mid, belt); stop(f, c, mid, 0.22, 0.5); }
  for (const c of [(w[0].s + w[1].s) / 2, (w[2].s + w[3].s) / 2]) { pier(f, c, 0.17, y1 - 0.05, belt); stop(f, c, y1 - 0.05, 0.19, 0.45); }
}

export default {
  id: 'osm:way/366374369',
  keepCorrections: false,
  style(st) { st.feat = new Set(st.feat); for (const f of ['piers', 'brackets', 'pilasters']) st.feat.delete(f); },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', cornice: true, bands: true, trim: true, noSign: true, drop: ['piers', 'brackets', 'pilasters'] });
    model.b = { ...model.b, yearBuilt: 1990 };
  },
  draw,
} satisfies Site;
