
import { inPolygon } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { AuthoredSurvey } from '../../interiors/api.ts';
import type { Authored } from '../tightrooms/authored.ts';
import { Flight, GAP, type Walker } from './flight.ts';

export const LANDING = 3.6, WELL = 7;
const STAIRWELL = /stair/i;
const VOTES = 7;

interface Size { width: number; run: number; height: number }
type Judge = (width: number, run: number, height: number, own: boolean, kind: string) => boolean;
type Cast = (from: V3, dir: V3, max: number) => number;
type Place = AuthoredSurvey['rooms'][number];

export class StairPace {
  on = false;
  private slow = false;
  private ctx: Ctx;
  private way: Flight;
  private body: Walker;
  private authored: Authored;
  private cast: Cast;
  private judge: Judge;
  private x = 0; private y = NaN; private z = 0;
  private mark = 0;
  private level = 0;
  private rooms: Place[] = [];
  private roomsOf: AuthoredSurvey | null = null;

  constructor(ctx: Ctx, body: Walker, authored: Authored, cast: Cast, judge: Judge) {
    this.ctx = ctx; this.way = new Flight(ctx.physics, body); this.body = body; this.authored = authored; this.cast = cast; this.judge = judge;
  }

  reset() { this.on = false; this.level = 0; this.y = NaN; }

  private flight(way: number) {
    const b = this.body, sp = Math.hypot(b.vel.x, b.vel.z);
    return b.grounded && sp > 0.5 && this.way.follow(b.feet, (way * b.vel.x) / sp, (way * b.vel.z) / sp, way < 0 ? 1 : 2);
  }

  private square() {
    const W = this.way, f = this.body.feet, i = Math.min(W.end, W.first + 2), { ux, uz } = W, way = Math.sign(W.rise);
    const at = { x: f.x + ux * i * GAP, y: W.heights[i], z: f.z + uz * i * GAP };
    const e = 0.3, a = W.floor(at.x + e, at.y, at.z) - W.floor(at.x - e, at.y, at.z), c = W.floor(at.x, at.y, at.z + e) - W.floor(at.x, at.y, at.z - e), m = Math.hypot(a, c);
    if (m > 0.08 && ((a * ux + c * uz) * way) / m > 0.5 && W.follow(at, (a / m) * way, (c / m) * way, 1, true)) return at;
    if (W.follow(at, ux, uz, 1, true)) return at;
    W.follow(f, ux, uz, 2, true);
    return f;
  }

  track() {
    if (!this.on) return;
    const f = this.body.feet, moved = Math.hypot(f.x - this.x, f.z - this.z);
    if (moved > 1 || Math.abs(f.y - this.y) > 1) { this.reset(); return; }
    this.x = f.x; this.y = f.y; this.z = f.z;
    if (!this.body.grounded) return;
    this.level += moved;
    if (Math.abs(f.y - this.mark) > 0.12) { this.mark = f.y; this.level = 0; }
  }

  private roomAt(at: V3) {
    const S = this.ctx.services.interiors?.authoredSurvey ?? null;
    if (S !== this.roomsOf) { this.roomsOf = S; this.rooms = S?.rooms ?? []; }
    let best: Place | null = null, least = Infinity;
    for (const r of this.rooms) {
      const up = at.y - r.y, score = up < -0.3 ? 20 - up : Math.abs(up);
      if (up < -0.8 || up > Math.max(r.height, 2.2) || score >= least || !inPolygon(r.room.polygon, at.x, at.z)) continue;
      best = r; least = score;
    }
    return best && { room: best.room, area: best.area, floorY: best.y, height: best.height, spot: best.spot };
  }

  private measure(at: V3): Size {
    const o = { x: at.x, y: at.y + 1.6, z: at.z }, d = { x: 0, y: 1, z: 0 }, spans: number[] = [];
    const height = 1.6 + this.cast(o, d, 5);
    d.y = 0;
    for (let i = 0; i < 4; i++) {
      const t = (i * Math.PI) / 4; d.x = Math.cos(t); d.z = Math.sin(t);
      const a = this.cast(o, d, 12); d.x = -d.x; d.z = -d.z;
      spans.push(a + this.cast(o, d, 12));
    }
    return { width: Math.min(...spans), run: Math.max(...spans), height };
  }

  private narrow(own: boolean, kind: string) {
    const f = this.square(), W = this.way, span = W.end - W.first, n = Math.min(VOTES, span), A = this.authored;
    let tight = 0;
    for (let k = 0; k < n; k++) {
      const i = W.first + Math.min(span, Math.floor(((k + 0.5) / n) * (span + 1))), at = { x: f.x + W.ux * i * GAP, y: W.heights[i], z: f.z + W.uz * i * GAP };
      const m = A.on ? A.readAt(at, this.cast, this.roomAt(at)) : { ...this.measure(at), kind };
      if (this.judge(m.width, m.run, m.height, own, m.kind)) tight++;
    }
    return tight * 2 > n;
  }

  choose(own: boolean, kind: string): boolean | null {
    const f = this.body.feet;
    if (this.on && this.level > (STAIRWELL.test(kind) ? WELL : LANDING)) {
      if (this.flight(1)) this.level = 0; else this.reset();
    }
    if (this.on) return this.slow;
    const rose = Math.abs(f.y - this.y) > 0.06 && Math.abs(f.y - this.y) < 1;
    this.x = f.x; this.y = f.y; this.z = f.z;
    if (!this.flight(1) && !(rose && this.flight(-1))) return null;
    this.on = true; this.level = 0; this.mark = f.y;
    return (this.slow = this.narrow(own, kind));
  }
}
