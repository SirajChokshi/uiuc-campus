
import { doorway } from '../core/hillclimb/walkin-view-hooks.ts';
import { hingeAt, refitOf } from '../modules/interiors/hillclimb/walkin-dh-frame-leaf.ts';
import type { Any } from './api.ts';
import { Ahead } from './dxleaf-ahead.ts';
import { FOLD, Fold, foldAt, folded } from './dxleaf-fold.ts';
import { funnel, guide, keep, slabsOf, Told, wayBetween, type Slab, type Way } from './dxleaf-guide.ts';
import { Hang } from './dxleaf-hang.ts';
import { roomOf } from './dxleaf-room.ts';
import { aroundOf, Shade, TUNE } from './dxleaf-shade.ts';
import { Swing, type Plan, type Shape, type V3 } from './dxleaf-swing.ts';

export interface DriveStats { hurried: number; late: number; doors: number; waited: number; guided: number; shaded: number; folded: number; turned: number; pushed: number; kb: number; mode: string; unled: number; rehung: number }

interface Live {
  now: Any; swing: Swing; pinned: boolean; ways: (Way | null)[]; slabs?: Slab[]; shade: Shade | null; folded: Shade | null; half: number | undefined; narrow: number | undefined;
  fold: Fold | null; shape: Shape; free: Any; was: { inn: number[]; out: number[] }; folds: boolean[];
  turned: number; pushed: number; late: number; hang: Hang; began: boolean; asked: boolean;
}

const ENDS = 6;

const seg = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => {
  const sx = bx - ax, sz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz || 1)));
  return Math.hypot(x - ax - sx * t, z - az - sz * t);
};
const at: number[] = [];

export class Drive {
  live: Live | null = null;
  seen: Any = null;
  marks = true;
  private told = new Told();
  readonly tune = TUNE;
  private on: () => boolean;
  private stats: DriveStats;
  private w: Any = null;
  private pinned = () => false;
  private part: Any = null;
  private ahead: Ahead;
  private ready: { rig: Any; fold: Fold; shade: Shade } | null = null;
  private idle = 0;

  constructor(on: () => boolean, stats: DriveStats) {
    this.on = on; this.stats = stats;
    this.ahead = new Ahead(on, () => this.part, (rig, d, load, inside) => this.prepare(rig, d, load, inside), stats);
  }

  private prepare(rig: Any, d: Any, load: Any, inside: boolean) {
    this.idle = 0;
    this.warm();
    if (this.ready?.rig === rig) return;
    this.release();
    if (rig.F.kind !== 'swing') return;
    const free = { inn: rig.F.leaves.map((l: Any) => l.turnIn ?? 1.5), out: rig.F.leaves.map((l: Any) => l.turnOut ?? 1.5) };
    const R = roomOf({ rig, c: { door: d, load }, m: { free, only: 0 } });
    if (!(inside ? R.foldOut : R.foldIn)) return;
    try {
      const fold = new Fold(rig);
      this.ready = { rig, fold, shade: new Shade(rig, fold.twins) };
      this.stats.kb = Math.round((fold.bytes + this.ready.shade.bytes) / 1024);
    } catch (e) { console.warn('[dxleaf]', e); this.stats.unled++; }
  }

  private release() {
    if (!this.ready) return;
    this.ready.fold.dispose();
    this.ready = null;
    if (!this.live) this.stats.kb = 0;
  }

  join(w: Any) {
    if (this.w === w || !Array.isArray(w?.parts)) return !!this.w;
    const part = w.parts.find((p: Any) => typeof p?.leaves === 'function' && typeof p.pin === 'function');
    if (!part) return false;
    this.w = w; this.part = part;
    this.ahead.join(w);
    const tick = part.tick;
    part.tick = (dt: number) => { if (this.live && w.now !== this.live.now.c) { this.end(); this.seen = null; } if (this.ready && ((this.idle += dt) > 3 || !this.on())) this.release(); return tick?.(dt); };
    const { leaves, pin, lingers, closed, rest, update, crossed } = part;
    part.update = (c: Any, dt: number) => {
      update?.(c, dt);
      const L = this.live;
      if (!L || L.now.c !== c) return;
      if (L.asked && !L.now.rig.hung) L.swing.missed();
      L.hang.keep();
    };
    part.crossed = (c: Any) => {
      crossed?.(c);
      const L = this.live;
      if (L && L.now.c === c) { L.hang.keep(); if (!L.now.rig.hung || L.now.rig.k < 1) part.update(c, 0); }
    };
    let pinned = false;
    part.pin = (k: number | null, side?: number) => { pinned = k !== null; if (this.live) this.live.pinned = pinned; return pin(k, side); };
    this.pinned = () => pinned;
    part.leaves = () => { const l = leaves(); if (l && this.live) l.pose = this.live.now.rig.hung ? this.live.now.rig.k : 0; return l; };
    part.lingers = (c: Any, left = Infinity) => {
      const L = this.live;
      if (!L || L.now.c !== c || !this.on()) return lingers?.(c, left) ?? false;
      if (left <= 0 && L.now.intent) L.now.intent.spent = true;
      const on = L.swing.k > 0 && L.now.rig.hung && !L.pinned;
      if (on) this.stats.waited++;
      return on;
    };
    part.closed = (c: Any) => {
      if (this.live?.now.c === c) this.end();
      if (this.seen?.c === c) this.seen = null;
      return closed?.(c);
    };
    part.rest = () => { this.end(); this.release(); this.ahead.rest(); this.seen = null; return rest?.(); };
    return true;
  }

  private end() {
    const L = this.live;
    this.live = null; this.told.drop();
    this.stats.mode = 'shut'; this.stats.kb = 0;
    if (!L) return;
    L.shade?.pose(0, 0, []);
    L.fold?.dispose();
    L.hang.dispose();
    const way = L.now.way;
    if (way && L.narrow !== undefined && way.half === L.narrow) way.half = L.half;
    const rig = L.now.rig;
    if (L.now.m.free === L.free) { rig.turnIn.splice(0, rig.turnIn.length, ...L.was.inn); rig.turnOut.splice(0, rig.turnOut.length, ...L.was.out); }
  }

  get reach() { const L = this.live; return L && L.swing.side > 0 && L.swing.k > 0 ? L.swing.reachOf(1) * 0.5 : 0; }
  keep() { this.live?.hang.keep(); }
  body: Any = null;
  warm: () => void = () => {};

  lead(gate: Any, view?: Any) {
    if (typeof gate?.route !== 'function') return;
    const out = { f: null as Any, way: null as unknown as Way, top: 0 };
    const now = () => {
      const L = this.live;
      if (!L || !this.on()) return null;
      const side = L.swing.side || (L.now.c.inside ? 1 : -1);
      if (L.swing.k <= 0 && L.now.intent?.passed) return null;
      const way = this.way(L, side);
      if (!way) return null;
      out.f = L.shape.f; out.way = way; out.top = Math.max(L.now.e.opening.top, L.shape.f.y + (L.now.rig.raised?.L.head ?? 0));
      return out;
    };
    guide(gate, now, () => { this.stats.guided++; });
    if (view) keep(view, now, () => { this.stats.guided++; });
  }

  narrowed(way: unknown) {
    const L = this.live;
    return !!L && this.on() && L.now.way === way && L.narrow !== undefined && L.now.way.half === L.narrow && L.narrow < L.half!;
  }

  clear(e: { x: number; z: number }, b: { x: number; z: number }) {
    const L = this.live;
    if (!L || !this.on() || L.swing.k <= 0) return;
    const way = this.way(L, L.swing.side || (L.now.c.inside ? 1 : -1));
    if (!way) return;
    const f = L.shape.f, a = (e.x - f.x) * f.nx + (e.z - f.z) * f.nz;
    if (a < way.a0 - 0.3 || a > way.a1 + 0.3) return;
    const k = funnel(way, (e.z - f.z) * f.nx - (e.x - f.x) * f.nz, a, (b.z - f.z) * f.nx - (b.x - f.x) * f.nz, (b.x - f.x) * f.nx + (b.z - f.z) * f.nz, way.a0, way.a1);
    e.x -= f.nz * k; e.z += f.nx * k;
  }

  private way(L: Live, side: number) {
    const rig = L.now.rig, i = side < 0 ? 0 : 1, F = L.shape;
    if (L.ways[i] === undefined) L.ways[i] = F.kind === 'swing' ? wayBetween(F, side, i ? rig.turnOut : rig.turnIn, L.folds[i]) : { s0: F.s0, s1: F.s1, a0: F.a - 0.1, a1: F.a + 0.1 };
    return L.ways[i];
  }

  private narrow(L: Live) {
    const { now } = L, way = now.way, d = now.c.door, f = L.shape.f;
    if (!way || L.shape.kind !== 'swing' || d.how === 'lead') return;
    const off = (d.at.z - f.z) * f.nx - (d.at.x - f.x) * f.nz;
    let room = Infinity;
    for (const side of [-1, 1]) { const q = this.way(L, side); if (q) room = Math.min(room, off - q.s0 - 0.36, q.s1 - off - 0.36); }
    if (room === Infinity) return;
    if (L.half === undefined) L.half = way.half;
    way.half = L.narrow = Math.min(L.half!, Math.max(0.05, room));
  }

  private cut(L: Live) {
    if (L.fold) return true;
    const rig = L.now.rig;
    try {
      if (this.ready && this.ready.rig === rig) { L.fold = this.ready.fold; L.folded = this.ready.shade; this.ready = null; L.fold!.adopt(L.hang.syncOf, L.hang.dropOf); }
      else { L.fold = new Fold(rig); L.folded = new Shade(rig, L.fold.twins); }
      if (L.shade) L.folded!.around = L.shade.around;
      L.fold.inn = L.folds[0]; L.fold.out = L.folds[1];
      this.stats.folded++;
      this.stats.kb = Math.round((L.fold.bytes + (L.shade?.bytes ?? 0) + L.folded!.bytes) / 1024);
      return true;
    } catch (e) { console.warn('[dxleaf]', e); this.stats.unled++; return false; }
  }

  private fit(L: Live) {
    const { rig, m } = L.now, R = roomOf(L.now), F = rig.F, fit = refitOf(F, rig.seat);
    L.free = m.free; L.was = { inn: [...rig.turnIn], out: [...rig.turnOut] };
    L.ways = []; L.slabs = undefined;
    L.folds = [R.foldIn, R.foldOut];
    if (L.folds[L.now.c.inside ? 1 : 0] && !this.cut(L)) L.folds = [false, false];
    if (L.fold) { L.fold.inn = L.folds[0]; L.fold.out = L.folds[1]; }
    rig.turnIn.splice(0, rig.turnIn.length, ...R.inn.map((v) => (L.folds[0] ? FOLD : v)));
    rig.turnOut.splice(0, rig.turnOut.length, ...R.out.map((v) => (L.folds[1] ? FOLD : v)));
    const leaves: Plan[] = F.leaves.map((l: Plan, i: number) => {
      if (!fit) return l;
      const h = hingeAt(F, fit, i), w = (l.s1 - l.s0) * fit.k;
      return l.side < 0 ? { s0: h, s1: h + w, side: l.side } : { s0: h - w, s1: h, side: l.side };
    });
    Object.assign(L.shape, { leaves, s0: Math.min(...leaves.map((l) => l.s0)), s1: Math.max(...leaves.map((l) => l.s1)) });
    const wide = Math.max(...leaves.map((l) => l.s1 - l.s0)), half = F.half ?? 0.03;
    L.swing.reachOf = (side) => (F.kind === 'slide' ? 0.3 : L.folds[side < 0 ? 0 : 1] ? wide / 2 : wide);
    L.swing.gapOf = L.folds[0] || L.folds[1] ? (i, k, side, s, a) => {
      const l = leaves[i];
      if (L.folds[side < 0 ? 0 : 1]) {
        folded(l, half, side, foldAt(k), at);
        return Math.min(seg(at[0], at[1], at[2], at[3], s, a), seg(at[2], at[3], at[4], at[5], s, a)) - half;
      }
      const h = l.side < 0 ? l.s0 : l.s1, w = l.s1 - l.s0, th = (side < 0 ? rig.turnIn : rig.turnOut)[i] * k;
      return seg(h, 0, h - l.side * w * Math.cos(th), side * w * Math.sin(th), s, a) - half;
    } : null;
    this.narrow(L);
    this.stats.kb = Math.round(((L.fold?.bytes ?? 0) + (L.shade?.bytes ?? 0) + (L.folded?.bytes ?? 0)) / 1024);
  }

  take(now: Any, w: Any) {
    this.end();
    this.seen = now;
    if (!this.on() || !this.join(w) || !now?.intent) return;
    const { m, rig } = now, was = m.step.bind(m), F = rig.F;
    const shape: Shape = { f: F.f, s0: F.s0, s1: F.s1, a: F.a, half: F.half, y1: F.y1, kind: F.kind, swing: F.swing, leaves: F.leaves };
    const swing = new Swing(shape, m.free, (side) => (side < 0 ? rig.turnIn : rig.turnOut));
    const early = this.ready && this.ready.rig === rig ? this.ready.fold : null;
    if (early) rig.drop = early.was.drop;
    const hang = new Hang(rig, early ? early.was.sync : rig.sync, w.ctx?.renderer, () => L.fold?.fars ?? [], this.stats);
    early?.adopt(hang.syncOf, hang.dropOf);
    const L: Live = (this.live = { now, swing, pinned: this.pinned(), ways: [], shade: null, folded: null, half: undefined, narrow: undefined, fold: null, shape, free: null, was: { inn: [], out: [] }, folds: [false, false], turned: 0, pushed: 0, late: 0, hang, began: !!now.c.inside, asked: false });
    try {
      L.shade = new Shade(rig);
      L.shade.around = aroundOf(now.c.load?.light, w.ctx?.services?.env, now.c.door);
      this.stats.shaded += L.shade.count;
    } catch (e) { console.warn('[dxleaf]', e); }
    this.fit(L);
    this.release();
    this.ahead.rest();
    this.stats.doors++;
    const body: V3 = { x: 0, y: 0, z: 0 }, f = F.f;
    m.step = (dt: number, drive: number, x: number, y: number, z: number, led = false, far = 0, I?: Any) => {
      if (!this.on() || !I || this.live !== L) { if (this.live === L) { this.end(); m.step = was; now.k = -1; } return was(dt, drive, x, y, z, led, far, I); }
      if (m.free !== L.free) this.fit(L);
      if (L.pinned) swing.set(m.open, m.side);
      swing.free = m.free;
      body.x = x; body.y = y; body.z = z;
      const pl = w.ctx?.services?.player, v = pl?.velocity, way = now.way, d = now.c.door;
      const pace = v ? Math.hypot(v.x, v.z) : 0;
      const k = swing.step(dt, {
        pace: Math.max(pace, pl?.wishSpeed ?? 0), va: v ? v.x * f.nx + v.z * f.nz : 0, armed: !!way?.armed, inside: !!now.c.inside, began: L.began,
        drive, body, eye: I.eye, led, held: I.held, passed: I.passed, spent: !!I.spent, unseen: !now.c.inside && !I.passed && (!doorway.live || doorway.view?.live === false),
        room: way ? ENDS + Math.max(way.in, way.out) - Math.hypot(x - d.at.x, z - d.at.z) : Infinity,
      });
      this.stats.turned += swing.turned - L.turned; this.stats.pushed += swing.pushed - L.pushed;
      this.stats.late += swing.late - L.late;
      L.turned = swing.turned; L.pushed = swing.pushed; L.late = swing.late;
      this.stats.mode = k <= 0 ? 'shut' : k >= 1 ? 'open' : swing.want && !swing.turning ? 'opening' : 'shutting';
      if (swing.side < 0 && k > 0 && rig.hung && now.c.inside && F.kind === 'swing') this.told.set(pl?.cam?.indoorCam?.space?.leaves, (L.slabs ??= slabsOf({ ...shape, y0: F.y0, y1: F.y1 }, -1, rig.turnIn, L.folds[0])));
      else this.told.drop();
      if (k > 0 && !L.fold && L.folds[swing.side < 0 ? 0 : 1] && !this.cut(L)) { L.folds = [false, false]; L.ways = []; }
      if (L.folds[swing.side < 0 ? 0 : 1]) L.folded?.pose(foldAt(k) / FOLD, swing.side, swing.side < 0 ? rig.turnIn : rig.turnOut);
      else L.shade?.pose(k, swing.side, swing.side < 0 ? rig.turnIn : rig.turnOut);
      L.asked = k > 0;
      m.open = k; m.side = swing.side; m.eased = swing.eased; m.want = swing.want;
      return k;
    };
  }
}
