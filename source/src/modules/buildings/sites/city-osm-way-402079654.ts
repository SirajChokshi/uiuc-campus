import { SURF, at, pt2, MODE, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const surf = (s: number, c: number): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);
}
function lid(m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, k, 0);
}
function blk(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, under = true) {
  flat(m, e, a, b, y0, y1, o1); cheek(m, e, a, y0, y1, o0, o1, -1); cheek(m, e, b, y0, y1, o0, o1, 1);
  lid(m, e, a, b, y1, o0, o1, 1); if (under) lid(m, e, a, b, y0, o0, o1, -1);
}
function slab(m: MeshBuf, e: Edge, p: [number, number][], o0: number, o1: number) {
  m.faceTo(p.map(([s, y]) => at(e, s, y, o1)), e.nx, 0, e.nz);
  if (o0 > 0.01) m.faceTo(p.map(([s, y]) => at(e, s, y, o0)), -e.nx, 0, -e.nz);
  const cs = p.reduce((t, q) => t + q[0], 0) / p.length, cy = p.reduce((t, q) => t + q[1], 0) / p.length;
  p.forEach(([s, y], i) => {
    const [s2, y2] = p[(i + 1) % p.length], ds = (s + s2) / 2 - cs;
    m.faceTo([at(e, s, y, o0), at(e, s2, y2, o0), at(e, s2, y2, o1), at(e, s, y, o1)], e.tx * ds, (y + y2) / 2 - cy, e.tz * ds);
  });
}
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
function glazier(city: City, w: Wall, a: number, b: number, y0: number, y1: number, wall: Surf, like: Win = w.style.win) {
  const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
  fit.cuts.push({ s0: a, s1: b, y0, y1, coat: { ...wall }, blank: true });
  return (c: number, y: number, ww: number, h: number, o: Partial<Win> = {}, clad: Surf = wall) => {
    const g = 0.06, win: Win = { ...like, mode: MODE.punched, floorH: h + 2 * g, w: ww, h, sill: g, recess: 0.15, deep: true, cols: 1, rows: 2, barred: true, trimBits: 0, frameW: 0.06, group: 1, band: 0, fit: 1, uneven: 0, ...o };
    delete win.lift; delete win.slab; delete win.splay; delete win.keep;
    const s0 = c - ww / 2 - g, s1 = c + ww / 2 + g, f = y - g, t = f + win.floorH;
    fit.panels.push({ src: {}, index: fit.panels.length * 3 + w.i, s0, s1, y0: f, y1: t, wall: { ...clad }, depth: 0, win, id: city.addStyle(win), rows: 1, n: 1, bw: s1 - s0, a: s0, base: f, pattern: 'punched', blank: false });
    fit.cuts.push({ s0, s1, y0: f, y1: t });
  };
}
const wallOf = (ws: Wall[], nx: number, nz: number) => ws.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
function rel(k: MassSite, e: Edge, c: Surf, a: number, b: number, y0: number, y1: number, d: number, keep = false) {
  if (b - a < 0.005 || y1 - y0 < 0.005 || (k.lod > 1 && !keep)) return;
  k.m.paint(c);
  if (k.lod) flat(k.m, e, a, b, y0, y1, d); else blk(k.m, e, a, b, y0, y1, 0, d);
}
function carve(k: MassSite, e: Edge, text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number) {
  if (k.lod === 0) k.signs.push({ text, p: at(e, s, y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: true, lit: false });
}
function bars(k: MassSite, w: Wall, a: number, b: number, y0: number, y1: number, c: number, across: number[], up: number[] = [], t = 0.045) {
  if (k.lod > 1) return;
  const p = w.fit?.panels.find((q) => q.win && (a + b) / 2 > q.s0 && (a + b) / 2 < q.s1 && (y0 + y1) / 2 > q.y0 && (y0 + y1) / 2 < q.y1);
  const o = (p?.win && k.m.facade ? k.m.facade.seat(p.win) : 0) + 0.025;
  k.m.paint(surf(SURF.plain, c));
  for (const f of across) { const y = y0 + (y1 - y0) * f; flat(k.m, w.e, a, b, y - t, y + t, o); }
  for (const f of up) { const x = a + (b - a) * f; flat(k.m, w.e, x - t, x + t, y0, y1, o + 0.006); }
}

const IVORY = surf(SURF.plain, 0xe2d3b6), MOLD = surf(SURF.plain, 0xd2c2a4), JOINT = surf(SURF.plain, 0xc2b294), CARVE = surf(SURF.plain, 0xb5a588), FIELD = surf(SURF.plain, 0xc4b394), HOLLOW = surf(SURF.plain, 0xbfae90);
const BRICK = surf(SURF.brick, 0x8c5a46), BASE = surf(SURF.dressed, 0xc4bba9), NAVY = surf(SURF.plain, 0x34425c), BRONZE = surf(SURF.plain, 0x3d4a44);
const AWN = surf(SURF.plain, 0x7c766c), PINK = surf(SURF.plain, 0xb39280), ASHLAR = surf(SURF.plain, 0xcdbfa5), REDWOOD = surf(SURF.plain, 0x7a4a3c);
const FRAME = 0x6e3a2e, SHIELDS = [0x6a8aa0, 0xa86a5c, 0x7c9678, 0xc4aa68];
const PIER = 0.9, OUT = 0.22, LOW = 0.65, SPRING = 2.95, FRIEZE = 5.35, UP = 5.85, UPH = 2.1, EDGE = 0.3;

type Kind = 'shop' | 'brick' | 'door' | 'entry';
interface Bay { a: number; b: number; kind: Kind; lights: number; dark: boolean; awning: boolean }
interface Front { w: Wall; north: boolean; piers: number[]; bays: Bay[] }

function fronts(model: Model): Front[] {
  const ws = model.detail![0].walls, out: Front[] = [];
  const make = (w: Wall | undefined, north: boolean, widths: number[], kinds: Kind[]) => {
    if (!w) return;
    const sum = widths.reduce((t, v) => t + v, 0), free = w.e.len - PIER * (widths.length + 1), F: Front = { w, north, piers: [0], bays: [] };
    let s = PIER;
    widths.forEach((v, i) => {
      const b = s + (v / sum) * free;
      F.bays.push({ a: s, b, kind: kinds[i], lights: north && i !== 1 ? 1 : 3, dark: north, awning: !north && i !== 3 });
      F.piers.push(b); s = b + PIER;
    });
    out.push(F);
  };
  make(wallOf(ws, 0, -1), true, [1.95, 4.7, 1.95], ['shop', 'entry', 'shop']);
  make(wallOf(ws, -1, 0), false, [1, 1, 1, 1, 1, 1, 1], ['shop', 'shop', 'brick', 'door', 'brick', 'shop', 'shop']);
  return out;
}
const GATE = 1.32, DEEP = 0.9;
const inset = (B: Bay) => (B.kind === 'door' ? (B.b - B.a) / 2 - GATE : EDGE);
const riseOf = (B: Bay) => (B.lights === 1 ? 0.8 : B.kind === 'entry' ? 0.85 : B.kind === 'door' ? 0.66 : 0.9);

function arrange(city: City, model: Model, reg: Reg) {
  D.prepare(city, model, reg, { doors: 'all', cornice: true, bands: true, noSign: true });
  const y = model.base;
  const det = model.detail![0];
  if (!det.walls.some((w) => w.style === det.style)) det.style.win = { ...det.style.win, sill: -1 };
  for (const F of fronts(model)) {
    const w = F.w, door = model.doors?.find((o) => o.wall === w);
    let put = glazier(city, w, 0, w.e.len, y + SPRING + 0.05, y + 11, IVORY);
    for (const B of F.bays) put((B.a + B.b) / 2, y + UP, B.b - B.a - 0.3, UPH, { frame: FRAME, trim: FRAME, rows: 1, recess: 0.15, frameW: 0.08 });
    for (const B of F.bays) {
      if (B.kind === 'door') continue;
      put = glazier(city, w, B.a, B.b, y - 0.6, y + SPRING + 0.05, B.kind === 'brick' ? BRICK : IVORY);
      const a = B.a + EDGE, b = B.b - EDGE, o = { frame: BRONZE.c, trim: BRONZE.c, rows: 1, recess: 0.22 };
      if (B.kind === 'shop') put((a + b) / 2, y + LOW, b - a, SPRING - LOW - 0.15, o);
      if (B.kind === 'entry' && door) {
        const l = door.s - door.w / 2 - 0.15, r = door.s + door.w / 2 + 0.15;
        for (const [p, q] of [[a, l], [r, b]]) if (q - p > 0.4) put((p + q) / 2, y + LOW, q - p, SPRING - LOW - 0.15, o);
      }
    }
    if (w.fit && !F.north) for (const B of F.bays) if (B.kind === 'door') for (const [p, q] of [[B.a, B.a + inset(B)], [B.b - inset(B), B.b]]) w.fit.cuts.push({ s0: p, s1: q, y0: y - 0.6, y1: y + SPRING + 0.05, coat: { ...IVORY }, blank: true });
  }
}

const tudor = (t: number, pointed: boolean) => {
  const u = Math.min(1, Math.abs(t));
  return pointed ? Math.pow(1 - Math.pow(u, 2.2), 0.62) * (1 - 0.12 * u) : Math.pow(1 - Math.pow(u, 4), 0.5) * (1 - 0.2 * u);
};
function stroke(m: MeshBuf, e: Edge, s0: number, y0: number, s1: number, y1: number, t: number, o: number) {
  const l = Math.hypot(s1 - s0, y1 - y0) || 1, ds = (-(y1 - y0) / l) * t, dy = ((s1 - s0) / l) * t;
  m.faceTo([at(e, s0 - ds, y0 - dy, o), at(e, s1 - ds, y1 - dy, o), at(e, s1 + ds, y1 + dy, o), at(e, s0 + ds, y0 + dy, o)], e.nx, 0, e.nz);
}
function frame(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, t: number, o: number) {
  flat(m, e, a, b, y0, y0 + t, o); flat(m, e, a, b, y1 - t, y1, o); flat(m, e, a, a + t, y0 + t, y1 - t, o); flat(m, e, b - t, b, y0 + t, y1 - t, o);
}

function sweepArch(k: MassSite, e: Edge, c: number, y: number, hw: number, rise: number, pointed: boolean, prof: [number, number][], n: number, foot?: number) {
  const m = k.m;
  const P = (i: number, g: number, o: number): P3 => {
    if (i < 0) return at(e, c - hw - g, foot!, o);
    if (i > n) return at(e, c + hw + g, foot!, o);
    const q = Math.PI * (1 - i / n), t = Math.cos(q);
    return at(e, c + t * (hw + g), y + tudor(t, pointed) * (rise + g), o);
  };
  const i0 = foot === undefined ? 0 : -1, i1 = foot === undefined ? n : n + 1;
  for (let j = 0; j + 1 < prof.length; j++) {
    const [g0, o0] = prof[j], [g1, o1] = prof[j + 1], dg = g1 - g0, dO = o1 - o0;
    m.paint(dg < 0.01 ? (dO > 0 ? HOLLOW : MOLD) : j % 4 === 1 ? MOLD : IVORY);
    for (let i = i0; i < i1; i++) {
      const q = Math.PI * (1 - Math.min(n, Math.max(0, i + 0.5)) / n), ux = i < 0 ? -1 : i >= n ? 1 : Math.cos(q), uy = i < 0 || i >= n ? 0 : Math.sin(q);
      const ng = -dO, no = dg;
      m.faceTo([P(i, g0, o0), P(i + 1, g0, o0), P(i + 1, g1, o1), P(i, g1, o1)], e.tx * ux * ng + e.nx * no, uy * ng, e.tz * ux * ng + e.nz * no);
    }
  }
}

function tympanum(m: MeshBuf, e: Edge, c: number, y: number, hw: number, rise: number, fill: Surf, pointed: boolean, n: number, o: number) {
  m.paint(fill);
  const P = (i: number) => { const t = Math.cos(Math.PI * (1 - i / n)); return at(e, c + t * hw, y + tudor(t, pointed) * rise, o); };
  for (let i = 0; i < n; i++) m.faceTo([at(e, c, y, o), P(i), P(i + 1)], e.nx, 0, e.nz);
}

function hood(k: MassSite, e: Edge, c: number, y: number, hw: number, rise: number, fill: Surf, pointed: boolean) {
  const n = k.lod ? 6 : 14;
  tympanum(k.m, e, c, y, hw, rise, fill, pointed, n, 0.02);
  sweepArch(k, e, c, y, hw, rise, pointed, k.lod ? [[0, 0.08], [0.2, 0.08]] : [[0, 0.02], [0, 0.08], [0.08, 0.1], [0.1, 0.16], [0.2, 0.16], [0.22, 0]], n);
}

function rope(k: MassSite, e: Edge, s: number, y0: number, y1: number, o = 0.06) {
  const m = k.m;
  if (k.lod) { m.paint(IVORY); flat(m, e, s - 0.08, s + 0.08, y0, y1, o + 0.06); return; }
  const [x, z] = pt2(e, s, o);
  m.paint(IVORY); m.cyl(x, y0, z, 0.075, 0.075, y1 - y0, 6, false);
  m.paint(MOLD); m.cyl(x, y1 - 0.16, z, 0.08, 0.12, 0.16, 6, false); m.cyl(x, y0, z, 0.11, 0.08, 0.12, 6, false);
  if (!k.close) return;
  m.paint(JOINT);
  const Q = (a: number, y: number): P3 => [x + (e.tx * Math.sin(a) + e.nx * Math.cos(a)) * 0.08, y, z + (e.tz * Math.sin(a) + e.nz * Math.cos(a)) * 0.08];
  for (let y = y0 + 0.18; y < y1 - 0.45; y += 0.3) for (const [p, q] of [[-1.3, 0], [0, 1.3]]) {
    const h0 = y + (p + 1.3) * 0.08, h1 = y + (q + 1.3) * 0.08, mid = (p + q) / 2;
    m.faceTo([Q(p, h0), Q(q, h1), Q(q, h1 + 0.06), Q(p, h0 + 0.06)], e.tx * Math.sin(mid) + e.nx * Math.cos(mid), 0, e.tz * Math.sin(mid) + e.nz * Math.cos(mid));
  }
}

function finial(k: MassSite, e: Edge, c: number, y0: number, y1: number, sc = 1) {
  const m = k.m, h = y1 - y0;
  if (h < 0.4) return;
  const [x, z] = pt2(e, c, 0.06 * sc), Y = (f: number) => y0 + h * f;
  const turn = (col: Surf, f0: number, f1: number, r0: number, r1: number) => { m.paint(col); m.cyl(x, Y(f0), z, r0 * sc, r1 * sc, h * (f1 - f0), 8, false); };
  turn(IVORY, -0.08, 0.2, 0.3, 0.11);
  turn(IVORY, 0.2, 0.9, 0.11, 0.05);
  turn(IVORY, 0.9, 1, 0.05, 0.005);
  for (const [f, w, t] of [[0.24, 0.2, 0.16], [0.56, 0.15, 0.12], [0.8, 0.09, 0.08]]) {
    turn(MOLD, f, f + t * 0.4, 0.09, w);
    turn(IVORY, f + t * 0.4, f + t, w, 0.07);
    if (!k.close) continue;
    m.paint(IVORY);
    for (const g of [-1, 1]) slab(m, e, [[c, Y(f)], [c + g * (w + 0.07) * sc, Y(f + t * 0.55)], [c + g * (w + 0.05) * sc, Y(f + t)], [c, Y(f + t * 0.8)]], 0, 0.09 * sc);
  }
}

function shield(m: MeshBuf, e: Edge, c: number, y: number, i: number) {
  const A = surf(SURF.plain, SHIELDS[i % 4]), B = surf(SURF.plain, i % 2 ? 0xe8e2d0 : SHIELDS[(i + 1) % 4]), w = 0.13, o = 0.03;
  m.paint(A); m.faceTo([at(e, c - w, y + 0.15, o), at(e, c, y + 0.15, o), at(e, c, y - 0.17, o), at(e, c - w, y - 0.02, o)], e.nx, 0, e.nz);
  m.paint(B); m.faceTo([at(e, c, y + 0.15, o), at(e, c + w, y + 0.15, o), at(e, c + w, y - 0.02, o), at(e, c, y - 0.17, o)], e.nx, 0, e.nz);
}

function portal(k: MassSite, e: Edge, B: Bay, door: Door) {
  const m = k.m, y = k.model.base, c = door.s, sp = y + SPRING, rise = riseOf(B), f0 = y + FRIEZE, near = !k.lod, d = door.seat ?? -DEEP;
  const a = c - GATE, b = c + GATE, n = near ? 16 : 8;
  sweepArch(k, e, c, sp, GATE, rise, false, near
    ? [[0, 0], [0, 0.06], [0.07, 0.08], [0.09, 0.14], [0.16, 0.16], [0.18, 0.22], [0.26, 0.24], [0.28, 0.3], [0.36, 0.3], [0.38, 0]]
    : [[0, 0.2], [0.38, 0.2]], n, y - 0.5);
  tympanum(m, e, c, sp, GATE, rise, PINK, false, n, 0.02);
  m.paint(IVORY); blk(m, e, a, b, sp - 0.2, sp + 0.02, 0, 0.07);
  const r0 = sp + 0.1, r1 = sp + 0.34, rw = 1.0;
  flat(m, e, c - rw, c + rw, r0, r1, 0.04);
  if (!near) return;
  carve(k, e, 'BENNETT', c - 0.57, sp + 0.22, 0.06, 0.84, 0.2, 0x8a7a64, IVORY.c);
  carve(k, e, 'BUILDING', c + 0.57, sp + 0.22, 0.06, 0.84, 0.2, 0x8a7a64, IVORY.c);
  m.paint(IVORY);
  for (const g of [-1, 1]) {
    const X = (v: number) => c + g * v;
    slab(m, e, [[X(rw), r0], [X(1.2), r0 + 0.02], [X(1.14), r0 + 0.13], [X(rw), r1]], 0.02, 0.05);
    m.paint(MOLD); slab(m, e, [[X(0.08), sp + 0.38], [X(0.22), sp + 0.4], [X(0.22), sp + 0.47], [X(0.1), sp + 0.46]], 0.02, 0.08);
    m.paint(IVORY);
  }
  slab(m, e, [[c - 0.13, sp + 0.4], [c + 0.13, sp + 0.4], [c + 0.12, sp + 0.16], [c, sp + 0.05], [c - 0.12, sp + 0.16]], 0.02, 0.11);
  m.paint(MOLD); slab(m, e, [[c - 0.07, sp + 0.35], [c + 0.07, sp + 0.35], [c + 0.06, sp + 0.19], [c, sp + 0.12], [c - 0.06, sp + 0.19]], 0.1, 0.125);
  m.paint(IVORY); slab(m, e, [[c - 0.1, sp + 0.4], [c + 0.1, sp + 0.4], [c + 0.04, sp + 0.5], [c, sp + 0.58], [c - 0.04, sp + 0.5]], 0.02, 0.09);
  for (const g of [-1, 1]) rope(k, e, c + g * (GATE + 0.49), y + 0.1, sp, 0.08);
  finial(k, e, c, sp + rise + 0.34, f0 + 0.1, 1.35);
  const dy = door.ground + door.rise, dt = dy + door.h, p = c - door.w / 2, q = c + door.w / 2;
  m.paint(ASHLAR);
  flat(m, e, a, p - 0.02, dy - 0.3, sp, d + 0.01); flat(m, e, q + 0.02, b, dy - 0.3, sp, d + 0.01); flat(m, e, p - 0.02, q + 0.02, dt, sp, d + 0.01);
  cheek(m, e, a + 0.01, dy - 0.3, sp, d, 0, 1); cheek(m, e, b - 0.01, dy - 0.3, sp, d, 0, -1);
  lid(m, e, a, b, sp - 0.005, d, 0, -1);
  m.paint(surf(SURF.plain, 0xa89a80));
  for (let r = 0, yy = dy + 0.4; yy < sp - 0.1; r++, yy += 0.4) {
    flat(m, e, a, p - 0.02, yy, yy + 0.02, d + 0.018); flat(m, e, q + 0.02, b, yy, yy + 0.02, d + 0.018);
    for (const [x, g] of [[a + 0.018, 1], [b - 0.018, -1]]) {
      cheek(m, e, x, yy, yy + 0.02, d, 0, g);
      for (const o of r % 2 ? [-0.45] : [-0.7, -0.25]) cheek(m, e, x, yy - 0.4, yy, o, o + 0.02, g);
    }
  }
  m.paint(surf(SURF.plain, 0xcfc6b4));
  for (const x of [p - 0.12, q - 0.02]) blk(m, e, x, x + 0.14, dy - 0.1, dt + 0.04, d, d + 0.14, false);
  if (sp - 0.2 - dt > 0.2) {
    blk(m, e, p - 0.12, q + 0.12, dt, sp - 0.2, d, d + 0.14);
    m.paint(surf(SURF.glass, 0x3a4448)); flat(m, e, p + 0.04, q - 0.04, dt + 0.1, sp - 0.3, d + 0.15);
  }
}

function awning(k: MassSite, e: Edge, a: number, b: number, y: number) {
  const m = k.m, d = 0.95, lo = y - 0.75, n = Math.round((b - a) / 0.45), st = (b - a) / n;
  m.paint(AWN);
  m.faceTo([at(e, a, y, 0), at(e, b, y, 0), at(e, b, lo, d), at(e, a, lo, d)], e.nx, 1, e.nz);
  m.paint(surf(SURF.plain, 0x57524b));
  m.faceTo([at(e, a, y - 0.01, 0), at(e, b, y - 0.01, 0), at(e, b, lo - 0.01, d), at(e, a, lo - 0.01, d)], -e.nx, -1, -e.nz);
  m.paint(surf(SURF.plain, 0x8c867c));
  if (k.lod) { flat(m, e, a, b, lo - 0.2, lo, d); return; }
  for (let i = 0; i < n; i++) {
    const p = a + i * st, q = p + st;
    const f = [at(e, p, lo, d), at(e, q, lo, d), at(e, q - 0.03, lo - 0.18, d), at(e, (p + q) / 2, lo - 0.26, d), at(e, p + 0.03, lo - 0.18, d)];
    m.faceTo(f, e.nx, 0, e.nz); m.faceTo(f.map(([x, yy, z]): P3 => [x - e.nx * 0.01, yy, z - e.nz * 0.01]), -e.nx, 0, -e.nz);
  }
  for (const s of [a + 0.05, b - 0.05]) m.beam(at(e, s, lo - 0.3, 0), at(e, s, lo, d), 0.03);
}

function pier(k: MassSite, e: Edge, a: number, b: number, o0: number) {
  const m = k.m, y = k.model.base, top = k.top + 0.05;
  if (k.lod === 2) { m.paint(BRICK); flat(m, e, a, b, y, top, OUT); return; }
  m.paint(BASE); blk(m, e, a, b, y - 0.8, y + LOW, o0, OUT + 0.03, false);
  m.paint(BRICK); blk(m, e, a, b, y + LOW, top, o0, OUT, false);
  const c = (a + b) / 2, apex = at(e, c, top + 0.3, (o0 + OUT) / 2), C = [at(e, a, top, OUT), at(e, b, top, OUT), at(e, b, top, o0), at(e, a, top, o0)];
  m.paint(BASE);
  const N = [[e.nx, e.nz], [e.tx, e.tz], [-e.nx, -e.nz], [-e.tx, -e.tz]];
  C.forEach((p, i) => m.faceTo([p, C[(i + 1) % 4], apex], N[i][0], 1, N[i][1]));
}

function bay(k: MassSite, F: Front, B: Bay, i: number) {
  const m = k.m, e = F.w.e, y = k.model.base, c = (B.a + B.b) / 2, g = inset(B), a = B.a + g, b = B.b - g, hw = (b - a) / 2, sp = y + SPRING, rise = riseOf(B);
  const fill = B.dark ? NAVY : B.kind === 'door' ? PINK : FIELD;
  if (k.lod === 2) {
    if (B.dark) { m.paint(NAVY); flat(m, e, a, b, sp, sp + rise * 0.8, 0.03); }
    if (B.kind === 'brick') { m.paint(BRICK); flat(m, e, B.a, B.b, y + LOW, sp, 0.03); }
    return;
  }
  const near = !k.lod;
  if (B.kind === 'shop' || B.kind === 'brick') rel(k, e, BASE, B.a, B.b, y - 0.8, y + LOW, 0.06);
  const door = k.doors.find((o) => o.wall === F.w);
  if (B.kind === 'entry' && door) {
    rel(k, e, BASE, B.a, door.s - door.w / 2 - 0.1, y - 0.8, y + LOW, 0.06); rel(k, e, BASE, door.s + door.w / 2 + 0.1, B.b, y - 0.8, y + LOW, 0.06);
    const dt = door.ground + door.rise + door.h;
    rel(k, e, REDWOOD, door.s - door.w / 2 - 0.15, door.s + door.w / 2 + 0.15, Math.min(dt, sp - 0.2), sp, 0.05);
    for (const x of [door.s - door.w / 2 - 0.15, door.s + door.w / 2]) rel(k, e, REDWOOD, x, x + 0.15, y - 0.5, sp, 0.08);
  }
  if (B.kind !== 'door') {
    if (B.kind !== 'brick') { rel(k, e, BRONZE, a, b, sp - 0.18, sp, 0.08); rope(k, e, a - 0.13, y + LOW, sp); rope(k, e, b + 0.13, y + LOW, sp); }
  }
  if (B.kind === 'door') { if (door) portal(k, e, B, door); }
  else hood(k, e, c, sp, hw, rise, fill, B.lights === 1);
  if (B.kind === 'entry') carve(k, e, 'BOHEMIA', c, sp + 0.36, 0.05, 2.1, 0.46, 0xcfae6a, NAVY.c);
  if (near && B.dark) {
    m.paint(surf(SURF.plain, 0x222a38));
    for (const t of B.lights === 1 ? [0] : [-0.55, 0.55]) flat(m, e, c + t * hw - 0.02, c + t * hw + 0.02, sp, sp + tudor(t, B.lights === 1) * rise - 0.02, 0.03);
  }
  if (near && !B.dark && B.kind !== 'door') {
    m.paint(surf(SURF.plain, 0xdacbac));
    stroke(m, e, c, sp + 0.08, c, sp + rise * 0.8, 0.04, 0.035);
    for (const d of [-1, 1]) for (const f of hw > 1.2 ? [0.3, 0.62] : [0.45]) {
      const x = c + d * hw * f, r = Math.min(0.26, hw * 0.25), yy = sp + rise * 0.36;
      for (let j = 0; j < 6; j++) { const t0 = j * 1.05, t1 = t0 + 1.05, r0 = r * (1 - j * 0.1), r1 = r * (0.9 - j * 0.1); stroke(m, e, x + d * Math.cos(t0) * r0, yy + Math.sin(t0) * r0, x + d * Math.cos(t1) * r1, yy + Math.sin(t1) * r1, 0.03, 0.035); }
      stroke(m, e, c, sp + 0.15, x - d * r * 0.6, yy - r * 0.6, 0.03, 0.035);
    }
  }
  const f0 = y + FRIEZE, u0 = y + UP, u1 = u0 + UPH, crown = sp + rise + (B.kind === 'door' ? 0.38 : 0.2);
  const lw = (B.b - B.a - 0.3) / B.lights, w0 = B.a + 0.15;
  if (near) {
    for (let j = 1; j < B.lights; j++) {
      const x = w0 + j * lw, G = crown - sp - rise, t = Math.min(1, (Math.abs(x - c) - 0.08) / (hw + G));
      rel(k, e, IVORY, x - 0.08, x + 0.08, sp + tudor(t, false) * (rise + G) - 0.08, f0, 0.09);
    }
    if (F.north || B.kind === 'door') rel(k, e, IVORY, B.a, B.b, f0 - 0.14, f0, 0.07);
    m.paint(JOINT);
    for (let x = B.a + 0.3; x < B.b - 0.1; x += 0.3) {
      const G = crown - sp - rise + 0.05, t = (x - c) / (hw + G), lo = Math.abs(t) < 1 ? sp + tudor(t, B.lights === 1) * (rise + G) : sp + 0.1;
      if (f0 - lo > 0.2) flat(m, e, x - 0.01, x + 0.01, lo, f0, 0.01);
    }
    const G = crown - sp - rise + 0.05;
    for (let yy = sp + 0.3; yy < f0 - 0.1; yy += 0.3) {
      let t = 0; while (t < 1 && sp + tudor(t, B.lights === 1) * (rise + G) > yy) t += 0.05;
      if (t === 0) flat(m, e, B.a, B.b, yy, yy + 0.02, 0.012);
      else { flat(m, e, B.a, c - t * (hw + G), yy, yy + 0.02, 0.012); flat(m, e, c + t * (hw + G), B.b, yy, yy + 0.02, 0.012); }
    }
    if (B.kind !== 'door') finial(k, e, c, crown - 0.05, f0 + 0.05, F.north ? 1.2 : 0.95);
  }
  rel(k, e, MOLD, B.a, B.b, f0, u0, 0.08);
  rel(k, e, IVORY, B.a, B.b, u0 - 0.08, u0, 0.14);
  if (near) {
    const n = Math.max(2, Math.round((B.b - B.a) / 0.95)), st = (B.b - B.a) / n;
    m.paint(CARVE);
    for (let j = 0; j < n; j++) {
      const p = B.a + j * st + 0.06, q = p + st - 0.12;
      const mx = (p + q) / 2, my = (f0 + u0 - 0.08) / 2;
      for (const [ex, ey] of [[p, f0 + 0.06], [q, f0 + 0.06], [p, u0 - 0.13], [q, u0 - 0.13]]) {
        const kx = mx + (ex - mx) * 0.35, ky = my + (ey - my) * 0.7;
        stroke(m, e, mx, my, kx, ky, 0.022, 0.088); stroke(m, e, kx, ky, ex, ey, 0.022, 0.088);
      }
      flat(m, e, q + 0.04, q + 0.08, f0, u0 - 0.08, 0.088);
    }
  }
  bars(k, F.w, w0, B.b - 0.15, u0, u1, FRAME, [0.3, 0.7], Array.from({ length: B.lights * 2 - 1 }, (_, j) => (j + 1) / (B.lights * 2)), 0.025);
  for (let j = 1; j < B.lights; j++) rel(k, e, surf(SURF.plain, FRAME), w0 + j * lw - 0.08, w0 + j * lw + 0.08, u0, u1, 0.03);
  rel(k, e, IVORY, B.a, B.b, u1, u1 + 0.12, 0.1);
  rel(k, e, IVORY, B.a, B.b, k.top - 0.15, k.top + 0.03, 0.1);
  for (let j = 0; j < B.lights; j++) {
    const p = w0 + j * lw, x = p + lw / 2, yy = (u1 + k.top) / 2;
    if (near) { m.paint(CARVE); frame(m, e, p + 0.1, p + lw - 0.1, u1 + 0.28, k.top - 0.3, 0.04, 0.015); frame(m, e, p + 0.22, p + lw - 0.22, u1 + 0.4, k.top - 0.42, 0.025, 0.015); }
    shield(m, e, x, yy, i * 3 + j + (F.north ? 0 : 1));
  }
  const board = k.model.cover?.some((q) => { const x = along(e, q.center[0], q.center[1]), o = (q.center[0] - e.a[0]) * e.nx + (q.center[1] - e.a[1]) * e.nz; return Math.abs(o) < 1.5 && x + q.width / 2 > B.a && x - q.width / 2 < B.b && q.top > u0; });
  if (B.awning && !board) awning(k, e, w0, B.b - 0.15, u1 + 0.05);
}

function draw(k: MassSite) {
  if (k.index) return;
  for (const F of fronts(k.model)) {
    const e = F.w.e;
    F.piers.forEach((p, i) => pier(k, e, !F.north && i === 0 ? -OUT : p, p + PIER, !F.north && i === 0 ? -0.3 : 0));
    F.bays.forEach((B, i) => bay(k, F, B, i));
  }
}
function collide(k: MassSite) {
  if (k.index) return;
  for (const F of fronts(k.model)) for (const p of F.piers) k.m.ebox(F.w.e, p, p + PIER, k.model.base - 0.5, k.top, 0, OUT, 1);
}

export default { id: 'osm:way/402079654', arrange, draw, collide } satisfies Site;
