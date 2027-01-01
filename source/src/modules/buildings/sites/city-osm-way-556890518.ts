import * as KIT from './_city-0-kit.ts';
import { MODE, SURF, TRIM, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const dim = (a: Surf, k: number): Surf => ({ s: a.s, c: shade(a.c, k) });

interface Glaze { w: number; h: number; fh?: number; sill?: number; cols?: number; rows?: number; frame?: number; mode?: number; bits?: number; recess?: number; trim?: number; group?: number; glass?: number; lit?: number; lift?: number; fw?: number; accent?: number }

class Pen {
  k: MassSite; near: boolean; mid: boolean; far: boolean; n = 0;
  constructor(k: MassSite) { this.k = k; this.near = k.lod === 0; this.mid = k.lod === 1; this.far = k.lod === 2; }
  get m() { return this.k.m; }
  p(s: Surf) { this.k.m.paint(s); return this; }
  q(e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0) { if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.k.m.wall(e, s0, s1, y0, y1, s0, y0, o); return this; }
  h(e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { this.k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0); return this; }
  c(e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) { this.k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d); return this; }
  b(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, mask = 0) {
    this.q(e, s0, s1, y0, y1, o1);
    if (!(mask & 4)) { this.c(e, s0, y0, y1, o0, o1, -1); this.c(e, s1, y0, y1, o0, o1, 1); }
    if (!(mask & 1)) this.h(e, s0, s1, y1, o0, o1, 1);
    if (!(mask & 2)) this.h(e, s0, s1, y0, o0, o1, -1);
    return this;
  }
  box(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, mask = 0) {
    this.b(e, s0, s1, y0, y1, o0, o1, mask);
    this.k.m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o0), at(e, s0, y1, o0)], -e.nx, 0, -e.nz);
    return this;
  }
  hole(e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, wall: Surf) {
    this.p(wall).q(e, s0, s1, y0, y1, -d);
    this.p(dim(wall, 0.85)).c(e, s0, y0, y1, -d, 0, 1).c(e, s1, y0, y1, -d, 0, -1);
    this.p(dim(wall, 0.7)).h(e, s0, s1, y1, -d, 0, -1);
    this.p(dim(wall, 0.8)).h(e, s0, s1, y0, -d, 0, 1);
    return this;
  }
  f(pts: P3[], dx: number, dy: number, dz: number) { this.k.m.faceTo(pts, dx, dy, dz); return this; }
  bar(e: Edge, s: number, y0: number, y1: number, o: number, w = 0.04) {
    this.q(e, s - w / 2, s + w / 2, y0, y1, o);
    this.k.m.faceTo([at(e, s - w / 2, y0, o - 0.01), at(e, s + w / 2, y0, o - 0.01), at(e, s + w / 2, y1, o - 0.01), at(e, s - w / 2, y1, o - 0.01)], -e.nx, 0, -e.nz);
    return this;
  }
  win(key: string, e: Edge, s0: number, s1: number, y0: number, o: number, wall: Surf, g: Glaze, n = 1, rows = 1) {
    const base = this.k.detail.style.win, fh = g.fh ?? g.h, sill = g.sill ?? 0, bay = (s1 - s0) / n;
    const w: Win = { mode: g.mode ?? MODE.punched, floorH: fh, w: g.w, h: g.h, sill, recess: g.recess ?? 0.08, cols: g.cols ?? 1, rows: g.rows ?? 1, trim: g.trim ?? g.frame ?? 0x333333, trimBits: g.bits ?? 0, frame: g.frame ?? 0x333333, frameW: g.fw ?? 0.06, seed: 41, lit: g.lit ?? 0.5, room: base.room, band: 0, glass: g.glass ?? 0x3a4650, group: g.group ?? 1, shutter: 0x333333, accent: g.accent ?? g.frame ?? 0x333333, lift: g.lift ?? (g.fh ? 0 : g.h < 1.7 ? 0.8 : 0.2) };
    const id = this.k.kit.id(KEY + key, w);
    const i = this.n++;
    this.k.m.paint(wall, id, bay).wall(e, s0, s1, y0, y0 + fh * rows, bay * ((i * 3) % 17), fh * ((i * 5) % 11), o);
    return this;
  }
  pane(key: string, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, g: Partial<Glaze> = {}) {
    return this.win(key, e, s0, s1, y0, o, sf(SURF.plain, g.frame ?? 0x333333), { ...g, w: s1 - s0, h: y1 - y0 });
  }
}

const shift = (e: Edge, o: number): Edge => edgeAB(pt2(e, 0, o), pt2(e, e.len, o));
const across = (e: Edge, s: number, o0: number, o1: number): Edge => edgeAB(pt2(e, s, o0), pt2(e, s, o1));
function carve(w: Wall, s0: number, s1: number, y0: number, y1: number) {
  w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
  w.fit.cuts.push({ s0, s1, y0, y1 });
}
function facing(walls: Wall[], nx: number, nz: number): Wall | undefined {
  return walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
}

function pickets(p: Pen, e: Edge, s0: number, s1: number, y: number, o: number, s: Surf, gap = 0.16, h = 1.0) {
  if (s1 - s0 < 0.1 || p.far) return;
  p.p(s);
  if (!p.near) { p.bar(e, (s0 + s1) / 2, y + h - 0.12, y + h, o, s1 - s0); if (p.mid) p.bar(e, (s0 + s1) / 2, y + 0.45, y + 0.55, o, s1 - s0); return; }
  p.box(e, s0, s1, y + h - 0.07, y + h, o - 0.04, o + 0.04, 4).bar(e, (s0 + s1) / 2, y + 0.08, y + 0.14, o, s1 - s0);
  const n = Math.max(1, Math.round((s1 - s0) / gap));
  for (let i = 0; i < n; i++) p.bar(e, s0 + ((i + 0.5) * (s1 - s0)) / n, y + 0.1, y + h - 0.05, o, 0.035);
}
function flight(p: Pen, e: Edge, sa: number, ya: number, sb: number, yb: number, o0: number, o1: number, s: Surf) {
  p.p(s);
  const quad = [at(e, sa, ya, o0), at(e, sb, yb, o0), at(e, sb, yb, o1), at(e, sa, ya, o1)];
  if (!p.near) { p.f(quad, 0, 1, 0).f(quad, 0, -1, 0); return; }
  const n = Math.max(2, Math.round(Math.abs(yb - ya) / 0.2)), d = sb > sa ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = sa + ((sb - sa) * i) / n, b = sa + ((sb - sa) * (i + 1)) / n, y = ya + ((yb - ya) * (i + 1)) / n;
    p.h(e, Math.min(a, b), Math.max(a, b), y, o0, o1, 1).h(e, Math.min(a, b), Math.max(a, b), y - 0.04, o0, o1, -1);
  }
  for (const o of [o0, o1]) {
    const q = [at(e, sa, ya - 0.15, o), at(e, sb, yb - 0.15, o), at(e, sb, yb + 0.12, o), at(e, sa, ya + 0.12, o)];
    p.f(q, e.nx, 0, e.nz).f(q, -e.nx, 0, -e.nz);
  }
  void d;
}
function shed(p: Pen, e: Edge, s0: number, s1: number, o0: number, y0: number, o1: number, y1: number, top: Surf, under: Surf, edge: Surf, t = 0.15) {
  p.p(top).f([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], e.nx * 0.3, 1, e.nz * 0.3);
  if (p.far) return;
  p.p(under).f([at(e, s0, y0 - t, o0), at(e, s1, y0 - t, o0), at(e, s1, y1 - t, o1), at(e, s0, y1 - t, o1)], 0, -1, 0);
  p.p(edge).q(e, s0, s1, y1 - t, y1, o1);
  for (const [s, d] of [[s0, -1], [s1, 1]]) p.f([at(e, s, y0, o0), at(e, s, y1, o1), at(e, s, y1 - t, o1), at(e, s, y0 - t, o0)], e.tx * d, 0, e.tz * d);
}

const KEY = 'c556890518';
const FH = 3.1, HW = 4.8, D = 2.2;
const WHITE = sf(SURF.plain, 0xeeeeea), STONE = sf(SURF.stone_rough, 0x85776a), AC = sf(SURF.metal, 0xc4c6c8);
const MOTTLE = [0x9a7a5c, 0x6f6a66, 0xa58c70, 0x7c6452, 0x8d8a86].map((c) => sf(SURF.stone_rough, c));
const CONC = sf(SURF.concrete, 0xb8b4ac), INNER = sf(SURF.siding, 0xb4b8bc);
const G: Partial<Glaze> = { frame: 0xf2f2f0, glass: 0x3e474e, recess: 0.08 };

function cased(p: Pen, key: string, e: Edge, s: number, y: number, w: number, h: number, o: number, g: Partial<Glaze>, t = 0.14) {
  if (p.near) p.p(WHITE).b(e, s - w / 2 - t, s + w / 2 + t, y - t * 0.9, y + h + t, o, o + 0.05);
  else if (p.mid) p.p(WHITE).q(e, s - w / 2 - t, s + w / 2 + t, y - t * 0.9, y + h + t, o + 0.03);
  p.pane(key, e, s - w / 2, s + w / 2, y, y + h, o + 0.06, g);
}

function framed(p: Pen, list: KIT.Opening[], w: Wall, key: string, s: number, y: number, wd: number, h: number, g: Partial<Glaze>) {
  p.pane(key, w.e, s - wd / 2, s + wd / 2, y, y + h, 0.02, g);
  list.push(KIT.opening(w, s - wd / 2, s + wd / 2, y, y + h));
}

function walk(p: Pen, e: Edge, c: number, y0: number) {
  const end = 4.3, n = 5;
  const P = (s: number, i: number): P3 => { const o = (end * i) / n, [x, z] = pt2(e, s, o); return [x, i ? p.k.groundY(x, z) + (i < n ? 0.08 : 0.03) : y0, z]; };
  p.p(CONC);
  for (let i = 0; i < n; i++) p.f([P(c - 0.9, i), P(c + 0.9, i), P(c + 0.9, i + 1), P(c - 0.9, i + 1)], 0, 1, 0);
}

function porch(p: Pen, e: Edge, c: number, B: number, top: number) {
  const a = c - HW, b = c + HW, o = -D, wall = INNER, deck = (p.k.doors[0]?.ground ?? B) + 0.04;
  p.p(CONC).b(e, a, b, B - 0.6, deck, o, 0, 6);
  if (!p.far) walk(p, e, c, deck);
  p.p(wall).q(e, a, c - 0.7, B - 0.5, top, o + 0.01).q(e, c + 0.7, b, B - 0.5, top, o + 0.01).q(e, c - 0.7, c + 0.7, B + 2.5, top, o + 0.01);
  p.p(dim(wall, 0.95)).c(e, a + 0.01, B - 0.5, top, o, 0, 1).c(e, b - 0.01, B - 0.5, top, o, 0, -1);
  p.p(WHITE).h(e, a, b, top - 0.01, o, 0, -1);
  p.b(e, a, b, top - 0.4, top, -0.25, 0.04, 5);
  for (const s of [a, b]) p.b(e, s - 0.12, s + 0.12, B + 1.0, top, -0.12, 0.05, 3);
  for (let i = 0; i < 3; i++) {
    const y = B + i * FH;
    if (i) p.p(WHITE).b(e, a, b, y - 0.42, y + 0.02, o, 0.04, 4);
    const posts = i === 0 ? [c - 1.0, c + 1.0] : [c];
    p.p(WHITE);
    for (const s of posts) p.box(e, s - 0.17, s + 0.17, y, y + FH - 0.38, -0.34, 0.02, 3);
    pickets(p, e, a, posts[0] - 0.15, y, -0.16, WHITE, 0.14);
    pickets(p, e, posts[posts.length - 1] + 0.15, b, y, -0.16, WHITE, 0.14);
    for (const k of [-1, 1]) {
      const xd = c + k * 3.9, xw = c + k * 2.1;
      const pw = i ? 1.7 : 1.9, t = 0.1, xs = i ? xw : c + k * 2.25;
      cased(p, 'pd', e, xd, y + 0.05, 1.1, 2.05, o + 0.01, { ...G, cols: 2 }, t);
      if (i) cased(p, 'pw', e, xw, y + 0.7, pw, 1.4, o + 0.01, { ...G, cols: 2, rows: 2 }, t);
      else cased(p, 'gw', e, xs, y + 0.15, pw, 1.95, o + 0.01, { ...G, cols: 2, rows: 2 }, t);
      if (!p.far) {
        cased(p, 'td', e, xd, y + 2.25, 1.1, 0.28, o + 0.01, { ...G, cols: 4 }, t);
        cased(p, 'tw' + pw, e, xs, y + 2.25, pw, 0.28, o + 0.01, { ...G, cols: 6 }, t);
      }
    }
  }
}

function mottle(p: Pen, e: Edge, s0: number, s1: number, B: number, rows: number) {
  let h = Math.round(e.a[0] * 7 + e.a[1] * 13) >>> 0;
  const rnd = () => ((h = (Math.imul(h, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
  for (let r = 0; r < rows; r++) {
    let s = s0 + rnd() * 0.3;
    while (s < s1 - 0.2) {
      const w = Math.min(0.25 + rnd() * 0.4, s1 - s), y = B + r * 0.2;
      p.p(MOTTLE[Math.floor(rnd() * MOTTLE.length)]).q(e, s, s + w, y + 0.01, y + 0.19, 0.06);
      s += w + 0.1 + rnd() * 0.5;
    }
  }
}

export default {
  id: 'osm:way/556890518',
  style(st) { st.win = { ...st.win, mode: MODE.none }; st.plinthH = 0; st.bands = false; st.trim = WHITE; },
  draw(k) {
    if (k.index !== 0) return;
    const p = new Pen(k), B = k.model.base, top = k.mass.y1, frontW: KIT.Opening[] = [], sideW: KIT.Opening[] = [];
    for (const w of k.detail.walls) {
      const e = w.e, L = e.len, c = L / 2, front = e.nz < -0.7, rear = e.nz > 0.7;
      const runs: [number, number][] = front ? [[0, c - HW], [c + HW, L]] : [[0, L]];
      for (const [s0, s1] of runs) {
        p.p(STONE).b(e, s0, s1, B - 1, B + (front ? 1.0 : 0.75), 0, 0.05, 2);
        if (p.near && e.nx > -0.7) mottle(p, e, s0, s1, B, front ? 5 : 3);
      }
      const n = rear ? 5 : 10, step = L / n;
      if (p.far && !front) { p.win('far', e, 0, L, B, 0.06, k.detail.style.wall, { ...G, w: 0.9, h: 1.8, fh: FH, sill: 1.05, rows: 2 }, n, 3); continue; }
      if (!p.far) p.p(WHITE).b(e, -0.03, 0.16, B + 1.0, top, 0, 0.03, 3).b(e, L - 0.16, L + 0.03, B + 1.0, top, 0, 0.03, 3);
      if (front) {
        porch(p, e, c, B, top);
        for (const x of [(c - HW) * 0.56, L - (c - HW) * 0.56]) for (let i = 0; i < 3; i++) {
          const y = B + i * FH + 1.3;
          framed(p, frontW, w, 'wide', x, y, 2.0, 1.0, { ...G, cols: 6, rows: 2, fw: 0.07 });
          if (p.near) p.p(WHITE).b(e, x - 0.05, x + 0.05, y, y + 1.0, 0.01, 0.05, 3);
        }
        continue;
      }
      for (let j = 0; j < n; j++) {
        const x = (j + 0.5) * step;
        for (let i = 0; i < 3; i++) {
          const y = B + i * FH + 1.2;
          framed(p, sideW, w, 'tall', x, y, 0.9, 1.65, { ...G, rows: 2, bits: TRIM.transom });
          if (p.near) p.p(WHITE).q(e, x - 0.45, x + 0.45, y + 1.22, y + 1.34, 0.03);
          if ((j + i * 2) % 3) continue;
          p.p(AC);
          if (p.near) p.b(e, x - 0.42, x + 0.42, y - 0.44, y - 0.14, 0.05, 0.12); else p.q(e, x - 0.42, x + 0.42, y - 0.44, y - 0.14, 0.08);
        }
      }
    }
    KIT.surround(k, frontW, { casing: { width: 0.15, d: 0.07 }, sill: { kind: 'wood', h: 0.1, d: 0.1, ext: 0.03 }, head: false, color: WHITE });
    KIT.surround(k, sideW, { casing: 0.1, sill: 'wood', head: false, color: WHITE });
    KIT.eaves(k, KIT.outerWalls(k), { frieze: 0.25, color: WHITE });
  },
  collide(k) {
    const w = facing(k.detail.walls, 0, -1); if (!w) return;
    const c = w.e.len / 2, B = k.model.base;
    k.m.ebox(w.e, c - HW, c - 0.85, B - 0.5, B + 1, -0.3, 0); k.m.ebox(w.e, c + 0.85, c + HW, B - 0.5, B + 1, -0.3, 0);
  },
} satisfies Site;
