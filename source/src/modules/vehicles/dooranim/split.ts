import { at, M, MeshBuilder, RIG, solid, vehicleGeometry, type Mat, type P3 } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import { keepPanes } from '../panes.ts';
import { Carving, gather, join, prism, Soup, type Holes, type Plane, type Volume } from './clip.ts';
import type { DoorPlan, Layout } from './layout.ts';
import { MARK, SLOTS } from './mark.ts';
import { bufOf, idxOf, PAINTED, S, Skin2D } from './scan.ts';
import { finish, pace, type Steps } from './steps.ts';
import { doorSkin, fitsSeams, outlineOf, seamNear, seamsOf, wholePieces, type Island, type Seams } from '../climb/doors/seams.ts';

type ZY = [number, number];
export interface Swing { parts: Part[]; hx: number; hz: number; angle: number; slide: number; out: number }
export interface Panel {
  swing: Swing[];
  frame: Part[];
  made: 'authored' | 'cut' | 'stand-in';
  area: number;
}

const LINING = solid(0x353433, 0.8, 0, 0), TRIM = solid(0x4b4947, 0.7, 0, 0), DEEP = solid(0x1d1d1f, 0.95, 0, 0), WALL = solid(0x2c2c2e, 0.9, 0, 0), CHAIR = solid(0x4a4642, 0.9, 0, 0);
const THICK = 0.09;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const fixed = (b: Float32Array, o: number) => b[o + 18] === RIG.fixed && b[o + 16] < MARK;
const owner = (b: Float32Array, o: number) => {
  const code = b[o + 18];
  if (code === RIG.fixed) return b[o + 16] >= MARK && b[o + 16] < MARK + SLOTS.length ? b[o + 16] - MARK : -1;
  if (code !== RIG.door || Math.abs(b[o + 16]) < 0.2) return -1;
  return b[o + 15] > 0 ? 1 : 0;
};

interface Authored { lo: Box; hi: Box; hx: number; hz: number; angle: number; code: number; tris: number[][] }
interface Box { z0: number; z1: number; y0: number; y1: number; x0: number; x1: number }
const emptyBox = (): Box => ({ z0: 9, z1: -9, y0: 9, y1: -9, x0: 9, x1: -9 });
function grow(q: Box, x: number, y: number, z: number) {
  if (x < q.x0) q.x0 = x; if (x > q.x1) q.x1 = x; if (y < q.y0) q.y0 = y; if (y > q.y1) q.y1 = y; if (z < q.z0) q.z0 = z; if (z > q.z1) q.z1 = z;
}

interface Shape { z0: number; z1: number; y0: number; belt: number; y1: number; a0: number; a1: number; b0: number; b1: number; glazed: boolean; skin?: Island; skinSide?: number }

type Before = { z1: number; y0: number; y1: number; b1?: number };

export class Carver {
  readonly cut: Carving;
  private m: Model; private L: Layout;
  private made = new Map<string, Authored>();
  private skins = new Map<number, Skin2D>();
  private seams = new Map<number, Seams>();
  private shapes = new Map<number, Shape>();
  private panels: Panel[] = [];
  private befores = new Map<number, Before>();
  private channels: number[] = [];
  private job: Steps<unknown> | null = null;

  private whole: Part[];
  constructor(m: Model, parts: Part[], L: Layout, whole = parts) {
    this.whole = whole; this.m = m; this.L = L; this.cut = new Carving(parts);
    if (!L.bus) this.job = this.survey();
  }
  private *survey(): Steps { this.made = yield* authored(this.cut.parts); }
  private settle() { if (this.job) { const j = this.job; this.job = null; finish(j); } }

  channel(i: number) {
    let c = this.channels[i];
    if (c === undefined) { this.settle(); c = finish(this.channelOf(i)); }
    return c;
  }
  private *channelOf(i: number): Steps<number> {
    let c = this.channels[i];
    if (c === undefined) {
      const d = this.L.doors[i], a = this.made.get(d.id);
      c = this.channels[i] = !a?.code || d.slide || (this.loose(a) && paneOver(a, yield* this.skin(d.side))) ? 0 : a.code;
    }
    return c;
  }
  private loose(a: Authored) { return a.hi.y1 < 0 && !this.m.doorNotes?.whole && this.cut.parts.some((p) => p.glass) && a.lo.z1 - a.lo.z0 > 0.55; }
  settled(i: number) { return this.channels[i] > 0 || !!this.panels[i]; }

  private *run(work: Steps<unknown>): Steps {
    yield* this.resume();
    this.job = work;
    yield* this.resume();
  }
  private *resume(): Steps {
    for (const j = this.job; j && this.job === j;) {
      if (j.next().done) this.job = null; else yield;
    }
  }
  *study(i: number): Steps<number> { if (this.channels[i] === undefined) yield* this.run(this.channelOf(i)); return this.channels[i]; }
  *prepare(i: number): Steps { yield* this.resume(); if (!this.panels[i]) yield* this.run(this.build(i)); }

  private *skin(side: number): Steps<Skin2D> {
    let k = this.skins.get(side);
    if (!k) {
      const D = this.L.doors, y = Math.min(...D.map((d) => d.seat[1])), s = this.m.spec;
      const scan = (parts: Part[]) => Skin2D.of(parts, side, Math.min(...D.map((d) => d.z0)) - 0.7, Math.max(...D.map((d) => d.z1)) + 0.8, Math.max(0, y - 1), Math.max(s.h, y + 1.6) + 0.15, s.w * 0.2, fixed);
      k = yield* scan(this.whole);
      if (this.whole !== this.cut.parts) k.near.splice(0, k.near.length, ...(yield* scan(this.cut.parts)).near);
      this.skins.set(side, k);
      yield;
    }
    return k;
  }

  private *shape(i: number): Steps<Shape> {
    const D = this.L.doors, row = D[i].row;
    let s = this.shapes.get(row);
    if (s) return s;
    const j = D.findIndex((d) => d.row === row && !this.made.has(d.id)), d = D[j];
    if (d.cut) s = { z0: d.z0, z1: d.z1, b0: d.z1, ...d.cut, glazed: !d.cut.open };
    else {
      s = fit(this.m, this.L, d, yield* this.skin(d.side), row ? yield* this.before(d.side) : undefined);
      if (fitsSeams(this.m.doorNotes?.kind ?? '')) {
        const seams = yield* this.seamsOn(d.side);
        const prev = row ? this.shapes.get(0)?.skin : undefined;
        const leaf = doorSkin(seams, prev ? Math.max(s.z0, prev.z1) : s.z0, s.z1, s.belt);
        if (leaf && (!prev || leaf.z0 > prev.z1 - 0.05)) {
          s.z0 = leaf.z0; s.z1 = leaf.z1; s.y0 = leaf.y0; s.skin = leaf; s.skinSide = d.side;
          s.a0 = Math.max(s.a0, leaf.z0);
          s.b0 = Math.min(s.b0, leaf.z1);
          s.b1 = Math.min(s.b1, leaf.z1 + 0.05);
        } else {
          const z1 = seamNear(seams, s.z1, 0.12);
          if (z1 - s.z0 > 0.6) { s.b0 = Math.min(s.b0, z1); s.z1 = z1; }
          if (!row) { s.z0 = seamNear(seams, s.z0, 0.08); s.a0 = Math.max(s.a0, s.z0); }
        }
      }
    }
    this.shapes.set(row, s);
    return s;
  }
  private *seamsOn(side: number): Steps<Seams> {
    let q = this.seams.get(side);
    if (!q) {
      const k = yield* this.skin(side);
      q = yield* seamsOf(this.cut.parts, side, k.near, this.m.spec.w * 0.35);
      this.seams.set(side, q);
    }
    return q;
  }
  private *before(side: number): Steps<Before | undefined> {
    const j = this.L.doors.findIndex((d) => !d.row && d.side === side);
    if (j < 0) return undefined;
    if (!this.made.has(this.L.doors[j].id)) { const s = yield* this.shape(j); return { z1: s.z1, y0: s.y0, y1: s.y1, b1: s.b1 }; }
    if (!this.befores.has(j)) {
      const a = this.made.get(this.L.doors[j].id)!;
      if (yield* this.channelOf(j)) this.befores.set(j, { z1: a.lo.z1, y0: a.lo.y0, y1: a.lo.y1 }); else yield* this.build(j);
    }
    return this.befores.get(j);
  }

  panel(i: number): Panel {
    if (!this.panels[i]) { this.settle(); if (!this.panels[i]) finish(this.build(i)); }
    return this.panels[i];
  }
  private *build(i: number): Steps {
    const d = this.L.doors[i], a = this.made.get(d.id), holes = this.cut.begin();
    let p: Panel;
    if (a) {
      yield* this.channelOf(i);
      const k = this.loose(a) ? yield* this.skin(d.side) : null;
      p = yield* swingAuthored(this.cut, holes, d, a, k);
      this.befores.set(i, { z1: a.lo.z1, y0: a.lo.y0, y1: Math.max(a.hi.y1, a.lo.y1) });
    } else {
      const s = yield* this.shape(i), k = yield* this.skin(d.side);
      yield;
      let fitTo: Fit | undefined;
      if (fitsSeams(this.m.doorNotes?.kind ?? '') && !d.cut && !d.slide) {
        const seams = yield* this.seamsOn(d.side);
        const leaf = s.skin ? (s.skinSide === d.side && seams.islands.includes(s.skin) ? s.skin : doorSkin(seams, s.z0, s.z1, s.belt)) : null;
        const others: Island[] = [];
        if (leaf) for (const o of seams.islands) {
          const mid = (o.z0 + o.z1) / 2;
          if (o !== leaf && o.paint && o.area > 0.08 && o.z1 - o.z0 < 1.6 && o.y1 - o.y0 < 1.1 && o.y1 < s.belt + 0.2 && (mid > leaf.z1 - 0.05 || mid < leaf.z0 + 0.05)) others.push(o);
        }
        fitTo = { seams, leaf, others };
      }
      p = yield* cutOut(this.m, this.cut, holes, d, k, s, fitTo);
    }
    for (const h of holes) h.rest.seal();
    for (const s of p.swing) for (const q of s.parts) if (q.glass) keepPanes(q.geo);
    this.cut.holes[i] = holes;
    this.panels[i] = p;
  }
  get done() { return this.panels; }
  rest() { if (!this.job) { this.skins.clear(); this.seams.clear(); } }
}

interface Survey { all: Box[]; glass: Box[]; low: Box[]; rig: number[][]; count: number[] }

function measure({ all, glass, rig, count }: Survey, b: Float32Array, glazed: boolean, from: number, to: number) {
  for (let o = from; o < to; o += S) {
    const n = owner(b, o);
    if (n < 0) continue;
    if (!count[n]++) rig[n] = [b[o + 15], b[o + 17], b[o + 18] ? b[o + 16] : 0, b[o + 18]];
    grow(all[n], Math.abs(b[o]), b[o + 1], b[o + 2]);
    if (glazed) grow(glass[n], Math.abs(b[o]), b[o + 1], b[o + 2]);
  }
}
function measureLow({ all, glass, low }: Survey, b: Float32Array, from: number, to: number) {
  for (let o = from; o < to; o += S) {
    const n = owner(b, o);
    if (n >= 0 && b[o + 1] < Math.min(glass[n].y0, all[n].y1 - 0.12) - 0.05) grow(low[n], Math.abs(b[o]), b[o + 1], b[o + 2]);
  }
}
function sortOut(lists: number[][][], k: number, b: Float32Array, I: ArrayLike<number>, from: number, to: number) {
  for (let t = from; t < to; t += 3) { const n = owner(b, I[t] * S); if (n >= 0) lists[n][k].push(t); }
}

function* authored(parts: Part[]): Steps<Map<string, Authored>> {
  const out = new Map<string, Authored>(), all = SLOTS.map(emptyBox), glass = SLOTS.map(emptyBox), low = SLOTS.map(emptyBox), rig: number[][] = [], count = SLOTS.map(() => 0);
  const Q = { all, glass, low, rig, count };
  for (const p of parts) { const b = bufOf(p.geo); for (let o = 0, e; o < b.length; o = e) { e = Math.min(b.length, o + S * pace(6000)); measure(Q, b, !!p.glass, o, e); yield; } }
  if (!count.some((c) => c)) return out;
  for (const p of parts) { const b = bufOf(p.geo); for (let o = 0, e; o < b.length; o = e) { e = Math.min(b.length, o + S * pace(6000)); measureLow(Q, b, o, e); yield; } }
  const lists = SLOTS.map(() => parts.map(() => [] as number[]));
  for (let k = 0; k < parts.length; k++) {
    const b = bufOf(parts[k].geo), I = idxOf(parts[k].geo);
    for (let t = 0, e; t < I.length; t = e) { e = Math.min(I.length, t + 3 * pace(6000)); sortOut(lists, k, b, I, t, e); yield; }
  }
  SLOTS.forEach((id, slot) => {
    if (count[slot] < 6) return;
    const lo = low[slot].z1 > low[slot].z0 ? { ...low[slot], y0: all[slot].y0, y1: all[slot].y1 } : all[slot];
    out.set(id, { lo, hi: glass[slot], hx: rig[slot][0], hz: rig[slot][1], angle: rig[slot][2], code: rig[slot][3], tris: lists[slot] });
  });
  return out;
}

function paneOver(a: Authored, k: Skin2D) {
  const za = a.lo.z0 + 0.45, zb = a.lo.z1 - 0.1, y = a.lo.y1;
  let lo = NaN, hi = NaN;
  for (let h = y - 0.1; h < y + 0.7; h += k.c) if (k.share(h, za, zb) > 0.6) { if (!(lo > -9)) lo = h; hi = h; }
  return hi > lo + 0.15 && lo < y + 0.12 ? { za, zb, lo, hi } : null;
}

function* swingAuthored(C: Carving, holes: Holes, d: DoorPlan, a: Authored, k: Skin2D | null): Steps<Panel> {
  const leaf = yield* C.take(holes, a.tris);
  const pane = k && paneOver(a, k);
  if (k && pane) {
    const { za, zb, lo, hi } = pane;
    const depth = k.row(lo + 0.05, za, zb), end = Math.min(a.lo.z1, edge(k, mix(lo, hi, 0.3), zb - 0.1, a.lo.z1 + 0.15));
    const f0 = edge(k, lo + 0.04, za, a.lo.z0 - 0.2), f1 = edge(k, hi - 0.02, Math.max(za, zb - 0.2), a.lo.z0 - 0.2);
    const e1 = Math.min(end, edge(k, hi - 0.02, Math.min(end - 0.1, f1 + 0.1), end + 0.05));
    a.hi.y0 = lo; a.hi.y1 = hi + k.c;
    const quad: ZY[] = [[f0 - 0.03, lo - 0.04], [end + 0.02, lo - 0.04], [Math.max(e1 + 0.02, f1 + 0.1), hi + 0.06], [Math.min(f1 - 0.03, e1), hi + 0.06]];
    const near = C.parts.map((p, i) => (p.glass ? k.near[i] : []));
    leaf.push(...(yield* C.cut(holes, [prism(quad, d.side, [[d.side, 0, 0, -(depth - 0.3)]])], [], near, 0.02)).parts);
  }
  return { swing: [swingOf(d, joined(leaf), a.hx, a.hz, a.angle || d.angle, a.lo.x1 - a.lo.x0)], frame: [], made: 'authored', area: (a.lo.z1 - a.lo.z0) * (a.lo.y1 - a.lo.y0) };
}

const swingOf = (d: DoorPlan, parts: Part[], hx: number, hz: number, angle: number, thick: number): Swing =>
  d.slide ? { parts, hx, hz, angle: 0, slide: d.slide, out: d.side * (d.out ?? clamp(thick + 0.02, 0.06, 0.14)) } : { parts, hx, hz, angle: d.side * Math.abs(angle), slide: 0, out: 0 };

function joined(parts: Part[]) {
  const glass = parts.filter((p) => p.glass);
  return glass.length > 1 ? [...parts.filter((p) => !p.glass), join(glass)] : parts;
}

function edge(k: Skin2D, y: number, from: number, to: number, gap = 0.05) {
  const dir = Math.sign(to - from) || 1;
  let last = from, miss = 0;
  let z = from;
  for (let n = 0; n < 8 && !k.glazed(z, y); n++) z -= dir * k.c;
  for (; (to - z) * dir > 0; z += dir * k.c) {
    if (k.glazed(z, y)) { last = z; miss = 0; } else if ((miss += k.c) > gap) break;
  }
  return last;
}

function pillar(k: Skin2D, want: number, lo: number, hi: number, ya: number, yb: number) {
  let best: number | undefined, start = NaN;
  for (let z = lo - 0.2; z <= hi + 0.2; z += k.c / 2) {
    if (k.column(z, ya, yb) < 0.5) { if (!(start > -9)) start = z; continue; }
    if (start > -9) {
      const mid = (start + z) / 2, w = z - start;
      if (w < 0.35 && start > lo - 0.19 && mid > lo && mid < hi && (best === undefined || Math.abs(mid - want) < Math.abs(best - want))) best = mid;
    }
    start = NaN;
  }
  return best;
}

function paneEnd(k: Skin2D, from: number, to: number, ya: number, yb: number) {
  const pts: ZY[] = [];
  for (let i = 0; i <= 8; i++) {
    const y = mix(ya, yb, i / 8), z = edge(k, y, from, to, 0);
    if (z > from + 0.1 && z < to - 0.03) pts.push([z, y]);
  }
  if (pts.length < 5) return null;
  const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1], slopes: number[] = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 3; j < pts.length; j++) slopes.push((pts[j][0] - pts[i][0]) / (pts[j][1] - pts[i][1]));
  const sl = clamp(med(slopes), -1.3, 0.3), ym = (ya + yb) / 2, zm = med(pts.map(([z, y]) => z + sl * (ym - y)));
  return (y: number) => zm + sl * (y - ym);
}

function handleEnd(k: Skin2D, from: number, to: number, belt: number) {
  let first = NaN, last = NaN;
  for (let z = from; z < to; z += k.c) {
    for (let y = belt - 0.3; y < belt - 0.05; y += k.c) {
      if (!k.bare(z, y)) continue;
      if (k.share(y + 0.1, z, z + 0.05, PAINTED) < 0.6 || k.share(y - 0.1, z, z + 0.05, PAINTED) < 0.6) continue;
      if (!(first > -9)) first = z;
      last = z; break;
    }
    if (last > -9 && z - last > 0.08) break;
  }
  return last - first > 0.06 && last - first < 0.32 ? last : NaN;
}

function fit(m: Model, L: Layout, d: DoorPlan, k: Skin2D, prev?: Before): Shape {
  const sy = d.seat[1], sz = d.seat[2], c = k.c;
  const r = m.wheelR || m.spec.r, fore = m.wheels.find((w) => w.front), aft = m.wheels.find((w) => !w.front);
  let z0 = d.z0, z1 = d.z1;
  if (d.row && prev) {
    const len = d.z1 - d.z0, gap = d.slide ? 0.1 : 0.012;
    z0 = d.z0 - prev.z1 > 0.5 ? d.z0 : prev.z1 + gap;
    z1 = d.slide ? z0 + len : clamp(d.z1, z0 + 0.7, z0 + Math.max(len, 1.05));
  }
  const za = mix(z0, z1, d.row ? 0.2 : 0.35), zb = mix(z0, z1, 0.8), zm = (za + zb) / 2;
  let wide = -1;
  for (let y = sy - 0.25; y <= sy + 0.3; y += c) wide = Math.max(wide, k.row(y, za, zb));
  if (wide < 0.3) wide = d.x;

  let ground = sy - 0.1;
  while (ground > sy - 0.75 && ground > 0.15 && k.row(ground - c, za, zb) > wide - 0.14) ground -= c;
  let y0 = clamp(ground + 0.09, sy - 0.6, sy - 0.12);

  let roof = sy + 0.3;
  for (let y = sy + 0.2, gap = 0; y < m.spec.h + 0.3; y += c) {
    if (k.row(y, za + 0.1, zb) > wide * 0.6) { roof = Math.max(roof, y); gap = 0; } else if ((gap += c) > 0.15 && y > sy + 0.4) break;
  }

  let belt = NaN, crown = NaN;
  for (let y = sy + 0.05, gap = 0; y < roof + 0.2; y += c) {
    const g = k.share(y, za + 0.05, zb - 0.05);
    if (g > 0.55) { if (!(belt > -9)) belt = y; crown = y + c; gap = 0; }
    else if (belt > -9 && (gap += c) > 0.08) { if (crown - belt > 0.18) break; belt = crown = NaN; gap = 0; }
  }
  const glazed = crown - belt > 0.18;
  let y1: number;
  if (glazed) y1 = Math.min(crown + 0.03, Math.max(crown, roof));
  else {
    belt = Math.min(clamp(sy + 0.4, y0 + 0.4, roof - 0.25), roof);
    y1 = roof - belt < 0.3 ? (belt = Math.max(roof - 0.02, y0 + 0.5)) : Math.min(roof - 0.1, prev && d.row ? Math.max(prev.y1, sy + 0.8) : sy + 0.95);
    if (y1 - y0 < 0.55) { y0 = Math.max(0.15, sy - 0.25); y1 = y0 + 1; belt = y0 + 0.6; }
  }

  if (prev && d.row) {
    if (Math.abs(prev.y0 - y0) < 0.3) y0 = prev.y0;
    if (prev.y1 > belt + 0.2 && Math.abs(prev.y1 - y1) < 0.2) y1 = clamp(glazed ? y1 : prev.y1, prev.y1 - 0.08, prev.y1);
  }
  if (y0 > belt - 0.3) y0 = Math.max(0.12, belt - 0.45);

  const s: Shape = { z0, z1, y0, belt, y1, a0: z0, a1: z0, b0: z1, b1: z1, glazed };
  const after = !d.row && L.doors.some((q) => q.row && q.side === d.side && !q.slide);
  if (glazed) {
    const ya = mix(belt, crown, 0.3), yb = mix(belt, crown, 0.7);
    let pane: ((y: number) => number) | null = null;
    const next = L.doors.find((q) => q.row && q.side === d.side);
    if (!d.row && next && after) {
      const p = pillar(k, z1, sz + 0.1, Math.min(sz + 0.65, next.seat[2] - 0.25), ya, yb);
      if (p !== undefined) z1 = s.z1 = s.b0 = s.b1 = p;
    } else if (d.slide) {
      const p = pillar(k, z1, Math.max(z0 + 0.75, z1 - 0.3), z1 + 0.1, ya, yb);
      if (p !== undefined) z1 = s.z1 = s.b0 = s.b1 = p;
    } else {
      const own = d.row && !d.slide ? paneEnd(k, z0 + 0.4, Math.max(z1 + 0.3, z0 + 1.3), ya - 0.02, yb + 0.02) : null;
      const p = pillar(k, z1, Math.max(z0 + 0.7, z1 - 0.25), Math.min(z1 + 0.15, aft ? Math.max(z1, aft.z - 0.05) : z1 + 0.15), ya, yb);
      if (own && own(ya) - z0 > 0.62 && own(ya) - z0 < 1.3) {
        const reach = aft ? Math.max(z1, Math.min(aft.z - 0.05, z0 + 1.2)) : z1;
        z1 = s.z1 = clamp(own(belt) + 0.07, z0 + 0.72, Math.max(z0 + 0.72, Math.min(reach, Math.max(z1, z0 + 1.12))));
        const grip = own(belt) - z0 < 0.95 ? handleEnd(k, own(belt) - 0.2, own(belt) + 0.35, belt) : NaN;
        if (grip + 0.1 > z1) z1 = s.z1 = Math.min(grip + 0.1, Math.max(z1, z0 + 1.15)); else pane = own;
      } else if (p !== undefined) z1 = s.z1 = p;
      else {
        const end = edge(k, mix(belt, crown, 0.25), mix(z0, z1, 0.5), z1 + 0.25, 0.08);
        if (end > z0 + 0.6 && end + 0.06 < z1 && end > z1 - 0.25) z1 = s.z1 = end + 0.06;
      }
    }
    const lo = mix(belt, crown, 0.2), hi = mix(belt, crown, 0.8), mid = mix(Math.max(z0, zm - 0.2), z1, 0.6), over = (y: number, e0: number, e1: number) => e0 + ((e1 - e0) * (y - lo)) / (hi - lo);
    if (!d.row) {
      const f1 = edge(k, hi, mid, z0 - 0.5, 0.04);
      const fm = edge(k, mix(belt, crown, 0.45), mid, z0 - 0.5, 0.1), low = edge(k, lo, mid, z0 - 0.5, 0.1);
      const f0 = Math.max(z0 - 0.3, low > fm - 0.02 ? Math.min(low, fm + ((fm - f1) * 0.25) / 0.35) : low);
      if (f0 > z0 - 0.45) s.a0 = clamp(over(belt, f0, f1) - 0.05, z0 - 0.15, z1 - 0.6);
      s.a1 = clamp(over(y1, f0, Math.max(f0, f1)) - 0.06, Math.min(s.a0 + (y1 - belt) * 0.4, z1 - 0.4), z1 - 0.4);
    } else {
      const f0 = edge(k, lo, mid, z0 - 0.2), f1 = edge(k, hi, mid, z0 - 0.25);
      s.a0 = d.slide ? z0 : clamp(over(belt, f0, f1) + 0.01, z0, z0 + 0.08);
      const least = Math.max(z0 - 0.08, (prev?.b1 ?? -9) + 0.02);
      s.a1 = d.slide ? z0 : clamp(over(y1, f0, f1) + 0.01, least, Math.max(z0 + (prev?.b1 === undefined ? 0.11 : 0.08), least));
    }
    if (after) {
      const e0 = edge(k, lo, mid, z1 + 0.2), e1 = edge(k, hi, mid, z1 + 0.25);
      s.b0 = clamp(over(belt, e0, e1) - 0.01, z1 - 0.08, z1);
      s.b1 = clamp(over(y1, e0, e1) - 0.01, Math.max(s.a1 + 0.2, z1 - 0.08), z1 + 0.08);
    } else if (pane) {
      s.b0 = clamp(pane(belt) + 0.04, s.a0 + 0.55, s.z1);
      s.b1 = clamp(pane(y1) + 0.03, s.a1 + 0.3, s.b0);
    } else if (!d.slide) {
      const e0 = edge(k, lo, mid, z1 + 0.05, 0.08), e1 = edge(k, hi, Math.min(mid, z1 - 0.3), z1 + 0.05, 0.08);
      s.b0 = clamp(over(belt, e0, e1) + 0.06, Math.max(s.a0 + 0.5, z1 - 0.25), z1);
      s.b1 = clamp(over(y1, e0, e1) + 0.06, Math.max(s.a1 + 0.25, z1 - 0.6), Math.max(d.row ? s.b0 - (s.b0 >= z1 - 0.02 ? 0.04 : 0) : s.b0 + 0.05, s.a1 + 0.25));
      if (s.b0 < z1 - 0.1) s.z1 = Math.max(s.z0 + 0.7, s.b0 + 0.04);
    }
  } else s.a0 = s.a1 = s.z0;
  if (glazed && d.row && !d.slide) for (let n = 0; n < 8 && s.b1 - s.a1 > 0.4 && k.row(s.y1 - 0.01, s.b1 - 0.03, s.b1 + 0.03) < wide * 0.5; n++) s.b1 -= 0.025;
  if (!d.row && !d.slide && fore && s.z0 < fore.z + r && d.seat[1] < 1.2) s.z0 = Math.min(fore.z + r * 0.9, sz - 0.5);
  return s;
}

function depthMap(k: Skin2D, s: Shape, fallback: number) {
  const step = 0.06, za = Math.min(s.z0, s.a0, s.a1) - 0.1, zb = Math.max(s.z1, s.b0, s.b1) + 0.1;
  const nz = Math.ceil((zb - za) / step) + 1, ny = Math.ceil((s.y1 - s.y0) / step) + 1, g = new Float32Array(nz * ny);
  let ref = k.row((s.y0 + s.belt) / 2, s.z0 + 0.1, s.z1 - 0.1);
  if (ref < 0.3) ref = fallback;
  for (let j = 0; j < ny; j++) {
    const y = Math.min(s.y1, s.y0 + j * step), t = y <= s.belt ? 0 : (y - s.belt) / (s.y1 - s.belt);
    const e0 = y <= s.belt ? s.z0 : mix(s.a0, s.a1, t), e1 = y <= s.belt ? s.z1 : mix(s.b0, s.b1, t);
    let row = k.row(y, e0 + 0.05, e1 - 0.05);
    row = row < ref - 0.35 ? ref : Math.min(row, ref + 0.05);
    if (y > s.belt) ref = row;
    for (let i = 0; i < nz; i++) {
      const z = clamp(za + i * step, e0 + 0.02, e1 - 0.02);
      let v = k.at(z, clamp(y, s.y0 + 0.015, s.y1 - 0.015));
      if (v < row - 0.12 || v > row + 0.06) v = row;
      g[j * nz + i] = v;
    }
  }
  return (z: number, y: number) => {
    const fi = clamp((z - za) / step, 0, nz - 1.001), fj = clamp((y - s.y0) / step, 0, ny - 1.001), i = Math.floor(fi), j = Math.floor(fj), o = j * nz + i;
    return mix(mix(g[o], g[o + 1], fi - i), mix(g[o + nz], g[o + nz + 1], fi - i), fj - j);
  };
}

function behind(parts: Part[], side: number, s: Shape, skin: (z: number, y: number) => number, room: number) {
  const step = 0.1, nz = Math.ceil((s.z1 - s.z0) / step) + 1, ny = Math.ceil((s.y1 - s.y0) / step) + 1, g = new Float32Array(nz * ny);
  const fi = (z: number) => clamp((z - s.z0) / step, 0, nz - 1.001), fj = (y: number) => clamp((y - s.y0) / step, 0, ny - 1.001);
  for (const p of parts) {
    if (p.glass) continue;
    const b = bufOf(p.geo);
    for (let o = 0; o < b.length; o += S) {
      const y = b[o + 1], z = b[o + 2], over = Math.min(0.05, skin(z, y) - room - b[o] * side);
      if (over <= 0) continue;
      const q = Math.floor(fj(y)) * nz + Math.floor(fi(z));
      if (over > g[q]) g[q] = over;
    }
  }
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nz || j >= ny ? 0 : g[j * nz + i]);
  const spread = g.map((_, q) => { const i = q % nz, j = (q - i) / nz; return Math.max(at(i, j), at(i - 1, j), at(i, j - 1), at(i - 1, j - 1)); });
  return (z: number, y: number) => {
    const u = fi(z), w = fj(y), i = Math.floor(u), j = Math.floor(w), q = j * nz + i;
    return skin(z, y) - mix(mix(spread[q], spread[q + 1], u - i), mix(spread[q + nz], spread[q + nz + 1], u - i), w - j);
  };
}

function sill(m: Model, s: Shape) {
  const r = (m.wheelR || m.spec.r) + (m.doorNotes ? 0.075 : 0.09), arches = [...new Map(m.wheels.map((w) => [w.z, w])).values()].filter((w) => Math.abs(w.z - (s.z0 + s.z1) / 2) < r * 1.6 + (s.z1 - s.z0) / 2);
  return (z: number) => {
    let y = s.y0;
    for (const w of arches) { const u = Math.abs(z - w.z); y = Math.max(y, Math.min(s.belt - 0.12, u < r * 0.93 ? w.y + Math.sqrt(r * r - u * u) + 0.005 : w.y + r * 2.69 - 2.5 * u)); }
    return y;
  };
}

function lowerOutline(bottom: (z: number) => number, s: Shape): { poly: ZY[]; pieces: ZY[][] } {
  const rect = (a: number, b: number): ZY[] => [[a, s.y0], [b, s.y0], [b, s.belt], [a, s.belt]];
  const N = 24, zs = Array.from({ length: N + 1 }, (_, i) => mix(s.z0, s.z1, i / N));
  let i0 = 0, i1 = N;
  while (i0 < N / 2 && bottom(zs[i0]) > s.y0) i0++;
  while (i1 > N / 2 && bottom(zs[i1]) > s.y0) i1--;
  if (i0 === 0 && i1 === N) return { poly: rect(s.z0, s.z1), pieces: [rect(s.z0, s.z1)] };
  const edge: ZY[] = [];
  const arc = (a: number, b: number) => { const n = Math.min(4, b - a); for (let i = 0; i <= n; i++) { const z = mix(zs[a], zs[b], i / n); edge.push([z, i && i < n ? bottom(z) + 0.01 : bottom(z)]); } };
  if (i0) arc(0, i0); else edge.push([s.z0, s.y0]);
  if (i1 < N) arc(i1, N); else edge.push([s.z1, s.y0]);
  const pieces = edge.slice(1).map(([b, yb], i): ZY[] => { const [a, ya] = edge[i]; return [[a, ya], [b, yb], [b, s.belt], [a, s.belt]]; });
  return { poly: [...edge, [s.z1, s.belt], [s.z0, s.belt]], pieces };
}

function findMirror(out: Set<number>, b: Float32Array, I: ArrayLike<number>, near: number[], side: number, s: Shape, clear: number) {
  const inside = (o: number) => { const y = b[o + 1], z = b[o + 2]; return !(y < s.belt - 0.12 || y > s.belt + 0.62 || z < s.z0 - 0.12 || z > s.z0 + 0.55); };
  let n = 0;
  for (const t of near) {
    const A = I[t] * S;
    if (b[A] * side < clear) continue;
    const B = I[t + 1] * S, D = I[t + 2] * S;
    if (b[B] * side < clear || b[D] * side < clear || !inside(A) || !inside(B) || !inside(D)) continue;
    out.add(t); n++;
  }
  return n;
}

const holdsAny = (vols: Volume[], x: number, y: number, z: number) => vols.some((v) => v.planes.every((q) => q[0] * x + q[1] * y + q[2] * z + q[3] >= 0));

function skinOutline(e: ReturnType<typeof outlineOf>, s: Shape, top: number): { poly: [number, number][]; pieces: [number, number][][] } {
  const N = 12, front: [number, number][] = [], rear: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const y = mix(s.y0, top, i / N), f = e.front(y), r = Math.max(f + 0.05, e.rear(y));
    front.push([f, y]); rear.push([r, y]);
  }
  rear[N][1] = front[N][1] = s.belt;
  const pieces: [number, number][][] = [];
  for (let i = 0; i < N; i++) pieces.push([front[i], rear[i], rear[i + 1], front[i + 1]]);
  return { poly: [...front.reverse(), ...rear], pieces };
}

function sliced(b: MeshBuilder, pieces: [number, number][][], P: (z: number, y: number) => P3, dir: number) {
  pieces.forEach(([a, c, d, e], i) => {
    const at = (u: number, v: number) => P(mix(mix(a[0], c[0], u), mix(e[0], d[0], u), v), mix(a[1], e[1], v));
    const mat = i < 3 ? DEEP : LINING;
    for (let j = 0; j < 6; j++) quad(b, [at(j / 6, 0), at((j + 1) / 6, 0), at((j + 1) / 6, 1), at(j / 6, 1)], [dir, 0, 0], mat);
  });
}

function* mirrorOf(C: Carving, k: Skin2D, side: number, s: Shape, clear: number): Steps<Set<number>[] | undefined> {
  const out = C.parts.map(() => new Set<number>());
  let n = 0;
  for (let i = 0; i < C.parts.length; i++) {
    const p = C.parts[i];
    if (p.glass) continue;
    const b = bufOf(p.geo), I = idxOf(p.geo), near = k.near[i];
    for (let q = 0, m; q < near.length; q += m) { m = pace(6000); n += findMirror(out[i], b, I, m === Infinity ? near : near.slice(q, q + m), side, s, clear); yield; }
  }
  return n < 20000 ? out : undefined;
}

interface Fit { seams: Seams; leaf: Island | null; others: Island[] }

function* cutOut(m: Model, C: Carving, holes: Holes, d: DoorPlan, k: Skin2D, s: Shape, f?: Fit): Steps<Panel> {
  if (d.id === 'bus') {
    const mid = (s.z0 + s.z1) / 2, whole = { ...s, belt: s.y1, glazed: false };
    const halves: Panel[] = [];
    for (const [i, z0, z1] of [[0, s.z0, mid], [1, mid, s.z1]]) {
      const q = yield* panelOf(m, C, holes, { ...d, slide: 0 }, k, { ...whole, z0, z1, a0: z0, a1: z0, b0: z1, b1: z1 }, true);
      halves.push({ ...q, swing: [{ ...q.swing[0], hz: i ? z1 : z0, angle: (i ? -1 : 1) * -1.45 }] });
    }
    return { swing: halves.flatMap((q) => q.swing), frame: gather(halves.flatMap((q) => q.frame)), made: halves[0].made, area: halves[0].area + halves[1].area};
  }
  return yield* panelOf(m, C, holes, d, k, s, false, f);
}

function* panelOf(m: Model, C: Carving, holes: Holes, d: DoorPlan, k: Skin2D, s: Shape, bay: boolean, f?: Fit): Steps<Panel> {
  const side = d.side, skin = depthMap(k, s, d.x), zm = (s.z0 + s.z1) / 2, ym = (s.y0 + s.belt) / 2, len = s.z1 - s.z0;
  const edge = f?.leaf ? outlineOf(C.parts, f.leaf) : null;
  const { poly: lower, pieces } = edge && f?.leaf ? skinOutline(edge, s, Math.min(f.leaf.y1, s.belt)) : lowerOutline(bay ? () => s.y0 : sill(m, s), s);
  const upper: ZY[] | null = s.y1 - s.belt > 0.08 ? [[s.a0, s.belt], [s.b0, s.belt], [s.b1, s.y1], [s.a1, s.y1]] : null;
  const outerAt = skin(zm, ym), thick = bay ? 0.04 : d.slide ? 0.06 : THICK, framed = !!upper && s.glazed;
  const upperThick = framed ? 0.03 : thick;

  const lean = (outlines: ZY[][], ya: number, yb: number, e: [number, number], gap: number): Volume[] => {
    const xa = skin(e[0], ya), slope = clamp((skin(e[1], yb) - xa) / Math.max(0.05, yb - ya), -1.2, 0.5);
    return outlines.map((q) => prism(q, side, [[side, -slope, 0, -(xa - gap - slope * ya)]]));
  };
  const both = (low: number, high: number) => [...lean(pieces, s.y0 + 0.05, s.belt - 0.05, [zm, zm], low),
    ...(upper ? lean([upper], s.belt + 0.04, s.y1 - 0.04, [mix(s.a0, s.b0, 0.5), mix(s.a1, s.b1, 0.5)], high) : [])];
  const skinDeep = d.cut ? 0.09 : Math.min(0.06, thick - 0.025), vols = both(skinDeep, framed ? 0.06 : skinDeep);
  const clear = d.cut ? 0.2 : 0.15, inside = outerAt - clear;
  let mirror: Set<number>[] | undefined;
  yield;
  const own = !!f && f.seams.mirror.some((q) => q.size > 0);
  if (!d.row && !d.slide && !bay && !own) mirror = yield* mirrorOf(C, k, side, s, Math.max(skin(s.z0 + 0.3, s.belt), k.row(ym, s.z0 + 0.1, s.z1 - 0.1, 0.8)) + 0.025);
  const expected = len * (s.y1 - s.y0);
  let near = k.near;
  if (f) {
    const w = wholePieces(f.seams, f.leaf, f.others, (z, y, x) => holdsAny(vols, x * side, y, z) || (!!edge && y < s.belt && y > edge.low(z) && z > edge.front(y) && z < edge.rear(y) && x > skin(z, y) - 0.06), !d.row, C.parts.length, k.near);
    near = k.near.map((l, i) => l.filter((t) => !w.keep[i].has(t)));
    if (mirror) mirror.forEach((q, i) => { for (const t of q) if (!w.keep[i].has(t)) w.take[i].add(t); });
    mirror = w.take;
  }
  const got = yield* C.cut(holes, vols, bay ? [] : both(clear, framed ? 0.1 : clear), near, expected * 0.25, mirror);
  const made = got.parts.length ? 'cut' : 'stand-in';

  const back = d.cut || bay ? skin : behind(got.parts, side, s, skin, thick - 0.012);
  const P = (z: number, y: number, inward: number): P3 => [side * ((inward > 0.035 ? back(z, y) : skin(z, y)) - inward + (made === 'stand-in' ? 0.012 : 0)), y, z];
  const leaf = new MeshBuilder(), frame = new MeshBuilder(), coat = new Coat(got.parts);
  yield;
  yield* coat.fill(side, skin);
  const h = s.belt - s.y0, rest = s.belt - Math.min(0.24, h * 0.4);
  const panels: [ZY[], number, boolean][] = upper ? [[lower, thick, false], [upper, upperThick, framed]] : [[lower, thick, false]];

  for (const [poly, depth, glass] of panels) {
    if (!glass) {
      if (edge && poly === lower) sliced(leaf, pieces, (z, y) => P(z, y, depth), -side);
      else sheet(leaf, poly, (z, y) => P(z, y, depth), -side, (t) => (!bay && poly === lower && t < 0.25 ? DEEP : LINING));
      if (made === 'stand-in') sheet(leaf, poly, (z, y) => P(z, y, 0), side, () => M.paint);
    }
    const lip = glass ? 0.03 : 0.015;
    for (let i = 0; i < poly.length; i++) {
      const [za, ya] = poly[i], [zb, yb] = poly[(i + 1) % poly.length];
      if (upper && !framed && Math.abs(ya - s.belt) < 1e-6 && Math.abs(yb - s.belt) < 1e-6) continue;
      if (framed && poly === lower && Math.abs(ya - s.belt) < 1e-6 && Math.abs(yb - s.belt) < 1e-6) {
        for (let j = 0; j < 6; j++) {
          const u = mix(za, zb, j / 6), w = mix(za, zb, (j + 1) / 6);
          quad(leaf, [P(u, ya, 0.004), P(w, ya, 0.004), P(w, ya, depth), P(u, ya, depth)], [0, 1, 0], TRIM);
        }
        continue;
      }
      const l = Math.hypot(zb - za, yb - ya);
      if (l < 1e-3) continue;
      const nz = (yb - ya) / l, ny = -(zb - za) / l, n = Math.max(1, Math.ceil(l / 0.1));
      const off = (q: ZY, by: number, inward: number) => P(q[0] + nz * by, q[1] + ny * by, inward);
      yield;
      for (let j = 0; j < n; j++) {
        if (j % 6 === 5) yield;
        const A: ZY = [mix(za, zb, j / n), mix(ya, yb, j / n)], B: ZY = [mix(za, zb, (j + 1) / n), mix(ya, yb, (j + 1) / n)];
        const wall: Quad = [off(A, 0, 0.003), off(B, 0, 0.003), off(B, 0, depth), off(A, 0, depth)];
        const near: ZY = [(A[0] + B[0]) / 2 - nz * 0.06, (A[1] + B[1]) / 2 - ny * 0.06];
        if (glass || !coat.quad(wall, [0, ny, nz], near)) quad(leaf, wall, [0, ny, nz], glass ? M.gloss : M.paintDark);
        if (glass) {
          quad(leaf, [off(A, 0, depth), off(B, 0, depth), off(B, -lip, depth), off(A, -lip, depth)], [-side, 0, 0], M.gloss);
          quad(leaf, [off(A, 0, 0.005), off(B, 0, 0.005), off(B, -lip, 0.005), off(A, -lip, 0.005)], [side, 0, 0], M.gloss);
          quad(leaf, [off(A, -lip, 0.005), off(B, -lip, 0.005), off(B, -lip, depth), off(A, -lip, depth)], [0, -ny, -nz], M.gloss);
        }
        if (made === 'cut' && !(framed && glass && Math.abs(ya - s.belt) < 1e-6 && Math.abs(yb - s.belt) < 1e-6)) {
          const back = glass ? 0.1 : clear + 0.02;
          quad(frame, [off(A, 0.003, 0.003), off(B, 0.003, 0.003), off(B, 0.003, back), off(A, 0.003, back)], [0, -ny, -nz], glass ? M.rubber : WALL);
        }
      }
    }
  }
  yield;
  if (!bay && len > 0.4) {
    const x = side * (Math.min(back(zm, rest), back(zm + 0.2, rest)) - thick);
    leaf.box(x - side * 0.02, rest, zm + 0.04, 0.06, 0.055, len * 0.5, TRIM, 0.018);
    leaf.box(side * (back(zm - len * 0.15, rest + 0.12) - thick - 0.006), rest + Math.min(0.12, (s.belt - rest) * 0.5), zm - len * 0.15, 0.02, 0.035, 0.12, M.alloy);
    if (made === 'stand-in') leaf.box(side * (skin(s.z1 - 0.18, s.belt - 0.12) + 0.02), s.belt - 0.12, s.z1 - 0.18, 0.02, 0.03, 0.14, M.black);
  }

  yield;
  if (made === 'stand-in') for (const [poly] of panels) sheet(frame, poly, (z, y) => [side * (skin(z, y) + 0.006), y, z], side, () => DEEP);
  else if (d.cut && m.key === 'firetruck') cabin('shallow', d, s, frame, inside);
  else cabin(bay ? 'bay' : !(d.cut && d.slide) && C.parts.some((p) => p.glass) ? 'open' : d.cut && d.slide ? 'hold' : 'fill', d, s, frame, inside);

  yield;
  const dressed: Part[] = [];
  for (let i = 0; i < got.parts.length; i++) { dressed.push(coat.merge(i, got.parts[i])); yield; }
  dressed.push({ geo: leaf.build(), skin: null });
  yield;
  const moving = gather(dressed);
  yield;
  const hx = side * (skin(s.z0 + 0.05, ym) - 0.05);
  return { swing: [swingOf(d, moving, hx, s.z0, d.angle, thick)], frame: frame.count ? [{ geo: frame.build(), skin: null }] : [], made, area: made === 'cut' ? got.area : expected };
}

type Quad = [P3, P3, P3, P3];
const winds = (a: P3, b: P3, c: P3, n: P3) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
};
function quad(b: MeshBuilder, [p, q, r, t]: Quad, n: P3, m: Mat) { if (winds(p, q, r, n)) b.quad(p, q, r, t, m); else b.quad(p, t, r, q, m); }

function sheet(b: MeshBuilder, poly: ZY[], P: (z: number, y: number) => P3, dir: number, pick: (t: number) => Mat) {
  const n = poly.length, bot = poly.slice(0, n - 2), [tr, tl] = poly.slice(n - 2), lo = bot[0][0], hi = bot[n - 3][0];
  const zs: number[] = [lo];
  for (let i = 1; i < bot.length; i++) {
    const k = Math.max(1, Math.ceil((bot[i][0] - bot[i - 1][0]) / 0.2));
    for (let j = 1; j <= k; j++) zs.push(mix(bot[i - 1][0], bot[i][0], j / k));
  }
  const foot = (z: number) => {
    for (let i = 1; i < bot.length; i++) if (z <= bot[i][0] + 1e-9) return mix(bot[i - 1][1], bot[i][1], clamp((z - bot[i - 1][0]) / (bot[i][0] - bot[i - 1][0] || 1), 0, 1));
    return bot[0][1];
  };
  const R = 4, grid = Array.from({ length: R + 1 }, (_, r) => zs.map((z) => { const u = (z - lo) / (hi - lo); return P(mix(z, mix(tl[0], tr[0], u), r / R), mix(foot(z), tr[1], r / R)); }));
  b.grid(grid, (r) => pick((r + 0.5) / R), { flip: dir < 0 });
}

class Coat {
  private soups: (Soup | undefined)[] = [];
  private parts: Part[];
  private key = (z: number, y: number) => (Math.floor(z * 10) + 500) * 200 + Math.floor(y * 10) + 50;
  private cells = new Map<number, number[]>();
  private all: number[] = [];

  constructor(parts: Part[]) { this.parts = parts; }

  *fill(side: number, skin: (z: number, y: number) => number): Steps {
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k];
      if (p.glass || p.skin?.alphaTest) continue;
      const b = bufOf(p.geo), I = idxOf(p.geo);
      for (let t = 0, e; t < I.length; t = e) { e = Math.min(I.length, t + 3 * pace(1000)); this.fillSome(k, b, I, t, e, side, skin); yield; }
    }
  }
  private fillSome(k: number, b: Float32Array, I: ArrayLike<number>, from: number, to: number, side: number, skin: (z: number, y: number) => number) {
  for (let t = from; t < to; t += 3) {
    const A = I[t] * S, B = I[t + 1] * S, D = I[t + 2] * S;
    if (b[A + 3] * side < 0.6 || (b[A + 12] % 16) !== 0) continue;
    const x = ((b[A] + b[B] + b[D]) / 3) * side;
    if (x < skin(b[A + 2], b[A + 1]) - 0.08) continue;
    const i = this.all.push(k, t) - 2;
    const z0 = Math.min(b[A + 2], b[B + 2], b[D + 2]), z1 = Math.max(b[A + 2], b[B + 2], b[D + 2]), y0 = Math.min(b[A + 1], b[B + 1], b[D + 1]), y1 = Math.max(b[A + 1], b[B + 1], b[D + 1]);
    for (let z = Math.floor(z0 * 10); z <= Math.floor(z1 * 10); z++) for (let y = Math.floor(y0 * 10); y <= Math.floor(y1 * 10); y++) {
      const c = (z + 500) * 200 + y + 50, l = this.cells.get(c);
      if (l) l.push(i); else this.cells.set(c, [i]);
    }
  }
  }
  private sample(z: number, y: number) {
    const cell = this.cells.get(this.key(z, y));
    if (!cell) return null;
    let part = -1, far = -Infinity, painted = false, sv = 0, tu = 0, at0 = 0;
    for (let j = 0; j < cell.length; j++) {
      const i = cell[j], k = this.all[i], t = this.all[i + 1], g = this.parts[k].geo, b = bufOf(g), I = idxOf(g), A = I[t] * S, B = I[t + 1] * S, D = I[t + 2] * S;
      const ez = b[B + 2] - b[A + 2], ey = b[B + 1] - b[A + 1], fz = b[D + 2] - b[A + 2], fy = b[D + 1] - b[A + 1], det = ez * fy - fz * ey;
      if (Math.abs(det) < 1e-9) continue;
      const pz = z - b[A + 2], py = y - b[A + 1], u = (pz * fy - fz * py) / det, w = (ez * py - pz * ey) / det;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const x = Math.abs(b[A] + (b[B] - b[A]) * u + (b[D] - b[A]) * w), paint = b[A + 11] > 1.5;
      if (x + (paint ? 0.03 : 0) < far + (painted ? 0.03 : 0)) continue;
      far = x; painted = paint; part = k; at0 = A;
      tu = b[A + 13] + (b[B + 13] - b[A + 13]) * u + (b[D + 13] - b[A + 13]) * w;
      sv = b[A + 14] + (b[B + 14] - b[A + 14]) * u + (b[D + 14] - b[A + 14]) * w;
    }
    if (part < 0) return null;
    const best = Array.from(bufOf(this.parts[part].geo).subarray(at0, at0 + S));
    best[13] = tu; best[14] = sv;
    return { v: best, part };
  }
  quad(q: Quad, n: P3, [z, y]: ZY) {
    const s = this.sample(z, y);
    if (!s) return false;
    const soup = (this.soups[s.part] ??= new Soup());
    const vs = (winds(q[0], q[1], q[2], n) ? q : [q[0], q[3], q[2], q[1]]).map((p) => { const v = s.v.slice(); v.splice(0, 8, ...p, ...n, v[6] * 0.8, v[7] * 0.8); v[8] *= 0.8; return v; });
    soup.poly(vs);
    return true;
  }
  merge(k: number, p: Part): Part {
    const s = this.soups[k];
    if (!s) return p;
    const a = bufOf(p.geo), I = idxOf(p.geo), buf = new Float32Array(a.length + s.n * S), base = a.length / S;
    buf.set(a); buf.set(s.buf.subarray(0, s.n * S), a.length);
    const idx = buf.length / S > 65535 ? new Uint32Array(I.length + s.idx.length) : new Uint16Array(I.length + s.idx.length);
    idx.set(I);
    for (let i = 0; i < s.idx.length; i++) idx[I.length + i] = s.idx[i] + base;
    return { ...p, geo: vehicleGeometry(buf, idx) };
  }
}

function cabin(how: 'open' | 'fill' | 'hold' | 'shallow' | 'bay', d: DoorPlan, s: Shape, b: MeshBuilder, inside: number) {
  const side = d.side, [cx, cy, cz] = d.seat;
  const z0 = Math.min(s.z0, s.a0, s.a1) - 0.08, z1 = Math.max(s.z1, s.b0, s.b1) + 0.08, y0 = s.y0 - 0.02, y1 = s.y1 + 0.04;
  const box = (x0: number, x1: number, top: number, front: number, back: number, mat: Mat) => {
    const X0 = side * x0, X1 = side * x1;
    quad(b, [[X1, y0, front], [X1, y0, back], [X1, top, back], [X1, top, front]], [side, 0, 0], mat);
    quad(b, [[X0, y0, front], [X0, y0, back], [X1, y0, back], [X1, y0, front]], [0, 1, 0], DEEP);
    quad(b, [[X0, top, front], [X0, top, back], [X1, top, back], [X1, top, front]], [0, -1, 0], mat);
    quad(b, [[X0, y0, front], [X1, y0, front], [X1, top, front], [X0, top, front]], [0, 0, 1], mat);
    quad(b, [[X0, y0, back], [X1, y0, back], [X1, top, back], [X0, top, back]], [0, 0, -1], mat);
  };
  const x0 = inside + 0.08;
  if (how === 'bay') { box(x0, inside - 0.2, s.y1, s.z0, s.z1, WALL); return; }
  if (how === 'shallow') { box(x0, inside - 0.1, s.belt, s.z0 - 0.02, s.z1 + 0.02, WALL); return; }
  if (how === 'open') {
    box(x0, -inside + 0.05, s.belt - 0.03, z0 - 0.1, z1 + 0.05, DEEP);
    return;
  }
  const x1 = d.slide ? -inside + 0.05 : 0;
  box(x0, x1, s.glazed ? s.belt : y1, z0 - 0.1, z1, WALL);
  if (s.glazed) {
    quad(b, [[side * x1, s.belt, z0 - 0.1], [side * x1, s.belt, z1], [side * x1, y1, z1], [side * x1, y1, z0 - 0.1]], [side, 0, 0], WALL);
  }
  if (how === 'hold') return;
  const w = clamp(inside - 0.1, 0.3, 0.46), seatX = side * Math.min(Math.max(Math.abs(cx), w / 2 + 0.02), inside - w / 2);
  const sz = clamp(cz, s.z0 + 0.35, s.z1 - 0.2), sy = clamp(cy, s.y0 + 0.15, s.belt - 0.1), tall = clamp(y1 - sy - 0.12, 0.2, 0.58);
  b.box(seatX, sy - 0.1, sz - 0.05, w, 0.12, 0.48, CHAIR, 0.04);
  b.with(at(seatX, sy + tall / 2 - 0.06, sz + 0.2, 0.15), () => b.box(0, 0, 0, w, tall, 0.11, CHAIR, 0.04));
}
