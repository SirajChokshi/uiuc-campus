import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const WALLS = groups(GROUP.player, GROUP.static | GROUP.prop);
const SOLID = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop | GROUP.resting);
const FLOORS = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const R = 0.27, SKIN = 0.03;
const JOG = 0.55;
const DETOUR = 1.7;
const LONG = 2.4;
const STEEPEST = 0.77;
const PAST = 0.6;
const SLANT = 1.8;
const FACADES = new Set(['building', 'landmark', 'home', 'storefront', 'wall']);
const BARRIERS = /fence|rail|gate|hedge|wall|building|landmark|home|stair|ramp|water|interior/;
const PROBES = [[0, 1], [0.64, 0.77]];

class Jog {
  private physics: Physics;
  private self: RAPIER.Collider;
  private torso = new RAPIER.Capsule(0.38, R);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private o: V3 = { x: 0, y: 0, z: 0 };
  private d: V3 = { x: 0, y: 0, z: 0 };
  readonly out: V3 = { x: 0, y: 0, z: 0 };
  private wait = 0;
  private held = 0; private hx = 0; private hz = 0; private hgap = 0;
  private near: RAPIER.Collider[] = [];
  private gather = (c: RAPIER.Collider) => { this.near.push(c); return true; };
  private ball = new RAPIER.Ball(1.6);

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  private facade(c: RAPIER.Collider) { return !c.parent() && FACADES.has(this.physics.tagOf(c)?.kind ?? ''); }

  private cast(x: number, y: number, z: number, dx: number, dz: number, max: number) {
    const o = this.ray.origin, v = this.d; o.x = x; o.y = y; o.z = z; v.x = dx; v.y = 0; v.z = dz;
    this.ray.dir = v;
    return this.physics.world.castRayAndGetNormal(this.ray, max, true, NO_SENSORS, WALLS, this.self);
  }

  private sweep(x: number, y: number, z: number, dx: number, dz: number, max: number) {
    const o = this.o, v = this.d; o.x = x; o.y = y + 1.12; o.z = z; v.x = dx; v.y = 0; v.z = dz;
    return this.physics.world.castShape(o, ID, v, this.torso, 0, max, false, NO_SENSORS, SOLID, this.self);
  }
  private room(x: number, y: number, z: number, dx: number, dz: number, max: number) { return this.sweep(x, y, z, dx, dz, max)?.time_of_impact ?? max; }

  private floor(x: number, y: number, z: number) {
    const o = this.ray.origin; o.x = x; o.y = y + 0.4; o.z = z;
    this.ray.dir = DOWN;
    const h = this.physics.world.castRay(this.ray, 0.8, true, NO_SENSORS, FLOORS, this.self);
    return h ? y + 0.4 - h.timeOfImpact : NaN;
  }

  private extent(c: RAPIER.Collider, ux: number, uz: number) {
    if (c.parent()) return NaN;
    const t = c.shapeType();
    if (t === RAPIER.ShapeType.Cylinder) return c.radius();
    if (t !== RAPIER.ShapeType.Cuboid) return NaN;
    const h = c.halfExtents()!, q = c.rotation();
    if (Math.abs(q.x) + Math.abs(q.z) > 0.1) return NaN;
    const ax = 1 - 2 * q.y * q.y, az = -2 * q.y * q.w;
    return Math.abs(ax * ux + az * uz) * h.x + Math.abs(-az * ux + ax * uz) * h.z;
  }

  private clutter(c: RAPIER.Collider, y: number) {
    const kind = this.physics.tagOf(c)?.kind ?? '';
    if (BARRIERS.test(kind) || /tree/.test(kind)) return false;
    const t = c.shapeType();
    const hh = t === RAPIER.ShapeType.Cuboid ? c.halfExtents()!.y : t === RAPIER.ShapeType.Cylinder ? c.halfHeight() : NaN;
    return c.translation().y - hh < y + 0.8 && c.translation().y + hh > y + 0.45;
  }

  steer(f: V3, dx: number, dz: number, mx: number, my: number, mz: number, dt: number): V3 | null {
    const len = Math.hypot(dx, dz), speed = len / dt;
    if (speed < 0.5 || my > 0.05) return null;
    const got = Math.hypot(mx, mz);
    if (this.wait > 0 && got > len * 0.6) { this.wait -= dt; return null; }
    this.wait = 0.08;
    const ux = dx / len, uz = dz / len, look = Math.min(1.8, 0.8 + speed * 0.22);
    if ((this.held -= dt) > 0) {
      const r = this.follow(f, len, ux, uz, this.hx, this.hz, look, f.x * this.hx + f.z * this.hz - this.hgap);
      if (r) { r.y = Math.min(my, 0); return r; }
    }
    for (const s of [1, -1]) for (const [a, b] of PROBES) {
      const px = ux * a - uz * b * s, pz = uz * a + ux * b * s;
      const hit = this.cast(f.x, f.y + 1.5, f.z, px, pz, 2.2);
      if (!hit || hit.timeOfImpact <= 0 || Math.abs(hit.normal.y) > 0.3 || !this.facade(hit.collider)) continue;
      let nx = hit.normal.x, nz = hit.normal.z;
      const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      if (nx * px + nz * pz > 0) { nx = -nx; nz = -nz; }
      const r = this.follow(f, len, ux, uz, nx, nz, look, hit.timeOfImpact * -(px * nx + pz * nz));
      if (r) { r.y = Math.min(my, 0); return r; }
    }
    return null;
  }

  private follow(f: V3, len: number, ux: number, uz: number, nx: number, nz: number, look: number, gap: number) {
    const into = -(ux * nx + uz * nz);
    if (into < -0.1 || into > STEEPEST) return null;
    let tx = -nz, tz = nx;
    if (tx * ux + tz * uz < 0) { tx = -tx; tz = -tz; }
    const r = this.round(f, len, tx, tz, nx, nz, look, Math.sqrt(1 - into * into), gap);
    if (r) { this.wait = 0; this.held = 0.3; this.hx = nx; this.hz = nz; this.hgap = f.x * nx + f.z * nz - gap; }
    return r;
  }

  private round(f: V3, len: number, tx: number, tz: number, nx: number, nz: number, look: number, share: number, gap: number): V3 | null {
    const hit = this.sweep(f.x, f.y, f.z, tx, tz, look);
    if (!hit) return null;
    const ahead = hit.time_of_impact, c = hit.collider;
    let need = 0, past = ahead + PAST;
    const along = this.extent(c, tx, tz);
    if (along * 2 <= LONG && this.clutter(c, f.y)) {
      const p = c.translation();
      this.near.length = 0;
      this.o.x = p.x; this.o.y = f.y + 1; this.o.z = p.z;
      this.physics.world.intersectionsWithShape(this.o, ID, this.ball, this.gather, NO_SENSORS, WALLS, this.self);
      let far = 0, inner = Infinity, outer = -Infinity;
      for (let pass = 0; pass < 3; pass++) for (const k of this.near) {
        if (k !== c && !this.clutter(k, f.y)) continue;
        const ea = this.extent(k, tx, tz), eo = this.extent(k, nx, nz);
        if (!(ea * 2 <= LONG)) continue;
        const q = k.translation(), ka = (q.x - f.x) * tx + (q.z - f.z) * tz, ko = (q.x - f.x) * nx + (q.z - f.z) * nz;
        if (k !== c && (ka + ea < ahead || ka - ea > Math.max(far, ahead + R) + 2 * R || ko - eo > outer + 2 * R || ko + eo < inner - 2 * R)) continue;
        far = Math.max(far, ka + ea); inner = Math.min(inner, ko - eo); outer = Math.max(outer, ko + eo);
      }
      this.near.length = 0;
      if (inner + gap > 2 * R + 0.2) return null;
      need = outer + R + SKIN + 0.02;
      if (need > DETOUR) return null;
      past = Math.max(ahead + PAST, Math.min(far + 0.3, ahead + LONG));
    } else {
      if (!this.facade(c) || gap > 1.1) return null;
      const side = this.room(f.x, f.y, f.z, nx, nz, JOG + 0.02);
      if (side < 0.03) return null;
      for (const k of [ahead + R + 0.12, ahead + R + 0.47]) {
        const back = this.sweep(f.x + tx * k + nx * side, f.y, f.z + tz * k + nz * side, -nx, -nz, side + 0.05);
        if (!back) continue;
        if (back.time_of_impact < 0.005) return null;
        need = Math.max(need, side - back.time_of_impact + SKIN);
      }
      if (need > JOG) return null;
    }
    if (need < 0.01 || this.room(f.x, f.y, f.z, nx, nz, need + SKIN) < need + SKIN - 1e-3) return null;
    const ox = f.x + nx * need, oz = f.z + nz * need;
    if (this.room(ox, f.y, oz, tx, tz, past) < past - 1e-3) return null;
    const g = this.floor(ox + tx * (ahead + 0.3), f.y, oz + tz * (ahead + 0.3));
    if (!(Math.abs(g - f.y) < 0.3)) return null;
    const pace = len * Math.sqrt(share), slant = Math.min(SLANT, need / Math.max(ahead + R * 0.3, 0.05));
    let fwd = pace / Math.sqrt(1 + slant * slant);
    const out = Math.min(need, fwd * slant);
    fwd = Math.max(0, Math.min(fwd, this.room(f.x + nx * out, f.y, f.z + nz * out, tx, tz, fwd + SKIN) - SKIN));
    this.out.x = tx * fwd + nx * out; this.out.z = tz * fwd + nz * out;
    return this.out;
  }
}

const helpers = new WeakMap<RAPIER.Collider, Jog>();

export function roundJog(physics: Physics, self: RAPIER.Collider, f: V3, dx: number, dz: number, mx: number, my: number, mz: number, dt: number): V3 | null {
  let j = helpers.get(self);
  if (!j) helpers.set(self, j = new Jog(physics, self));
  return j.steer(f, dx, dz, mx, my, mz, dt);
}
