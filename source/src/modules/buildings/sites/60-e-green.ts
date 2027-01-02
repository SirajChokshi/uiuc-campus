
import { offsetRing } from '../poly.ts';
import { brickwork } from '../realism/brickwork.ts';
import { JOINT, joints } from '../realism/brickwork-kit.ts';
import { hideGeneratedDoor } from '../realism/mf-craft-doors.ts';
import { MEMBER, PAINTED, PANE } from '../realism/facades.ts';
import { ALL, B, L, Pen, R, T, aoLen } from '../realism/facades-mesh.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { MODE, ROOM, SURF, TRIM, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Style, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const surf = (s: number, c: number): Surf => ({ s, c });
const BRICK = surf(SURF.brick, 0x94483a), DARKBRICK = surf(SURF.brick, 0x3a302e);
const CLAD = surf(SURF.plain, 0x4a5860), CREAM = surf(SURF.plain, 0xd9d1bd), SPANDREL = surf(SURF.plain, 0xd8d6cc);
const ALU = surf(SURF.plain, 0xc9cdd0), CANOPY = surf(SURF.plain, 0xc4c8cb), EAVE = surf(SURF.plain, 0xb4b8bb);
const STONE = surf(SURF.dressed, 0xd2c8b2), CONCRETE = surf(SURF.concrete, 0xa9a59c);
const IRON = surf(SURF.plain, 0x1f2022), STEEL = surf(SURF.plain, 0x6d7073), LAMP = surf(SURF.lamp, 0xffd9a8);
const GLASS = 0x46545e;

const DATUM = 0.15, FOOT = -2.2;
const F0 = 4.35, PITCH = 3.2;
const floor = (i: number) => F0 + i * PITCH;
const SILL = 0.8, HEAD = 3.05, TRANSOM = 2.45;
const CLAD0 = 4.0, CLAD1 = 14.15, BAYTOP = 13.65, BRICKTOP = 16.1;
const TOPWIN: [number, number] = [14.55, 16.55];
const ROOF = 17.6, BOX = 14.45;
const SOLDIER = 0.204;
const OUT = 0.5, BACK = -0.4, PIER = 0.62, PW = 0.75;

interface Rect { a: number; b: number; lo: number; hi: number }
interface Glaze { id: number; member: number; bw: number; win: Win }

class Pass {
  readonly k: MassSite; readonly P = new Pen(); readonly y0: number;
  readonly q: number;
  readonly cut: boolean;
  constructor(k: MassSite) {
    this.k = k; this.y0 = k.model.base + DATUM;
    this.q = k.lod >= 2 ? 2 : k.lod === 1 || !k.fine ? 1 : 0;
    this.cut = this.q === 0 && brickwork.level > 0;
  }
  on(e: Edge) { this.P.on(this.k.m, e); return this; }
  use(s: Surf, gr = false) {
    this.P.paint(s);
    if (gr) this.k.m.bay = this.y0;
    else if (s === ALU || s === CANOPY || s === EAVE) this.k.m.style = FIN.enamel;
    return this;
  }
  get near() { return this.q === 0; }

  front(a: number, b: number, lo: number, hi: number, o = 0, a0 = 1, a1 = a0) { this.P.front(a, b, this.y0 + lo, this.y0 + hi, o, a0, a1); }
  flat(a: number, b: number, h: number, o0: number, o1: number, up: number, ao = 1, ao1 = ao) {
    const y = this.y0 + h;
    this.P.quad([a, y, o0, b, y, o0, b, y, o1, a, y, o1], 0, up, 0, ao, ao1);
  }
  cheek(s: number, lo: number, hi: number, o0: number, o1: number, dir: number, ao = 1, ao1 = ao) {
    const y = this.y0;
    this.P.quad([s, y + lo, o0, s, y + hi, o0, s, y + hi, o1, s, y + lo, o1], dir, 0, 0, ao, ao1);
  }
  box(a: number, b: number, lo: number, hi: number, o0: number, o1: number, sides = ALL, bev = 0.01) {
    if (this.q === 2) { this.front(a, b, lo, hi, o1); return; }
    this.P.block(a, b, this.y0 + lo, this.y0 + hi, o0, o1, this.near ? bev : 0, 1, sides);
  }
  solid(a: number, b: number, lo: number, hi: number, o0: number, o1: number, ao = 1) {
    this.front(a, b, lo, hi, o1, ao);
    this.cheek(a, lo, hi, o0, o1, -1, ao * 0.9); this.cheek(b, lo, hi, o0, o1, 1, ao * 0.9);
    this.flat(a, b, hi, o0, o1, 1, ao); this.flat(a, b, lo, o0, o1, -1, ao * 0.8);
    const y = this.y0;
    this.P.quad([a, y + lo, o0, b, y + lo, o0, b, y + hi, o0, a, y + hi, o0], 0, 0, -1, ao * 0.8);
  }
  post(s: number, w: number, lo: number, hi: number, o: number, g: number, ao = 1) {
    if (this.near) this.P.post(s, w, this.y0 + lo, this.y0 + hi, o, g, ao); else this.front(s - w / 2, s + w / 2, lo, hi, o, ao);
  }
  rail(h: number, t: number, a: number, b: number, o: number, g: number, ao = 1) {
    if (this.near) this.P.rail(this.y0 + h, t, a, b, o, g, ao); else this.front(a, b, h - t / 2, h + t / 2, o, ao);
  }
  frame(r: Rect, w: number, o: number, g: number, ao = 1, wb = w, sides = ALL) {
    this.P.frame(r.a, r.b, this.y0 + r.lo, this.y0 + r.hi, w, o, g, ao, sides, wb, this.near);
  }
  reveal(r: Rect, o: number, g: number, sides = ALL) {
    const y = this.y0;
    this.P.ring(r.a, r.b, y + r.lo, y + r.hi, o, 0, g, true, 0.95, 0.6, sides & (L | R | B));
    this.P.ring(r.a, r.b, y + r.lo, y + r.hi, o, 0, g, true, 0.6, 0.4, sides & T);
  }
  beam(a: P3, b: P3, w: number) {
    const e = this.P.e;
    this.k.m.beam(at(e, a[0], this.y0 + a[1], a[2]), at(e, b[0], this.y0 + b[1], b[2]), w);
  }
  ground(s: number, o = 0.4) { const [x, z] = pt2(this.P.e, s, o); return this.k.groundY(x, z) - this.y0; }

  sheet(a: number, b: number, lo: number, hi: number, o: number, holes: Rect[] = [], ao = 1) {
    const hs = holes.filter((h) => h.a < b && h.b > a && h.lo < hi && h.hi > lo);
    const ys = [...new Set([lo, hi, ...hs.flatMap((h) => [h.lo, h.hi]).filter((v) => v > lo && v < hi)])].sort((m, n) => m - n);
    for (let j = 0; j + 1 < ys.length; j++) {
      const mid = (ys[j] + ys[j + 1]) / 2;
      let s = a;
      for (const h of hs.filter((h) => h.lo < mid && h.hi > mid).sort((m, n) => m.a - n.a)) { this.front(s, h.a, ys[j], ys[j + 1], o, ao); s = Math.max(s, h.b); }
      this.front(s, b, ys[j], ys[j + 1], o, ao);
    }
  }

  soldiers(a: number, b: number, lo: number, o = 0, n = 1) {
    if (b - a < 0.05) return;
    const m = this.k.m, P = this.P;
    this.use(DARKBRICK, true);
    if (!this.cut) { this.front(a, b, lo, lo + n * SOLDIER, o + (this.q === 2 ? 0.06 : 0.012)); return; }
    m.style = joints(JOINT.brick, (b - a) / Math.max(2, Math.round((b - a) / 0.068)));
    P.du = -a; P.dv = 0; P.grid = true;
    for (let i = 0; i < n; i++) {
      const h = lo + i * SOLDIER;
      this.front(a, b, h + 0.008, h + SOLDIER, o + 0.012);
    }
    this.use(surf(SURF.plain, 0x5c5450));
    for (let i = 0; i < n; i++) this.front(a, b, lo + i * SOLDIER, lo + i * SOLDIER + 0.008, o + 0.008);
    this.use(DARKBRICK);
    this.flat(a, b, lo + n * SOLDIER, o, o + 0.012, 1);
  }

  glaze(w: number, h: number, sill: number, fh: number, o: Partial<Win> & { pad?: number } = {}): Glaze {
    const r = (v: number) => Math.round(v * 100) / 100;
    const { pad = 1.2, ...rest } = o;
    const bits = this.q === 0 ? PANE : this.q === 1 ? PANE | PAINTED | (rest.trimBits ?? 0) : rest.trimBits ?? 0;
    const win: Win = {
      mode: MODE.punched, recess: 0.12, cols: 1, rows: 1, trim: ALU.c, frame: ALU.c, frameW: 0.06, seed: 61, lit: 0.5, room: ROOM.home,
      band: 0, glass: GLASS, group: 1, shutter: 0, accent: 0, lift: 0, base: this.y0, barred: true,
      ...rest, trimBits: bits, w: r(w), h: r(h), sill: r(sill), floorH: r(fh),
    };
    const key = `g60|${win.mode}|${win.w}|${win.h}|${win.sill}|${win.floorH}|${win.cols}|${win.rows}|${win.room}|${win.lit}|${win.recess}|${bits}`;
    const id = this.k.kit.id(key, win);
    const member = this.q === 0 ? this.k.kit.id(key + 'm', { ...win, recess: Math.max(0.03, win.recess - 0.06), trimBits: PANE | MEMBER }) : 0;
    return { id, member, bw: win.w + 2 * pad, win };
  }
  glass(g: Glaze, r: Rect, o: number, ao = 1) {
    const P = this.P, e = P.e, m = this.k.m;
    const cell = Math.floor((e.a[0] + e.tx * r.a) * 0.31 + (e.a[1] + e.tz * r.a) * 0.17) & 63;
    const row = Math.max(0, Math.round((r.lo - g.win.sill) / g.win.floorH));
    P.paint(ALU); m.style = g.id; m.bay = g.bw;
    P.grid = true; P.du = cell * g.bw + (g.bw - g.win.w) / 2 - r.a; P.dv = row * g.win.floorH + g.win.sill - (this.y0 + r.lo);
    this.front(r.a, r.b, r.lo, r.hi, o, ao);
    P.paint(ALU);
  }
  members(g: Glaze | null, s = ALU) {
    this.use(s);
    if (g && g.member) { this.P.member = g.member; this.P.memberBay = g.bw; }
  }
  done() { this.P.member = 0; }
}

const rect = (c: number, w: number, lo: number, hi: number): Rect => ({ a: c - w / 2, b: c + w / 2, lo, hi });
const mid = (r: Rect) => (r.a + r.b) / 2;


function windows(D: Pass, r: Rect, o: number, n: number, top: boolean, wall: Surf, simple = false) {
  const w = r.b - r.a, h = r.hi - r.lo, d = 0.1, g = o - d;
  const sill = top ? TOPWIN[0] - floor(3) : 0.95;
  const G = D.glaze(w, h, sill, PITCH, { cols: n, rows: 1, trimBits: top ? TRIM.transom : 0, recess: d });
  if (D.q === 2) { D.glass(G, r, o + 0.05); return; }
  D.use(wall); D.reveal(r, o, g);
  D.glass(G, r, g);
  const bar = top ? r.hi - 0.52 : r.lo + 0.55;
  if (D.q === 1) { if (!top) { D.use(ALU); D.rail(bar, 0.09, r.a, r.b, g + 0.03, g); } return; }
  D.members(G);
  const f = 0.07, face = g + 0.05;
  D.frame(r, f, face, g, 0.95, 0.08);
  const each = w / n;
  for (let i = 1; i < n; i++) D.post(r.a + i * each, 0.1, r.lo + f, r.hi - f, face + 0.005, g, 0.95);
  D.rail(bar, 0.09, r.a + f, r.b - f, face - 0.004, g, 0.95);
  if (!simple) for (let i = 0; i < n; i++) {
    const a = r.a + i * each + (i ? 0.05 : f), b = r.a + (i + 1) * each - (i < n - 1 ? 0.05 : f);
    const s: Rect = top ? { a, b, lo: bar + 0.045, hi: r.hi - f } : { a, b, lo: r.lo + 0.08, hi: bar - 0.045 };
    D.frame(s, 0.035, g + 0.03, g, 0.8);
  }
  D.done();
}

function shop(D: Pass, r: Rect) {
  const w = r.b - r.a, n = (r as Opening).n, g = -0.14;
  const G = D.glaze(w, r.hi - r.lo, r.lo, 4.3, { cols: n, room: ROOM.shop, lit: 0.85, recess: 0.14, trimBits: TRIM.transom });
  D.soldiers(r.a - 0.07, r.b + 0.07, r.hi + 0.03);
  if (D.q === 2) { D.glass(G, r, 0.05); return; }
  D.use(BRICK, true); D.reveal(r, 0, g, L | R | T);
  D.glass(G, r, g);
  if (D.near) {
    D.members(G);
    const face = g + 0.06;
    D.frame(r, 0.065, face, g, 0.95, 0.08);
    for (let i = 1; i < n; i++) D.post(r.a + (w * i) / n, 0.065, r.lo + 0.08, r.hi - 0.065, face + 0.004, g);
    D.rail(TRANSOM, 0.065, r.a + 0.065, r.b - 0.065, face - 0.004, g);
    D.done();
  }
  D.use(STONE);
  const y = D.y0 + r.lo;
  if (D.near) D.P.run(r.a - 0.08, r.b + 0.08, [[0, y - 0.15], [0.06, y - 0.15], [0.06, y - 0.03], [g, y + 0.005]]);
  else { D.front(r.a - 0.08, r.b + 0.08, r.lo - 0.15, r.lo, 0.05); D.flat(r.a, r.b, r.lo, g, 0.05, 1); }
}

function entry(D: Pass, r: Rect, g = -0.16, leaf = 1.8) {
  const c = mid(r), a = c - leaf / 2, b = c + leaf / 2, top = Math.min(TRANSOM, r.hi);
  const G = D.glaze(r.b - r.a, r.hi - r.lo, r.lo, 4.3, { cols: 4, room: ROOM.shop, lit: 0.9, recess: 0.16, trimBits: TRIM.transom });
  if (D.q === 2) { D.glass(G, r, 0.05); return; }
  D.glass(G, r, g);
  doors(D, G, a, b, r.lo, top, g);
  if (!D.near) return;
  D.members(G);
  const face = g + 0.07;
  D.frame(r, 0.065, face, g, 0.95, 0.06);
  D.post(a - 0.035, 0.07, r.lo, r.hi - 0.065, face + 0.004, g); D.post(b + 0.035, 0.07, r.lo, r.hi - 0.065, face + 0.004, g);
  if (r.hi > top + 0.1) D.rail(top + 0.035, 0.07, r.a + 0.065, r.b - 0.065, face - 0.004, g);
  D.done();
}

function doors(D: Pass, G: Glaze, a: number, b: number, lo: number, hi: number, g: number) {
  const c = (a + b) / 2;
  D.members(G);
  for (const [p, q] of [[a, c], [c, b]]) {
    D.frame({ a: p, b: q, lo, hi }, 0.1, g + 0.05, g, 1, 0.25);
    D.rail(lo + 1.0, 0.06, p + 0.1, q - 0.1, g + 0.045, g);
  }
  D.done();
  if (!D.near) return;
  D.use(surf(SURF.plain, 0xdfe2e4));
  for (const s of [c - 0.06, c + 0.06]) {
    D.solid(s - 0.015, s + 0.015, lo + 0.85, lo + 1.3, g + 0.1, g + 0.13);
    for (const h of [lo + 0.9, lo + 1.25]) D.box(s - 0.012, s + 0.012, h - 0.012, h + 0.012, g + 0.05, g + 0.1, ALL, 0);
  }
}


function seams(D: Pass, a: number, b: number, lo: number, hi: number, o: number, holes: Rect[], rows: number[], wall: Surf, pitch = 1.1) {
  if (!D.near) return;
  const xs: number[] = [];
  const fixed = [...new Set(holes.flatMap((h) => [h.a, h.b, mid(h)]).map((v) => Math.round(v * 100) / 100))].sort((m, n) => m - n);
  const stops = [a, ...fixed, b];
  for (let i = 0; i + 1 < stops.length; i++) {
    const n = Math.max(1, Math.round((stops[i + 1] - stops[i]) / pitch));
    for (let j = i ? 0 : 1; j < n; j++) xs.push(stops[i] + ((stops[i + 1] - stops[i]) * j) / n);
  }
  D.use(surf(SURF.plain, shade(wall.c, wall === CREAM ? 0.8 : 0.74)));
  const t = 0.01, z = o + 0.006;
  for (const x of xs) {
    let y = lo;
    for (const h of holes.filter((h) => h.a - 0.02 < x && h.b + 0.02 > x).sort((m, n) => m.lo - n.lo)) { D.front(x - t, x + t, y, h.lo, z); y = h.hi; }
    D.front(x - t, x + t, y, hi, z);
  }
  for (const y of rows) {
    if (y <= lo + 0.05 || y >= hi - 0.05) continue;
    let s = a;
    for (const h of holes.filter((h) => h.lo - 0.02 < y && h.hi + 0.02 > y).sort((m, n) => m.a - n.a)) { D.front(s, h.a, y - t, y + t, z); s = h.b; }
    D.front(s, b, y - t, y + t, z);
  }
}

const winRows = (cs: number[], w = 1.7) => [0, 1, 2].flatMap((i) => cs.map((c) => rect(c, w, floor(i) + 0.95, floor(i) + 2.55)));
const cladRows = [0, 1, 2].flatMap((i) => [floor(i) + 0.2, floor(i) + 0.95, floor(i) + 2.55]);

function vent(D: Pass, s: number, h: number, o: number, wall: Surf) {
  if (!D.near) return;
  D.use(surf(SURF.plain, shade(wall.c, 0.9)));
  D.box(s - 0.07, s + 0.07, h - 0.07, h + 0.07, o, o + 0.05, ALL, 0);
  D.use(surf(SURF.plain, shade(wall.c, 0.55))); D.front(s - 0.05, s + 0.05, h - 0.055, h - 0.01, o + 0.055);
}

function spread(a: number, b: number, n: number) { return Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n); }

function canopy(D: Pass, a: number, b: number, h: number, o0: number, o1: number, t: number, rods: boolean) {
  D.use(CANOPY);
  if (D.q === 2) { D.front(a, b, h, h + t, o1); return; }
  if (!D.near) { D.solid(a, b, h, h + t, o0, o1); return; }
  const e = 0.14;
  D.solid(a, b, h, h + t, o1 - e, o1);
  D.solid(a, b, h, h + t, o0, o0 + 0.1);
  D.solid(a, a + e, h, h + t, o0 + 0.1, o1 - e); D.solid(b - e, b, h, h + t, o0 + 0.1, o1 - e);
  const bays = 4, w = (b - a - 2 * e) / bays;
  for (let i = 1; i < bays; i++) D.solid(a + e + i * w - 0.04, a + e + i * w + 0.04, h + 0.02, h + t - 0.02, o0 + 0.1, o1 - e);
  const n = Math.max(3, Math.round((o1 - o0 - 0.24) / 0.2));
  for (let j = 0; j < n; j++) {
    const o = o0 + 0.1 + ((o1 - e - o0 - 0.1) * (j + 0.5)) / n;
    D.front(a + e, b - e, h + t * 0.3, h + t * 0.75, o + 0.05, 0.85);
    D.flat(a + e, b - e, h + t * 0.3, o - 0.05, o + 0.05, -1, 0.7);
    D.flat(a + e, b - e, h + t * 0.75, o - 0.05, o + 0.05, 1, 0.9);
  }
  if (!rods) return;
  D.use(surf(SURF.plain, 0x9a9ea2));
  for (let i = 0; i <= 4; i++) {
    const s = a + 0.12 + ((b - a - 0.24) * i) / 4;
    D.beam([s, h + t, o1 - 0.1], [s, h + t + 0.62, o0], 0.035);
    D.box(s - 0.05, s + 0.05, h + t + 0.55, h + t + 0.69, o0, o0 + 0.05, ALL, 0);
  }
}

function bay(D: Pass, a: number, b: number) {
  const rows = [0, 1, 2].map((i): Rect => ({ a: a + 0.22, b: b - 0.22, lo: floor(i) + 0.6, hi: floor(i) + 2.85 }));
  const G = D.glaze(b - a - 0.44, 2.25, 0.6, PITCH, { cols: 4, rows: 2, recess: 0.3, lit: 0.55 });
  if (D.q === 2) {
    D.use(SPANDREL); D.front(a, b, CLAD0, BAYTOP, OUT + 0.04);
    for (const r of rows) D.glass(G, r, OUT + 0.08);
    canopy(D, a, b, CLAD0 - 0.3, BACK, OUT + 0.9, 0.3, false);
    return;
  }
  D.use(CLAD);
  D.cheek(a, CLAD0, BAYTOP, BACK, OUT, 1, 0.6, 0.95); D.cheek(b, CLAD0, BAYTOP, BACK, OUT, -1, 0.6, 0.95);
  D.flat(a, b, BAYTOP, BACK, OUT, -1, 0.5, 0.75);
  D.use(SPANDREL);
  D.sheet(a, b, CLAD0 - 0.3, BAYTOP, BACK, rows, 0.92);
  D.flat(a, b, CLAD0 - 0.3, BACK, 0, -1, 0.6);
  D.cheek(a, CLAD0 - 0.3, CLAD0, BACK, 0, 1, 0.6); D.cheek(b, CLAD0 - 0.3, CLAD0, BACK, 0, -1, 0.6);
  const g = BACK - 0.08;
  rows.forEach((r, i) => {
    D.use(SPANDREL); D.reveal(r, BACK, g);
    D.glass(G, r, g, 0.9);
    if (D.near) {
      D.members(G);
      D.frame(r, 0.08, g + 0.06, g, 0.92);
      for (let j = 1; j < 4; j++) D.post(r.a + ((r.b - r.a) * j) / 4, 0.1, r.lo + 0.08, r.hi - 0.08, g + 0.065, g, 0.92);
      D.rail(mid2(r), 0.09, r.a + 0.08, r.b - 0.08, g + 0.055, g, 0.92);
      D.done();
    }
    if (i) canopy(D, a + 0.03, b - 0.03, r.lo - 0.3, BACK, OUT + 0.45, 0.3, false);
  });
  canopy(D, a, b, CLAD0 - 0.3, BACK, OUT + 0.9, 0.32, true);
}
const mid2 = (r: Rect) => (r.lo + r.hi) / 2;


interface Opening extends Rect { n: number; door?: boolean; bay?: boolean }

function base(D: Pass, a: number, b: number, holes: Opening[], top = CLAD0) {
  D.use(BRICK, true);
  D.sheet(a, b, FOOT, top, 0, D.q === 2 ? [] : [...holes, ...holes.filter((h) => h.bay).map((h) => ({ a: h.a - 0.15, b: h.b + 0.15, lo: CLAD0 - 0.3, hi: top }))]);
  const gaps = holes.filter((h) => h.door).sort((m, n) => m.a - n.a);
  let s = a;
  for (const h of [...gaps, { a: b, b }]) { plinth(D, s, h.a); s = h.b; }
  for (const h of holes) {
    if (!h.door) { shop(D, h); continue; }
    D.soldiers(h.a - 0.07, h.b + 0.07, h.hi + 0.03);
    if (D.q < 2) {
      D.use(BRICK, true); D.reveal(h, 0, -0.16, L | R | T);
      D.use(CONCRETE); D.flat(h.a, h.b, h.lo + 0.01, -0.16, 0.02, 1);
    }
    entry(D, h);
  }
}
function plinth(D: Pass, a: number, b: number, o = 0) {
  if (b - a < 0.05) return;
  D.soldiers(a, b, 0, o, 2);
  const low = Math.min(D.ground(a), D.ground(b));
  if (low < -0.03) { D.use(DARKBRICK, true); D.front(a, b, FOOT, 0, o + (D.q === 2 ? 0.06 : 0.012)); }
}

function bands(D: Pass, a: number, b: number, o = 0) {
  for (const h of [CLAD0, floor(1) - 0.2, floor(2) - 0.2, BRICKTOP - 2 * SOLDIER]) D.soldiers(a, b, h, o, 2);
}

function pier(D: Pass, a: number, b: number, left: boolean, right: boolean, o = PIER) {
  D.use(BRICK, true);
  D.front(a, b, FOOT, BRICKTOP, o);
  if (left) D.cheek(a, FOOT, BRICKTOP, 0, o, -1);
  if (right) D.cheek(b, FOOT, BRICKTOP, 0, o, 1);
  plinth(D, a, b, o); bands(D, a, b, o);
  D.use(DARKBRICK);
  for (const h of [0, CLAD0, floor(1) - 0.2, floor(2) - 0.2, BRICKTOP - 2 * SOLDIER]) {
    const lo = h || FOOT;
    if (left) D.cheek(a - 0.012, lo, h + 2 * SOLDIER, 0, o + 0.012, -1);
    if (right) D.cheek(b + 0.012, lo, h + 2 * SOLDIER, 0, o + 0.012, 1);
  }
  D.use(EAVE); D.flat(a, b, BRICKTOP, 0, o, 1);
}

function leg(D: Pass, a: number, b: number, left: boolean) {
  const o = 0.3;
  D.use(BRICK, true);
  D.front(a, b, FOOT, BRICKTOP, o);
  D.cheek(left ? a : b, FOOT, BRICKTOP, 0, o, left ? -1 : 1);
  plinth(D, a, b, o); bands(D, a, b, o);
  D.use(EAVE); D.flat(a, b, BRICKTOP, 0, o, 1);
}

function sconce(D: Pass, s: number) {
  if (!D.near) return;
  D.use(IRON); D.box(s - 0.08, s + 0.08, 2.3, 2.75, 0, 0.14);
  D.use(LAMP); D.front(s - 0.05, s + 0.05, 2.36, 2.69, 0.145);
  D.flat(s - 0.06, s + 0.06, 2.295, 0.02, 0.12, -1);
}
function louver(D: Pass, s: number, h: number, w = 0.5, t = 0.5) {
  if (!D.near) return;
  D.use(STEEL); D.box(s - w / 2, s + w / 2, h, h + t, 0, 0.03, ALL, 0);
  D.use(surf(SURF.louver, 0x4a4c4e)); D.front(s - w / 2 + 0.04, s + w / 2 - 0.04, h + 0.04, h + t - 0.04, 0.036);
}
function bollard(D: Pass, s: number, o: number) {
  if (D.q === 2) return;
  const [x, z] = pt2(D.P.e, s, o), y = D.k.groundY(x, z) - 0.1;
  D.k.m.paint(IRON).box(x, y, z, 0.24, 0.12, 0.24);
  D.k.m.cyl(x, y, z, 0.07, 0.07, 1.05, D.near ? 10 : 5);
  if (D.near) D.k.m.paint(surf(SURF.plain, 0x55575a)).cyl(x, y + 0.85, z, 0.073, 0.073, 0.05, 10, false);
}

function street(D: Pass, len: number, holes: Opening[], groups: number[]) {
  const bays = holes.filter((h) => h.bay).map((h): [number, number] => [h.a - 0.15, h.b + 0.15]);
  base(D, PW, len - PW, holes);
  pier(D, -0.3, PW, true, true); pier(D, len - PW, len + 0.3, true, true);
  const fields: [number, number][] = [];
  let s = PW;
  for (const [a, b] of bays) { fields.push([s, a]); s = b; }
  fields.push([s, len - PW]);
  const tops: Rect[] = [];
  fields.forEach(([a, b], i) => {
    const cs = spread(a, b, groups[i]), rows = winRows(cs);
    D.use(CLAD);
    D.sheet(a, b, CLAD0, CLAD1, OUT, D.q === 2 ? [] : rows);
    D.flat(a, b, CLAD0, 0, OUT, -1, 0.55, 0.8);
    seams(D, a, b, CLAD0, CLAD1, OUT, rows, cladRows, CLAD);
    for (const r of rows) windows(D, r, OUT, 2, false, CLAD);
    for (let f = 0; f < 3; f++) vent(D, cs[0] + 1.2, floor(f) + 0.55, OUT, CLAD);
    for (const c of cs) { tops.push(rect(c, 1.7, ...TOPWIN)); vent(D, c - 0.5, 16.95, 0, CREAM); }
  });
  for (const [a, b] of bays) {
    bay(D, a, b);
    D.use(CLAD); D.front(a, b, BAYTOP, CLAD1, OUT);
    tops.push(rect((a + b) / 2, 3.8, ...TOPWIN));
  }
  D.use(surf(SURF.plain, shade(CLAD.c, 1.1)));
  D.flat(PW, len - PW, CLAD1, 0, OUT, 1);
  if (D.near) D.box(PW, len - PW, CLAD1 - 0.06, CLAD1 + 0.03, OUT, OUT + 0.025, T | B, 0);
  crown(D, 0, len, tops);
}

function crown(D: Pass, a: number, b: number, tops: Rect[], lo = CLAD1, simple = false) {
  D.use(CREAM);
  D.sheet(a, b, lo, ROOF, 0, D.q === 2 ? [] : tops);
  seams(D, a, b, lo, ROOF, 0, tops, [TOPWIN[0], TOPWIN[1], 17.1], CREAM, 1.6);
  for (const r of tops) windows(D, r, 0, r.b - r.a > 3 ? 4 : 2, true, CREAM, simple);
}

function ret(D: Pass, len: number) {
  if (D.P.e.nx > 0.9) leg(D, -PIER, 0.5, false); else leg(D, len - 0.5, len + PIER, true);
  base(D, 0, len, [], BRICKTOP);
  bands(D, 0, len);
  crown(D, 0, len, [], BRICKTOP);
}


function service(D: Pass, c: number, pair = false) {
  const g0 = D.ground(c), r = rect(c, pair ? 1.8 : 1.0, g0, g0 + 2.15);
  if (D.q === 2) return;
  D.use(STEEL); D.box(r.a - 0.08, r.b + 0.08, r.lo - 0.3, r.hi + 0.08, 0, 0.04, L | R | T, 0);
  D.use(surf(SURF.plain, 0x5a4a44)); D.front(r.a, r.b, r.lo - 0.3, r.hi, 0.05);
  if (!D.near) return;
  D.use(IRON);
  if (pair) D.front(c - 0.01, c + 0.01, r.lo, r.hi, 0.055);
  D.box(pair ? c + 0.08 : r.b - 0.15, pair ? c + 0.2 : r.b - 0.05, r.lo + 1, r.lo + 1.04, 0.05, 0.11, ALL, 0);
  D.use(LAMP); D.box(c - 0.15, c + 0.15, r.hi + 0.3, r.hi + 0.45, 0, 0.12, ALL, 0);
  D.use(IRON); D.box(c - 0.17, c + 0.17, r.hi + 0.45, r.hi + 0.5, 0, 0.14, ALL, 0);
}

function parking(D: Pass, a: number, b: number, n: number): Rect[] {
  const w = (b - a) / n, g0 = Math.round(D.ground((a + b) / 2) * 10) / 10;
  const out: Rect[] = [];
  for (let i = 0; i < n; i++) {
    const r: Rect = { a: a + i * w + 0.35, b: a + (i + 1) * w - 0.35, lo: g0, hi: 3.3 };
    const G = D.glaze(r.b - r.a, r.hi - r.lo, 0.05, 4.2, { mode: MODE.parking, recess: 0.4, pad: 0.35 });
    out.push(r);
    if (D.q === 2) { D.glass(G, r, 0.05); continue; }
    D.use(CONCRETE); D.reveal(r, 0, -0.5);
    D.glass(G, r, -0.5);
    D.use(CONCRETE); D.front(r.a, r.b, FOOT, r.lo, 0);
    if (D.near) {
      D.use(IRON);
      D.solid(r.a, r.b, r.lo + 0.95, r.lo + 1.0, -0.12, -0.07);
      const m = Math.round((r.b - r.a) / 0.3);
      for (let j = 1; j < m; j++) { const s = r.a + ((r.b - r.a) * j) / m; D.front(s - 0.015, s + 0.015, r.lo, r.lo + 0.95, -0.09); }
    }
  }
  return out;
}

interface Rear { park?: [number, number, number][]; doors?: [number, boolean?][]; blank?: [number, number][]; pierL?: boolean; pierR?: boolean }
function rear(D: Pass, len: number, o: Rear = {}) {
  const holes = (o.park ?? []).flatMap(([a, b, n]) => parking(D, a, b, n));
  D.use(BRICK, true);
  D.sheet(0, len, FOOT, CLAD0, 0, D.q === 2 ? [] : holes);
  let s = 0;
  for (const h of [...holes, { a: len, b: len }]) { plinth(D, s, h.a); s = h.b; }
  for (const [c, pair] of o.doors ?? []) service(D, c, pair);
  const a = o.pierL ? PW : 0, b = o.pierR ? len - PW : len;
  if (o.pierL) leg(D, -PIER, PW, false);
  if (o.pierR) leg(D, b, len + PIER, true);
  const n = Math.max(1, Math.floor((b - a - 1) / 3.6));
  const cs = spread(a + 0.5, b - 0.5, n).filter((c) => !(o.blank ?? []).some(([p, q]) => c > p - 1 && c < q + 1));
  const rows = winRows(cs);
  const out = 0.12;
  D.use(CLAD);
  if (D.q === 2) {
    D.front(a, b, CLAD0, CLAD1, 0);
    for (const r of rows) windows(D, r, 0, 2, false, CLAD);
  } else {
    D.sheet(a, b, CLAD0, CLAD1, out, rows);
    D.flat(a, b, CLAD0, 0, out, -1, 0.6); D.flat(a, b, CLAD1, 0, out, 1);
    if (o.pierL) D.cheek(a, CLAD0, CLAD1, 0, out, -1);
    if (o.pierR) D.cheek(b, CLAD0, CLAD1, 0, out, 1);
    seams(D, a, b, CLAD0, CLAD1, out, rows, cladRows.filter((_, i) => i % 3), CLAD, 1.8);
    for (const r of rows) windows(D, r, out, 2, false, CLAD, true);
  }
  crown(D, 0, len, cs.map((c) => rect(c, 1.7, ...TOPWIN)), CLAD1, true);
}


function eave(D: Pass, walls: Wall[]) {
  const m = D.k.m, ring = D.k.mass.poly[0], n = ring.length, y = D.y0 + ROOF;
  const reach = walls.map((w) => (kindOf(w) === 'rear' ? (w.runs[0]?.clear < 5 ? 0.5 : 0.8) : 1.5));
  const outer = (k: number): XZ[] => ring.map((p, i) => {
    const A = walls[(i + n - 1) % n].e, C = walls[i].e, da = reach[(i + n - 1) % n] * k, dc = reach[i] * k;
    return [p[0] + A.nx * da + C.nx * dc, p[1] + A.nz * da + C.nz * dc];
  });
  const O = outer(1), I = offsetRing(ring, -0.3), lip = outer(0.97);
  const P = (p: XZ, h: number): P3 => [p[0], y + h, p[1]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, e = walls[i].e;
    const quad = (A: XZ[], ha: number, C: XZ[], hc: number, up: number, ao: number, ao2 = ao) => {
      const l = aoLen(ao), l2 = aoLen(ao2), nx = up ? 0 : e.nx * l, nz = up ? 0 : e.nz * l;
      const v = (p: XZ, h: number, k: number) => m.v(p[0], y + h, p[1], nx, up * k, nz, p[0] * e.tx + p[1] * e.tz, up ? p[0] * e.nx + p[1] * e.nz : h);
      const q0 = v(A[i], ha, l), q1 = v(A[j], ha, l), q2 = v(C[j], hc, l2), q3 = v(C[i], hc, l2);
      m.q(q0, q1, q2, q3);
    };
    m.paint(EAVE, FIN.enamel);
    quad(ring, 0, O, 0, -1, 0.55, 0.85);
    if (D.q === 0) quad(O, 0, O, 0.3, 0, 1);
    else {
      quad(O, 0, O, 0.3, 0, 1);
      m.paint(surf(SURF.plain, 0xd0d3d5), FIN.enamel);
      quad(O, 0.3, lip, 0.36, 0, 1);
      m.faceTo([P(lip[i], 0.36), P(lip[j], 0.36), P(I[j], 0.36), P(I[i], 0.36)], 0, 1, 0);
      m.paint(surf(SURF.plain, 0x9a9c9c));
      m.faceTo([P(I[i], 0), P(I[j], 0), P(I[j], 0.36), P(I[i], 0.36)], -e.nx, 0, -e.nz);
      continue;
    }
    if (D.near) {
      m.paint(surf(SURF.plain, 0xd0d3d5), FIN.enamel);
      quad(O, 0.3, lip, 0.36, 0, 1);
      m.faceTo([P(lip[i], 0.36), P(lip[j], 0.36), P(I[j], 0.36), P(I[i], 0.36)], 0, 1, 0);
      m.paint(surf(SURF.plain, 0x9a9c9c));
      m.faceTo([P(I[i], 0), P(I[j], 0), P(I[j], 0.36), P(I[i], 0.36)], -e.nx, 0, -e.nz);
    } else m.faceTo([P(O[i], 0.3), P(O[j], 0.3), P(ring[j], 0.3), P(ring[i], 0.3)], 0, 1, 0);
  }
}


function glassBox(D: Pass) {
  const b = D.k.mass.box, post = 0.22;
  for (const o of D.k.doors) hideGeneratedDoor(D.k, o, 0.8);
  const S = edgeAB([b.minX, b.maxZ], [b.maxX, b.maxZ]), E = edgeAB([b.maxX, b.maxZ], [b.maxX, b.minZ]);
  const levels: [number, number, number, number][] = [[0.12, 4.15, 0, 4.6]];
  for (let i = 0; i < 3; i++) levels.push([floor(i) + 0.4, floor(i) + 3.0, floor(i), PITCH]);
  const side = (e: Edge, n: number, cornerRight: boolean) => {
    D.on(e);
    const a = cornerRight ? 0 : post, z = cornerRight ? e.len - post : e.len, w = (z - a) / n;
    levels.forEach(([lo, hi, f, fh], i) => {
      const G = D.glaze(w, hi - lo, lo - f, fh, { mode: MODE.ribbon, room: ROOM.office, lift: 0.1, lit: 0.7, recess: 0.05, pad: 0, glass: 0x4e5e68, frameW: 0.05 });
      const g = D.q === 2 ? 0 : -0.06;
      D.glass(G, { a, b: z, lo, hi }, g);
      const bar = i ? hi - 1.0 : 2.45;
      if (D.q < 2) {
        D.use(ALU);
        if (D.near) {
          for (let j = 0; j <= n; j++) D.post(a + j * w, 0.07, lo, hi, 0.01, g);
          D.rail(lo + 0.035, 0.07, a, z, 0.005, g); D.rail(hi - 0.035, 0.07, a, z, 0.005, g);
        }
        D.rail(bar, 0.07, a, z, 0.004, g);
        if (!i && cornerRight) doors(D, G, a + w, a + 3 * w, lo, bar, g);
      }
      const top = i < 3 ? levels[i + 1][0] : BOX;
      D.use(CANOPY); D.front(a, z, hi, top, 0.02);
      if (D.q < 2) { D.flat(a, z, hi, g, 0.02, -1, 0.6); if (i < 3) D.flat(a, z, top, g, 0.02, 1); }
      if (D.near) { D.use(surf(SURF.plain, 0x8d9194)); for (let j = 1; j < n; j++) D.front(a + j * w - 0.012, a + j * w + 0.012, hi, top, 0.026); }
    });
    D.use(CONCRETE); D.front(0, e.len, FOOT, 0.12, 0.03); D.flat(0, e.len, 0.12, -0.06, 0.03, 1);
  };
  side(S, 4, true); side(E, 6, false);
  const m = D.k.m;
  m.paint(ALU, FIN.enamel).box(b.maxX - post / 2 + 0.015, D.y0, b.maxZ - post / 2 + 0.015, post + 0.03, BOX, post + 0.03);
  m.paint(EAVE, FIN.enamel);
  const y = D.y0 + BOX;
  m.box((b.minX + b.maxX) / 2, y - 0.08, b.maxZ - 0.1, b.maxX - b.minX, 0.12, 0.3);
  m.box(b.maxX - 0.1, y - 0.08, (b.minZ + b.maxZ) / 2, 0.3, 0.12, b.maxZ - b.minZ);
}

function apron(D: Pass) {
  if (D.q === 2) return;
  const m = D.k.m.paint(surf(SURF.concrete, 0xb3afa6));
  const xs = [-999.9, -997.8, -995.8, -994.1, -992.6, -991.2], zs = [-328, -325.3, -322.6, -319.8, -317, -314.2, -312.8, -311.6];
  const H = (x: number, z: number) => D.k.groundY(x, z) + 0.05;
  const v = (x: number, z: number) => m.v(x, H(x, z), z, 0, 1, 0, x, -z);
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
    const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[j], zs[j + 1]];
    if ((x1 <= -994.1 && z1 <= -322.6) || (x1 <= -995.8 && z0 >= -322.6 && z1 <= -314.2)) continue;
    m.q(v(x0, z1), v(x1, z1), v(x1, z0), v(x0, z0));
  }
  const skirt = (p: XZ, q: XZ, nx: number, nz: number) => m.faceTo([[p[0], H(...p) - 0.4, p[1]], [q[0], H(...q) - 0.4, q[1]], [q[0], H(...q), q[1]], [p[0], H(...p), p[1]]], nx, 0, nz);
  for (let j = 0; j + 1 < zs.length; j++) skirt([-991.2, zs[j]], [-991.2, zs[j + 1]], 1, 0);
  for (let i = 0; i + 1 < xs.length; i++) skirt([xs[i], -311.6], [xs[i + 1], -311.6], 0, 1);
  skirt([-994.1, -328], [-991.2, -328], 0, -1);
}


type Kind = 'south' | 'east' | 'ret' | 'rear';
const near = (a: number, b: number) => Math.abs(a - b) < 0.3;
function kindOf(w: Wall): Kind {
  const e = w.e;
  if (e.nz > 0.9 && near(e.a[1], -311.4)) return 'south';
  if (e.nx > 0.9 && near(e.a[0], -994.1)) return 'east';
  if ((e.nx > 0.9 && near(e.a[0], -999.9)) || (e.nz > 0.9 && near(e.a[1], -322.6))) return 'ret';
  return 'rear';
}

const warp = (k: [number, number][]) => (p: number) => {
  let i = 0;
  while (i < k.length - 2 && p > k[i + 1][0]) i++;
  const [p0, s0] = k[i], [p1, s1] = k[i + 1];
  return s0 + ((s1 - s0) * (p - p0)) / (p1 - p0);
};
type Open = Opening;
const opening = (a: number, b: number, n: number, more: Partial<Open> = {}): Open => ({ a: Math.min(a, b), b: Math.max(a, b), lo: more.door ? 0 : SILL, hi: HEAD, n, ...more });

function southHoles(D: Pass, len: number): Open[] {
  const ds = D.k.doors.map((o) => o.s).sort((m, n) => m - n), d0 = ds[0] ?? 7.6, d1 = ds[1] ?? 19.9;
  const X = warp([[514, 0], [596.4, d0], [718.45, d1], [819, len]]);
  const w = (a: number, b: number, n: number) => opening(X(a), X(b), n);
  return [w(533.3, 561.8, 2), opening(d0 - 1.9, d0 + 1.9, 4, { door: true, bay: true }), w(631.1, 683.9, 4), opening(d1 - 1.9, d1 + 1.9, 4, { door: true, bay: true }), w(753.1, 800.2, 3)];
}
function eastHoles(len: number): Open[] {
  const X = (p: number) => ((582 - p) / 513) * len;
  const spans = [[517.1, 564.1], [462.4, 502.7], [403.4, 447.8], [358.9, 403.4], [305.9, 344.5], [247, 291.5], [202.6, 247], [147.7, 188], [86.2, 133.3]];
  return spans.map(([a, b], i) => {
    const c = X((a + b) / 2), isBay = i % 3 === 1;
    const hw = isBay ? 1.9 : Math.min(2.15, (X(a) - X(b)) / 2 - 0.2);
    return opening(c - hw, c + hw, 3, { bay: isBay });
  });
}

function sign(D: Pass, c: number) {
  if (D.q === 2) return;
  const lo = 2.8, hi = 3.5, hw = 1.3, o = 0.16;
  D.use(IRON); D.solid(c - hw, c + hw, lo, hi, 0.02, o);
  if (D.k.lod > 0) return;
  const e = D.P.e, put = (text: string, h: number, t: number, w: number, fg: number, s = c) =>
    D.k.signs.push({ text, p: at(e, s, D.y0 + h, o + 0.01), nx: e.nx, nz: e.nz, w, h: t, fg, bg: 0x1a1a1a, serif: false, lit: true });
  put('Bonchon', 3.26, 0.46, 2.2, 0xf4f4f4, c - 0.12);
  put('KOREAN FRIED CHICKEN', 2.93, 0.22, 2.5, 0xe0312b);
  D.use(surf(SURF.plain, 0xd8262a));
  const pts: [number, number][] = Array.from({ length: 10 }, (_, i) => [c + 1.12 + Math.cos(i * 0.6283) * 0.11, D.y0 + 3.3 + Math.sin(i * 0.6283) * 0.13]);
  D.P.poly(pts, o + 0.012);
}

function drawMain(D: Pass) {
  const walls = D.k.detail.walls;
  for (const w of walls) {
    const e = w.e, len = e.len;
    D.on(e);
    switch (kindOf(w)) {
      case 'south': {
        const hs = southHoles(D, len);
        street(D, len, hs, [1, 2, 2]);
        sign(D, mid(hs[1]));
        sconce(D, (hs[0].b + hs[1].a) / 2); sconce(D, (hs[3].b + hs[4].a) / 2);
        louver(D, (hs[1].b + hs[2].a) / 2, 3.3, 0.45, 0.55); louver(D, (hs[3].b + hs[4].a) / 2, 3.3, 0.45, 0.55);
        for (const h of [hs[1], hs[3]]) for (const s of [h.a - 0.2, h.b + 0.2]) bollard(D, s, 1.1);
        break;
      }
      case 'east': {
        const hs = eastHoles(len);
        street(D, len, hs, [2, 3, 3, 2]);
        for (const i of [0, 4, 7]) sconce(D, (hs[i].b + hs[i + 1].a) / 2);
        break;
      }
      case 'ret': ret(D, len); break;
      case 'rear': {
        if (e.nz < -0.9 && near(e.a[1], -370.4)) rear(D, len, { pierL: true, park: [[17.1, 37.1, 3], [38, 44, 1]], doors: [[12, true], [49.5]] });
        else if (e.nz > 0.9 && near(e.a[1], -352.4)) rear(D, len, { park: [[6.5, 19.5, 2]] });
        else if (e.nx < -0.9 && near(e.a[0], -1031.2)) rear(D, len, { park: [[0.6, 6.9, 1]] });
        else if (e.nx < -0.9 && near(e.a[0], -1011.2)) rear(D, len, { doors: [[4], [9], [17, true]] });
        else if (e.nz < -0.9 && near(e.a[1], -330.4)) rear(D, len, { doors: [[3, true], [11]] });
        else if (e.nx < -0.9 && near(e.a[0], -1029.6)) rear(D, len, { pierR: true });
        else rear(D, len);
        break;
      }
    }
  }
  eave(D, walls);
  apron(D);
}

const bare = (st: Style) => {
  st.win = { ...st.win, mode: MODE.none };
  st.ground = st.top = st.second = undefined; st.glass = undefined; st.pattern = 'none'; st.bays = undefined;
  st.plinthH = 0; st.cornice = 0; st.parapet = 0; st.bands = false; st.trimGiven = true;
  st.wall = { ...CLAD }; st.trim = { ...EAVE };
  st.feat = new Set(['no_sign', 'no_chimney']);
};

export default {
  id: 'curide:first-green-nw',
  style(st, { mass }) {
    bare(st);
    if (mass.part === 1) st.feat.add('no_clutter');
  },
  arrange(_city, m) {
    for (const d of m.detail!) {
      d.hollows = undefined;
      for (const w of d.walls) w.fit = { cuts: [{ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 }], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
    }
    for (const o of m.doors ?? []) { o.kind = 'store'; o.seat = -0.9; o.rise = 0; o.ramp = false; o.shade = undefined; }
    for (const o of m.doors ?? []) if (m.masses[o.mass]?.part === 1) o.seat = -0.1;
  },
  draw(k) {
    const D = new Pass(k);
    if (k.mass.part === 0) drawMain(D); else if (k.mass.part === 1) glassBox(D);
    k.m.style = 0; k.m.bay = 0;
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    for (const w of k.detail.walls) {
      const kind = kindOf(w);
      if (kind !== 'south' && kind !== 'east') continue;
      for (const a of [0, w.e.len - PW]) k.m.ebox(w.e, a, a + PW, k.model.base - 1, k.model.base + 4, 0, PIER, 3);
    }
  },
} satisfies Site;
