
import { setWay, wayIn, type Way as Shared } from '../../../core/hillclimb/walkin-way.ts';
import { inner, levelAt, type Sides } from './inwalk-level.ts';
import type { Guide } from '../hillclimb/walkin-fit-way.ts';
import type { Guide as Across } from '../hillclimb/walkin-shells-way.ts';

export interface V3 { x: number; y: number; z: number }
export interface Half { x: number; y: number; z: number; nx: number; nz: number; reach: number;   lean?: number;   moved?: number }

export interface Way extends Shared {
  nx: number; nz: number;
  halfOut: number; halfIn: number;
  armed: boolean; held: boolean;
  side: number;
  limp: boolean;
  levels?: Sides;
  span: boolean;
  pace: number;
  passes: true;
  deep?: boolean;
  guide?: Guide;
  across?: Across;
}

export interface Walker { feet: V3; vel: V3; grounded: boolean; floor: unknown; landed?: number; gravity?: number | null; carry(p: V3): void; step?(dt: number): void; floorAt?(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null }

export const PAST = 0.15;
export const CLEAR_IN = 0.15, CLEAR_OUT = 0.2;
const MOUTH = 0.6, CATCH = 0.5, GUIDED = 4.4, HEADROOM = 0.4, OFF = 0.05, SLIDE = 2.5;

export const depth = (h: Half, x: number, z: number) => (x - h.x) * h.nx + (z - h.z) * h.nz;
export const aside = (h: Half, x: number, z: number) => (z - h.z) * h.nx - (x - h.x) * h.nz;
export const pointAt = (h: Half, t: number, y = h.y, s = 0): V3 => ({ x: h.x + h.nx * t - h.nz * s, y, z: h.z + h.nz * t + h.nx * s });

const MEET = 0.12, APART = 0.12;

export function turns(out: Half, w: Way) {
  const wall = (out.x - w.m.x) * w.nx + (out.z - w.m.z) * w.nz;
  const enter = Math.min(Math.max(0, wall) + MEET, w.out - 0.4), leave = Math.max(Math.min(0, wall) - MEET, 0.4 - w.in);
  return { in: Math.max(Math.min(-CLEAR_IN, leave - APART), 0.25 - w.in), out: Math.min(Math.max(PAST + 0.05, wall + CLEAR_OUT, enter + APART), w.out - 0.25), wall, enter, leave };
}

export function skip(w: Way, b: Walker, t: number): V3 {
  const f = b.feet, q = onWay(w, f.x, f.z), lim = width(w, t);
  const to = pointOn(w, t, middle(w, t) + Math.max(-lim, Math.min(lim, q.s - middle(w, q.t))));
  const by = { x: to.x - f.x, y: to.y - f.y, z: to.z - f.z };
  b.carry(to);
  b.grounded = true; b.vel.y = 0; b.floor = null;
  return by;
}

export function lay(out: Half, inn: Half, half: number, endY = out.y, stepped = false): Way {
  const a = pointAt(out, out.reach, endY), b = pointAt(inn, -inn.reach, inn.y, inn.lean ?? 0);
  const o = Math.max(0.6, depth(inn, a.x, a.z)), lean = Math.abs(aside(inn, a.x, a.z)), rise = stepped ? 0 : Math.abs(inn.y - out.y);
  const bent = lean > 0.4 || rise > 0.5 || !!inn.lean, slow = lean > 1.2 || rise > 1;
  const k = o / (o + inn.reach);
  return { a, m: { x: inn.x, y: endY + (inn.y - endY) * k, z: inn.z }, b, nx: inn.nx, nz: inn.nz, half: bent ? Math.min(half, 0.2) : half, halfOut: half, halfIn: inn.lean ? 0.1 : half,
    out: o, in: inn.reach, open: false, armed: false, held: false, limp: false, span: lean > 0.2, side: 1, pace: slow ? GUIDED - 1 : bent ? GUIDED : Infinity, passes: true };
}

export function onWay(w: Way, x: number, z: number) { const dx = x - w.m.x, dz = z - w.m.z; return { t: dx * w.nx + dz * w.nz, s: dz * w.nx - dx * w.nz }; }
const share = (w: Way, t: number) => { const e = t >= 0 ? w.a : w.b; return Math.min(1, Math.abs(t) / (Math.abs((e.x - w.m.x) * w.nx + (e.z - w.m.z) * w.nz) || 1)); };
export function middle(w: Way, t: number) { if (w.across) return w.across.middle(t); const e = t >= 0 ? w.a : w.b; return ((e.z - w.m.z) * w.nx - (e.x - w.m.x) * w.nz) * share(w, t); }
const width = (w: Way, t: number) => { const h = Math.max(0, w.half); return h + (Math.max(0, t >= 0 ? w.halfOut : w.halfIn) - h) * share(w, t); };
export function sight(w: Way, t: number, s: number, inside: boolean) {
  const skew = middle(w, w.out), mid = middle(w, Math.max(0, t));
  if (Math.abs(skew) < 0.2) return 0;
  if (inside) return -mid;
  if (t >= w.out) return 0;
  const k = 1 - Math.max(0, t) / w.out, off = s - mid, near = Math.max(0, Math.min(1, Math.abs(skew) + 1.5 - Math.abs(off)));
  return (skew - mid + (Math.max(-w.halfOut, Math.min(w.halfOut, off)) - off) * k) * near;
}
export function pointOn(w: Way, t: number, s: number, o: V3 = { x: 0, y: 0, z: 0 }) {
  const e = t >= 0 ? w.a : w.b;
  o.x = w.m.x + w.nx * t - w.nz * s; o.z = w.m.z + w.nz * t + w.nx * s; o.y = w.across ? w.across.height(t) : w.levels ? (w.side > 0 ? levelAt(w.levels.out, t) : w.levels.in ? levelAt(w.levels.in, t) : w.b.y) : w.m.y + (e.y - w.m.y) * share(w, t);
  return o;
}

const at: V3 = { x: 0, y: 0, z: 0 };

function settle(w: Way, b: Walker): number {
  if (!w.levels) return 0;
  if (w.side < 0 && b.floorAt) w.levels.in = inner(b as Required<Walker>, (t) => pointOn(w, t, middle(w, t)), -w.in, w.b.y);
  if (!w.held) return 0;
  const f = b.feet, y = pointOn(w, onWay(w, f.x, f.z).t, 0, at).y, by = y - f.y;
  if (Math.abs(by) < 1e-3) return 0;
  at.x = f.x; at.z = f.z;
  b.carry(at);
  b.grounded = true; b.vel.y = 0; b.floor = null;
  return by;
}

export function carry(w: Way, b: Walker, dt: number): boolean {
  if (w.guide) return w.guide.carry(w, b, dt);
  if (w.across) return w.across.carry(b, dt);
  const f = b.feet, v = b.vel, q = onWay(w, f.x, f.z), ground = pointOn(w, q.t, 0, at).y;
  if (Math.abs(f.y - w.m.y) > 1.5 && Math.abs(f.y - w.a.y) > 1 && Math.abs(f.y - w.b.y) > 1 && !(w.held && Math.abs(f.y - ground) < 1.5)) { w.held = false; return false; }
  let vt = v.x * w.nx + v.z * w.nz, vs = v.z * w.nx - v.x * w.nz;
  const c0 = middle(w, q.t), off = q.s - c0, edge = width(w, q.t);
  if (w.deep && w.side < 0) w.deep = false;
  if (w.held && (q.t > w.out + MOUTH + 0.5 || (q.t < -w.in - MOUTH - 0.5 && !w.deep) || Math.abs(off) > edge + 3.5)) w.held = false;
  if (!w.held) {
    if (!w.armed || w.limp) return false;
    const side = q.t >= 0 ? 1 : -1, end = side > 0 ? w.out : w.in, m = middle(w, side * end);
    const straight = w.span && side > 0 ? Math.abs(q.s - Math.max(Math.min(0, m), Math.min(Math.max(0, m), q.s))) : Math.abs(q.s - m);
    if (Math.abs(q.t) > end + MOUTH || Math.min(Math.abs(off), straight) > edge + CATCH) return false;
    if (-vt * side < 0.2 || f.y < ground - 0.8) return false;
    w.held = true;
  }
  const speed = Math.hypot(vt, vs);
  if (w.limp) { vt = w.side * SLIDE; vs = 0; }
  else if (speed > 0.3 && Math.abs(vt) / speed > 0.35 && Math.abs(off) >= edge - 0.02 && vs * off > 0) { vt = Math.sign(vt) * Math.max(Math.abs(vt), speed * 0.85); vs = 0; }
  if (Math.abs(vt) > w.pace) vt = Math.sign(vt) * w.pace;
  const t = q.t + vt * dt, c1 = middle(w, t), lim = width(w, t);
  let rel = q.s + vs * dt - c0;
  if (Math.abs(rel) > lim) {
    const was = Math.abs(off), pull = Math.max(1.5, Math.abs(vt) * Math.max(0.9, (was - lim) / Math.max(0.3, Math.abs(q.t))));
    rel = Math.sign(rel) * Math.max(lim, Math.min(Math.abs(rel), Math.max(was, lim)) - pull * dt);
  } else if (Math.abs(vt) > 0.5 && Math.abs(t) < Math.abs(q.t)) rel -= Math.sign(rel) * Math.min(Math.abs(rel), 0.25 * Math.abs(vt) * dt);
  pointOn(w, t, c1 + rel, at);
  if (!w.deep && (t > w.out + OFF - 1e-6 || t < -w.in - OFF + 1e-6) && Math.abs(t) > Math.abs(q.t)) w.held = false;

  const base = at.y;
  if (!b.grounded && !w.limp && (v.y > 0 || f.y > ground + 0.05)) {
    const y0 = v.y;
    v.y = Math.max(v.y - (b.gravity ?? 20) * dt, -45);
    let y = f.y + (y0 + v.y) * 0.5 * dt;
    if (y > base + HEADROOM) { y = Math.max(base + HEADROOM, Math.min(f.y, base + HEADROOM + 0.6)); if (v.y > 0) v.y = 0; }
    if (y > base) { at.y = y; b.carry(at); return true; }
    b.landed = Math.max(-v.y, 0.01);
  } else {
    const dy = base - f.y, most = Math.max(0.04, (1.2 + Math.abs(vt)) * dt);
    if (Math.abs(dy) > most && Math.abs(dy) < 1.2) at.y = f.y + Math.sign(dy) * most;
  }
  b.carry(at);
  b.grounded = true; v.y = 0; b.floor = null;
  return true;
}

export class Lane {
  private world: object;
  private body: Walker | null;
  private undo: (() => void) | null = null;
  way: Way | null = null;
  constructor(world: object, body: Walker | null = null) { this.world = world; this.body = body; }
  get taken() { const w = wayIn(this.world); return !!w && w !== this.way; }
  take(w: Way, inside: boolean) {
    if (this.taken) return false;
    this.way = w; w.held = false; w.deep = false; w.armed = false; w.limp = false; w.side = inside ? -1 : 1;
    setWay(this.world, w);
    if (!w.floor) this.hook();
    return true;
  }
  private hook() {
    const b = this.body;
    if (this.undo || typeof b?.step !== 'function') return;
    const own = Object.hasOwn(b, 'step'), step = b.step, lane = this;
    const run = (b.step = function (dt: number) {
      const w = lane.way;
      if (b.step === run && w && wayIn(lane.world) === w && carry(w, b, dt)) return;
      step.call(b, dt);
    });
    this.undo = () => { if (b.step !== run) return; if (own) b.step = step; else delete b.step; };
  }
  settle() { return this.way && this.body ? settle(this.way, this.body) : 0; }
  keep() { if (this.way && !wayIn(this.world)) setWay(this.world, this.way); }
  drop() {
    if (this.way && wayIn(this.world) === this.way) setWay(this.world, null);
    this.way = null;
    this.undo?.(); this.undo = null;
  }
}
