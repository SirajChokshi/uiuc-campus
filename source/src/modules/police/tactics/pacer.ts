import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Body, Driver } from '../driver.ts';
import { clamp, dist, isStreet, Path, smooth, type RoadGraph, type Snap } from '../nav.ts';

export interface Unit { d: Driver; v: { id: number }; mode: string; repath: number; pulling: boolean; cutting: boolean }
export interface Quarry { x: number; z: number; vx: number; vz: number; hw: number; hl: number }
export interface Rules { level: number; top: number; accel: number }
export interface Ground {
  roads: RoadGraph;
  street(x: number, z: number): Snap | null;
  bodies(u: Unit): Body[];
}

export interface Room { left: number; right: number }

export function roomBeside(s: Snap, x: number, z: number, fx: number, fz: number, hw: number): Room {
  const k = s.dx * fx + s.dz * fz >= 0 ? 1 : -1, rx = -s.dz * k, rz = s.dx * k;
  const off = (x - s.x) * rx + (z - s.z) * rz, half = s.edge.road.width / 2 - hw + 0.3;
  return { left: -(off + half), right: half - off };
}

export function sides(r: Room, need: number) {
  const out = [r.right >= need ? 1 : 0, -r.left >= need ? -1 : 0].filter(Boolean);
  return r.right >= -r.left ? out : out.reverse();
}

interface Pace { u: Unit; side: number; t: number; check: number; up: boolean; swaps: number; both: boolean; plan: number; lane: number; half: number; stay: number; slow: number; join: { to: XZ; fx: number; fz: number } | null }

export const station = (speed: number) => clamp(14 + speed * 0.8, 22, 40);

export class Pacer {
  now: Pace | null = null;
  rest = 0;
  mayPass: ((u: Unit) => boolean) | null = null;
  private g: Ground;
  constructor(g: Ground) { this.g = g; }
  reset() { this.drop(0); this.rest = 0; }
  get unit() { return this.now?.u ?? null; }

  drop(rest = 2) {
    const p = this.now;
    if (!p) return;
    p.u.cutting = false; p.u.d.nimble = 1; p.u.repath = 0;
    if (p.up) p.u.d.setPath([]); else p.u.d.resume();
    this.now = null; this.rest = rest;
  }

  private take(u: Unit, side: number, up: boolean, both: boolean) {
    this.now = { u, side, t: 0, check: 0, up, swaps: 0, both, plan: 0, lane: 0, half: 3, stay: 28, slow: 0, join: null };
    return true;
  }

  lead(u: Unit, half: number, join?: { pts: XZ[]; to: XZ; fx: number; fz: number }) {
    this.drop(0); this.take(u, 1, true, false);
    const p = this.now!;
    u.d.bite = 19;
    p.half = half;
    if (join) { p.join = join; u.d.setPath(smooth(join.pts, 8)); }
  }

  pick(q: Quarry, units: Unit[], fx: number, fz: number) {
    if (this.now || this.rest > 0) return false;
    const s = this.g.street(q.x, q.z);
    if (!s || !isStreet(s.edge.road)) return false;
    let best: Unit | null = null, top = -50, lean = 0;
    for (const u of units) {
      const ox = u.d.x - q.x, oz = u.d.z - q.z, al = ox * fx + oz * fz, l = -ox * fz + oz * fx, [ux, uz] = yawForward(u.d.yaw);
      if (this.mayPass && al <= q.hl + u.d.hl + 2 && !this.mayPass(u)) continue;
      if (al > top && al < 90 && Math.abs(l) < (al > 10 ? 14 : 9) && ux * fx + uz * fz > 0.8 && u.d.speed > 4 && !u.d.shoved && u.d.stuck < 1.5) { top = al; best = u; lean = l; }
    }
    if (!best) return false;
    if (top > q.hl + best.d.hl + 2) return this.take(best, Math.sign(lean) || 1, true, false);
    if (!this.g.roads.ahead(s, s.dx * fx + s.dz * fz > 0, 40)) return false;
    const room = roomBeside(s, q.x, q.z, fx, fz, best.d.hw);
    room.left -= 1.5; room.right += 1.5;
    let open = sides(room, best.d.hw + q.hw + 0.6);
    if (Math.abs(lean) > 1) open = open.sort((a) => (a === Math.sign(lean) ? -1 : 1));
    const busy = this.g.bodies(best).filter((b) => b.hl >= 1);
    open = open.filter((k) => !busy.some((b) => {
      const ox = b.x - q.x, oz = b.z - q.z, a = ox * fx + oz * fz, l = -ox * fz + oz * fx;
      return !b.peer && a > top && a < 30 && Math.abs(l - k * (best!.d.hw + q.hw + 1.2)) < b.hw + 1.3;
    }));
    return open.length > 0 && this.take(best, open[0], false, open.length > 1);
  }

  drive(u: Unit, dt: number, q: Quarry, fx: number, fz: number, speed: number, r: Rules): boolean {
    const p = this.now, d = u.d;
    if (!p || p.u !== u) return false;
    p.t += dt;
    const ox = d.x - q.x, oz = d.z - q.z, al = ox * fx + oz * fz, lat = -ox * fz + oz * fx;
    const abreast = d.hw + q.hw, nose = d.hl + q.hl, far = dist(d.x, d.z, q.x, q.z);
    if (speed < 4) p.slow += dt; else p.slow = 0;
    if (d.shoved || p.slow > 1.5 || u.pulling || al < -70 || far > 320 || d.stuck > 2.5) { this.drop(1.5); return false; }
    u.cutting = true;
    if (p.up) return this.run(p, dt, q, fx, fz, speed, r, al);

    const [ux, uz] = yawForward(d.yaw);
    if (ux * fx + uz * fz < 0.6 || Math.abs(lat) > 16) { this.drop(1); return false; }
    if (al > nose + 2.5) { p.up = true; p.plan = 0; return this.run(p, dt, q, fx, fz, speed, r, al); }
    d.nimble = 1.3;
    if ((p.check -= dt) <= 0) {
      p.check = 0.15;
      const ax = q.x + fx * 10, az = q.z + fz * 10, s = this.g.street(ax, az);
      if (!s || Math.abs(s.dx * fx + s.dz * fz) < 0.7) { this.drop(1); return false; }
      const room = roomBeside(s, ax, az, fx, fz, d.hw);
      const tight = (p.side > 0 ? room.right : -room.left) + 1.8 < abreast - 0.3;
      const jam = this.g.bodies(u).some((b) => {
        const bx = b.x - d.x, bz = b.z - d.z, a = bx * fx + bz * fz;
        return a > 0 && a - nose < 6 + Math.max(0, d.speed - (b.vx * fx + b.vz * fz)) * 0.9 && !b.peer && Math.abs(-bx * fz + bz * fx) < d.hw + b.hw;
      });
      if (tight || jam) {
        if (p.both && !p.swaps++ && al < -nose) p.side = -p.side;
        else { this.drop(2); return false; }
      }
    }
    let want = speed + 14 + r.level * 1.5;
    if (Math.abs(lat) < abreast + 0.7 && al < 0) { const gap = -al - nose - 2.5; want = Math.min(want, Math.max(0, speed + (gap > 0 ? Math.sqrt(12 * gap) : gap * 2))); }
    const L = p.side * (abreast + 1.4), look = clamp(7 + d.speed * 0.55, 8, 22), shift = clamp(L - lat, -look * 0.35, look * 0.35);
    d.steerAt(dt, q.x + fx * (al + look) - fz * (lat + shift), q.z + fz * (al + look) + fx * (lat + shift), Math.min(want, r.top + 4), r.accel + 4, 12, 0.7);
    return true;
  }

  private run(p: Pace, dt: number, q: Quarry, fx: number, fz: number, speed: number, r: Rules, al: number) {
    const d = p.u.d, G = this.g.roads;
    d.nimble = 1;
    if (p.join) {
      const ox = d.x - p.join.to[0], oz = d.z - p.join.to[1];
      if (d.path && ox * p.join.fx + oz * p.join.fz < 8 && p.t < 10 && al > 15) {
        d.update(dt, { speed: 16, stopShort: 0, urgent: true, accel: 10, grip: 14, left: -3, right: 3, lane: 0.8, squeeze: 1.5 }, this.g.bodies(p.u));
        return true;
      }
      if (!d.path || p.t >= 10 || al <= 15) { this.drop(1); return false; }
      p.join = null;
    }
    if (al < -2) { this.drop(2); return false; }
    if ((p.plan -= dt) <= 0) {
      p.plan = 1.2;
      const a = G.snap(d.x, d.z, 18, (e) => isStreet(e.road)), [ux, uz] = yawForward(d.yaw), same = ux * fx + uz * fz;
      if (!a || p.t > p.stay || (same < 0.3 && al > 20 && d.speed > 5)) { this.drop(p.t > p.stay ? 5 : 1); return false; }
      const fwd = a.dx * ux + a.dz * uz > 0, pts = stretch(G, a, fwd, 170);
      if (pts.length < 2 || new Path(pts).len < 25) { this.drop(1.5); return false; }
      d.setPath(smooth(pts, 10));
      const k = fwd ? 1 : -1, side = (-(q.x - a.x) * a.dz + (q.z - a.z) * a.dx) * k;
      p.half = Math.max(1.2, a.edge.road.width / 2 - d.hw);
      d.bite = 19;
      if (al < 60) p.lane = clamp(side + (side > 0 ? -1 : 1) * 3.6, -p.half, p.half);
    }
    const A = station(speed);
    let want = clamp(speed + (A - al) * (al > A ? 0.45 : 1.2), al > 70 ? 6 : Math.max(9, speed * 0.7), r.top + 4);
    if (al < 22 && Math.abs((d.z - q.z) * fx - (d.x - q.x) * fz) < d.hw + q.hw + 1) want = Math.max(want, speed + 8);
    d.update(dt, { speed: want, stopShort: 0, urgent: true, accel: r.accel + 3, grip: 16, left: -p.half - 0.3, right: p.half + 0.3, lane: p.lane, squeeze: 1.2 }, this.g.bodies(p.u));
    return true;
  }
}

export function stretch(g: RoadGraph, a: Snap, fwd: boolean, len: number): XZ[] {
  const b = g.ahead(a, fwd, len, true);
  return b ? g.route(a, b) : [];
}
