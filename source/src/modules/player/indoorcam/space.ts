import { sunk } from '../sunk-floor.ts';
import { RAIL_GUARD } from '../../../core/rail-guard.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { ClearanceFilter, FloorInfo, InteriorClearance } from '../../interiors/api.ts';
import { planOf } from '../tightrooms/plan.ts';
import { CabGate } from './cab.ts';
import { Leaves } from './leaves.ts';
import { Parked } from './parked.ts';
import { below } from '../../interiors/hillclimb/walkin-dh-ground-body.ts';

const MASK = groups(GROUP.all, GROUP.ground | GROUP.static | GROUP.prop);
const ID = { x: 0, y: 0, z: 0, w: 1 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const RADIUS = 0.15;
const SLIM = 0.1;
const GAP = 0.1;

const LENS: ClearanceFilter = { radius: RADIUS, above: 1.5 }, WALLS: ClearanceFilter = { furniture: false }, LEAVES: ClearanceFilter = { radius: 0.18, furniture: false, leaves: true };

export interface Box { w: number; d: number; lo: number; hi: number }

export function matters(b: Box) {
  const long = Math.max(b.w, b.d), short = Math.min(b.w, b.d);
  return b.hi >= 1.5 && long >= 0.7 && !(short < 0.07 && long < 1.25);
}

interface Door { x: number; z: number; nx: number; nz: number; half: number }

export class Space {
  width = 0; run = 0; ceiling = NaN;
  kind = '';
  private physics: Physics;
  private body: { readonly underground: boolean; readonly collider: RAPIER.Collider };
  private plan: InteriorClearance | null = null;
  private foreign = false;
  readonly leaves = new Leaves();
  readonly cabs = new CabGate();
  readonly parked = new Parked();
  bulk: { cast(o: V3, d: V3, max: number): number } | null = null;
  private ball = new RAPIER.Ball(RADIUS);
  private bead = new RAPIER.Ball(SLIM);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  private feet = 0;
  private floor: FloorInfo | null = null;
  private all: Door[] = [];
  private near: Door[] = [];
  private box: Box = { w: 0, d: 0, lo: 0, hi: 0 };
  private t = { x: 0, y: 0, z: 0 };
  private since = 0;

  constructor(physics: Physics, body: { readonly underground: boolean; readonly collider: RAPIER.Collider }) { this.physics = physics; this.body = body; }

  begin(at: V3, floor: FloorInfo | null, plan: InteriorClearance | null | undefined, dt: number, ease = false) {
    this.feet = at.y;
    plan = planOf(plan, at);
    if (floor !== this.floor || plan !== this.plan) {
      this.floor = floor; this.plan = plan; this.all = []; this.since = 1;
      for (const r of floor?.rooms ?? []) for (const d of r.doors) {
        if (d.kind !== 'door' || !d.to || d.to < r.room.id) continue;
        this.all.push({ x: d.at[0], z: d.at[1], nx: Math.sin(d.yaw), nz: Math.cos(d.yaw), half: d.width / 2 });
      }
    }
    this.near.length = 0;
    for (const d of this.all) if (Math.abs(d.x - at.x) < 7 && Math.abs(d.z - at.z) < 7) this.near.push(d);
    this.width = this.run = 0; this.ceiling = NaN;
    this.leaves.update(at); this.cabs.update(at, dt, ease);
    if (this.plan) {
      const on = this.plan.onStair?.(at.x, at.y, at.z), s = on ?? this.plan.at(at.x, at.z);
      this.kind = s?.kind ?? '';
      if (s) { this.width = s.width; this.run = s.run; this.ceiling = s.floorY + (on ? on.ceiling : this.plan.room(s.roomId)?.ceiling ?? s.ceiling); }
      if ((this.since += dt) > 1) {
        this.since = 0; this.foreign = false;
        this.physics.world.collidersWithAabbIntersectingAabb({ x: at.x, y: at.y + 2, z: at.z }, { x: 10, y: 4, z: 10 }, (c) => {
          if ((c.collisionGroups() >>> 16) & (GROUP.static | GROUP.prop) && !c.isSensor() && this.other(c)) {
            const p = c.translation(this.t);
            this.foreign = c.shapeType() === RAPIER.ShapeType.TriMesh || !!this.plan!.at(p.x, p.z);
          }
          return !this.foreign;
        });
      }
    }
  }

  forget() { this.parked.forget(); this.floor = this.plan = this.bulk = null; this.all = []; this.near.length = 0; }

  private solid = (c: RAPIER.Collider) => {
    if (this.body.underground && (c === this.physics.ground || (c.collisionGroups() >>> 16 === GROUP.ground && (below(this.physics) || sunk(this.physics))))) return false;
    if (c.shapeType() !== RAPIER.ShapeType.Cuboid) return true;
    const kind = this.physics.tagOf(c)?.kind;
    if (kind === RAIL_GUARD) return false;
    if ((kind === 'interior' && !((c.collisionGroups() >>> 16) & GROUP.prop)) || kind === 'interior_floor' || kind === 'building' || kind === 'landmark') return true;
    const h = c.halfExtents();
    if (!h) return true;
    const y = c.translation(this.t).y - this.feet, b = this.box;
    b.w = h.x * 2; b.d = h.z * 2; b.lo = y - h.y; b.hi = y + h.y;
    if (kind !== 'interior_prop' && (b.hi > 2.35 || b.lo > 0.4 || Math.max(b.w, b.d) > 3 || (Math.min(b.w, b.d) < 0.3 && b.hi > 1.6))) return true;
    return matters(b);
  };

  private other = (c: RAPIER.Collider) => {
    const kind = this.physics.tagOf(c)?.kind;
    return kind !== 'ground' && kind !== 'building' && kind !== 'landmark' && !kind?.startsWith('interior') && this.solid(c);
  };

  private beside = (c: RAPIER.Collider) => (this.parked.has(c) ? this.solid(c) : this.foreign && this.other(c));
  private built = (c: RAPIER.Collider) => this.parked.has(c) && this.solid(c);

  private line(from: V3, dir: V3, dist: number, pred: (c: RAPIER.Collider) => boolean) {
    const r = this.ray; r.origin.x = from.x; r.origin.y = from.y; r.origin.z = from.z; r.dir.x = dir.x; r.dir.y = dir.y; r.dir.z = dir.z;
    return this.physics.world.castRay(r, dist, true, NS, MASK, this.body.collider, undefined, pred)?.timeOfImpact ?? dist;
  }

  private sure(from: V3, dir: V3, r: number, pred: (c: RAPIER.Collider) => boolean) {
    if (r <= 1e-4) return r;
    const s = this.line(from, dir, r, pred);
    return s < r ? Math.max(0, s - GAP) : r;
  }

  private cross(d: Door, from: V3, dir: V3, max: number) {
    const v = dir.x * d.nx + dir.z * d.nz;
    if (Math.abs(v) < 1e-3) return Infinity;
    const t = -((from.x - d.x) * d.nx + (from.z - d.z) * d.nz) / v;
    if (t <= 0 || t > max) return Infinity;
    return Math.abs((from.x + dir.x * t - d.x) * d.nz - (from.z + dir.z * t - d.z) * d.nx) < d.half ? t : Infinity;
  }

  doorway = (from: V3, dir: V3, dist: number) => {
    let r = Infinity;
    for (const d of this.near) r = Math.min(r, this.cross(d, from, dir, dist));
    return r;
  };

  private sweep(from: V3, dir: V3, dist: number, pred: (c: RAPIER.Collider) => boolean, ball = this.ball) {
    return this.physics.world.castShape(from, ID, dir, ball, 0, dist, false, NS, MASK, this.body.collider, undefined, pred)?.time_of_impact ?? dist;
  }

  clear = (from: V3, dir: V3, dist: number) => {
    if (dist <= 1e-4) return dist;
    if (this.plan) {
      let r = this.plan.cast(from, dir, dist, LENS);
      if (this.near.length) { const l = this.plan.cast(from, dir, r, LEAVES); if (l > 0.4) r = l; }
      if (this.parked.any) return this.sure(from, dir, this.sweep(from, dir, r, this.beside), this.built);
      return this.foreign ? this.sweep(from, dir, r, this.other) : r;
    }
    const r = this.cabs.cast(from, dir, this.leaves.cast(from, dir, this.sure(from, dir, this.sweep(from, dir, dist, this.solid), this.solid)));
    return this.bulk ? this.bulk.cast(from, dir, r) : r;
  };

  slim = (from: V3, dir: V3, dist: number) => {
    if (dist <= 1e-4 || this.plan) return this.clear(from, dir, dist);
    const r = this.cabs.cast(from, dir, this.leaves.cast(from, dir, this.sure(from, dir, this.sweep(from, dir, dist, this.solid, this.bead), this.solid), SLIM));
    return this.bulk ? this.bulk.cast(from, dir, r) : r;
  };

  sight = (from: V3, dir: V3, dist: number) => {
    if (this.plan) {
      const r = this.plan.cast(from, dir, dist, WALLS);
      return this.parked.any ? this.line(from, dir, r, this.built) : r;
    }
    return this.cabs.cast(from, dir, this.line(from, dir, dist, this.solid));
  };
}
