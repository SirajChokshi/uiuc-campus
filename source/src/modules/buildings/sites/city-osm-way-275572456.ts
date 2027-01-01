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


const GREEN = pl(0x2c5446), GREEN2 = pl(0x3a6a58), WOOD = pl(0xb07a50, SURF.wood), IRON = pl(0x1e1f21), CONC = pl(0xa8a49a, SURF.concrete), WHITE = pl(0xe8e6e0), STEEL = pl(0x8a8c8e, SURF.metal), LAMP = pl(0xffd9a0, SURF.lamp), METAL = pl(0xa9aeac, SURF.seam);
const S = (f: F, z: number) => { const e = f.e, a = at(e, 0, 0, 0); return (z - a[2]) / e.tz; };

function lamp(f: F, s: number, y: number, o = 0) {
  if (f.k.lod) return;
  f.blk(IRON, s - 0.12, s + 0.12, y, y + 0.16, o, o + 0.18, 'flrt');
  f.blk(LAMP, s - 0.09, s + 0.09, y - 0.01, y, o + 0.03, o + 0.16, 'd');
}
function awning(f: F, s0: number, s1: number, y: number, d: number) {
  const k = f.k, lo = y - 0.55;
  f.face(GREEN2, [[s0, y, 0], [s1, y, 0], [s1, lo, d], [s0, lo, d]], 0, 1, 1);
  f.face(GREEN, [[s0, y - 0.02, 0], [s1, y - 0.02, 0], [s1, lo - 0.02, d], [s0, lo - 0.02, d]], 0, -1, -1);
  f.blk(GREEN2, s0, s1, lo - 0.25, lo, d - 0.02, d, 'fk');
  if (k.lod > 1) return;
  for (const [s, n] of [[s0, -1], [s1, 1]]) for (const m of [1, -1]) f.face(GREEN, [[s, y, 0], [s, lo, d], [s, lo - 0.25, d], [s, lo - 0.25, 0]], n * m, 0, 0);
  if (k.close) for (const s of D.spaced(s0, s1, 0.3)) f.poly(GREEN2, [[s - 0.15, lo - 0.25], [s + 0.15, lo - 0.25], [s, lo - 0.36]], d);
}
function rail(f: F, s0: number, s1: number, y: number, o: number) {
  if (f.k.lod) return;
  f.blk(IRON, s0, s1, y + 0.98, y + 1.04, o, o + 0.06, 'ftkd');
  f.blk(IRON, s0, s1, y + 0.82, y + 0.86, o + 0.01, o + 0.05, 'ftk');
  f.blk(IRON, s0, s1, y + 0.1, y + 0.15, o + 0.01, o + 0.05, 'ftk');
  D.spaced(s0, s1, f.k.close ? 0.14 : 0.35).forEach((s, i) => {
    const t = i % 4 ? 1.04 : 1.16, w = i % 4 ? 0.016 : 0.03;
    f.blk(IRON, s - w, s + w, y + (i % 4 ? 0.15 : 0), y + t, o + 0.015, o + 0.045, 'fk');
  });
}
function coping(f: F, c: Surf) {
  f.box(c, 0, f.L, f.T - 0.14, f.T + 0.04, 0.06);
  if (!f.k.lod) f.blk(c, 0, f.L, f.T, f.T + 0.04, -0.3, 0, 't');
}

function patio(f: F) {
  const k = f.k, a = S(f, -649.7), b = S(f, -654.3), H = 3.2, D0 = -1.6;
  f.box(GREEN, a - 0.3, f.L, H, H + 0.34, 0.34);
  f.box(GREEN, 0, a - 0.3, H - 0.02, H + 0.34, 0.06);
  coping(f, GREEN);
  if (k.lod < 2) {
    f.box(CONC, a - 0.3, f.L, -0.9, 0.08, 0.36);
    f.blk(CONC, a, b, -0.5, 0.08, D0, 0, 't');
    f.blk(GREEN, a, b, H - 0.03, H, D0, 0, 'd');
    const posts = [a - 0.12, (a + b) / 2, b + 0.12];
    for (const s of posts) {
      if (k.lod) f.flat(WOOD, s - 0.16, s + 0.16, 0.08, H, 0.3);
      else { f.blk(WOOD, s - 0.16, s + 0.16, 0.08, H, 0, 0.32, 'fklr'); f.blk(tone(WOOD, 0.85), s - 0.19, s + 0.19, 0.08, 0.3, 0, 0.35, 'flrt'); }
    }
    for (let i = 0; i < 2; i++) {
      const s0 = posts[i] + 0.16, s1 = posts[i + 1] - 0.16, c = (s0 + s1) / 2;
      if (k.lod) f.flat(IRON, s0, s1, 0.95, 1.12, 0.2); else rail(f, s0, s1, 0.08, 0.14);
      lamp(f, c, H + 0.42);
      if (!k.lod) {
        f.blk(IRON, c - 0.8, c + 0.8, 0.8, 0.85, -1.15, -0.5, 'flrtd');
        for (const o of [-1.45, -0.42]) f.blk(IRON, c - 0.8, c + 0.8, 0.5, 0.54, o, o + 0.24, 'flrt');
        for (const x of [c - 0.55, c + 0.55]) { f.blk(IRON, x - 0.03, x + 0.03, 0.08, 0.8, -0.86, -0.8, 'flr'); f.blk(IRON, x - 0.03, x + 0.03, 0.45, 0.5, -1.4, -0.25, 'flr'); }
        f.blk(LAMP, c - 0.12, c + 0.12, H - 0.12, H - 0.03, -0.9, -0.66, 'flrd');
      }
    }
    if (!k.lod) f.blk(WHITE, 0, f.L, f.T - 0.45, f.T - 0.28, 0, 0.1);
  }
  const r0 = S(f, -645.9), r1 = S(f, -649.2);
  awning(f, r0 - 0.2, r1 + 0.2, 3.85, 1.3);
  const d = k.doors.find((o) => o.wall === f.w);
  if (d && k.lod < 2) {
    const g = d.ground + d.rise - f.b, o = d.seat ?? -1.0;
    f.blk(CONC, r0, r1, g - 0.8, g + 0.01, o, 0.05, 'ft');
    f.blk(GREEN, r0, r1, H - 0.04, H, o, 0, 'd');
    f.flat(GREEN, r0, d.s - d.w / 2 - 0.05, g, g + 1.1, o + 0.03); f.flat(GREEN, d.s + d.w / 2 + 0.05, r1, g, g + 1.1, o + 0.03);
    f.blk(GREEN, r0, r0 + 0.03, g, g + 1.1, o, 0, 'r'); f.blk(GREEN, r1 - 0.03, r1, g, g + 1.1, o, 0, 'l');
    f.flat(GREEN, r0, r1, g + d.h + 0.05, H, o + 0.04);
    const v = Math.min(r0 + 1.25, d.s - d.w / 2 - 0.1), q = 0.4;
    f.blk(WHITE, r0 - 0.02, v + 0.02, g - 0.6, g + 0.12, 0, q + 0.02, 'flr');
    f.blk(GREEN, r0, v, g + 0.12, g + 1.3, -0.1, q, 'fklrt');
    f.blk(GREEN, r0, r0 + 0.14, g + 1.3, H, q - 0.14, q, 'fklr'); f.blk(GREEN, v - 0.14, v, g + 1.3, H, q - 0.14, q, 'fklr');
    f.blk(GREEN, r0, v, H - 0.2, H, -0.1, q, 'flrd');
    if (!k.lod) f.blk(GREEN, r0, r0 + 0.12, g + 0.12, g + 1.3, o, -0.1, 'rt');
  }
}

function hall(f: F, quoins: boolean) {
  const k = f.k;
  coping(f, WHITE);
  if (k.lod > 1) return;
  f.box(GREEN, 0, f.L, -0.6, 0.3, 0.04);
  for (const [z, h] of [[-616.5, 2.4], [-623, 2.4], [-629.3, 2.4], [-635.5, 2.4], [-641.8, 2.6]]) { const s = S(f, z); f.box(GREEN, s - h, s + h, 3.75, 4.2, 0.25); }
  if (k.lod) return;
  for (const x of f.wins()) {
    f.fine(GREEN, x.s0 - 0.1, x.s0, x.y0, x.y1, 0.06); f.fine(GREEN, x.s1, x.s1 + 0.1, x.y0, x.y1, 0.06);
    f.fine(GREEN, x.s0 - 0.12, x.s1 + 0.12, x.y0 - 0.1, x.y0, 0.1); f.fine(GREEN, x.s0, x.s1, x.y1, 3.75, 0.06);
  }
  if (quoins) for (let y = 0.5, i = 0; y < 3.5; y += 0.6, i++) f.fine(GREEN, f.L - (i % 2 ? 0.35 : 0.5), f.L, y, y + 0.32, 0.06);
  for (const s of D.spaced(1, f.L - 1, 4.5)) lamp(f, s, 4.4);
}

function walk(f: F, s0: number, s1: number) {
  const k = f.k, n = Math.ceil((s1 - s0) / (k.lod ? 14 : 3)), w = 3.2, c = pl(0xb8b4aa, SURF.concrete);
  const g = (s: number, o: number, h = 0.04): P3 => { const [x, , z] = f.p(s, 0, o); return [x, k.groundY(x, z) + h, z]; };
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.m.paint(c).faceTo([g(a, 0), g(b, 0), g(b, w), g(a, w)], 0, 1, 0);
    if (k.lod) continue;
    k.m.paint(c).faceTo([g(a, w), g(b, w), g(b, w + 0.3, -0.1), g(a, w + 0.3, -0.1)], f.e.nx, 2, f.e.nz);
    if (i) k.m.paint(tone(c, 0.8)).faceTo([g(a - 0.02, 0, 0.05), g(a + 0.02, 0, 0.05), g(a + 0.02, w, 0.05), g(a - 0.02, w, 0.05)], 0, 1, 0);
  }
  if (!k.lod) for (const [s, d] of [[s0, -1], [s1, 1]]) k.m.paint(c).faceTo([g(s, 0), g(s, w), g(s + d * 0.3, w, -0.1), g(s + d * 0.3, 0, -0.1)], f.e.tx * d, 2, f.e.tz * d);
}

function shed(f: F) {
  const k = f.k, s0 = 1.2, s1 = f.L - 0.8, d = 2.0, h = 2.7;
  f.blk(METAL, s0, s1, -0.8, h, 0, d, k.col ? 'flr' : 'flrt');
  if (k.col || k.lod) return;
  f.blk(STEEL, s0 - 0.05, s1 + 0.05, h, h + 0.1, 0, d + 0.08);
  for (const s of D.spaced(s0, s1, 0.6)) f.flat(tone(METAL, 0.85), s - 0.03, s + 0.03, -0.3, h, d + 0.01);
}

function draw(k: MassSite) {
  const e = facing(k, 'E'), n = facing(k, 'N');
  if (k.mass.part === 0) {
    if (e) { patio(e); if (k.lod < 2) walk(e, 0, e.L + 3.5); }
    if (n) coping(n, GREEN);
  } else {
    if (e) { hall(e, true); if (k.lod < 2) walk(e, 0, e.L); }
    if (n && k.lod < 2) coping(n, WHITE);
    const ww = k.detail.walls.find((q) => q.e.nx < -0.7 && q.runs.some((r) => r.hide < k.mass.y0)), w = ww && new F(k, ww), s = facing(k, 'S');
    for (const g of [w, s]) if (g && k.lod < 2) { coping(g, WHITE); g.box(GREEN, 0, g.L, -0.6, 0.3, 0.04); }
    if (s) shed(s);
  }
}

export default {
  id: 'osm:way/275572456',
  keepCorrections: false,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', cornice: true, bands: true, trim: true, noSign: true });
    model.b = { ...model.b, yearBuilt: 2005 };
  },
  draw,
  collide(k) { if (k.mass.part === 1) { const s = facing(k, 'S'); if (s) shed(s); } },
} satisfies Site;
