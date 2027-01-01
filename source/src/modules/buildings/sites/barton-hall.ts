
import type { Fit } from '../place.ts';
import { factsOf } from '../realism/brickwork.ts';
import { MODE, ROOM, SURF, TRIM, at, edgeAB, pt2, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const ID = 'osm:way/138062547';
const STONE: Surf = { s: SURF.dressed, c: 0xfff4e0 };
const WHITE: Surf = { s: SURF.plain, c: 0xece8de };
const SHADED: Surf = { s: SURF.plain, c: 0xd6d1c5 };
const FRAME = 0xeeece6;
const PIPE: Surf = { s: SURF.metal, c: 0x5e5a56 };
const IRON: Surf = { s: SURF.metal, c: 0x2c2e30 };
const GLOW: Surf = { s: SURF.lamp, c: 0xffd9a8 };
const CONCRETE: Surf = { s: SURF.concrete, c: 0xa8a49b };

const X0 = -607.8, Z0 = 466.3, LEN = Math.hypot(48.7, 0.6), UX = 48.7 / LEN, UZ = -0.6 / LEN, DEPTH = 13.65, EAVE = 12.3;
const world = (u: number, v: number): XZ => [X0 + u * UX - v * UZ, Z0 + u * UZ + v * UX];
const along = (e: Edge, u: number, v: number) => { const [x, z] = world(u, v); return (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz; };
const DOOR = 13.251;
const fitU = (u: number) => +(u <= 12.47 ? (u * DOOR) / 12.47 : DOOR + ((u - 12.47) * (LEN - 2 * DOOR)) / 21.46).toFixed(2);
const mirror = (l: number[]) => { const m = l.map(fitU); return [...m, ...m.map((u) => +(LEN - u).toFixed(2)).reverse()]; };
const WING = mirror([2.18, 5.21, 8.24]);
const MIDDLE = mirror([15.49, 18.68, 21.69]);
const ENDS = mirror([12.47]);
const SIDE = [3.1, 6.825, 10.55];
const PIPES = mirror([6.72, 17.08]);
const DORMERS = mirror([5.21, 8.24, 15.49, 18.68, 21.69]);

const STOREY = 3.35, SILL = 2.5, W = 1.18, H = 1.8, CASE = 0.09, DEEP = 0.18, CORNICE = 11.5;
const TABLE = 1.55, HEAD = 1.18, LW = 1.1;
const SW = 1.1, SH = 2.85, STAIR = 4.0, SEAT = -0.3;

interface Glass { id: number; win: Win; bw: number }
interface Cellar { c: number; h: number }
interface Run { w: Wall; at: number[]; low: Cellar[] }
interface Entry { o: Door; e: Edge; s: number; floor: number }
interface Hood { e: Edge; s: number; foot: number; floor: number; back: number }
interface Plan { runs: Run[]; entries: Entry[]; dormer: Glass; hoods: Hood[]; pipes: { e: Edge; s: number; g: number }[] }

const plans = new WeakMap<Model, Plan>();


type L3 = [number, number, number];

class Pen {
  b: MeshBuf; e: Edge; base: number; lod: number; close: boolean; cut: boolean;
  constructor(k: MassSite, e: Edge) {
    this.b = k.m; this.e = e; this.base = k.model.base; this.lod = k.lod; this.close = k.close; this.cut = !!k.m.facade?.whole;
  }
  paint(s: Surf) { this.b.paint(s); return this; }
  p(s: number, h: number, o = 0): P3 { return at(this.e, s, this.base + h, o); }
  face(pts: L3[], ds: number, dh: number, dout: number) {
    const e = this.e;
    this.b.faceTo(pts.map(([s, h, o]) => this.p(s, h, o)), e.tx * ds + e.nx * dout, dh, e.tz * ds + e.nz * dout);
  }
  flat(s0: number, s1: number, h0: number, h1: number, o: number) { this.b.wall(this.e, s0, s1, this.base + h0, this.base + h1, s0, h0, o); }
  side(s: number, h0: number, h1: number, o0: number, o1: number, d: number) { this.face([[s, h0, o0], [s, h0, o1], [s, h1, o1], [s, h1, o0]], d, 0, 0); }
  lid(s0: number, s1: number, h: number, o0: number, o1: number, d: number) { this.face([[s0, h, o0], [s1, h, o0], [s1, h, o1], [s0, h, o1]], 0, d, 0); }
  bar(s0: number, s1: number, h0: number, h1: number, d: number) {
    if (this.lod) this.flat(s0, s1, h0, h1, Math.max(d, 0.04)); else this.b.relief(this.e, s0, s1, this.base + h0, this.base + h1, d, !this.close);
  }
  box(s0: number, s1: number, h0: number, h1: number, o0: number, o1: number, open = 0) { this.b.ebox(this.e, s0, s1, this.base + h0, this.base + h1, o0, o1, open); }
  slab(pts: XZ[], o0: number, o1: number) {
    this.face(pts.map(([s, h]) => [s, h, o1]), 0, 0, 1);
    if (this.lod || o1 - o0 < 0.005) return;
    let cs = 0, ch = 0;
    for (const [s, h] of pts) { cs += s / pts.length; ch += h / pts.length; }
    pts.forEach(([s, h], i) => {
      const [t, g] = pts[(i + 1) % pts.length];
      this.face([[s, h, o0], [t, g, o0], [t, g, o1], [s, h, o1]], (s + t) / 2 - cs, (h + g) / 2 - ch, 0);
    });
  }
  arc(c: number, h: number, r0: number, r1: number, a0: number, a1: number, o0: number, o1: number, n: number) {
    const P = (r: number, i: number, o: number): L3 => { const a = a0 + ((a1 - a0) * i) / n; return [c + r * Math.cos(a), h + r * Math.sin(a), o]; };
    for (let i = 0; i < n; i++) {
      if (r1 > r0) this.face([P(r0, i, o1), P(r1, i, o1), P(r1, i + 1, o1), P(r0, i + 1, o1)], 0, 0, 1);
      if (this.lod) continue;
      const a = a0 + ((a1 - a0) * (i + 0.5)) / n, x = Math.cos(a), y = Math.sin(a);
      if (r1 > r0) this.face([P(r1, i, o0), P(r1, i + 1, o0), P(r1, i + 1, o1), P(r1, i, o1)], x, y, 0);
      this.face([P(r0, i, o0), P(r0, i + 1, o0), P(r0, i + 1, o1), P(r0, i, o1)], -x, -y, 0);
    }
  }
  strut(s0: number, h0: number, s1: number, h1: number, w: number, o0: number, o1: number) {
    const l = Math.hypot(s1 - s0, h1 - h0), u = (-(h1 - h0) / l) * w / 2, v = ((s1 - s0) / l) * w / 2;
    this.slab([[s0 + u, h0 + v], [s1 + u, h1 + v], [s1 - u, h1 - v], [s0 - u, h0 - v]], o0, o1);
  }
  run(s0: number, s1: number, sec: XZ[]) {
    for (let i = 0; i + 1 < sec.length; i++) {
      const [a, h] = sec[i], [c, g] = sec[i + 1];
      this.face([[s0, h, a], [s1, h, a], [s1, g, c], [s0, g, c]], 0, a - c, g - h);
    }
    for (const [s, d] of [[s0, -1], [s1, 1]]) this.face(sec.map(([o, h]) => [s, h, o]), d, 0, 0);
  }
  line(a: number, z: number, h0: number, h1: number, o: number) {
    if (!this.cut) return;
    const g = -DEEP + 0.06, i = 0.03;
    this.side(a + i, h0, h1, g, o, 1); this.side(z - i, h0, h1, g, o, -1); this.lid(a, z, h1 - i, g, o, -1);
  }
  sill(a: number, z: number, h: number, t = 0.12, d = 0.11) {
    if (this.lod) this.flat(a, z, h - t, h, d);
    else this.run(a, z, [[0, h - t], [d, h - t], [d, h - 0.01], [0, h + 0.025]]);
  }
}


const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

const INSET = 0.75, HW = 0.72, LIFT = 0.3, DH = 1.25, DW = 0.86, RISE = 0.42;

function arrange(city: City, m: Model) {
  const d = m.detail?.[0];
  if (!d || m.masses.length !== 1 || Math.abs(m.masses[0].y1 - m.base - EAVE) > 0.05) return;
  factsOf(ID).heads.length = 0;
  const wall = d.style.wall, seed = m.seed % 997;
  const glass = (w: number, h: number, bw: number, below: number, above: number, o: Partial<Win>): Glass => {
    const win: Win = {
      mode: MODE.punched, floorH: below + h + above, w, h, sill: below, recess: DEEP, deep: true, cols: 4, rows: 4,
      trim: STONE.c, trimBits: TRIM.sill | TRIM.rail, frame: FRAME, frameW: 0.075, seed, lit: 0.55, room: ROOM.home, band: 0,
      glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: 0, fit: 1, uneven: 0, barred: true, cut: 1, base: m.base, ...o,
    };
    return { id: city.addStyle(win), win, bw };
  };
  let index = 0;
  const put = (w: Wall, g: Glass, c: number, n: number, rows: number, sill: number) => {
    const fit = fitOf(w), a = c - (n * g.bw) / 2, y0 = m.base + sill - g.win.sill, r = { s0: a, s1: a + n * g.bw, y0, y1: y0 + rows * g.win.floorH };
    fit.cuts.push({ ...r });
    fit.panels.push({ src: {}, index: index++, ...r, wall, depth: 0, win: g.win, id: g.id, rows, n, bw: g.bw, a, base: y0, pattern: 'punched', blank: false });
  };
  const kinds = new Map<string, Glass>();
  const kind = (bw: number, h = 0) => {
    const key = `${bw}:${h}`;
    let k = kinds.get(key);
    if (!k) kinds.set(key, (k = h
      ? glass(LW, h, bw, 0.1, 0.08, { rows: Math.round(h / 0.3), trimBits: h > 0.8 ? TRIM.rail : 0, lit: 0.35 })
      : glass(W, H, bw, 0.4, STOREY - H - 0.4, {})));
    return k;
  };
  const plan: Plan = { runs: [], entries: [], hoods: [], pipes: [], dormer: glass(DW, DH, DW, 0, 0, { cols: 3, rows: 4, trimBits: TRIM.rail, recess: 0.05, deep: false, lift: 0.9, base: undefined, lit: 0.4 }) };
  const stair = glass(SW, SH, SW + 0.5, 0.2, 0.4, { mode: MODE.arched, cols: 1, rows: 1, trimBits: 0, room: ROOM.hall, lit: 0.8, barred: false });
  const ground = (e: Edge, s: number, o = 0.5) => city.groundY(...pt2(e, s, o)) - m.base;

  for (const w of d.walls) {
    const e = w.e;
    if (e.len < 5) continue;
    const long = Math.abs(e.tx) > 0.9, court = e.nz < -0.9, inside = (s: number) => s > 0 && s < e.len;
    const S = (u: number) => along(e, u, 0);
    const list = (long ? [...WING, ...MIDDLE, ...(court ? [] : ENDS)].map(S) : SIDE.map((v) => along(e, 0, v))).filter(inside).sort((a, b) => a - b);
    for (let i = 0; i < list.length;) {
      let j = i + 1;
      const pitch = j < list.length ? Math.round((list[j] - list[i]) * 100) / 100 : 3;
      if (pitch < 4) while (j < list.length && Math.abs(list[j] - list[j - 1] - pitch) < 0.015) j++;
      const n = j - i, bw = n > 1 ? pitch : 3, c = (list[i] + list[j - 1]) / 2;
      const cols = Array.from({ length: n }, (_, k) => c + (k - (n - 1) / 2) * bw);
      const crowded = list.some((s) => (s < cols[0] - 0.1 && cols[0] - s < bw + 0.01) || (s > cols[n - 1] + 0.1 && s - cols[n - 1] < bw + 0.01));
      const cell = crowded ? 2.8 : bw;
      if (crowded) for (const s of cols) put(w, kind(cell), s, 1, 3, SILL);
      else put(w, kind(bw), c, n, 3, SILL);
      const low: Cellar[] = [];
      for (const s of cols) {
        const room = HEAD - Math.max(ground(e, s - 0.6), ground(e, s + 0.6)) - 0.18;
        const h = room >= 1.2 ? 1.2 : room >= 0.9 ? 0.9 : room >= 0.55 ? 0.6 : 0;
        if (!h) continue;
        put(w, kind(cell, h), s, 1, 1, HEAD - h);
        low.push({ c: s, h });
      }
      plan.runs.push({ w, at: cols, low });
      i = j;
    }
    const roofAt = (s: number, o: number) => d.roof.heightAt(...pt2(e, s, o)) - m.base;
    for (const s of long ? DORMERS.map(S).filter(inside) : [e.len / 2]) {
      const foot = roofAt(s, -INSET), top = foot + LIFT + DH + 0.2 + RISE;
      let back = 1;
      while (back < 7 && roofAt(s, -INSET - back) < top) back += 0.2;
      plan.hoods.push({ e, s, foot, floor: Math.min(roofAt(s - HW, -INSET), roofAt(s + HW, -INSET), foot) - 0.3, back: back + 0.2 });
    }
    if (long) for (const s of PIPES.map(S).filter(inside)) plan.pipes.push({ e, s, g: ground(e, s, 0.3) });
  }
  for (const o of m.doors ?? []) {
    const y = o.ground + o.rise, fit = fitOf(o.wall), r = { s0: o.s - o.w / 2 - 0.12, s1: o.s + o.w / 2 + 0.12, y0: y - 0.3, y1: y + o.h + 0.12 };
    fit.cuts.push({ ...r });
    fit.panels.push({ src: {}, index: index++, ...r, wall: WHITE, depth: SEAT, id: 0, rows: 0, n: 0, bw: 0, a: r.s0, base: r.y0, pattern: 'none', blank: true, entered: true });
    o.kind = 'store'; o.span = 2.2; o.depth = 0.4; o.seat = SEAT; o.room = [r.s0, r.s1];
    o.ground = y - 0.1; o.rise = 0.1;
    const floor = y - m.base;
    plan.entries.push({ o, e: o.wall.e, s: o.s, floor });
    put(o.wall, stair, o.s, 1, 1, floor + STAIR);
  }
  plans.set(m, plan);
}


function sash(P: Pen, c: number, h: number, top: boolean) {
  const a = c - W / 2, z = c + W / 2, head = h + H, l = head + CASE, t = l + 0.3, hw = W / 2 + CASE;
  P.paint(WHITE);
  if (P.lod) {
    P.flat(a - CASE, a, h, l, 0.05); P.flat(z, z + CASE, h, l, 0.05); P.flat(a, z, head, l, 0.05);
  } else {
    P.bar(a - CASE, a, h, head, 0.035); P.bar(z, z + CASE, h, head, 0.035); P.bar(a - CASE, z + CASE, head - 0.005, l, 0.07);
    P.line(a, z, h, head, 0.035);
  }
  P.paint(STONE);
  if (!top) P.sill(c - hw - 0.06, c + hw + 0.06, h);
  P.slab([[c - hw, l], [c + hw, l], [c + hw + 0.14, t], [c - hw - 0.14, t]], 0, P.lod ? 0.06 : 0.03);
  if (P.lod) P.flat(c - 0.12, c + 0.12, l - 0.02, t + 0.08, 0.1);
  else P.slab([[c - 0.1, l - 0.04], [c + 0.1, l - 0.04], [c + 0.135, t + 0.08], [c - 0.135, t + 0.08]], 0, 0.08);
}

function cellar(P: Pen, { c, h }: Cellar) {
  const a = c - LW / 2, z = c + LW / 2, k = 0.07, lo = HEAD - h;
  P.paint(WHITE);
  P.bar(a - k, a, lo, HEAD, 0.03); P.bar(z, z + k, lo, HEAD, 0.03);
  P.bar(a - k, z + k, HEAD, HEAD + k, 0.03);
  P.bar(a - k, z + k, lo - 0.06, lo, 0.05);
  P.line(a, z, lo, HEAD, 0.03);
  if (P.cut) P.lid(a, z, lo + 0.008, -DEEP + 0.06, 0.05, 1);
}


function stairWindow(P: Pen, c: number, h: number) {
  const r = SW / 2, spring = h + SH - r, n = P.lod ? 6 : 16, k = 0.11;
  P.paint(WHITE);
  P.bar(c - r - k, c - r, h, spring, 0.05); P.bar(c + r, c + r + k, h, spring, 0.05);
  P.arc(c, spring, r, r + k, 0, Math.PI, 0, 0.05, n);
  P.paint(STONE);
  P.sill(c - r - k - 0.08, c + r + k + 0.08, h, 0.13);
  const top = spring + r;
  P.slab([[c - 0.08, top - 0.02], [c + 0.08, top - 0.02], [c + 0.12, top + 0.34], [c - 0.12, top + 0.34]], 0, P.lod ? 0.1 : 0.09);
  if (P.lod) return;
  P.paint(WHITE);
  if (P.cut) {
    const g = -DEEP + 0.05;
    P.side(c - r + 0.03, h, spring, g, 0.05, 1); P.side(c + r - 0.03, h, spring, g, 0.05, -1);
    P.lid(c - r, c + r, h + 0.01, g, 0.02, 1);
    P.arc(c, spring, r - 0.03, r - 0.03, 0, Math.PI, g, 0.05, n);
  }
  const g = P.cut ? -DEEP + 0.005 : 0.01, f = g + 0.035;
  const rail = (y: number, t: number) => P.box(c - r, c + r, y - t / 2, y + t / 2, g, f + (t > 0.05 ? 0.015 : 0), 0);
  rail(spring, 0.1); rail(h + (spring - h) / 2, 0.08);
  for (let i = 1; i < 6; i++) if (i !== 3) rail(h + ((spring - h) * i) / 6, 0.03);
  for (let i = 1; i < 4; i++) { const s = c - r + (SW * i) / 4; P.box(s - 0.015, s + 0.015, h, spring, g, f - 0.005, 3); }
  P.arc(c, spring, 0.2, 0.24, 0, Math.PI, g, f, 8);
  for (const a of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) P.strut(c + 0.22 * Math.cos(a), spring + 0.22 * Math.sin(a), c + r * Math.cos(a), spring + r * Math.sin(a), 0.035, g, f);
}

const SLAB = 1.12, APRON = 0.7;

function entrance(k: MassSite, P: Pen, D: Entry, roof: Surf) {
  const { s: c, floor: y } = D, hw = D.o.w / 2, head = y + D.o.h, out = 1.02, d = 0.16, leaf = SEAT + 0.1;
  const frieze = head + 0.16, eave = frieze + 0.34, crown = eave + 0.14, apex = crown + 0.5, span = out + 0.16;
  P.paint(CONCRETE).box(c - SLAB, c + SLAB, y - 0.8, y, SEAT, APRON, 1);
  P.paint(WHITE);
  if (k.lod === 2) {
    P.flat(c - out, c + out, y, crown, 0.2);
    P.slab([[c - span, crown], [c + span, crown], [c, apex]], 0.2, 0.2);
    return;
  }
  for (const g of [-1, 1]) {
    const R = (i: number, j: number): [number, number] => (g < 0 ? [c - j, c - i] : [c + i, c + j]);
    P.box(...R(hw, out), y, frieze, SEAT, 0.08, 3);
    P.box(...R(out - 0.26, out), y, frieze, 0, d, 3);
    if (!k.lod) {
      P.box(...R(out - 0.29, out + 0.03), y, y + 0.26, 0, d + 0.04, 1);
      P.box(...R(out - 0.28, out + 0.02), y + 0.26, y + 0.31, 0, d + 0.025, 1);
      P.box(...R(out - 0.3, out + 0.04), frieze - 0.1, frieze, 0, d + 0.05);
      P.box(...R(out - 0.28, out + 0.02), frieze - 0.15, frieze - 0.1, 0, d + 0.025);
      P.box(...R(out - 0.275, out + 0.015), frieze - 0.27, frieze - 0.23, 0, d + 0.02);
      P.box(...R(hw, hw + 0.08), y, head, 0.05, 0.11, 3);
    }
  }
  P.box(c - hw, c + hw, head, frieze, SEAT, 0.08, 2);
  if (!k.lod) P.box(c - hw - 0.08, c + hw + 0.08, head, head + 0.08, 0.05, 0.11);
  P.box(c - out - 0.01, c + out + 0.01, frieze, eave, 0, d + 0.02, 2);
  if (k.lod) P.box(c - span, c + span, eave, crown, 0, d + 0.18);
  else {
    P.box(c - out - 0.03, c + out + 0.03, frieze, frieze + 0.05, 0, d + 0.06);
    P.run(c - out - 0.07, c + out + 0.07, [[0, eave - 0.02], [d + 0.05, eave - 0.02], [d + 0.1, eave + 0.05], [0, eave + 0.05]]);
    P.box(c - span, c + span, eave + 0.05, crown - 0.04, 0, d + 0.16);
    P.box(c - span - 0.03, c + span + 0.03, crown - 0.04, crown, 0, d + 0.2);
  }
  const front = d + 0.18, back = d + 0.04, slope = (apex - crown) / span;
  P.paint(k.lod ? WHITE : SHADED);
  P.face([[c - span + 0.1, crown, back], [c + span - 0.1, crown, back], [c, apex - 0.06, back]], 0, 0, 1);
  for (const g of [-1, 1]) {
    const rake = (t0: number, t1: number): XZ[] => [[c + g * (span - t0 / slope), crown], [c, apex - t0], [c, apex - t1], [c + g * (span - t1 / slope), crown]];
    P.paint(WHITE).slab(rake(0, 0.14), 0, k.lod ? front : front - 0.06);
    if (!k.lod) P.slab(rake(0, 0.07), front - 0.06, front + 0.02);
    P.paint(roof).face([[c + g * (span + 0.03), crown + 0.005, 0], [c, apex + 0.015, 0], [c, apex + 0.015, front + 0.04], [c + g * (span + 0.03), crown + 0.005, front + 0.04]], g * slope, 1, 0);
  }
  if (k.lod) return;
  k.signs.push({ text: 'BARTON', p: P.p(c, (frieze + eave) / 2 + 0.015, d + 0.05), nx: P.e.nx, nz: P.e.nz, w: 1.0, h: 0.15, fg: 0x4a3d2e, bg: WHITE.c, serif: true, lit: false, bare: { depth: 0, layers: 0, markColor: WHITE.c, shadow: shade(WHITE.c, 0.5) } });

  const a = c - hw, z = c + hw, ga = a + D.o.w * 0.2, gz = z - D.o.w * 0.2, g0 = y + D.o.h * 0.5, g1 = head - 0.18;
  P.paint({ s: SURF.plain, c: D.o.color });
  const f = leaf + 0.035;
  P.box(a, ga, y, head, leaf, f, 3); P.box(gz, z, y, head, leaf, f, 3);
  P.box(ga, gz, g1, head, leaf, f); P.box(ga, gz, g0 - 0.2, g0, leaf, f);
  P.box(ga, gz, y, y + 0.3, leaf, f, 1); P.box(c - 0.06, c + 0.06, y + 0.3, g0 - 0.2, leaf, f, 3);
  P.flat(ga, gz, y + 0.3, g0 - 0.2, leaf + 0.012);
  for (let i = 1; i < 3; i++) { const t = g0 + ((g1 - g0) * i) / 3; P.box(ga, gz, t - 0.018, t + 0.018, leaf + 0.01, leaf + 0.03); }
  P.box(c - 0.018, c + 0.018, g0, g1, leaf + 0.01, leaf + 0.026, 3);
  P.paint(IRON).box(z - 0.15, z - 0.09, y + 0.92, y + 1.14, f, leaf + 0.07);

  lantern(P, c + out + 0.4, y + 2.0);
}

function lantern(P: Pen, s: number, h: number) {
  const o = 0.36, [x, y, z] = P.p(s, h, o), b = P.b;
  P.paint(IRON);
  P.box(s - 0.06, s + 0.06, h - 0.32, h + 0.2, 0, 0.03);
  P.box(s - 0.02, s + 0.02, h - 0.22, h - 0.18, 0, o);
  b.beam(P.p(s, h - 0.3, 0.02), P.p(s, h - 0.2, 0.22), 0.025);
  b.cyl(x, y - 0.2, z, 0.03, 0.11, 0.1, 6);
  b.cyl(x, y + 0.24, z, 0.19, 0.05, 0.15, 6);
  b.cyl(x, y + 0.39, z, 0.03, 0.005, 0.1, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, cx = Math.cos(a), cz = -Math.sin(a);
    b.beam([x + cx * 0.105, y - 0.1, z + cz * 0.105], [x + cx * 0.15, y + 0.24, z + cz * 0.15], 0.025);
  }
  b.paint(GLOW).cyl(x, y - 0.1, z, 0.1, 0.145, 0.34, 6, false);
}


function courses(k: MassSite, plan: Plan) {
  const b = k.m, ring = k.mass.poly[0], y = k.model.base, brick = k.detail.style.wall;
  const gaps = (i: number) => {
    const w = k.detail.walls[i], l = plan.entries.filter((D) => D.e === w.e).map((D): [number, number] => [(D.s - 0.95) / w.e.len, (D.s + 0.95) / w.e.len]);
    return l.length ? l : undefined;
  };
  const lift = (h: number, sec: XZ[]): [number, number][] => sec.map(([o, u]) => [o, y + h + u]);
  const course = SILL + 2 * STOREY;
  if (k.lod === 2) {
    b.paint(WHITE).sweep(ring, lift(CORNICE, [[0.3, 0], [0.3, 0.8], [0, 0.8]]));
    b.paint(STONE).sweep(ring, lift(course, [[0.1, -0.16], [0.1, 0]]));
    return;
  }
  b.paint(WHITE).sweep(ring, lift(CORNICE, k.lod
    ? [[0, 0], [0.08, 0], [0.1, 0.42], [0.45, 0.55], [0.5, 0.8], [0, 0.8]]
    : [[0, 0], [0.09, 0], [0.09, 0.05], [0.06, 0.07], [0.06, 0.3], [0.12, 0.34], [0.12, 0.43], [0.2, 0.49], [0.42, 0.54], [0.42, 0.67], [0.5, 0.73], [0.5, 0.8]]));
  if (!k.lod) b.paint(k.detail.style.roof).sweep(ring, lift(CORNICE, [[0.5, 0.8], [0, 0.8]]));
  b.paint(STONE).sweep(ring, lift(course, k.lod ? [[0.1, -0.14], [0.1, 0]] : [[0, -0.14], [0.11, -0.14], [0.11, -0.01], [0, 0.025]]));
  const wash: Surf = { s: brick.s, c: shade(brick.c, 1.25) };
  if (k.lod) { b.paint(wash, 0, k.gr).sweep(ring, lift(TABLE, [[0.08, -0.08], [0.08, 0.08]]), undefined, gaps); return; }
  b.paint({ s: brick.s, c: shade(brick.c, 0.85) }, 0, k.gr).sweep(ring, lift(TABLE, [[0, -0.1], [0.07, -0.1], [0.1, -0.06], [0.1, 0.02]]), undefined, gaps);
  b.paint(wash, 0, k.gr).sweep(ring, lift(TABLE, [[0.1, 0.02], [0.07, 0.07], [0, 0.12]]), undefined, gaps);
}

function downspout(k: MassSite, P: Pen, s: number, g: number) {
  const top = CORNICE;
  P.paint(PIPE);
  if (k.lod) { P.flat(s - 0.05, s + 0.05, g, top, 0.16); return; }
  P.box(s - 0.045, s + 0.045, g + 0.25, top - 0.45, 0.12, 0.2, 3);
  P.box(s - 0.07, s + 0.07, top - 0.5, top - 0.42, 0.1, 0.22);
  P.box(s - 0.12, s + 0.12, top - 0.42, top - 0.14, 0.02, 0.25);
  P.box(s - 0.14, s + 0.14, top - 0.16, top - 0.11, 0.02, 0.27);
  P.b.beam(P.p(s, top - 0.13, 0.14), P.p(s, top + 0.48, 0.3), 0.08);
  P.b.beam(P.p(s, g + 0.28, 0.16), P.p(s, g + 0.08, 0.4), 0.09);
  if (P.close) for (let h = 2.2; h < top - 1; h += 2.6) P.box(s - 0.06, s + 0.06, h, h + 0.04, 0, 0.215);
}

function dormer(k: MassSite, { e: w, s, foot, floor, back }: Hood, G: Glass, i: number) {
  const roof = k.detail.style.roof, base = k.model.base;
  const e = edgeAB(pt2(w, s - HW, -INSET), pt2(w, s + HW, -INSET)), P = new Pen(k, e), c = HW, R = 2 * HW;
  const sill = foot + LIFT, eave = sill + DH + 0.2, over = 0.1, apex = eave + RISE, slope = RISE / (HW + over);
  const g0 = c - DW / 2, g1 = c + DW / 2, o = k.lod ? 0.02 : -0.08;
  P.paint(WHITE);
  for (const [t, g] of [[0, -1], [R, 1]]) P.side(t, floor, eave, -back, 0, g);
  if (k.lod) P.flat(0, R, floor, eave, 0);
  else {
    P.flat(0, g0, floor, eave, 0); P.flat(g1, R, floor, eave, 0);
    P.flat(g0, g1, floor, sill, 0); P.flat(g0, g1, sill + DH, eave, 0);
    P.paint(SHADED).side(g0, sill, sill + DH, o, 0, 1); P.side(g1, sill, sill + DH, o, 0, -1); P.lid(g0, g1, sill + DH, o, 0, -1);
  }
  k.m.paint(WHITE, G.id, G.bw).wall(e, g0, g1, base + sill, base + sill + DH, (i % 13) * G.bw, 0, o);
  const lip = k.lod === 2 ? 0.02 : 0.14;
  P.paint(roof);
  for (const g of [-1, 1]) P.face([[c + g * (HW + over + 0.02), eave + 0.01, lip + 0.02], [c, apex + 0.02, lip + 0.02], [c, apex + 0.02, -back], [c + g * (HW + over + 0.02), eave + 0.01, -back]], g * slope, 1, 0);
  P.paint(k.lod ? WHITE : SHADED).face([[-over, eave, k.lod ? lip : 0.04], [R + over, eave, k.lod ? lip : 0.04], [c, apex, k.lod ? lip : 0.04]], 0, 0, 1);
  if (k.lod === 2) return;
  P.paint(WHITE).box(-over, R + over, eave - 0.1, eave + 0.01, -back, lip + 0.01);
  if (k.lod) return;
  for (const g of [-1, 1]) P.slab([[c + g * (HW + over), eave], [c, apex], [c, apex - 0.12], [c + g * (HW + over - 0.12 / slope), eave]], 0, lip);
  P.bar(0, 0.13, floor, eave - 0.1, 0.04); P.bar(R - 0.13, R, floor, eave - 0.1, 0.04);
  P.bar(g0 - 0.07, g1 + 0.07, sill - 0.07, sill, 0.08);
  P.lid(g0, g1, sill, o, 0, 1);
}

function chimney(k: MassSite, u: number) {
  const b = k.m, [x, z] = world(u, DEPTH / 2), y = k.model.base, sx = 1.0, sz = 2.2, top = y + 19.8;
  b.paint(k.detail.style.wall).box(x, y + EAVE + 2, z, sx, top - y - EAVE - 2, sz, UX, UZ);
  if (k.lod === 2) return;
  b.box(x, top - 0.55, z, sx + 0.12, 0.25, sz + 0.12, UX, UZ, 0);
  b.paint({ s: SURF.concrete, c: 0x8d8a84 }).box(x, top, z, sx + 0.08, 0.1, sz + 0.08, UX, UZ, 0);
  if (!k.lod) for (const d of [-0.5, 0.5]) b.paint({ s: SURF.plain, c: 0x1e1c1b }).box(x, top + 0.1, z + d, 0.5, 0.02, 0.6);
}

function draw(k: MassSite) {
  const plan = plans.get(k.model);
  if (!plan || k.index !== 0) return;
  const roof = k.detail.style.roof;
  courses(k, plan);
  if (k.lod < 2) for (const r of plan.runs) {
    const P = new Pen(k, r.w.e);
    for (const c of r.at) for (let i = 0; i < 3; i++) sash(P, c, SILL + i * STOREY, i === 2);
    if (!k.lod) for (const l of r.low) cellar(P, l);
  }
  for (const D of plan.entries) {
    const P = new Pen(k, D.e);
    entrance(k, P, D, roof);
    if (k.lod < 2) stairWindow(P, D.s, D.floor + STAIR);
  }
  plan.hoods.forEach((h, i) => dormer(k, h, plan.dormer, i));
  if (k.lod < 2) for (const p of plan.pipes) downspout(k, new Pen(k, p.e), p.s, p.g);
  chimney(k, LEN / 2 - 10); chimney(k, LEN / 2 + 10);
}

function collide(k: MassSite) {
  for (const D of plans.get(k.model)?.entries ?? []) new Pen(k, D.e).lid(D.s - SLAB, D.s + SLAB, D.floor, SEAT, APRON, 1);
}

export default {
  id: ID,
  style(st) {
    st.win = { ...st.win, mode: MODE.none };
    st.pattern = 'none';
    st.ground = undefined; st.top = undefined; st.second = undefined;
    st.bands = false; st.cornice = 0; st.plinthH = 0;
    st.feat.add('no_sign'); st.feat.add('no_clutter');
  },
  arrange,
  draw,
  collide,
} satisfies Site;
