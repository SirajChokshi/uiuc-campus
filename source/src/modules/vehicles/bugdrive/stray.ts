import { Quaternion, Vector3 } from 'three';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Breakable, Breakables } from '../../world/api.ts';
import { breakingSpeed } from '../../world/breakable.ts';
import type { Vehicle } from '../api.ts';
import type { Car } from '../vehicle.ts';

const PROBE = groups(GROUP.all, GROUP.static);
const RANGE = 80, STRIKER = 600;

type Choosing = Breakables & { meets?: ((found: readonly Breakable[], vehicle: Vehicle) => void) | null };

const q = new Quaternion(), mid = new Vector3(), at = { x: 0, y: 0, z: 0 }, vel = { x: 0, y: 0, z: 0 };

export class Strays {
  private ctx: Ctx;
  private set!: Choosing;
  private found: Breakable[] = [];
  private boxes = new WeakMap<Car, RAPIER.Cuboid>();
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private meet = (c: RAPIER.Collider) => {
    const p = this.set.of(c);
    if (p && !this.found.includes(p)) this.found.push(p);
    return true;
  };

  step(cars: Iterable<Car>, dt: number) {
    const S = this.ctx.services, set = S.world?.breakables as Choosing | undefined, eye = S.player?.position;
    if (!set || !eye || (!set.auto && !set.meets)) return;
    this.set = set;
    for (const v of cars) {
      const b = v.body, c = v.chassis;
      if (!b || !c || v.driver === 'player' || v.spec.two || v.spec.mass < STRIKER) continue;
      const l = c.preVel, speed = Math.hypot(l.x, l.z);
      if (speed < 2.2 || Math.abs(v.cur.x - eye.x) > RANGE || Math.abs(v.cur.z - eye.z) > RANGE) continue;
      this.sweep(v, b, l.x, l.z, speed, dt);
    }
  }

  private sweep(v: Car, b: RAPIER.RigidBody, vx: number, vz: number, speed: number, dt: number) {
    let box = this.boxes.get(v);
    if (!box) this.boxes.set(v, (box = new RAPIER.Cuboid(v.size.x / 2 + 0.04, 0.55, v.size.z / 2 + 0.04)));
    const t = b.translation(), rot = b.rotation(), dx = vx / speed, dz = vz / speed;
    mid.set(0, 0.8, 0).applyQuaternion(q.copy(rot));
    const reach = speed * dt * 1.5 + 0.1, n = Math.ceil(reach / 0.4), F = this.found;
    F.length = 0;
    at.y = t.y + mid.y;
    for (let i = 0; i <= n; i++) {
      const s = (reach * i) / n;
      at.x = t.x + mid.x + dx * s; at.z = t.z + mid.z + dz * s;
      this.ctx.physics.world.intersectionsWithShape(at, rot, box, this.meet, undefined, PROBE);
    }
    if (!F.length) return;
    const ahead = (p: Breakable) => (p.x - t.x) * dx + (p.z - t.z) * dz;
    F.sort((a, c) => ahead(a) - ahead(c));
    if (!this.set.auto) { this.set.meets?.(F, v as Vehicle); return; }
    let keep = 1;
    for (const p of F) {
      if (ahead(p) < 0 || speed < breakingSpeed(p)) continue;
      const side = Math.max(-1, Math.min(1, ((p.x - t.x) * -dz + (p.z - t.z) * dx) / (v.size.x / 2)));
      if (this.set.knock(p, { vx, vz, vehicle: v as Vehicle, side })) keep *= 1 - Math.min(0.1, p.mass / (p.mass + v.spec.mass));
    }
    if (keep < 1) {
      const l = b.linvel();
      vel.x = l.x * keep; vel.y = l.y; vel.z = l.z * keep;
      b.setLinvel(vel, false);
      v.chassis!.preVel.x *= keep; v.chassis!.preVel.z *= keep;
    }
  }
}
