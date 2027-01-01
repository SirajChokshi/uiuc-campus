
import * as THREE from 'three/webgpu';
import { GROUP, RAPIER, groups, type Physics } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import type { Vehicle } from '../modules/vehicles/api.ts';
import type { Any } from './api.ts';
import { flatten, raise } from './smash-plants.ts';
import { Thickets } from './things-thicket.ts';

const HEAVY = 600, GIVE = 4.5, ONWARD = 2, MOMENTUM = 0.8, TALLEST = 3, DRAG = 0.075, MASS = 1400, GIVE_TIME = 0.22;
const REST = 30, NEAR = 45, FAR = 220, MOST = 60;
const PROBE = groups(GROUP.all, GROUP.static), BODIES = groups(GROUP.all, GROUP.vehicle | GROUP.player);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

interface Plant { cx: number; cz: number; x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; round?: boolean }
interface Flat { p: Plant; c: RAPIER.Collider; age: number }

export class Hedges {
  private ctx: Ctx; private ph: Physics;
  private down = new Map<string, Flat>();
  private found: RAPIER.Collider[] = [];
  private box?: RAPIER.Cuboid; private of?: Vehicle;
  private owed = 0; private rate = 0; private since = 9; private heard = -9;
  private at = { x: 0, y: 0, z: 0 }; private vel = { x: 0, y: 0, z: 0 };
  private probe = new RAPIER.Ball(0.1);
  private thickets: Thickets;
  private frustum = new THREE.Frustum(); private clip = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 2.5);
  private framed = false;
  readonly stats = { crushed: 0, pushed: 0, down: 0 };

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.ph = ctx.physics;
    this.thickets = new Thickets(this.ph, TALLEST, (x, y, z, dx, dz, speed) => {
      const v = this.striker();
      if (v) this.hit({ cx: x, cz: z, x, y, z, yaw: 0, sx: 1, sy: 1, sz: 2 }, dx, dz, speed, v);
    });
    this.ph.beforeStep.add(this.before);
  }

  private striker(): Vehicle | null { const p = (this.ctx.services as Any).player; return p?.mode === 'drive' ? p.vehicle : null; }

  private meet = (c: RAPIER.Collider) => {
    if (this.ph.tagOf(c)?.kind === 'hedge' && !this.found.includes(c) && !this.thickets.has(c)) this.found.push(c);
    return true;
  };

  private static key(p: Plant) { return `${Math.round(p.cx * 20)},${Math.round(p.cz * 20)}`; }

  private plantOf(c: RAPIER.Collider): Plant | undefined {
    const type = c.shapeType();
    if (this.ph.tagOf(c)?.id) return undefined;
    const t = c.translation();
    if (type === RAPIER.ShapeType.Cuboid) {
      const e = c.halfExtents()!, q = c.rotation();
      return { cx: t.x, cz: t.z, x: t.x, y: t.y - e.y, z: t.z, yaw: 2 * Math.atan2(q.y, q.w), sx: (e.x * 2) / 0.85, sy: e.y * 2, sz: e.z * 2 };
    }
    if (type !== RAPIER.ShapeType.Cylinder) return undefined;
    const w = (c.radius() * 2) / 0.6, h = c.halfHeight() * 2 - 0.3;
    return { cx: t.x, cz: t.z, x: t.x, y: t.y + 0.15 - h / 2, z: t.z, yaw: 0, sx: w, sy: h / 0.9, sz: w, round: true };
  }

  private before = (dt: number) => {
    this.since += dt;
    const v = this.striker(), b = v?.body;
    if (!v || !b || !b.isValid() || !b.isDynamic()) { this.owed = 0; this.thickets.step(dt, null); return; }
    const l = b.linvel(this.vel), speed = Math.hypot(l.x, l.z), held = this.thickets.step(dt, b);
    if (held < 1) { this.since = 0; l.x *= held; l.z *= held; b.setLinvel(l, true); }
    if (this.owed > 0) {
      const take = Math.min(this.owed, this.rate * dt, speed * 0.5);
      this.owed = speed < 0.5 ? 0 : this.owed - take;
      if (speed > 0.5) { const k = 1 - take / speed; l.x *= k; l.z *= k; b.setLinvel(l, true); }
    }
    if (speed < (this.since < MOMENTUM ? ONWARD : GIVE) || b.mass() < HEAVY) return;
    if (this.of !== v || !this.box) { this.of = v; this.box = new RAPIER.Cuboid(v.size.x / 2 + 0.05, 0.6, v.size.z / 2 + 0.05); }
    const t = b.translation(), rot = b.rotation(), dx = l.x / speed, dz = l.z / speed;
    const reach = speed * dt * 2 + 0.15, n = Math.ceil(reach / 0.4), at = this.at;
    this.found.length = 0;
    for (let i = 0; i <= n; i++) {
      const s = (reach * i) / n;
      at.x = t.x + dx * s; at.y = t.y + 0.7; at.z = t.z + dz * s;
      this.ph.world.intersectionsWithShape(at, rot, this.box, this.meet, undefined, PROBE);
    }
    for (const c of this.found) {
      if (c.parent()) continue;
      const p = this.plantOf(c), heft = clamp(MASS / b.mass(), 0.4, 1.5);
      if (!p) {
        const bite = this.thickets.enter(c, v, b, this.box, dx, dz, speed);
        if (bite >= 0) { this.stats.pushed++; this.slow(speed * bite * heft); }
        continue;
      }
      if (p.sy > TALLEST || (p.x - t.x) * dx + (p.z - t.z) * dz < -0.5) continue;
      c.setEnabled(false);
      const k = Hedges.key(p), was = this.down.get(k);
      if (was) { was.c = c; continue; }
      this.down.set(k, { p, c, age: 0 });
      flatten(k, p, dx, dz);
      this.stats.crushed++; this.stats.down = this.down.size;
      this.slow(speed * (1 - Math.exp(-DRAG * this.volume(p, dx, dz, v.size.x, (p.z - t.z) * dx - (p.x - t.x) * dz) * heft)));
      this.hit(p, dx, dz, speed, v);
    }
    this.found.length = 0;
  };

  private slow(loss: number) { this.owed += loss; this.rate = this.owed / GIVE_TIME; this.since = 0; }

  private volume(p: Plant, dx: number, dz: number, wide: number, off: number) {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), along = Math.abs(dx * s + dz * c), across = Math.abs(dx * c - dz * s);
    const depth = across * p.sx + along * p.sz * 0.45, half = (along * p.sx + across * p.sz) / 2;
    const face = Math.max(0.3, Math.min(wide / 2, off + half) - Math.max(-wide / 2, off - half));
    return depth * face * Math.min(p.sy, 1.6);
  }

  private hit(p: Plant, dx: number, dz: number, speed: number, v: Vehicle) {
    const { fx, audio, player } = this.ctx.services as Any, k = Math.min(1, speed / 18);
    const at = { x: p.x, y: p.y + p.sy * 0.6, z: p.z }, carry = { x: dx * speed * 0.45, y: 2.5, z: dz * speed * 0.45 };
    fx?.burst('leaves', at, { count: Math.round(20 + 25 * k), radius: Math.max(0.7, p.sz / 2), scale: 1.6, color: '#557f30', dir: { x: dx, y: 0.6, z: dz }, velocity: carry });
    fx?.burst('dust', { x: p.x, y: p.y + 0.3, z: p.z }, { count: 3, scale: 0.8, velocity: { x: carry.x * 0.5, y: 0, z: carry.z * 0.5 } });
    if (this.ctx.time - this.heard < 0.18) return;
    this.heard = this.ctx.time;
    audio?.play('hit_hedge', { at, volume: 0.6 + 0.5 * k, pitch: 0.9 + (Math.abs(Math.sin(p.x * 12.9898 + p.z * 78.233) * 4375.85) % 1) * 0.2 });
    if (v === player?.vehicle) player.shake(0.06 + 0.1 * k);
  }

  update(dt: number) {
    if (!this.down.size) return;
    const me = (this.ctx.services as Any).player?.position ?? this.ctx.camera.position;
    this.framed = false;
    for (const [k, f] of this.down) {
      const p = f.p, d = Math.hypot(p.x - me.x, p.z - me.z), many = this.down.size > MOST;
      f.age += dt;
      if (!f.c.isValid() && d < 95) this.rebind(k, f);
      if (d < FAR && ((f.age < REST && !many) || d < (many ? 15 : NEAR) || this.seen(p.x, p.y + 0.5, p.z) || this.taken(p))) continue;
      this.down.delete(k); raise(k);
      if (f.c.isValid()) f.c.setEnabled(true);
    }
    this.stats.down = this.down.size;
  }

  private rebind(k: string, f: Flat) {
    this.found.length = 0;
    this.ph.world.intersectionsWithShape({ x: f.p.cx, y: f.p.y + Math.min(0.4, f.p.sy / 2), z: f.p.cz }, { x: 0, y: 0, z: 0, w: 1 }, this.probe, this.meet, undefined, PROBE);
    for (const c of this.found) { const p = this.plantOf(c); if (p && Hedges.key(p) === k) { c.setEnabled(false); f.c = c; } }
    this.found.length = 0;
  }

  private seen(x: number, y: number, z: number) {
    if (!this.framed) {
      const cam = this.ctx.camera;
      cam.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
      this.framed = true;
    }
    this.ball.center.set(x, y, z);
    return this.frustum.intersectsSphere(this.ball);
  }

  private taken(p: Plant) {
    let hit = false;
    this.ph.world.intersectionsWithShape({ x: p.x, y: p.y + 0.8, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(Math.max(p.sx, p.sz) / 2 + 0.3), () => !(hit = true), undefined, BODIES);
    return hit;
  }
}
