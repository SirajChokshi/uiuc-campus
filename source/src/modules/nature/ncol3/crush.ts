import { GROUP, RAPIER, groups, type Physics } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Layout, Plant } from '../layout.ts';
import type { Copy } from '../realism/planting-beds.ts';
import { hash2 } from '../site.ts';
import { Thickets } from './thicket.ts';
import { flatten, spotOf, stoodAt } from '../exterior/planting-pack.ts';

const HEAVY = 600;
export const GIVE = 4.5, ONWARD = 2;
const MOMENTUM = 0.8;
const TALLEST = 3;
const DRAG = 0.075, MASS = 1400;
const GIVE_TIME = 0.22;
const REST = 30, NEAR = 45, FAR = 220, MOST = 60;

const PROBE = groups(GROUP.all, GROUP.static), BODIES = groups(GROUP.all, GROUP.vehicle | GROUP.player);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Crush { p: Pick<Plant, 'x' | 'y' | 'z' | 'sy' | 'sz' | 'seed'>; dx: number; dz: number; speed: number; v: Vehicle }
export interface Ground {
  striker(): Vehicle | null;
  hit?(e: Crush): void;
  redraw?(p: Plant): void;
  seen?(x: number, y: number, z: number): boolean;
}
interface Flat { p: Plant; c: RAPIER.Collider; dx: number; dz: number; age: number }

const flat = new WeakMap<Plant, Flat>();

const left = (p: Plant) => clamp(0.3 / Math.max(0.3, p.sy), 0.16, 0.45);

function press(f: Flat, d: Float32Array, o: number, i: number, k = left(f.p)) {
  const r = hash2((f.p.seed * 1e6) | 0, i, 91);
  d[o] += f.dx * (0.1 + 0.15 * r); d[o + 2] += f.dz * (0.1 + 0.15 * r);
  d[o + 3] += (r - 0.5) * 0.3;
  d[o + 4] *= 1.2; d[o + 5] *= k * (0.8 + 0.4 * r); d[o + 6] *= 1.05;
}

export function crush(p: Plant, copies: Copy[]) {
  const f = flat.get(p);
  if (!f) return;
  const out: Copy[] = [], k = left(p), id = (p.seed * 1e6) | 0;
  copies.forEach((c, n) => {
    const pressed = flatten(c);
    if (pressed) { out.push({ ...pressed, x: c.x + f.dx * 0.2, z: c.z + f.dz * 0.2 }); return; }
    const long = c.kind.startsWith('hedge'), parts = long ? 3 : 1, s = Math.sin(c.yaw), co = Math.cos(c.yaw);
    for (let i = 0; i < parts; i++) {
      const r = hash2(id, n * 8 + i, 92), q = hash2(id, n * 8 + i, 93), push = 0.1 + 0.3 * q;
      const along = long ? ((i + 0.5) / parts - 0.5) * 2 * c.sz : 0;
      out.push({
        ...c, x: c.x + s * along + f.dx * push, z: c.z + co * along + f.dz * push, yaw: c.yaw + (r - 0.5) * 0.9,
        sx: c.sx * (1.15 + 0.3 * q), sy: c.sy * k * (0.65 + 0.75 * r), sz: long ? (c.sz / parts) * 1.35 : c.sz * (1.15 + 0.3 * q), seed: r,
      });
    }
  });
  copies.splice(0, copies.length, ...out);
}

export class Crusher {
  private ph: Physics; private L: Pick<Layout, 'plantsNear'>; private g: Ground;
  private down: Flat[] = [];
  private found: RAPIER.Collider[] = [];
  private box?: RAPIER.Cuboid; private of?: Vehicle;
  private owed = 0; private rate = 0; private since = 9;
  private at = { x: 0, y: 0, z: 0 }; private vel = { x: 0, y: 0, z: 0 };
  private probe = new RAPIER.Ball(0.1);
  private thickets: Thickets; private wide?: RAPIER.Cuboid;

  constructor(ph: Physics, L: Pick<Layout, 'plantsNear'>, g: Ground) {
    this.ph = ph; this.L = L; this.g = g;
    this.thickets = new Thickets(ph, TALLEST, (x, y, z, dx, dz, speed) => {
      const v = g.striker();
      if (v) g.hit?.({ p: { x, y, z, sy: 1, sz: 2, seed: hash2(x * 10, z * 10, 7) }, dx, dz, speed, v });
    });
    ph.beforeStep.add(this.before);
  }

  get size() { return this.down.length; }

  private meet = (c: RAPIER.Collider) => {
    if (this.ph.tagOf(c)?.kind === 'hedge' && !this.found.includes(c) && !this.thickets.has(c)) this.found.push(c);
    return true;
  };

  private plantOf(c: RAPIER.Collider) {
    const type = c.shape.type;
    if (this.ph.tagOf(c)?.id || (type !== RAPIER.ShapeType.Cuboid && type !== RAPIER.ShapeType.Cylinder)) return undefined;
    const t = c.translation();
    return this.L.plantsNear(t.x, t.z, 0.05).find((p) => (p.kind === 'hedge' || p.kind === 'shrub') && Math.abs(p.x - t.x) < 0.02 && Math.abs(p.z - t.z) < 0.02) ?? stoodAt<Plant>(t.x, t.z);
  }

  private before = (dt: number) => {
    this.since += dt;
    const v = this.g.striker(), b = v?.body;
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
        if (bite >= 0) this.slow(speed * bite * heft);
        continue;
      }
      if (p.sy > TALLEST || (p.x - t.x) * dx + (p.z - t.z) * dz < -0.5) continue;
      c.setEnabled(false);
      const was = flat.get(p);
      if (was) { was.c = c; continue; }
      const f = { p, c, dx, dz, age: 0 };
      flat.set(p, f); this.down.push(f);
      this.slow(speed * (1 - Math.exp(-DRAG * this.volume(p, dx, dz, v.size.x, (p.z - t.z) * dx - (p.x - t.x) * dz) * heft)));
      this.g.redraw?.(p);
      this.g.hit?.({ p, dx, dz, speed, v });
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

  pressDrawn(batches: Iterable<{ data: Float32Array; count: number; stride: number; commit(): void }>) {
    if (!this.down.length) return;
    for (const b of batches) {
      let any = false;
      for (let i = 0; i < b.count; i++) {
        const o = i * b.stride;
        for (const f of this.down) if (Math.abs(b.data[o] - f.p.x) < 0.01 && Math.abs(b.data[o + 2] - f.p.z) < 0.01) { press(f, b.data, o, 0); any = true; break; }
      }
      if (any) b.commit();
    }
  }

  update(dt: number, x: number, z: number) {
    if (!this.down.length) return;
    for (let i = this.down.length - 1; i >= 0; i--) {
      const f = this.down[i], p = f.p, d = Math.hypot(p.x - x, p.z - z), many = this.down.length > MOST;
      f.age += dt;
      if (!f.c.isValid() && d < 75) this.rebind(f);
      if (d < FAR) {
        if ((f.age < REST && !many) || d < (many ? 15 : NEAR) || this.g.seen?.(p.x, p.y + 0.5, p.z) || this.taken(p)) continue;
      }
      flat.delete(p); this.down.splice(i, 1);
      if (f.c.isValid()) f.c.setEnabled(true);
      this.g.redraw?.(p);
    }
  }

  private rebind(f: Flat) {
    this.found.length = 0;
    const at = spotOf(f.p);
    this.ph.world.intersectionsWithShape({ x: at.x, y: f.p.y + Math.min(0.4, f.p.sy / 2), z: at.z }, { x: 0, y: 0, z: 0, w: 1 }, this.probe, this.meet, undefined, PROBE);
    for (const c of this.found) if (this.plantOf(c) === f.p) { c.setEnabled(false); f.c = c; }
    this.found.length = 0;
  }

  private taken(p: Plant) {
    let hit = false;
    this.ph.world.intersectionsWithShape({ x: p.x, y: p.y + 0.8, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(Math.max(p.sx, p.sz) / 2 + 0.3), () => !(hit = true), undefined, BODIES);
    return hit;
  }
}
