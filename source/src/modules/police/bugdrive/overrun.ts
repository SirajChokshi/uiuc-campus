import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { overlap, type Body } from '../driver.ts';
import { clamp, dist, edgePoint, isStreet, type Edge, Path, type Obstacles, type RoadGraph } from '../nav.ts';
import type { Unit } from '../tactics/pacer.ts';

export interface Pursuer extends Unit { v: Vehicle; age: number }
export interface Field {
  roads: RoadGraph; obs: Obstacles; cars: Pursuer[];
  bodies(c: Pursuer, chase?: boolean): Body[];
}

const REACT = [0, 1.3, 1.1, 0.8, 0.7, 0.5], DAZE = [0, 1.2, 1.0, 0.7, 0.6, 0.4];
const SCRUB = 9;
const SLEW = 1.15;
const MOST = 3, NEAR = 90;

interface Run {
  c: Pursuer; way: Path; s: number; lane: number; half: number;
  brake: number;
  phase: 'run' | 'skid' | 'sit';
  t: number; sit: number;
  side: number;
  slew: number; most: number; from: number;
  x: number; z: number;
}

const slip = (v: Vehicle, k: number) => { (v as { slip?: number }).slip = k; };

export function straightOn(roads: RoadGraph, x: number, z: number, fx: number, fz: number, len: number) {
  const s = roads.snap(x, z, 14, (e) => isStreet(e.road) && !e.road.tunnel);
  if (!s || s.dist > s.edge.road.width / 2 + 2) return null;
  const along = s.dx * fx + s.dz * fz;
  if (Math.abs(along) < 0.6) return null;
  let e: Edge = s.edge, fwd = along > 0, at = s.s, left = len;
  const pts: XZ[] = [[s.x, s.z]];
  for (let n = 0; n < 40 && left > 0; n++) {
    const rem = fwd ? e.len - at : at, go = Math.min(rem, left), to = fwd ? at + go : at - go;
    const idx = e.pts.map((_, i) => i).filter((i) => e.cum[i] > Math.min(at, to) + 0.01 && e.cum[i] < Math.max(at, to) - 0.01);
    if (!fwd) idx.reverse();
    for (const i of idx) pts.push(e.pts[i]);
    const end = edgePoint(e, to), k = fwd ? 1 : -1;
    pts.push([end.x, end.z]);
    left -= go;
    if (left <= 0) break;
    const node = fwd ? e.b : e.a;
    let best: Edge | null = null, top = 0.8;
    for (const o of roads.nodes[node].edges) {
      if (o === e || !isStreet(o.road) || o.road.tunnel) continue;
      const m = o.a === node ? 1 : -1, q = edgePoint(o, m > 0 ? 0 : o.len), dot = (q.dx * end.dx + q.dz * end.dz) * k * m;
      if (dot > top) { top = dot; best = o; }
    }
    if (!best) break;
    e = best; fwd = e.a === node; at = fwd ? 0 : e.len;
  }
  const way = new Path(pts);
  return way.len < 8 ? null : { way, width: s.edge.road.width };
}

export class Overruns {
  private runs = new Map<Pursuer, Run>();
  private f: Field;
  private squeal: (c: Pursuer) => void;
  constructor(f: Field, squeal: (c: Pursuer) => void = () => {}) { this.f = f; this.squeal = squeal; }

  get any() { return this.runs.size > 0; }
  has(c: Pursuer) { return this.runs.has(c); }

  start(x: number, z: number, was: XZ, vx: number, vz: number, level: number, free: (c: Pursuer) => void = () => {}) {
    this.clear();
    const l = Math.hypot(was[0], was[1]);
    if (l < 0.1 || level < 1) return 0;
    const wx = was[0] / l, wz = was[1] / l;
    const near = this.f.cars.filter((c) => c.mode === 'chase' && !c.pulling && c.v.kinematic !== false && c.d.speed > 5 && !c.d.shoved && dist(c.d.x, c.d.z, x, z) < NEAR)
      .sort((a, b) => dist(a.d.x, a.d.z, x, z) - dist(b.d.x, b.d.z, x, z));
    for (const c of near) {
      if (this.runs.size >= MOST) break;
      const d = c.d, [fx, fz] = yawForward(d.yaw);
      if (fx * wx + fz * wz < 0.3) continue;
      const rank = this.runs.size, react = REACT[Math.min(5, level)] + rank * 0.25;
      const pace = clamp(d.speed + 4, 15, 28);
      const ahead = (x - d.x) * fx + (z - d.z) * fz, stop = (pace * pace) / (2 * SCRUB);
      const turn = wrapAngle(yawFromDir(vx, vz) - d.yaw);
      if (ahead < 4 && Math.abs(turn) < 0.6) continue;
      const carry = clamp(Math.max(pace * react, ahead + 10 - stop * 0.4 - rank * 8), 4, pace * 2.2);
      const on = straightOn(this.f.roads, d.x, d.z, fx, fz, carry + stop + 25);
      if (!on) continue;
      const { way, width } = on, q = way.at(0);
      const lane = -(d.x - q.x) * q.dz + (d.z - q.z) * q.dx, half = Math.max(1.2, width / 2 - d.hw);
      const side = Math.abs(turn) > 0.4 ? Math.sign(turn) : lane > 0 ? 1 : -1;
      free(c);
      d.setPath(way.pts);
      this.runs.set(c, {
        c, way, s: 0, lane, half, brake: Math.max(0, Math.min(carry, way.len - stop - d.hl - 3)), phase: 'run', t: 0, sit: DAZE[Math.min(5, level)],
        side, slew: 0, most: SLEW * (rank ? 0.75 : 1) * clamp(pace / 16, 0.7, 1), from: pace, x: d.x, z: d.z,
      });
    }
    return this.runs.size;
  }

  clear() { for (const R of [...this.runs.values()]) this.end(R); }

  update(lost: boolean) {
    for (const R of [...this.runs.values()]) {
      const c = R.c;
      if (!lost) { if (R.phase !== 'skid') { this.end(R); continue; } R.sit = 0; }
      if (!this.f.cars.includes(c) || (c.mode !== 'chase' && c.mode !== 'search') || c.v.kinematic === false || c.d.shoved) this.end(R);
    }
  }

  private end(R: Run) {
    const { c } = R;
    this.runs.delete(c);
    if (c.v.kinematic !== false) slip(c.v, 0);
    c.cutting = false; c.repath = 0; c.d.steer = 0;
    c.d.setPath([]); c.d.recover();
    if (c.mode === 'search') c.age = Math.max(c.age, 3);
  }

  drive(c: Pursuer, dt: number): boolean {
    const R = this.runs.get(c);
    if (!R) return false;
    const d = c.d;
    if (d.x !== R.x || d.z !== R.z || d.shoved) { this.end(R); return false; }
    R.t += dt;
    c.cutting = true;
    const bodies = this.f.bodies(c, true);
    if (R.phase === 'run') {
      if (d.path?.pts !== R.way.pts) d.setPath(R.way.pts);
      d.update(dt, { speed: R.from, stopShort: 0, urgent: true, accel: 8, grip: 16, left: -Math.max(R.half, -R.lane), right: Math.max(R.half, R.lane), lane: R.lane, squeeze: 1 }, bodies);
      R.s = d.s;
      if (d.speed < 4 || R.t > 3.5) { this.end(R); return true; }
      if (R.s >= R.brake || R.t > 2.4) {
        const q = R.way.at(R.s);
        R.phase = 'skid'; R.t = 0; R.lane = -(d.x - q.x) * q.dz + (d.z - q.z) * q.dx;
        R.slew = clamp(wrapAngle(d.yaw - yawFromDir(q.dx, q.dz)) * R.side, -0.5, 0.5);
        R.from = d.speed;
        this.squeal(c);
      }
    } else if (R.phase === 'skid') this.skid(R, bodies, dt);
    else {
      d.speed = 0;
      if (R.t > R.sit) { this.end(R); return true; }
    }
    R.x = d.x; R.z = d.z;
    return true;
  }

  private skid(R: Run, bodies: Body[], dt: number) {
    const { c, way } = R, d = c.d, q = way.at(R.s);
    let gap = way.len - R.s - d.hl;
    for (const b of bodies) {
      const ox = b.x - d.x, oz = b.z - d.z, al = ox * q.dx + oz * q.dz;
      if (al <= 0 || al > 50 || Math.abs(-ox * q.dz + oz * q.dx) > d.hw + b.hw + 1.6) continue;
      const closing = d.speed - (b.vx * q.dx + b.vz * q.dz);
      if (closing > 0) gap = Math.min(gap, al - d.hl - b.hl - 1.5);
    }
    const decel = clamp((d.speed * d.speed) / (2 * Math.max(0.5, gap)), SCRUB, 22);
    d.speed = Math.max(0, d.speed - decel * dt);
    const done = 1 - d.speed / Math.max(1, R.from);
    const slew = R.slew + clamp(R.most * (1 - (1 - Math.min(1, done * 1.25)) ** 2) - R.slew, -2.6 * dt, 2.6 * dt);
    const s = R.s + d.speed * dt, n = way.at(s), base = yawFromDir(n.dx, n.dz);
    const lane = clamp(R.lane - R.side * d.speed * 0.12 * dt, -Math.max(R.half, -R.lane), Math.max(R.half, R.lane));
    const x = n.x - n.dz * lane, z = n.z + n.dx * lane;
    const fits = (yaw: number) => {
      const [fx, fz] = yawForward(yaw), [ox, oz] = yawForward(d.yaw);
      for (const k of [-1, 1]) if (!this.f.obs.free(x + fx * d.hl * k, z + fz * d.hl * k, d.hw * 0.8, false) && this.f.obs.free(d.x + ox * d.hl * k, d.z + oz * d.hl * k, d.hw * 0.8, false)) return false;
      return !bodies.some((b) => overlap(x, z, fx, fz, d.hw + 0.15, d.hl + 0.15, b) && !overlap(d.x, d.z, ox, oz, d.hw + 0.15, d.hl + 0.15, b));
    };
    let yaw = wrapAngle(base + slew * R.side), took = slew;
    if (!fits(yaw)) {
      R.most = Math.min(R.most, Math.max(0, R.slew)); took = R.slew; yaw = wrapAngle(base + took * R.side);
      if (!fits(yaw)) { d.speed = 0; took = NaN; }
    }
    if (!Number.isNaN(took)) { d.x = x; d.z = z; d.yaw = yaw; R.s = s; R.lane = lane; R.slew = took; }
    slip(c.v, d.speed > 2 ? 0.9 : 0);
    if (d.speed < 0.5) { d.speed = 0; slip(c.v, 0); R.phase = 'sit'; R.t = 0; }
  }
}
