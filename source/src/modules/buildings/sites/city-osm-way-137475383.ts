
import * as D from './_city-0-kit.ts';
import { MODE, SURF, at, pt2, shade, type XZ, type City, type Door, type Reg, type Edge, type MassSite, type MeshBuf, type Model, type Site, type P3, type Surf, type Wall, type Win } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xd9d1bf };
const STONE_D: Surf = { s: SURF.dressed, c: 0xc9c0ad };
const WHITE: Surf = { s: SURF.plain, c: 0xecebe4 };
const IRON: Surf = { s: SURF.metal, c: 0x24262a };
const LAMP: Surf = { s: SURF.lamp, c: 0x8a6a48 };
const GREEN: Surf = { s: SURF.plain, c: 0x66797a };
const FASCIA: Surf = { s: SURF.plain, c: 0x4c5c5e };
const SASH: Surf = { s: SURF.plain, c: 0xd4d8d6 };
const VENT: Surf = { s: SURF.louver, c: 0x3a4244 };

type Q = [number, number];
interface Hole { s0: number; s1: number; y0: number; y1: number }
interface Skin { wall: Wall; box: Hole; holes: Hole[] }

const NC = 0.35, NP = 4.95, NW = 1.4, NSILL = 0.9, NSPRING = 5.25, NRAIL = 0.34;

const S0 = 2.55 - 3 * 5.3, SP = 5.3, SW = 1.95, RW = 1.9, GW = 1.45, SSPRING = 6.25, SDEPTH = 0.4, SFOOT = 0.75;
const BAYS = ['arch', 'arch', 'deep', 'door', 'flush', 'arch', 'arch'] as const;
const G0 = 1.15, G1 = 4.05, RHEAD = 4.6, U0 = 5.95, U1 = 8.15;
const SEAT = -0.4, CEXTRA = 1.3;

const skins = new WeakMap<Wall, Skin>();
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const facing = (walls: Wall[], nx: number, nz: number) => walls.filter((w) => w.e.nx * nx + w.e.nz * nz > 0.95).sort((a, b) => b.e.len - a.e.len)[0];
const bayX = (i: number) => S0 + i * SP;

function open(wall: Wall, holes: Hole[]) {
  if (!holes.length) return;
  const box = { s0: Math.min(...holes.map((h) => h.s0)), s1: Math.max(...holes.map((h) => h.s1)), y0: Math.min(...holes.map((h) => h.y0)), y1: Math.max(...holes.map((h) => h.y1)) };
  const fit = (wall.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
  fit.cuts.push({ ...box });
  skins.set(wall, { wall, box, holes });
}

const doorHole = (o: Door, extra: number): Hole => ({ s0: o.s - o.w / 2 - 0.05, s1: o.s + o.w / 2 + 0.05, y0: o.ground + o.rise, y1: o.ground + o.rise + o.h + extra });

function arrange(city: City, model: Model, reg: Reg) {
  D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true });
  model.masses.forEach((q, i) => {
    const d = model.detail![i], B = q.y0, doors = model.doors!.filter((o) => o.mass === i);
    if (q.part === 0) for (const w of d.walls) if (w.fit?.panels.length) {
      const P = w.fit.panels;
      w.fit.cuts = w.fit.cuts.filter((c) => !P.some((p) => Math.abs(p.s0 - c.s0) < 0.01 && Math.abs(p.s1 - c.s1) < 0.01));
      for (const p of P) { p.depth = 0; p.win = undefined; p.id = 0; p.holes = undefined; }
    }
    if (q.part === 0) {
      const n = facing(d.walls, 0, -1), s = facing(d.walls, 0, 1);
      if (n) {
        const H: Hole[] = [];
        for (const j of [-3, -1, 1, 3]) { const c = along(n.e, NC + j * NP, n.e.a[1]); H.push({ s0: c - NW, s1: c + NW, y0: B + NSILL, y1: B + NSPRING + NW }); }
        for (const o of doors) if (o.wall === n) { o.seat = SEAT; H.push(doorHole(o, 0.75)); }
        open(n, H);
      }
      if (s) {
        const H: Hole[] = [], o = doors.find((o) => o.wall === s);
        BAYS.forEach((kind, j) => {
          const c = along(s.e, bayX(j), s.e.a[1]);
          if (kind === 'arch') { H.push({ s0: c - SW, s1: c + SW, y0: B + SFOOT, y1: B + SSPRING + SW }); return; }
          H.push({ s0: c - RW, s1: c + RW, y0: B + U0, y1: B + U1 });
          if (kind !== 'flush') H.push({ s0: c - RW, s1: c + RW, y0: B + SFOOT, y1: B + RHEAD });
        });
        open(s, H);
        if (o) {
          const c = along(s.e, bayX(BAYS.indexOf('door')), s.e.a[1]);
          o.seat = -SDEPTH - 0.1;
          s.fit!.cuts.push({ s0: c - RW, s1: c + RW, y0: o.ground + o.rise, y1: B + SFOOT });
        }
        s.fit!.cuts.push({ s0: 6.5, s1: 45.4, y0: B - 0.5, y1: B + SFOOT });
      }
    } else if (q.part === 2 || q.part === 3) {
      for (const o of doors) { o.seat = SEAT; open(o.wall, [doorHole(o, CEXTRA)]); }
    }
  });
}

class Pen {
  m: MeshBuf; e: Edge; k: MassSite; lod: number; near: boolean;
  constructor(k: MassSite, e: Edge) { this.k = k; this.m = k.m; this.e = e; this.lod = k.lod; this.near = k.lod === 0; }
  p(s: Surf) { this.m.paint(s); return this; }
  P(s: number, y: number, o: number) { return at(this.e, s, y, o); }
  r(s0: number, s1: number, y0: number, y1: number, o: number) { if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.m.wall(this.e, s0, s1, y0, y1, s0, y0, o); }
  poly(pts: Q[], o: number) { this.m.faceTo(pts.map(([s, y]) => this.P(s, y, o)), this.e.nx, 0, this.e.nz); }
  h(s0: number, s1: number, y: number, o0: number, o1: number, up: number) { this.m.faceTo([this.P(s0, y, o0), this.P(s1, y, o0), this.P(s1, y, o1), this.P(s0, y, o1)], 0, up, 0); }
  v(s: number, y0: number, y1: number, o0: number, o1: number, d: number) { this.m.faceTo([this.P(s, y0, o0), this.P(s, y0, o1), this.P(s, y1, o1), this.P(s, y1, o0)], this.e.tx * d, 0, this.e.tz * d); }
  edge(a: Q, b: Q, o0: number, o1: number, ds: number, dy: number) { this.m.faceTo([this.P(a[0], a[1], o0), this.P(b[0], b[1], o0), this.P(b[0], b[1], o1), this.P(a[0], a[1], o1)], this.e.tx * ds, dy, this.e.tz * ds); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (this.lod) { this.r(s0, s1, y0, y1, Math.max(o1, 0.05 * this.lod)); return; }
    this.r(s0, s1, y0, y1, o1);
    const w = s1 - s0, h = y1 - y0, thin = o1 - o0 <= 0.08;
    if (!(thin && w > 4 * h)) { this.v(s0, y0, y1, o0, o1, -1); this.v(s1, y0, y1, o0, o1, 1); }
    if (!(thin && h > 4 * w)) { this.h(s0, s1, y1, o0, o1, 1); this.h(s0, s1, y0, o0, o1, -1); }
  }
  reveal(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, top = true) {
    this.v(s0, y0, y1, o0, o1, 1); this.v(s1, y0, y1, o0, o1, -1); this.h(s0, s1, y0, o0, o1, 1);
    if (top) this.h(s0, s1, y1, o0, o1, -1);
  }
  frame(c: number, i: number, w: number, y0: number, top: number, head: number, o0: number, o1: number) {
    if (this.lod) { this.r(c - w, c - i, y0, top, o1); this.r(c + i, c + w, y0, top, o1); this.r(c - w, c + w, top, head, o1); return; }
    this.r(c - w, c - i, y0, top, o1); this.r(c + i, c + w, y0, top, o1); this.r(c - w, c + w, top, head, o1);
    this.v(c - w, y0, head, o0, o1, -1); this.v(c + w, y0, head, o0, o1, 1); this.v(c - i, y0, top, o0, o1, 1); this.v(c + i, y0, top, o0, o1, -1);
    this.h(c - i, c + i, top, o0, o1, -1); this.h(c - w, c + w, head, o0, o1, 1);
  }
  bar(a: Q, b: Q, w: number, o: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, x = (-dy / l) * w / 2, y = (dx / l) * w / 2;
    this.poly([[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]], o);
  }
  slab(pts: Q[], o0: number, o1: number) {
    this.poly(pts, o1);
    if (!this.near) return;
    const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
    pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; this.edge(a, b, o0, o1, (a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy); });
  }
  ring(c: number, y: number, r0: number, r1: number, o0: number, o1: number, a0 = 0, a1 = Math.PI, n = 12, sides = true) {
    const A = (i: number, r: number): Q => { const t = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(t) * r, y + Math.sin(t) * r]; };
    for (let i = 0; i < n; i++) {
      this.poly([A(i, r0), A(i, r1), A(i + 1, r1), A(i + 1, r0)], o1);
      if (this.near && sides) {
        const t = a0 + ((a1 - a0) * (i + 0.5)) / n;
        this.edge(A(i, r0), A(i + 1, r0), o0, o1, -Math.cos(t), -Math.sin(t));
        if (o1 > 0.005) this.edge(A(i, r1), A(i + 1, r1), Math.max(o0, 0), o1, Math.cos(t), Math.sin(t));
      }
    }
  }
  spandrel(c: number, y: number, r: number, back: number, n = 12, inner?: Surf) {
    const outer: Surf = { s: this.m.surf, c: this.m.col };
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Math.PI, t1 = ((i + 1) / n) * Math.PI, a: Q = [c + Math.cos(t0) * r, y + Math.sin(t0) * r], b: Q = [c + Math.cos(t1) * r, y + Math.sin(t1) * r];
      const top = y + r;
      this.p(outer);
      this.poly(Math.abs(a[1] - top) < 1e-4 ? [a, b, [b[0], top]] : Math.abs(b[1] - top) < 1e-4 ? [a, b, [a[0], top]] : [a, b, [b[0], top], [a[0], top]], 0);
      const t = (t0 + t1) / 2;
      if (inner) this.p(inner);
      this.edge(a, b, back, 0, -Math.cos(t), -Math.sin(t));
    }
  }
}

interface Gl { key: string; w: number; h: number; cols: number; rows: number; frame: number; fw: number; glass: number; kit?: object; id?: number; surf?: Surf }
const GRID: Gl = { key: 'grid', w: 8, h: 8, cols: 28, rows: 22, frame: 0xecebe4, fw: 0.07, glass: 0x3c4a52 };
const CLEAR: Gl = { key: 'clear', w: 8, h: 8, cols: 1, rows: 1, frame: 0xecebe4, fw: 0.05, glass: 0x3c4a52 };
const ARENA: Gl = { key: 'arena', w: 10, h: 10, cols: 14, rows: 14, frame: 0xc8ccca, fw: 0.06, glass: 0x34414a };

function glaze(g: Pen, G: Gl, pts: Q[], o: number, n = 0, ox = pts[0][0], oy = pts[0][1], stretch = 1) {
  const k = g.k, m = g.m, e = g.e;
  if (G.kit !== k.kit) {
    const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: G.h, w: G.w, h: G.h, sill: 0, recess: 0.02, cols: G.cols, rows: G.rows, trim: G.frame, trimBits: 0, frame: G.frame, frameW: G.fw, group: 1, band: 0, glass: G.glass, lift: 0.3, lit: 0.35 };
    G.id = k.kit.id('stockpav|' + G.key, win); G.kit = k.kit; G.surf = { s: SURF.plain, c: G.frame };
  }
  m.paint(G.surf!, G.id!, G.w);
  const cw = G.w / G.cols, ch = G.h / G.rows, u0 = (n % 30) * G.w + cw, v0 = ch;
  let area = 0;
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; });
  const list = area < 0 ? [...pts].reverse() : pts, s = m.nv;
  for (const [x, y] of list) { const p = g.P(x, y, o); m.v(p[0], p[1], p[2], e.nx, 0, e.nz, u0 + (x - ox) * stretch, v0 + (y - oy) * stretch); }
  for (let i = 1; i < list.length - 1; i++) m.tri(s, s + i, s + i + 1);
}
const rectG = (g: Pen, G: Gl, s0: number, s1: number, y0: number, y1: number, o: number, n = 0) => glaze(g, G, [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], o, n);
function sash(g: Pen, s0: number, s1: number, y0: number, y1: number, o: number, cols: number, rows: number, n = 0, bars = 0) {
  const w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20, pad = 0.05, bw = w + 2 * pad;
  const gc = bars ? 1 : cols, gr = bars ? 1 : rows;
  const win: Win = { ...g.k.detail.style.win, mode: MODE.punched, floorH: h + 2 * pad, w, h, sill: pad, recess: 0.03, cols: gc, rows: gr, trim: 0xecebe4, trimBits: 0, frame: 0xecebe4, frameW: bars ? 0.02 : 0.04, group: 1, band: 0, glass: 0x3c4a52, lift: 0, lit: 0.35, fit: 0, uneven: 0, barred: true, cut: 0 };
  const id = g.k.kit.id(`stockpav|s|${w}|${h}|${gc}|${gr}`, win);
  g.m.paint(WHITE, id, bw).wall(g.e, s0, s1, y0, y1, (n % 17) * bw + pad, pad, o);
  if (!bars) return;
  g.p(WHITE);
  const f = o + 0.01, t = bars / 2, r = bars * 1.3;
  for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; g.r(s - t, s + t, y0, y1, f); }
  for (let j = 1; j < rows; j++) { const y = y0 + ((y1 - y0) * j) / rows; g.r(s0, s1, y - t, y + t, f); }
  g.r(s0, s0 + r, y0, y1, f); g.r(s1 - r, s1, y0, y1, f); g.r(s0 + r, s1 - r, y0, y0 + r, f); g.r(s0 + r, s1 - r, y1 - r, y1, f);
}
const arcPts = (c: number, y: number, r: number, n: number, a0 = 0, a1 = Math.PI): Q[] => Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(t) * r, y + Math.sin(t) * r] as Q; });

function reskin(g: Pen, w: Wall) {
  const S = skins.get(w);
  if (!S) return;
  const { box, holes } = S, m = g.m;
  m.paint(w.style.wall, 0, g.k.gr);
  if (g.near) m.cuts = { e: g.e, list: holes };
  m.wall(g.e, box.s0, box.s1, box.y0, box.y1, box.s0, box.y0 - g.k.mass.y0);
  m.cuts = null;
}

function fanlight(g: Pen, c: number, y: number, r: number, o: number, n: number, spokes = 8) {
  const seg = g.near ? 12 : g.lod === 1 ? 5 : 4;
  glaze(g, CLEAR, arcPts(c, y, r, seg), o, n, c - r, y);
  if (g.lod === 2) return;
  g.p(WHITE);
  const f = o + 0.03;
  if (g.near) g.ring(c, y, r * 0.42, r * 0.42 + 0.07, f, f, 0, Math.PI, 8, false);
  g.ring(c, y, r * 0.72, r * 0.72 + 0.06, f, f, 0, Math.PI, 10, false);
  const N = g.near ? spokes : 4;
  for (let i = 1; i < N; i++) {
    const t = (i / N) * Math.PI, r0 = i % 2 && g.near ? r * 0.42 : 0;
    g.bar([c + Math.cos(t) * r0, y + Math.sin(t) * r0], [c + Math.cos(t) * r, y + Math.sin(t) * r], 0.06, f);
  }
}

function lattice(g: Pen, s0: number, s1: number, y0: number, y1: number, o: number, n: number, cols: number, rows: number) {
  glaze(g, CLEAR, [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], o, n);
  if (g.lod === 2) return;
  g.p(WHITE);
  const f = o + 0.03, cw = (s1 - s0) / cols, ch = (y1 - y0) / rows, t = g.near ? 0.03 : 0.05;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = s0 + i * cw, y = y0 + j * ch;
    g.bar([a, y], [a + cw, y + ch], t, f); g.bar([a, y + ch], [a + cw, y], t, f);
  }
  for (let i = 1; i < cols; i++) g.r(s0 + i * cw - t / 2, s0 + i * cw + t / 2, y0, y1, f);
  if (g.near) for (let j = 1; j < rows; j++) g.r(s0, s1, y0 + j * ch - t / 2, y0 + j * ch + t / 2, f);
}

function latticeFan(g: Pen, c: number, y: number, r: number, o: number, n: number) {
  glaze(g, CLEAR, arcPts(c, y, r, g.near ? 12 : 6), o, n, c - r, y);
  if (g.lod === 2) return;
  g.p(WHITE);
  const f = o + 0.03, N = g.near ? 10 : 6, cw = (2 * r) / N, ch = r / (N / 2), t = g.near ? 0.032 : 0.05;
  const inside = (x: number, h: number): Q => { const l = Math.hypot(x, h); return l > r ? [c + (x / l) * r, y + (h / l) * r] : [c + x, y + h]; };
  const half = (v: number) => Math.sqrt(Math.max(0, r * r - v * v));
  for (let j = 1; j < N / 2; j++) { const h = j * ch, x = half(h); g.r(c - x, c + x, y + h - t / 2, y + h + t / 2, f); }
  for (let i = 0; i < N; i++) {
    const x = -r + i * cw;
    if (i) g.r(c + x - t / 2, c + x + t / 2, y, y + half(x), f);
    for (let j = 0; j < N / 2; j++) {
      const h = j * ch;
      if (Math.hypot(x + cw / 2, h + ch / 2) > r) continue;
      g.bar(inside(x, h), inside(x + cw, h + ch), t, f);
      if (g.near) g.bar(inside(x, h + ch), inside(x + cw, h), t, f);
    }
  }
}

function oculus(g: Pen, c: number, y: number, r: number, n: number, ringW: number, ringS: Surf) {
  const seg = g.near ? 20 : g.lod === 1 ? 8 : 6, o = 0.03 + g.lod * 0.04;
  if (!g.near) {
    const disc = (R: number) => arcPts(c, y, R, seg, 0, Math.PI * 2).slice(0, seg);
    if (g.lod === 2) { glaze(g, CLEAR, disc(r), o, n, c - r, y - r); return; }
    g.p(ringW ? ringS : WHITE).poly(disc(r + (ringW || 0.02)), o);
    if (ringW) g.p(WHITE).poly(disc(r + 0.02), o + 0.02);
    glaze(g, CLEAR, disc(r - 0.1), o + 0.04, n, c - r, y - r);
    g.p(WHITE).bar([c - r + 0.1, y], [c + r - 0.1, y], 0.06, o + 0.07); g.bar([c, y - r + 0.1], [c, y + r - 0.1], 0.06, o + 0.07);
    return;
  }
  glaze(g, CLEAR, arcPts(c, y, r, seg, 0, Math.PI * 2).slice(0, seg), o, n, c - r, y - r);
  g.p(WHITE).ring(c, y, r - 0.1, r + 0.02, 0, o + 0.06, 0, Math.PI * 2, seg);
  if (ringW) g.p(ringS).ring(c, y, r + 0.02, r + ringW, 0, o + 0.1, 0, Math.PI * 2, seg);
  g.p(WHITE);
  const f = o + 0.03;
  g.ring(c, y, r * 0.45, r * 0.45 + 0.06, f, f, 0, Math.PI * 2, g.near ? 12 : 6, false);
  for (let i = 0; i < (g.near ? 8 : 4); i++) {
    const t = (i / (g.near ? 8 : 4)) * Math.PI * 2, r0 = i % 2 ? r * 0.45 : 0;
    g.bar([c + Math.cos(t) * r0, y + Math.sin(t) * r0], [c + Math.cos(t) * r, y + Math.sin(t) * r], 0.055, f);
  }
}

function lantern(g: Pen, s: number, y: number) {
  if (!g.near) return;
  g.p(IRON).box(s - 0.06, s + 0.06, y, y + 0.4, 0, 0.05);
  g.m.ebox(g.e, s - 0.03, s + 0.03, y + 0.15, y + 0.21, 0.05, 0.2);
  g.m.paint(IRON);
  const [x, , z] = g.P(s, 0, 0.26);
  g.m.paint(IRON).cyl(x, y - 0.05, z, 0.02, 0.09, 0.1, 6, false);
  g.m.paint(LAMP).cyl(x, y + 0.05, z, 0.08, 0.11, 0.32, 6, false);
  for (let i = 0; i < 6; i += 1) { const t = (i / 6) * Math.PI * 2, cx = Math.cos(t), cz = Math.sin(t); g.m.paint(IRON).beam([x + cx * 0.085, y + 0.05, z + cz * 0.085], [x + cx * 0.115, y + 0.37, z + cz * 0.115], 0.025); }
  g.m.paint(IRON).cyl(x, y + 0.37, z, 0.15, 0.03, 0.18, 6, false);
  if (g.k.close) g.m.cyl(x, y + 0.54, z, 0.02, 0.01, 0.1, 4, false);
}

function doors(g: Pen, o: Door, extra: number, n: number) {
  const c = o.s, hw = o.w / 2, y = o.ground + o.rise, top = y + o.h + extra;
  if (g.lod === 2) { g.p({ s: SURF.plain, c: 0x8c8e8c }).r(c - hw, c + hw, y, top, 0.1); return; }
  const f = g.near ? (o.seat ?? 0) + 0.18 : 0.08;
  if (g.near) {
    g.p(STONE_D).reveal(c - hw - 0.05, c + hw + 0.05, y, top, f, 0);
    g.p(WHITE).r(c - hw - 0.05, c + hw + 0.05, y, top, f);
  } else g.p(WHITE).r(c - hw, c + hw, y, top, f);
  const q = f + 0.015;
  if (!g.near) {
    rectG(g, GRID, c - hw + 0.14, c + hw - 0.14, y + 0.45, y + o.h - 0.14, q, n);
    if (extra > 0.3) rectG(g, GRID, c - hw + 0.14, c + hw - 0.14, y + o.h + 0.1, top - 0.12, q, n);
    g.p(WHITE).r(c - 0.08, c + 0.08, y + 0.45, top - 0.12, q + 0.03);
    return;
  }
  for (const d of [-1, 1]) {
    const a = c + d * 0.08, b = c + d * (hw - 0.14), s0 = Math.min(a, b), s1 = Math.max(a, b);
    const cols = s1 - s0 > 0.65 ? 3 : 2;
    sash(g, s0, s1, y + 0.45, y + o.h - 0.14, q, cols, 5, n, 0.04);
    if (extra > 0.3) sash(g, s0, s1, y + o.h + 0.1, top - 0.12, q, cols, extra > 0.8 ? 3 : 2, n, 0.04);
    if (g.near) g.p(IRON).box(c + d * 0.06 - 0.02, c + d * 0.06 + 0.02, y + 0.9, y + 1.3, f, f + 0.08);
  }
}

function north(g: Pen, w: Wall, B: number) {
  reskin(g, w);
  const X = (j: number) => along(g.e, NC + j * NP, g.e.a[1]), sp = B + NSPRING, y0 = B + NSILL;
  const stops: number[] = [];
  for (const j of [-3, -1, 1, 3]) {
    const c = X(j), n = j + 5, o = g.near ? -0.22 : 0.04 + g.lod * 0.04, rail = sp - NRAIL, meet = y0 + 2.62;
    stops.push(c);
    if (g.near) { g.p(w.style.wall).spandrel(c, sp, NW, o, 12, WHITE); g.reveal(c - NW, c + NW, y0, sp, o, 0, false); }
    glaze(g, CLEAR, [[c - NW, rail], [c + NW, rail], [c + NW, sp], [c - NW, sp]], o, n, c - NW, rail);
    fanlight(g, c, sp, NW, o, n, 10);
    if (g.lod < 2) {
      g.p(WHITE);
      for (const d of g.near ? [-0.72, -0.42, 0, 0.42, 0.72] : [-0.72, 0, 0.72]) g.r(c + d * NW - 0.03, c + d * NW + 0.03, rail, sp + 0.02, o + 0.03);
    }
    if (g.lod === 2) { rectG(g, GRID, c - NW, c + NW, y0, rail, o, n); continue; }
    if (!g.near) {
      rectG(g, GRID, c - NW, c + NW, y0, rail, o, n);
      g.p(WHITE);
      const f = o + 0.05, out = 0.14;
      g.r(c - 0.08, c + 0.08, y0, rail, f); g.r(c - NW, c + NW, meet - 0.06, meet + 0.06, f); g.r(c - NW, c + NW, rail - 0.1, rail + 0.1, f);
      g.r(c - NW - 0.22, c - NW + 0.12, y0, sp, out); g.r(c + NW - 0.12, c + NW + 0.22, y0, sp, out);
      g.ring(c, sp, NW - 0.08, NW + 0.22, 0, out, 0, Math.PI, 5);
      g.p(STONE).r(c - 0.18, c + 0.18, sp + NW + 0.05, B + 7.65, out + 0.05);
      continue;
    }
    g.p(WHITE).r(c - NW, c + NW, y0, rail, o);
    for (const d of [-1, 1]) {
      const a = d < 0 ? c - NW + 0.14 : c + 0.1, b = d < 0 ? c - 0.1 : c + NW - 0.14;
      sash(g, a, b, y0 + 0.14, meet - 0.08, o + 0.015, 4, 6, n, 0.05);
      sash(g, a, b, meet + 0.08, rail - 0.12, o + 0.015, 4, 3, n, 0.05);
    }
    g.p(WHITE);
    const f = o + 0.06;
    g.box(c - 0.08, c + 0.08, y0, rail, o, f);
    g.box(c - NW, c + NW, meet - 0.07, meet + 0.07, o, f);
    g.box(c - NW, c + NW, rail - 0.1, rail + 0.1, o, f + 0.04);
    const out = 0.08 + g.lod * 0.06;
    g.box(c - NW - 0.22, c - NW, y0, sp, 0, out); g.box(c + NW, c + NW + 0.22, y0, sp, 0, out);
    g.ring(c, sp, NW - 0.08, NW + 0.22, 0, out, 0, Math.PI, g.near ? 14 : 6);
    g.p(STONE).slab([[c - 0.14, sp + NW + 0.05], [c + 0.14, sp + NW + 0.05], [c + 0.22, B + 7.65], [c - 0.22, B + 7.65]], 0, out + 0.05);
  }
  stops.sort((a, b) => a - b);
  const run = w.runs.find((r) => r.hide < B + 1 && r.s1 - r.s0 > 20);
  let t = run ? run.s0 : 6.8;
  g.p(STONE);
  for (const c of [...stops, 1e9]) {
    const end = c > 1e8 ? (run ? run.s1 : 41.7) : c - NW - 0.22;
    g.box(t, end, sp - 0.16, sp + 0.12, 0, 0.04 + g.lod * 0.05);
    t = c + NW + 0.22;
  }
  for (const o of g.k.doors) if (o.wall === w) {
    const c = o.s, y = o.ground + o.rise, top = y + o.h + 0.75, i = o.w / 2 + 0.05;
    doors(g, o, 0.75, 3);
    oculus(g, c, B + 6.45, 0.62, 7, 0, STONE);
    if (g.lod === 2) continue;
    if (!g.near) {
      g.p(STONE).r(c - i - 0.36, c + i + 0.36, y, top + 0.85, 0.05);
      continue;
    }
    const out = 0.26;
    g.p(STONE).frame(c, i, i + 0.3, y, top, top + 0.3, 0, out);
    g.frame(c, i + 0.18, i + 0.3, y, top + 0.18, top + 0.3, out, out + 0.05);
    for (const d of [-1, 1]) {
      const s = c + d * i, a = c + d * (i - 0.01), b = c + d * (i + 0.33);
      g.p(STONE).box(Math.min(a, b), Math.max(a, b), y, y + 0.5, 0, out + 0.08);
      g.p(STONE_D);
      for (const [lo, hi] of [[0.7, 1.6], [1.8, top - y - 0.2]]) {
        const x = s - d * 0.012;
        g.v(x, y + lo, y + hi, -0.14, out - 0.07, -d);
      }
    }
    g.p(STONE).box(c - i - 0.34, c + i + 0.34, top + 0.3, top + 0.6, 0, out + 0.06);
    D.cornice(g.k, w, { kind: 'dentil', s0: c - i - 0.42, s1: c + i + 0.42, y: top + 0.88, h: 0.32, d: 0.5, pitch: 0.16, color: STONE, returns: 0 });
    g.p(STONE);
    lantern(g, c - i - 0.75, y + 2.1); lantern(g, c + i + 0.75, y + 2.1);
  }
}

function corner(g: Pen, o: Door) {
  reskin(g, o.wall);
  const c = o.s, y = o.ground + o.rise, top = y + o.h + CEXTRA, i = o.w / 2 + 0.05, W = i + 0.4;
  doors(g, o, CEXTRA, 11);
  const ent = top + 0.95, oc = ent + 1.05;
  oculus(g, c, oc, 0.68, 12, 0.3, STONE);
  if (g.lod === 2) return;
  const L = g.lod * 0.1;
  if (!g.near) {
    g.p(STONE).r(c - W, c + W, y, top + 0.75, 0.05);
    g.r(c - W - 0.3, c + W + 0.3, top + 0.75, ent, 0.5);
    g.r(c - 0.23, c + 0.23, oc + 0.7, oc + 1.05, 0.3);
    g.r(c - 0.35, c + 0.35, ent, oc - 0.9, 0.28);
    for (const d of [-1, 1]) {
      const a = c + d * (W + 0.3), b = c + d * 0.75, rise = (W + 0.3 - 0.75) * 0.7;
      g.poly([[a, ent], [b, ent], [b, ent + rise + 0.08]], 0.5);
    }
    return;
  }
  g.p(STONE);
  g.slab([[c - 0.18, oc + 0.7], [c + 0.18, oc + 0.7], [c + 0.28, oc + 1.05], [c - 0.28, oc + 1.05]], 0, 0.2 + L);
  g.frame(c, i, W, y, top, top + 0.35, 0, 0.14 + L);
  if (g.near) g.frame(c, i + 0.22, W, y, top + 0.2, top + 0.35, 0.14, 0.2);
  g.box(c - W, c + W, top + 0.35, top + 0.75, 0, 0.22 + L);
  g.box(c - W - 0.3, c + W + 0.3, top + 0.75, ent, 0, 0.5);
  g.slab([[c - 0.45, ent], [c + 0.45, ent], [c + 0.25, oc - 0.9], [c - 0.25, oc - 0.9]], 0, 0.18 + L);
  for (const d of [-1, 1]) {
    const a = c + d * (W + 0.3), b = c + d * 0.75, rise = (W + 0.3 - 0.75) * 0.7;
    g.p(STONE_D).slab([[c + d * (W - 0.1), ent], [b + d * 0.05, ent], [b + d * 0.05, ent + rise - 0.15]], 0, 0.12 + L);
    g.p(STONE).slab([[a, ent], [a - d * 0.45, ent], [b, ent + rise - 0.2], [b, ent + rise + 0.08]], 0, 0.5);
    if (g.near) {
      g.box(Math.min(b, b + d * 0.22), Math.max(b, b + d * 0.22), ent + rise - 0.22, ent + rise + 0.1, 0, 0.54);
      const s = c + d * (W + 0.08);
      g.box(s - 0.13, s + 0.13, top - 0.2, top + 0.75, 0, 0.42);
      g.box(s - 0.1, s + 0.1, top - 0.5, top - 0.2, 0, 0.25);
    }
  }
  if (g.near && g.k.fine) for (let s = c - W - 0.2; s < c + W + 0.2; s += 0.16) g.box(s, s + 0.08, top + 0.67, top + 0.75, 0.2, 0.34);
  lantern(g, c - W - 0.65, y + 2.3); lantern(g, c + W + 0.65, y + 2.3);
}

 
function group(g: Pen, c: number, y0: number, y1: number, o: number, n: number, face = o, hw = GW) {
  if (g.lod === 2) { rectG(g, GRID, c - hw, c + hw, y0, y1, o, n); return; }
  const w = (hw * 2) / 3, tr = y1 - 0.66;
  if (!g.near) {
    g.p(WHITE).r(c - hw - 0.05, c + hw + 0.05, y0 - 0.16, y1, o);
    rectG(g, GRID, c - hw + 0.1, c + hw - 0.1, y0 + 0.12, y1 - 0.1, o + 0.015, n);
    g.p(WHITE).r(c - hw, c + hw, tr - 0.08, tr + 0.08, o + 0.04);
    for (const d of [-1, 1]) g.r(c + (d * w) / 2 - 0.1, c + (d * w) / 2 + 0.1, y0, y1, o + 0.04);
    return;
  }
  g.p(WHITE).r(c - hw, c + hw, y0, y1, o);
  for (let i = 0; i < 3; i++) {
    const a = c - hw + i * w + 0.07, b = a + w - 0.14;
    sash(g, a, b, y0 + 0.1, tr - 0.07, o + 0.015, 3, 6, n);
    sash(g, a, b, tr + 0.07, y1 - 0.08, o + 0.015, 3, 1, n);
    if (g.near) g.p(WHITE).box(a, b, (y0 + tr) / 2 - 0.04, (y0 + tr) / 2 + 0.04, o, o + 0.04);
  }
  if (g.near) for (const d of [-1, 1]) g.p(WHITE).box(c + (d * w) / 2 - 0.06, c + (d * w) / 2 + 0.06, y0, y1, o, o + 0.05);
  g.p(STONE).box(c - hw - 0.06, c + hw + 0.06, y0 - 0.16, y0, g.near ? o : 0, face + 0.1);
}

function inset(g: Pen, c: number, y0: number, y1: number, o: number, n: number, wall: Surf, a: number, b: number, lo: number, hi: number) {
  if (!g.near) { group(g, c, y0, y1, o + 0.01, n); return; }
  const p = c - GW, q = c + GW, back = o - 0.16;
  g.p(wall);
  g.r(a, p, lo, hi, o); g.r(q, b, lo, hi, o); g.r(p, q, lo, y0, o); g.r(p, q, y1, hi, o);
  g.reveal(p, q, y0, y1, back, o);
  group(g, c, y0, y1, back, n, o);
}

function base(g: Pen, a: number, b: number, B: number, o: number, plinth: Surf) {
  const y = B + SFOOT;
  g.p(plinth);
  if (!g.near) { g.r(a, b, B - 0.5, y, 0); return; }
  g.r(a, b, B - 0.5, y, o);
  g.v(a, B - 0.5, y, o, 0.08, 1); g.v(b, B - 0.5, y, o, 0.08, -1);
}

function south(g: Pen, w: Wall, B: number) {
  reskin(g, w);
  const wall = w.style.wall, back: Surf = { s: wall.s, c: shade(wall.c, 0.94) }, o = g.near ? -SDEPTH : 0.04 + g.lod * 0.04, sp = B + SSPRING;
  const door = g.k.doors.find((d) => d.wall === w), plinth = w.style.plinth;
  const recess = (a: number, b: number, y0: number, y1: number, floor: boolean) => {
    if (!g.near) return;
    g.p(back).v(a, y0, y1, o, 0, 1); g.v(b, y0, y1, o, 0, -1); g.r(a, b, y0, y1, o);
    g.p(STONE).h(a, b, y1, o, 0, -1);
    if (floor) g.h(a, b, y0, o, 0, 1);
  };
  BAYS.forEach((kind, j) => {
    const c = along(g.e, bayX(j), g.e.a[1]), n = j + 12;
    if (kind === 'arch') {
      const a = c - SW, b = c + SW;
      if (g.near) {
        g.p(wall).spandrel(c, sp, SW, o, 14);
        g.p(back).v(a, B + SFOOT, sp, o, 0, 1); g.v(b, B + SFOOT, sp, o, 0, -1);
        base(g, a, b, B, o, plinth);
      }
      inset(g, c, B + G0, B + G1, o, n, back, a, b, B + SFOOT, sp);
      latticeFan(g, c, sp, SW - 0.1, o + 0.01, n);
      if (g.lod < 2) {
        g.p(WHITE).ring(c, sp, SW - 0.2, SW - 0.02, o, o + 0.07, 0, Math.PI, g.near ? 14 : 5, false);
        g.box(a, b, sp - 0.14, sp + 0.04, o, o + 0.1);
      }
      return;
    }
    const a = c - RW, b = c + RW;
    recess(a, b, B + U0, B + U1, false);
    const u0 = B + U0, u1 = B + U1 - 0.12, lw = (2 * GW) / 3;
    if (g.lod === 2) rectG(g, GRID, c - GW, c + GW, u0, u1, o, n);
    else {
      g.p(WHITE).r(c - GW, c + GW, u0, u1, o + 0.01);
      for (let i = 0; i < 3; i++) {
        const p = c - GW + i * lw;
        lattice(g, p + 0.07, p + lw - 0.07, u0 + 0.08, u1 - 0.08, o + 0.025, n, g.near ? 3 : 1, g.near ? 6 : 2);
        if (i && g.near) g.p(WHITE).box(p - 0.06, p + 0.06, u0, u1, o, o + 0.07);
      }
      g.p(STONE).box(c - GW - 0.1, c + GW + 0.1, u0 - 0.2, u0, g.near ? o : 0, 0.1 + g.lod * 0.1);
    }
    if (kind === 'flush') { group(g, c, B + G0, B + G1, 0.03 + g.lod * 0.05, n); return; }
    if (kind === 'deep' || !door) {
      recess(a, b, B + SFOOT, B + RHEAD, false);
      base(g, a, b, B, o, plinth);
      group(g, c, B + G0, B + G1, o + 0.01, n);
      return;
    }
    const lo = door.ground + door.rise, hw = door.w / 2, f = g.near ? o + 0.09 : o + 0.06, head = Math.min(lo + door.h + 0.65, B + RHEAD - 0.45);
    recess(a, b, lo, B + RHEAD, false);
    g.p(WHITE).r(c - hw - 0.15, c + hw + 0.15, lo, head, f);
    if (g.lod === 2) return;
    if (!g.near) rectG(g, GRID, c - hw + 0.12, c + hw - 0.12, lo + 0.6, head - 0.1, f + 0.015, n);
    else {
      for (const d of [-1, 1]) sash(g, Math.min(c + d * 0.1, c + d * (hw - 0.12)), Math.max(c + d * 0.1, c + d * (hw - 0.12)), lo + 0.6, lo + door.h - 0.15, f + 0.015, 3, 5, n);
      sash(g, c - hw + 0.1, c + hw - 0.1, lo + door.h + 0.08, head - 0.1, f + 0.015, 6, 1, n);
    }
    if (g.near) {
      g.p(STONE).frame(c, hw + 0.15, hw + 0.5, lo, head, head + 0.28, o, o + 0.16);
      g.box(c - hw - 0.6, c + hw + 0.6, head + 0.28, head + 0.42, o, o + 0.26);
    }
  });
  if (!g.near && door) { const c = along(g.e, bayX(BAYS.indexOf('door')), g.e.a[1]); g.p(wall).r(c - RW, c + RW, door.ground + door.rise, B + SFOOT, 0); }
  const gaps = BAYS.map((kind, j): [number, number] | null => {
    const c = along(g.e, bayX(j), g.e.a[1]), hw = kind === 'arch' ? SW : RW;
    return kind === 'flush' || (!g.near && !(kind === 'door' && door)) ? null : [c - hw, c + hw];
  }).filter((q): q is [number, number] => !!q).sort((p, q) => p[0] - q[0]);
  let t = 6.5;
  g.p(plinth);
  for (const [p, q] of [...gaps, [45.4, 45.4]]) {
    if (g.near) g.box(t, p, B - 0.5, B + SFOOT, 0, 0.08);
    else g.r(t, p, B - 0.5, B + SFOOT, 0.02 * g.lod);
    t = q;
  }
  if (g.near) {
    const c = along(g.e, bayX(2), g.e.a[1]) + 1.0, y = B + G0 + 0.12;
    g.p({ s: SURF.plain, c: 0xb4b2aa }).box(c - 0.32, c + 0.32, y, y + 0.42, o, o + 0.42);
    g.p(VENT).r(c - 0.27, c + 0.27, y + 0.05, y + 0.37, o + 0.43);
  }
  if (g.near) { const c = along(g.e, bayX(2), g.e.a[1]), d = along(g.e, bayX(4), g.e.a[1]); g.p(wall).box(c - SP / 2, d + SP / 2, B + 5.15, B + 5.35, 0, 0.05); }
}

function arenaEnd(g: Pen, w: Wall) {
  const R = g.k.detail.roof, e = g.e;
  const roof = (s: number) => { const p = g.P(s, 0, -0.05); return R.heightAt(p[0], p[2]); };
  const run = w.runs.find((r) => r.own && r.s1 - r.s0 > 20);
  if (!run) return;
  const B = g.k.mass.y0, y0 = run.hide + 0.55, drop = 0.95, o = 0.06 + g.lod * 0.05;
  const top = (s: number) => roof(s) - drop;
  const open = w.runs.filter((r) => r.hide < run.hide + 1);
  const c0 = Math.min(...open.map((r) => r.s0)), c1 = Math.max(...open.map((r) => r.s1));
  const s0 = c0 + 0.3, s1 = c1 - 0.3;
  if (g.lod < 2) for (const r of open) {
    if (r.hide > B + 1) continue;
    const a = r.s0 - (Math.abs(r.s0 - run.s1) < 0.1 ? 0.4 : 0), b = r.s1 + (Math.abs(r.s1 - run.s0) < 0.1 ? 0.4 : 0);
    g.p(STONE).box(a, b, B + 5.0, B + 5.5, 0, 0.05);
    g.box(a, b, B + 5.5, B + 5.82, 0, 0.25);
    g.p(FASCIA).box(r.s0, r.s1, run.hide - 0.22, run.hide - 0.05, 0, o + 0.08);
  }
  if (!g.near) { arenaFar(g, c0, c1, run.hide, roof); return; }
  const N = 28;
  g.p(GREEN);
  for (let i = 0; i < N; i++) {
    const a = c0 + ((c1 - c0) * i) / N, b = c0 + ((c1 - c0) * (i + 1)) / N;
    g.m.wall(e, a, b, run.hide - 0.1, roof(a), a, 0, o, roof(b));
  }
  const M = g.lod === 2 ? 8 : 24, fo = o + 0.3;
  for (let i = 0; i < M; i++) {
    const a = (e.len * i) / M, b = (e.len * (i + 1)) / M, ya = roof(a), yb = roof(b), h = 0.45;
    g.p(FASCIA).poly([[a, ya - h], [b, yb - h], [b, yb + 0.08], [a, ya + 0.08]], fo);
    if (g.lod < 2) { g.edge([a, ya - h], [b, yb - h], 0, fo, 0, -1); g.edge([a, ya + 0.08], [b, yb + 0.08], 0, fo, 0, 1); }
  }
  const bays = Math.round((s1 - s0) / 3.5), bw = (s1 - s0) / bays, rail = y0 + 1.7, go = o + 0.03;
  for (let i = 0; i < bays; i++) {
    const a = s0 + i * bw + 0.18, b = s0 + (i + 1) * bw - 0.18, seg = g.near ? 4 : 2;
    for (let k = 0; k < seg; k++) {
      const p = a + ((b - a) * k) / seg, q = a + ((b - a) * (k + 1)) / seg;
      glaze(g, ARENA, [[p, y0], [q, y0], [q, top(q)], [p, top(p)]], go, i + (e.nx > 0 ? 9 : 0), a, y0);
      if (g.lod < 2) g.p(SASH).poly([[p, top(p) - 0.14], [q, top(q) - 0.14], [q, top(q)], [p, top(p)]], go + 0.03);
    }
    if (g.lod === 2) continue;
    g.p(SASH);
    const f = go + 0.04;
    g.r(a, b, y0, y0 + 0.14, f); g.r(a, b, rail - 0.08, rail + 0.08, f);
    g.r(a, a + 0.14, y0, top(a), f); g.r(b - 0.14, b, y0, top(b), f);
    const cols = 3;
    if (top(a) < rail + 0.6 || top(b) < rail + 0.6) continue;
    for (let k = 1; k < cols; k++) { const s = a + ((b - a) * k) / cols; g.box(s - 0.07, s + 0.07, y0, top(s) - 0.1, go, f + 0.02); }
    if (i === 0 || i === bays - 1) {
      const p = i === 0 ? a + 0.14 : a + ((b - a) * 2) / 3 + 0.07, q = i === 0 ? a + (b - a) / 3 - 0.07 : b - 0.14;
      g.p(VENT).poly([[p, rail + 0.08], [q, rail + 0.08], [q, top(q) - 0.14], [p, top(p) - 0.14]], go + 0.02);
    }
  }
}

function arenaFar(g: Pen, r0: number, r1: number, hide: number, roof: (s: number) => number) {
  const e = g.e, far = g.lod === 2, s0 = r0 + 0.3, s1 = r1 - 0.3, y0 = hide + 0.55, drop = 0.95, o = 0.06 + g.lod * 0.05;
  const top = (s: number) => roof(s) - drop, bays = Math.round((s1 - s0) / 3.5), bw = (s1 - s0) / bays, rail = y0 + 1.7, go = o + 0.03, f = go + 0.04;
  const at8 = (i: number, n: number, a: number, b: number) => a + ((b - a) * i) / n;
  const N = far ? 5 : 8;
  g.p(GREEN);
  for (let i = 0; i < N; i++) { const a = at8(i, N, r0, r1), b = at8(i + 1, N, r0, r1); g.m.wall(e, a, b, hide - 0.1, roof(a), a, 0, o, roof(b)); }
  const M = far ? 5 : 8, fo = o + 0.3;
  g.p(FASCIA);
  for (let i = 0; i < M; i++) {
    const a = at8(i, M, 0, e.len), b = at8(i + 1, M, 0, e.len), ya = roof(a), yb = roof(b), h = 0.45;
    g.poly([[a, ya - h], [b, yb - h], [b, yb + 0.08], [a, ya + 0.08]], fo);
    if (!far) g.edge([a, ya - h], [b, yb - h], 0, fo, 0, -1);
  }
  const n0 = e.nx > 0 ? 9 : 0;
  if (far) {
    for (let i = 0; i < 5; i++) {
      const a = at8(i, 5, s0, s1) + 0.18, b = at8(i + 1, 5, s0, s1) - 0.18;
      glaze(g, ARENA, [[a, y0], [b, y0], [b, top(b)], [a, top(a)]], go, n0 + i * 2, a, y0);
    }
    return;
  }
  for (let i = 0; i < bays; i++) {
    const a = s0 + i * bw + 0.18, b = s0 + (i + 1) * bw - 0.18;
    glaze(g, ARENA, [[a, y0], [b, y0], [b, top(b)], [a, top(a)]], go, i + n0, a, y0);
    g.p(SASH).poly([[a, top(a) - 0.14], [b, top(b) - 0.14], [b, top(b)], [a, top(a)]], f);
    for (let k = 0; k <= 3; k++) { const s = Math.min(b - 0.07, Math.max(a + 0.07, a + ((b - a) * k) / 3)); g.r(s - 0.07, s + 0.07, y0, top(s) - 0.1, f); }
    if (i === 0 || i === bays - 1) {
      const p = i === 0 ? a + 0.14 : a + ((b - a) * 2) / 3 + 0.07, q = i === 0 ? a + (b - a) / 3 - 0.07 : b - 0.14;
      g.p(VENT).poly([[p, rail + 0.08], [q, rail + 0.08], [q, top(q) - 0.14], [p, top(p) - 0.14]], go + 0.02);
    }
  }
  g.p(SASH).r(s0 + 0.18, s1 - 0.18, y0, y0 + 0.14, f); g.r(s0 + 0.18, s1 - 0.18, rail - 0.08, rail + 0.08, f);
}

function wing(k: MassSite) {
  const B = k.mass.y0, lod = k.lod, y0 = B + 3.6, y1 = B + 5.0, o = 0.03 + lod * 0.04;
  let n = 0;
  const walls = k.detail.walls, ring = k.mass.poly[0], skip = (i: number) => walls[i].runs.some((r) => r.hide > B + 3);
  const fac = k.m.facade; k.m.facade = null;
  k.m.paint(STONE);
  if (lod === 0) k.m.sweep(ring, [[0, y1 + 0.45], [0.14, y1 + 0.45], [0.14, y1 + 0.55], [0.3, y1 + 0.62], [0.3, y1 + 0.8], [0, y1 + 0.85]], skip);
  else if (lod === 1) k.m.sweep(ring, [[0, y1 + 0.5], [0.25, y1 + 0.65], [0, y1 + 0.85]], skip);
  k.m.facade = fac;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (w.runs.some((r) => r.hide > B + 3)) continue;
    const g = new Pen(k, e), L = e.len;
    const pier = 0.4;
    if (lod) {
      if (L < 2) { g.p(STONE).r(-0.02, L + 0.02, y1, y1 + (lod === 2 ? 0.8 : 0.55), o); continue; }
      g.p(STONE).r(-0.02, L + 0.02, y0 - (lod === 2 ? 0 : 0.14), y1 + (lod === 2 ? 0.8 : 0.55), o);
      const a = pier, b = L - pier, t = lod === 2 ? 0 : 0.1;
      rectG(g, GRID, a + t, b - t, y0 + t, y1 - t, o + 0.03, 20 + (n++ % 8));
      if (lod === 1) {
        g.p(WHITE);
        const cnt = Math.max(2, Math.round((b - a) / 1.0));
        for (let i = 1; i < cnt; i++) { const s = a + ((b - a) * i) / cnt; g.r(s - 0.06, s + 0.06, y0, y1, o + 0.06); }
      }
      continue;
    }
    g.p(STONE).r(-0.02, L + 0.02, y1, y1 + 0.5, o);
    if (L < 2) continue;
    g.p(STONE);
    if (lod < 2) {
      g.box(-0.03, pier, y0 - 0.1, y1, 0, o + 0.08); g.box(L - pier, L + 0.03, y0 - 0.1, y1, 0, o + 0.08);
      if (g.near) { g.box(-0.05, pier + 0.12, y1 - 0.25, y1, 0, o + 0.16); g.box(L - pier - 0.12, L + 0.05, y1 - 0.25, y1, 0, o + 0.16); }
    } else { g.r(0, pier, y0, y1, o); g.r(L - pier, L, y0, y1, o); }
    const a = pier, b = L - pier;
    rectG(g, GRID, a, b, y0, y1, o + 0.01, 20 + (n++ % 8));
    if (lod < 2) {
      g.p(WHITE);
      g.r(a, b, y1 - 0.1, y1, o + 0.03); g.r(a, b, y0, y0 + 0.1, o + 0.03);
      g.r(a, a + 0.1, y0, y1, o + 0.03); g.r(b - 0.1, b, y0, y1, o + 0.03);
      const cnt = Math.max(2, Math.round((b - a) / 1.0));
      for (let i = 1; i < cnt; i++) { const s = a + ((b - a) * i) / cnt; g.r(s - 0.06, s + 0.06, y0, y1, o + 0.03); }
      g.p(STONE).box(a, b, y0 - 0.14, y0, 0, o + 0.1);
    }
  }
}

function sideWindow(g: Pen, w: Wall, c: number, y0: number, y1: number, n: number) {
  const o = 0.03 + g.lod * 0.04, hw = 0.55;
  if (g.lod === 2) { rectG(g, GRID, c - hw, c + hw, y0, y1, o, n); return; }
  if (!g.near) rectG(g, GRID, c - hw, c + hw, y0, y1, o, n);
  else sash(g, c - hw, c + hw, y0, y1, o, 3, 6, n);
  if (g.near) g.p(WHITE).box(c - hw, c + hw, (y0 + y1) / 2 - 0.04, (y0 + y1) / 2 + 0.04, o, o + 0.05);
  D.surround(g.k, D.opening(w, c - hw, c + hw, y0, y1, o), { sill: 'stone', head: 'stone', casing: 0.12, color: STONE });
}

function annex(k: MassSite) {
  if (k.lod === 2) return;
  const top = k.mass.y1 + 0.4;
  for (const w of k.detail.walls) {
    if (w.runs.some((r) => r.hide > k.mass.y0 + 1)) continue;
    const g = new Pen(k, w.e), L = w.e.len;
    g.p(STONE).box(0, L, top - 0.75, top - 0.62, 0, 0.04);
  }
}

const PAVE: Surf = { s: SURF.concrete, c: 0xa9a59c };
const BAND: Surf = { s: SURF.concrete, c: 0x9c978e };
const PAVER: Surf = { s: SURF.brick_painted, c: 0xb0785a };
const GRAVEL: Surf = { s: SURF.gravel, c: 0xb0a898 };
const MULCH: Surf = { s: SURF.gravel, c: 0x5c4a3a };
const LIFT = 0.07;

function lay(k: MassSite, pts: XZ[], lift = LIFT) {
  const m = k.m, s = m.nv;
  let area = 0;
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; });
  for (const [x, z] of pts) m.v(x, k.groundY(x, z) + lift, z, 0, 1, 0, x, -z * 0.8);
  for (let i = 1; i < pts.length - 1; i++) if (area < 0) m.tri(s, s + i, s + i + 1); else m.tri(s, s + i + 1, s + i);
}
function strip(k: MassSite, x0: number, x1: number, z0: number, z1: number, lift = LIFT) {
  const n = k.lod ? 1 : Math.max(1, Math.ceil(Math.max(z1 - z0, x1 - x0) / 6));
  const long = x1 - x0 > z1 - z0;
  for (let i = 0; i < n; i++) {
    const a = x0 + (long ? ((x1 - x0) * i) / n : 0), b = long ? x0 + ((x1 - x0) * (i + 1)) / n : x1;
    const c = z0 + (long ? 0 : ((z1 - z0) * i) / n), d = long ? z1 : z0 + ((z1 - z0) * (i + 1)) / n;
    lay(k, [[a, c], [b, c], [b, d], [a, d]], lift);
  }
}
function fillet(k: MassSite, x: number, z: number, dx: number, dz: number) {
  const n = k.lod ? 2 : 6, P = (j: number): XZ => { const t = (j / n) * Math.PI / 2; return [x + dx - dx * Math.cos(t), z + dz - dz * Math.sin(t)]; };
  for (let i = 0; i < n; i++) lay(k, [[x, z], P(i), P(i + 1)]);
}
function kerb(k: MassSite, pts: XZ[]) {
  const m = k.m.paint(PAVE);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    const x = (ax + bx) / 2, z = (az + bz) / 2;
    m.box(x, k.groundY(x, z) - 0.1, z, l + 0.08, 0.26, 0.16, ux, uz, 1);
  }
}

function court(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, N = 744.4, S = 750.2, E = 759.5, up = LIFT + 0.015;
  m.paint(PAVER);
  strip(k, -23.8, 12.9, N, S);
  strip(k, -2.1, 5.0, 736.5, N);
  strip(k, -23.8, -16.3, S, E);
  strip(k, -2.2, 5.3, S, E);
  fillet(k, -2.1, N, -3.2, -3.8); fillet(k, 5.0, N, 2.5, -2.4);
  fillet(k, -16.3, S, 4.3, 3.1); fillet(k, -2.2, S, -2.7, 2.2); fillet(k, 5.3, S, 2.7, 2.7);
  const oct = (r: number): XZ[] => Array.from({ length: 8 }, (_, i): XZ => { const t = ((i + 0.5) / 8) * Math.PI * 2; return [-7.5 + Math.cos(t) * r, 740.3 + Math.sin(t) * r]; });
  lay(k, oct(2.5));
  m.paint(PAVE);
  strip(k, -5.3, -2.1, 739.5, 741.0, up); strip(k, -8.2, -6.8, 742.5, N, up);
  strip(k, 9.2, 10.8, 742.0, N, up);
  if (k.lod) return;
  m.paint(BAND);
  for (const x of [-16.3, -7.5, -2.15, 5.15]) strip(k, x - 0.18, x + 0.18, N, S, up);
  strip(k, -23.8, -16.48, 749.84, S, up);
  strip(k, -2.2, 5.3, 756.8, 757.1, up);
  strip(k, -23.8, -23.5, 744.9, 749.84, up); strip(k, -23.8, -23.5, S, E, up);
  strip(k, -16.6, -16.3, S + 3.1, E, up);
  strip(k, -2.2, -1.9, S + 2.2, 756.8, up); strip(k, 5.0, 5.3, S + 2.7, 756.8, up);
  strip(k, 12.6, 12.9, N, S, up);
  const O = oct(2.55);
  kerb(k, [O[2], O[3], O[4], O[5], O[6], O[7]]);
  kerb(k, [O[0], O[1]]);
  m.paint(GRAVEL);
  strip(k, -16.8, -2.1, 736.6, 737.8, LIFT - 0.01); strip(k, 5.0, 22, 736.6, 737.8, LIFT - 0.01);
  m.paint(MULCH);
  for (const [x, z] of [[-1.9, 739.3], [-23.4, 746.1]]) lay(k, Array.from({ length: 10 }, (_, i): XZ => [x + Math.cos(i * 0.6283) * 0.9, z + Math.sin(i * 0.6283) * 0.9]), up + 0.01);
}

const PATH: [number, XZ, XZ][] = [
  [-20.9, [-21.95, 689.44], [-19.75, 689.466]],
  [0.35, [-0.8, 689.112], [1.5, 689.084]],
  [21.2, [19.0, 688.916], [20.7, 688.895]],
];
const WALK = 0.025;

function walk(k: MassSite, a: XZ, b: XZ, x: number, z: number) {
  const m = k.m.paint(PAVE);
  const top = (px: number, pz: number, inset = 0): P3 => [px, k.groundY(px, pz + inset) + WALK, pz];
  const Q = [top(a[0], a[1], 0.1), top(b[0], b[1], 0.1), top(x + 1.15, z), top(x - 1.15, z)];
  m.faceTo(Q, 0, 1, 0);
  Q.forEach((p, i) => { const q = Q[(i + 1) % 4]; m.faceTo([p, q, [q[0], q[1] - 0.3, q[2]], [p[0], p[1] - 0.3, p[2]]], q[2] - p[2], 0, p[0] - q[0]); });
}

function stoops(k: MassSite) {
  for (const o of k.doors) if (o.seat && o.wall.e.nz < -0.9) {
    const F = D.stoop(k, o, { width: o.w + 1.1, landing: 1.1, color: STONE_D, rails: 'none', replaceRails: true });
    if (!F || k.col || k.lod === 2) continue;
    const [x, z] = pt2(o.wall.e, o.s, (o.seat ?? 0) + F.end), P = PATH.find(([c]) => Math.abs(c - x) < 0.5);
    if (P) walk(k, P[1], P[2], x, z + 0.1);
  }
}

function draw(k: MassSite) {
  const B = k.mass.y0, part = k.mass.part, walls = k.detail.walls;
  D.budget(k, Infinity);
  stoops(k);
  if (part === 0) {
    const n = facing(walls, 0, -1), s = facing(walls, 0, 1);
    D.cornice(k, n, { kind: 'modillion', y: B + 9.38, h: 0.8, d: 0.55, color: STONE });
    D.cornice(k, s, { kind: 'classic', y: B + 9.38, h: 0.75, d: 0.45, color: STONE });
  } else if (part === 2 || part === 3) D.cornice(k, walls, { kind: 'modillion', y: B + 9.38, h: 0.8, d: 0.55, color: STONE });
  else if (part === 6) D.cornice(k, walls, { kind: 'classic', y: B + 9.38, h: 0.75, d: 0.45, color: STONE });
  if (part === 0) {
    const n = facing(walls, 0, -1), s = facing(walls, 0, 1), w = facing(walls, -1, 0), e = facing(walls, 1, 0);
    if (n) north(new Pen(k, n.e), n, B);
    if (s) south(new Pen(k, s.e), s, B);
    if (w) arenaEnd(new Pen(k, w.e), w);
    if (e) arenaEnd(new Pen(k, e.e), e);
    court(k);
  } else if (part === 2 || part === 3) {
    for (const o of k.doors) corner(new Pen(k, o.wall.e), o);
    const w = facing(walls, part === 2 ? -1 : 1, 0);
    if (w) { const g = new Pen(k, w.e); sideWindow(g, w, w.e.len / 2, B + 1.5, B + 3.8, 6); sideWindow(g, w, w.e.len / 2, B + 5.0, B + 7.1, 8); }
  } else if (part === 4 || part === 5) wing(k);
  else if (part === 8) annex(k);
}

export default {
  id: 'osm:way/137475383',
  keepCorrections: true,
  style(st, { mass }) { if (mass.part !== 1) { st.exact = true; st.bands = false; } },
  arrange,
  draw,
  collide: stoops,
} satisfies Site;
