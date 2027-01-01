import { Quaternion, Vector3 } from 'three';
import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';

const WHEELS = groups(GROUP.vehicle, GROUP.ground | GROUP.static | GROUP.prop);
const SOLID = GROUP.static | GROUP.prop;
const STEP = 0.25;
const INNER = 0.05;

const q = new Quaternion(), at = new Vector3(), pos = new Vector3(), ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const put = { x: 0, y: 0, z: 0 };
const solid = (o: RAPIER.Collider) => ((o.collisionGroups() >>> 16) & SOLID) !== 0;

export class Footing {
  private p: Physics;
  private b: RAPIER.RigidBody;
  private c: RAPIER.DynamicRayCastVehicleController;
  private home: { x: number; y: number; z: number }[] = [];
  private reach: number;
  private moved = [false, false, false, false];
  private held: RAPIER.Collider[] = [];
  private allow = (o: RAPIER.Collider) => { for (const h of this.held) if (h.handle === o.handle) return false; return true; };

  constructor(p: Physics, b: RAPIER.RigidBody, c: RAPIER.DynamicRayCastVehicleController) {
    this.p = p; this.b = b; this.c = c;
    for (let i = 0; i < 4; i++) { const h = c.wheelChassisConnectionPointCs(i)!; this.home.push({ x: h.x, y: h.y, z: h.z }); }
    this.reach = c.wheelSuspensionRestLength(0)! + c.wheelRadius(0)!;
    const run = c.updateVehicle.bind(c);
    c.updateVehicle = (dt, flags, mask, filter) => run(dt, flags, mask, this.held.length ? this.allow : filter);
  }

  reset() {
    this.held.length = 0;
    for (let i = 0; i < 4; i++) this.place(i, false);
  }

  private place(i: number, inward: boolean) {
    if (inward === this.moved[i]) return;
    const h = this.home[i];
    this.moved[i] = inward;
    put.x = inward ? Math.sign(h.x) * INNER : h.x; put.y = h.y; put.z = h.z;
    this.c.setWheelChassisConnectionPointCs(i, put);
  }

  private aim(x: number, y: number, z: number) {
    at.set(x, y, z).applyQuaternion(q).add(pos);
    ray.origin.x = at.x; ray.origin.y = at.y; ray.origin.z = at.z;
  }

  private cast(x: number, y: number, z: number, len: number) {
    this.aim(x, y, z);
    return this.p.world.castRay(ray, len, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WHEELS, undefined, this.b, this.held.length ? this.allow : undefined);
  }

  step(ledge: number) {
    q.copy(this.b.rotation());
    this.b.translation(pos);
    for (let k = this.held.length - 1; k >= 0; k--) {
      const o = this.held[k];
      if (!o.isValid() || !this.over(o) || this.carries(o)) this.held.splice(k, 1);
    }
    for (let axle = 0; axle < 4; axle += 2) {
      let floor = NaN, known = false;
      for (let i = axle; i < axle + 2; i++) {
        const h = this.home[i], hit = this.cast(h.x, h.y, h.z, this.reach);
        let inward = false;
        if (hit && solid(hit.collider) && at.y - hit.timeOfImpact > ledge + 0.1) {
          const top = at.y - hit.timeOfImpact, o = hit.collider;
          if (hit.timeOfImpact <= 1e-4) this.hold(o);
          else {
            if (!known) {
              known = true;
              const m = this.cast(0, h.y, h.z, this.reach + 1.5);
              floor = m ? at.y - m.timeOfImpact : -Infinity;
              if (m && m.timeOfImpact <= 1e-4 && solid(m.collider) && this.hold(m.collider)) floor = NaN;
            }
            inward = top - floor > (this.moved[i] ? STEP - 0.05 : STEP);
          }
        }
        this.place(i, inward);
      }
    }
  }

  private over(o: RAPIER.Collider) {
    for (const h of this.home) {
      this.aim(h.x, h.y, h.z);
      if (o.castRay(ray, this.reach + 0.1, true) >= 0) return true;
    }
    return false;
  }

  private carries(o: RAPIER.Collider) {
    for (let axle = 0; axle < 4; axle += 2) {
      const h = this.home[axle];
      this.aim(0, h.y, h.z);
      const d = o.castRay(ray, this.reach + 0.1, true);
      if (d > h.y - STEP) return true;
    }
    return false;
  }

  private hold(o: RAPIER.Collider) {
    const t = o.shapeType();
    if (t === RAPIER.ShapeType.TriMesh || t === RAPIER.ShapeType.HeightField || t === RAPIER.ShapeType.Compound || this.carries(o)) return false;
    if (this.allow(o)) this.held.push(o);
    return true;
  }
}
