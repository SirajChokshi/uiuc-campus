import RAPIER from '@dimforge/rapier3d-compat';
import type { Polygon, TerrainGrid } from './data.ts';
import type { HookRecovery } from './hook-recovery.ts';
import { seatFrame } from './seat-keep.ts';

export { RAPIER };

export interface V3 { x: number; y: number; z: number }

export const GROUP = { ground: 1, static: 2, player: 4, vehicle: 8, ped: 16, prop: 32, sensor: 64, resting: 1 << 11, all: 0xffff } as const;
export const groups = (member: number, filter: number = GROUP.all) => ((member & 0xffff) << 16) | (filter & 0xffff);

export interface Tag { kind: string; id?: string; ref?: unknown }

export interface RayHit { dist: number; point: V3; normal: V3; collider: RAPIER.Collider; tag?: Tag }

export const STEP = 1 / 60;
const MAX_TICK = 0.05;
const MAX_CATCH_UP = 0.1;

const REFRESH_STEP = 1e-5;

export function refreshQueries(physics: Physics) {
  const w = physics.world, ts = w.timestep, iterations = w.numSolverIterations;
  w.timestep = REFRESH_STEP; w.numSolverIterations = 0;
  try { w.step(); } finally { w.timestep = ts; w.numSolverIterations = iterations; }
}

export function advanceFrame(dt: number, tick: (dt: number, again?: boolean) => void, catchUp: boolean) {
  seatFrame();
  if (!catchUp || !(dt > MAX_TICK + 1e-6)) { tick(dt); return; }
  const total = Math.min(dt, MAX_CATCH_UP), n = Math.ceil(total / MAX_TICK - 1e-6), slice = total / n;
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    tick(slice, i > 0);
    if (performance.now() - t0 > slice * 1000) return;
  }
}

export class Physics {
  readonly world: RAPIER.World;
  readonly queue = new RAPIER.EventQueue(true);
  readonly R = RAPIER;
  readonly beforeStep = new Set<(dt: number) => void>();
  readonly afterStep = new Set<(dt: number) => void>();
  alpha = 0;
  live = false;
  recovery: HookRecovery | null = null;
  private acc = 0;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private drain = (e: RAPIER.TempContactForceEvent) => {
    const a = this.world.getCollider(e.collider1()), b = this.world.getCollider(e.collider2());
    if (!a || !b) return;
    const f = e.totalForceMagnitude(), R = this.recovery;
    if (!R) { for (const fn of this.contact) fn(a, b, f); return; }
    for (const fn of this.contact) {
      if (R.any && R.rests(fn)) continue;
      try { fn(a, b, f); } catch (err) { R.fail(fn, 'physics.onImpact', err); }
    }
  };
  private each(hooks: Set<(dt: number) => void>, name: string) {
    const R = this.recovery;
    if (!R) { for (const f of hooks) f(STEP); return; }
    for (const f of hooks) {
      if (R.any && R.rests(f)) continue;
      try { f(STEP); } catch (err) { R.fail(f, name, err); }
    }
  }
  private tags = new Map<number, Tag>();
  private contact = new Set<(a: RAPIER.Collider, b: RAPIER.Collider, force: number) => void>();

  static async create(terrain: TerrainGrid) {
    await RAPIER.init();
    return new Physics(terrain);
  }

  private constructor(t: TerrainGrid) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = STEP;
    const w = this.world, remap = w.mapNewSoftBodies;
    if (remap && w.softBodies) w.mapNewSoftBodies = () => { if (w.softBodies.len()) remap.call(w); };
    const h = new Float32Array(t.cols * t.rows);
    for (let c = 0; c < t.cols; c++) for (let r = 0; r < t.rows; r++) h[c * t.rows + r] = t.heights[r * t.cols + c];
    const sx = (t.cols - 1) * t.cell, sz = (t.rows - 1) * t.cell;
    this.ground = this.addStatic(
      RAPIER.ColliderDesc.heightfield(t.rows - 1, t.cols - 1, h, { x: sx, y: 1, z: sz }).setTranslation(t.minX + sx / 2, 0, t.minZ + sz / 2),
      { kind: 'ground' }, GROUP.ground,
    );
  }

  readonly ground: RAPIER.Collider;

  tag(c: RAPIER.Collider, tag: Tag) { this.tags.set(c.handle, tag); return c; }
  tagOf(c: RAPIER.Collider) { return this.tags.get(c.handle); }

  addStatic(desc: RAPIER.ColliderDesc, tag: Tag = { kind: 'static' }, group: number = GROUP.static) {
    return this.tag(this.world.createCollider(desc.setCollisionGroups(groups(group))), tag);
  }

  addBox(center: V3, size: V3, yaw = 0, tag?: Tag) {
    return this.addStatic(
      RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
        .setTranslation(center.x, center.y, center.z)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }),
      tag,
    );
  }

  addTrimesh(vertices: Float32Array, indices: Uint32Array, tag?: Tag, group: number = GROUP.static) {
    return this.addStatic(RAPIER.ColliderDesc.trimesh(vertices, indices), tag, group);
  }

  addWalls(poly: Polygon, y0: number, y1: number, tag?: Tag) {
    const v: number[] = [], idx: number[] = [];
    for (const ring of poly) {
      const base = v.length / 3, n = ring.length;
      for (const [x, z] of ring) v.push(x, y0, z, x, y1, z);
      for (let i = 0; i < n; i++) {
        const a = base + i * 2, b = base + ((i + 1) % n) * 2;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return this.addTrimesh(new Float32Array(v), new Uint32Array(idx), tag);
  }

  remove(c: RAPIER.Collider) {
    this.tags.delete(c.handle);
    if (c.isValid()) this.world.removeCollider(c, false);
  }
  removeBody(b: RAPIER.RigidBody) {
    for (let i = 0; i < b.numColliders(); i++) this.tags.delete(b.collider(i).handle);
    this.world.removeRigidBody(b);
  }

  raycast(origin: V3, dir: V3, maxDist: number, mask: number = GROUP.all & ~GROUP.sensor, exclude?: RAPIER.RigidBody): RayHit | null {
    const o = this.ray.origin, v = this.ray.dir;
    o.x = origin.x; o.y = origin.y; o.z = origin.z; v.x = dir.x; v.y = dir.y; v.z = dir.z;
    const hit = this.world.castRayAndGetNormal(this.ray, maxDist, true, undefined, groups(GROUP.all, mask), undefined, exclude);
    if (!hit) return null;
    const d = hit.timeOfImpact;
    return { dist: d, point: { x: o.x + v.x * d, y: o.y + v.y * d, z: o.z + v.z * d }, normal: hit.normal, collider: hit.collider, tag: this.tags.get(hit.collider.handle) };
  }

  onImpact(fn: (a: RAPIER.Collider, b: RAPIER.Collider, force: number) => void) {
    this.contact.add(fn);
    return () => this.contact.delete(fn);
  }

  update(dt: number) {
    this.acc += dt;
    const t0 = this.live ? performance.now() : 0;
    let n = 0;
    while (this.acc >= STEP - 1e-6) {
      if (this.live && n >= 2 && performance.now() - t0 > 8) { this.acc %= STEP; break; }
      this.acc -= STEP; n++;
      this.recovery?.pass(STEP);
      this.each(this.beforeStep, 'physics.beforeStep');
      this.world.step(this.queue);
      this.queue.drainContactForceEvents(this.drain);
      this.each(this.afterStep, 'physics.afterStep');
    }
    this.alpha = Math.max(0, this.acc / STEP);
  }
}
