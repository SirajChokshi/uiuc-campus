import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const FILTER = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop | GROUP.resting);
const RADIUS = 0.27, HALF = 0.61, LIFT = 0.91, SKIN = 0.03;
const STEEP = 0.55;
const MOST_OFF = 0.08;

class AirSlide {
  private physics: Physics;
  private self: RAPIER.Collider;
  private shape = new RAPIER.Capsule(HALF, RADIUS);
  private at: V3 = { x: 0, y: 0, z: 0 };
  private dir: V3 = { x: 0, y: 0, z: 0 };
  private out: V3 = { x: 0, y: 0, z: 0 };
  private pred: ((c: RAPIER.Collider) => boolean) | undefined;
  private hit: RAPIER.ColliderShapeCastHit | null = null;

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  private room(f: V3, ox: number, oy: number, oz: number, x: number, y: number, z: number, most: number) {
    const a = this.at, d = this.dir;
    a.x = f.x + ox; a.y = f.y + LIFT + oy; a.z = f.z + oz;
    d.x = x; d.y = y; d.z = z;
    this.hit = this.physics.world.castShape(a, ID, d, this.shape, 0, most + SKIN, false, NO_SENSORS, FILTER, this.self, undefined, this.pred);
    return this.hit ? Math.max(0, this.hit.time_of_impact - SKIN) : most;
  }

  fix(f: V3, dx: number, dy: number, dz: number, m: V3, pred?: (c: RAPIER.Collider) => boolean): V3 {
    const want = Math.abs(dy);
    this.pred = pred;
    const s = dy > 0 ? 1 : -1;
    let go = this.room(f, 0, 0, 0, 0, s, 0, want), ox = 0, oz = 0, off = false;
    const n = this.hit?.normal1;
    if (n && go < want * 0.5) {
      if (Math.abs(n.y) >= STEEP) return m;
      const l = Math.hypot(n.x, n.z);
      if (l < 1e-3) return m;
      const ux = n.x / l, uz = n.z / l;
      const away = this.room(f, 0, 0, 0, ux, 0, uz, Math.min(MOST_OFF, Math.max(0.01, (want * Math.abs(n.y)) / l + 0.005)));
      if (away <= 0) return m;
      ox = ux * away; oz = uz * away; off = true;
      go = this.room(f, ox, 0, oz, 0, s, 0, want);
    }
    if (go < 0.002 || go <= m.y * s + 0.002) return m;
    const len = Math.hypot(dx, dz);
    if (!off && len > 1e-4) {
      const ux = dx / len, uz = dz / len, a = this.room(f, 0, s * go, 0, ux, 0, uz, len);
      ox = ux * a; oz = uz * a;
    }
    const o = this.out;
    o.x = ox; o.y = s * go; o.z = oz;
    return o;
  }
}

const slides = new WeakMap<RAPIER.Collider, AirSlide>();

export function airSlide(physics: Physics, self: RAPIER.Collider, f: V3, dx: number, dy: number, dz: number, m: V3, pred?: (c: RAPIER.Collider) => boolean): V3 {
  if (Math.abs(dy) < 1e-4 || m.y / dy >= 0.5) return m;
  let a = slides.get(self);
  if (!a) slides.set(self, (a = new AirSlide(physics, self)));
  return a.fix(f, dx, dy, dz, m, pred);
}
