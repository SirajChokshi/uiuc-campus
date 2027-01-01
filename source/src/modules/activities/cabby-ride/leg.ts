import type { XZ } from '../../../core/data.ts';
import type { Routes } from '../cabby-core/parts.ts';
import { dist, Path } from '../graph.ts';

export const EVERY = 0.4, REROUTE = 2;
const ASTRAY = 18;
const CLOSE = 20;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const sane = (v: number, or = 0) => (Number.isFinite(v) ? v : or);

export class Leg {
  to: XZ;
  left: number;
  whole: number;
  seconds = 0;
  best = Infinity;
  private routes: Pick<Routes, 'metres' | 'path'>;
  private pace: number;
  private way?: Path;
  private wait = 0;
  private age = REROUTE;
  private along = 0;
  private started = false;

  constructor(routes: Pick<Routes, 'metres' | 'path'>, to: XZ, metres: number, seconds: number) {
    this.routes = routes; this.to = to;
    this.whole = this.left = Math.max(1, sane(metres, 100));
    this.pace = clamp(metres > 20 && seconds > 0 ? metres / seconds : 10, 5, 20);
    this.seconds = this.left / this.pace;
  }

  get progress() { return clamp(1 - this.left / this.whole, 0, 1); }

  tick(p: XZ, dt: number, guide?: Path) {
    this.age += dt;
    if ((this.wait -= dt) > 0 && this.started) return false;
    this.wait = EVERY;
    const left = this.measure(p, guide);
    if (!this.started) { this.started = true; this.whole = Math.max(1, left); }
    else if (left > this.whole) this.whole = left;
    this.left = left;
    this.best = Math.min(this.best, left);
    this.seconds = left / this.pace;
    return true;
  }

  finish() { this.left = this.seconds = 0; }

  private measure(p: XZ, guide?: Path) {
    const crow = dist(p, this.to);
    if (crow < CLOSE) return crow;
    if (guide && guide.points.length > 1 && dist(guide.points[guide.points.length - 1].at, this.to) < 6) {
      const on = guide.project(p);
      if (on.d < ASTRAY) return Math.max(crow, guide.length - on.s + on.d);
    }
    if (this.way) {
      let on = this.way.project(p, this.along - 60, this.along + 200);
      if (on.d >= ASTRAY) on = this.way.project(p);
      if (on.d < ASTRAY) { this.along = on.s; return Math.max(crow, this.way.length - on.s + on.d); }
    }
    if (this.age < REROUTE) return Math.max(crow, this.left);
    this.age = 0;
    this.way = this.search(p);
    this.along = 0;
    if (this.way) return Math.max(crow, this.way.length);
    let m = NaN;
    try { m = this.routes.metres(p, this.to); } catch {   }
    return Number.isFinite(m) && m > 0 ? Math.max(crow, m) : crow * 1.3;
  }

  private search(p: XZ): Path | undefined {
    let pts: XZ[] = [];
    try { pts = this.routes.path(p, this.to) ?? []; } catch { return undefined; }
    pts = pts.filter((q) => q && Number.isFinite(q[0]) && Number.isFinite(q[1]));
    if (!pts.length) return undefined;
    const back = (end: XZ, n: XZ, next: XZ) => {
      const ax = n[0] - end[0], az = n[1] - end[1], bx = next[0] - n[0], bz = next[1] - n[1];
      return (ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1) < -0.7;
    };
    pts = [...pts];
    while (pts.length > 1 && back(p, pts[0], pts[1])) pts.shift();
    while (pts.length > 1 && back(this.to, pts[pts.length - 1], pts[pts.length - 2])) pts.pop();
    const all: XZ[] = [[p[0], p[1]], ...pts.filter((q) => dist(q, p) > 4 && dist(q, this.to) > 4), this.to];
    return new Path(all.map((at) => ({ at, width: 8 })));
  }
}
