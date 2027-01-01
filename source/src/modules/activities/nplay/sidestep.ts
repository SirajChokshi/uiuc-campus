import type { XZ } from '../../../core/data.ts';
import type { Physics, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { Path } from '../graph.ts';

export interface Feel {
  sweep(a: XZ, b: XZ): number;
  touches(p: XZ): boolean;
}

const AHEAD = 6, SIDE = [0.7, 1.2, 1.8, 2.5, 3.3, 4.2, 5.5], DEEPEST = 14;
const BUDGET = 1.5;
const STALL = 90;

const beside = (path: Path, s: number, o: number): XZ => {
  const q = path.sample(s);
  return o ? [q.at[0] - q.dz * o, q.at[1] + q.dx * o] : q.at;
};

interface Bend { s0: number; o0: number; s1: number; o: number; s2: number; s3: number }

export class Sidestep {
  private bend: Bend | null = null;
  private next = -Infinity;
  private path: Path | null = null;
  private side = 1;

  private goal: XZ | null = null;
  private straight: Path | null = null;
  private reached = 0;
  private stalls = 0;

  reset() { this.bend = null; this.next = -Infinity; this.path = null; this.goal = null; this.straight = null; }

  along(feel: Feel, path: Path, s: number, end: number, here: XZ): XZ { return beside(path, s, this.offset(feel, path, s, end, here)); }

  toward(feel: Feel, here: XZ, goal: XZ): XZ | null {
    if (goal !== this.goal || !this.straight) {
      this.goal = goal; this.straight = new Path([{ at: [here[0], here[1]], width: 2 }, { at: goal, width: 2 }]);
      this.reached = 0; this.stalls = 0;
    }
    const path = this.straight, s = path.project(here).s;
    if (s >= path.length - 0.8 || this.stalls > STALL) { this.bend = null; this.stalls = STALL + 1; return null; }
    this.offset(feel, path, s, path.length, here);
    if (!this.bend) return null;
    if (s > this.reached + 0.2) { this.reached = s; this.stalls = 0; } else this.stalls++;
    const k = Math.min(path.length, s + 0.8);
    return beside(path, k, this.at(k));
  }

  private at(s: number) {
    const b = this.bend;
    if (!b) return 0;
    if (s <= b.s0) return b.o0;
    if (s < b.s1) return b.o0 + ((b.o - b.o0) * (s - b.s0)) / (b.s1 - b.s0);
    if (s <= b.s2) return b.o;
    if (s < b.s3) return b.o * (1 - (s - b.s2) / (b.s3 - b.s2));
    return 0;
  }

  offset(feel: Feel, path: Path, s: number, end: number, here: XZ) {
    if (path !== this.path) {
      const q = path.sample(s), o = (here[0] - q.at[0]) * -q.dz + (here[1] - q.at[1]) * q.dx;
      this.path = path; this.next = -Infinity;
      this.bend = Math.abs(o) > 0.3 && Math.abs(o) < 6 && Math.hypot(here[0] - q.at[0], here[1] - q.at[1]) < 6 ? { s0: s, o0: o, s1: s, o, s2: s, s3: Math.min(end, s + Math.max(1.5, Math.abs(o) * 1.5)) } : null;
    }
    if (this.bend && s >= this.bend.s3) this.bend = null;
    if (s >= this.next) { this.next = s + 1; this.look(feel, path, s, end); }
    return this.at(s);
  }

  private hit(feel: Feel, path: Path, from: number, to: number, off: (s: number) => number) {
    let a = beside(path, from, off(from));
    for (let s = from; s < to - 0.05; s += 2.5) {
      const e = Math.min(to, s + 2.5), b = beside(path, e, off(e)), d = feel.sweep(a, b);
      if (d < Infinity) return s + ((e - s) * d) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
      a = b;
    }
    return Infinity;
  }

  private look(feel: Feel, path: Path, s: number, end: number) {
    const stop = end - 1, to = Math.min(stop, s + AHEAD);
    if (to - s < 0.5) return;
    const now = this.at(s);
    const hit = this.hit(feel, path, s, to, (k) => this.at(k));
    if (hit === Infinity) return;
    let past = hit + 0.5;
    const limit = Math.min(stop, hit + DEEPEST);
    while (past < limit && (feel.touches(beside(path, past, 0)) || feel.touches(beside(path, Math.min(stop, past + 0.8), 0)))) past += 0.5;
    const open = past < limit;
    past = Math.min(past, limit);
    const first = now ? Math.sign(now) : this.side, old = this.bend, off = (m: number) => this.at(m);
    let half: Bend | null = null;
    const until = performance.now() + BUDGET;
    search: for (const w of SIDE) for (const k of [first, -first]) {
      if (w > 1 && performance.now() > until) break search;
      const o = w * k, ramp = Math.min(Math.max(0.4, hit - s), Math.max(1, Math.abs(o - now) * 1.4));
      const b: Bend = { s0: s, o0: now, s1: s + ramp, o, s2: Math.max(past, s + ramp), s3: 0 };
      b.s3 = Math.min(end, b.s2 + Math.max(1.5, w * 1.5));
      b.s2 = Math.max(b.s1, Math.min(b.s2, end - Math.min(1.5, w)));
      if (b.s3 - b.s2 < 0.5) continue;
      this.bend = b;
      if (this.hit(feel, path, s, b.s1, off) === Infinity && this.hit(feel, path, b.s1, b.s2, off) === Infinity) {
        if ((!open && b.s3 < end) || this.hit(feel, path, b.s2, b.s3, off) === Infinity) { this.side = k; return; }
        half ??= b;
      }
      this.bend = old;
      if (half && w > Math.abs(half.o) + 1.5) break search;
    }
    if (half) { this.bend = half; this.side = Math.sign(half.o); this.next = half.s1; return; }
    this.next = past + 0.5;
  }
}

const LOW = 0.55, HIGH = 1.4, ROOM = 0.32, CLIMB = 0.5;
const MASK = ((0xffff << 16) | (2 | 32)) >>> 0, FLOOR = ((0xffff << 16) | 3) >>> 0, FLAGS = 4 | 8;
const FLAT = { x: 0, y: 0, z: 0, w: 1 }, o = { x: 0, y: 0, z: 0 }, v = { x: 0, y: 0, z: 0 };
let shape: RAPIER.Shape | undefined, ray: RAPIER.Ray | undefined;

export function floorAt(ctx: Ctx, x: number, z: number, g: number, y = g) {
  const ph: Physics | undefined = ctx.physics;
  if (!ph?.world) return g;
  const down = (ray ??= new ph.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })), top = Math.max(g, y) + CLIMB;
  down.origin.x = x; down.origin.y = top; down.origin.z = z;
  const h = ph.world.castRay(down, top - g, true, FLAGS, FLOOR);
  return h && h.timeOfImpact > 0 ? Math.max(g, top - h.timeOfImpact) : g;
}

export class Surroundings implements Feel {
  y = 0;
  private ctx: Ctx;
  private ph: Physics;
  private body: RAPIER.Shape;
  private constructor(ctx: Ctx, ph: Physics) { this.ctx = ctx; this.ph = ph; this.body = (shape ??= new ph.R.Cylinder((HIGH - LOW) / 2, ROOM)); }
  static of(ctx: Ctx) { return ctx.physics?.world ? new Surroundings(ctx, ctx.physics) : null; }
  private last = 0;
  begin(y: number) { this.y = this.last = y; }
  private floor(p: XZ) {
    const g = this.ctx.services.world?.groundY(p[0], p[1], this.y);
    this.last = floorAt(this.ctx, p[0], p[1], g !== undefined && Number.isFinite(g) ? g : this.y, Math.max(this.y, this.last));
    return this.last + (LOW + HIGH) / 2;
  }
  touches(p: XZ) { o.x = p[0]; o.y = this.floor(p); o.z = p[1]; return !!this.ph.world.intersectionWithShape(o, FLAT, this.body, FLAGS, MASK); }
  sweep(a: XZ, b: XZ) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 0.02) return Infinity;
    const ya = this.floor(a), yb = this.floor(b), l = Math.hypot(d, yb - ya);
    o.x = a[0]; o.y = ya; o.z = a[1];
    v.x = (b[0] - a[0]) / l; v.y = (yb - ya) / l; v.z = (b[1] - a[1]) / l;
    const h = this.ph.world.castShape(o, FLAT, v, this.body, 0, l, true, FLAGS, MASK);
    if (!h) return Infinity;
    const at = (h.time_of_impact * d) / l;
    o.y = Math.max(ya, yb) + 0.45; v.y = 0; v.x = (b[0] - a[0]) / d; v.z = (b[1] - a[1]) / d;
    if (this.ph.world.castShape(o, FLAT, v, this.body, 0, Math.min(d, at + 0.6), true, FLAGS, MASK)) return at;
    let f = ya - (LOW + HIGH) / 2;
    for (let k = Math.max(0, at - 0.2); k <= d + 0.01; k += 0.3) {
      const x = a[0] + ((b[0] - a[0]) * k) / d, z = a[1] + ((b[1] - a[1]) * k) / d, g = this.ctx.services.world?.groundY(x, z, f);
      f = floorAt(this.ctx, x, z, g !== undefined && Number.isFinite(g) ? g : f, f);
      o.x = x; o.y = f + (LOW + HIGH) / 2; o.z = z;
      if (this.ph.world.intersectionWithShape(o, FLAT, this.body, FLAGS, MASK)) return k;
    }
    this.last = f;
    return Infinity;
  }
}
