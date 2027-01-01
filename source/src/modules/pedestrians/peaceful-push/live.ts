import { GROUP, groups, type Physics, type RAPIER } from '../../../core/physics.ts';
import { mayHarm } from '../../../core/peaceful-vehicles.ts';

interface V3 { x: number; y: number; z: number }
const SOLID = GROUP.static | GROUP.prop | GROUP.resting;
const MASK = groups(GROUP.all, SOLID);
const KNEE = 0.5, CHEST = 1.1, SHOULDER = 0.25;
const MOST = 2000;
interface Cast { t: number; nx: number; nz: number; kind: string; tag: string }
interface Statics { cast?(a: { kind: string; halfWidth: number }, x: number, y: number, z: number, yaw: number, ux: number, uy: number, uz: number, max: number, self: unknown, out: Cast): number }

const shared = new WeakSet<object>();

export class LiveWalls {
  private ph: Physics;
  private fresh: RAPIER.Collider[] = [];
  private ray: RAPIER.Ray;
  private from: V3 = { x: 0, y: 0, z: 0 };
  nx = 0; nz = 0;

  constructor(ph: Physics) {
    this.ph = ph;
    this.ray = new ph.R.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    const w = ph.world, make = w.createCollider, step = w.step;
    w.createCollider = (desc, body) => {
      const c = make.call(w, desc, body);
      if (this.fresh.length >= MOST) this.fresh.shift();
      this.fresh.push(c);
      return c;
    };
    w.step = (...a) => { step.apply(w, a); this.fresh.length = 0; };
  }

  private side: V3 = { x: 0, y: 0, z: 0 };
  private keep = (c: RAPIER.Collider) => !c.isSensor() && !c.containsPoint(this.from) && !c.containsPoint(this.side);

  private cast(x: number, y: number, z: number, ux: number, uz: number, max: number, onlyFresh: boolean) {
    const r = this.ray, w = this.ph.world;
    r.origin.x = this.side.x = x; r.origin.y = this.side.y = y; r.origin.z = this.side.z = z; r.dir.x = ux; r.dir.y = 0; r.dir.z = uz;
    let best = max;
    const hit = onlyFresh ? null : w.castRayAndGetNormal(r, max, true, this.ph.R.QueryFilterFlags.EXCLUDE_SENSORS, MASK, undefined, undefined, this.keep);
    if (hit && hit.timeOfImpact <= best) { best = hit.timeOfImpact; this.nx = hit.normal.x; this.nz = hit.normal.z; }
    for (let i = 0; i < this.fresh.length; i++) {
      const c = this.fresh[i];
      if (!c.isValid() || !c.isEnabled() || !((c.collisionGroups() >>> 16) & SOLID) || !this.keep(c)) continue;
      const h = c.castRayAndGetNormal(r, best, true);
      if (h && h.timeOfImpact >= 0 && h.timeOfImpact <= best) { best = h.timeOfImpact; this.nx = h.normal.x; this.nz = h.normal.z; }
    }
    return best;
  }

  freshBetween(a: V3, b: V3) {
    if (!this.fresh.length) return false;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 1e-4) return false;
    const r = this.ray;
    r.origin.x = a.x; r.origin.y = a.y + 1.6; r.origin.z = a.z; r.dir.x = (b.x - a.x) / d; r.dir.y = 0; r.dir.z = (b.z - a.z) / d;
    for (let i = 0; i < this.fresh.length; i++) {
      const c = this.fresh[i];
      if (!c.isValid() || !c.isEnabled() || c.isSensor() || !((c.collisionGroups() >>> 16) & GROUP.static)) continue;
      if (c.castRay(r, d, true) >= 0) return true;
    }
    return false;
  }

  share(statics: Statics | undefined) {
    if (!statics?.cast || shared.has(statics)) return;
    shared.add(statics);
    const cast = statics.cast.bind(statics);
    statics.cast = (a, x, y, z, yaw, ux, uy, uz, max, self, out) => {
      const t = cast(a, x, y, z, yaw, ux, uy, uz, max, self, out);
      if (!this.fresh.length || a.kind === 'car' || mayHarm()) return t;
      const far = Math.min(t, max) + a.halfWidth, d = this.room(x, y, z, ux, uz, far, true);
      if (d >= far) return t;
      out.t = Math.max(0, d - a.halfWidth); out.nx = this.nx; out.nz = this.nz; out.kind = 'wall'; out.tag = '';
      return out.t;
    };
  }

  room(x: number, y: number, z: number, ux: number, uz: number, max: number, onlyFresh = false) {
    let best = max, nx = 0, nz = 0;
    for (let h = 0; h < 2; h++) {
      const hy = y + (h ? CHEST : KNEE);
      this.from.x = x; this.from.y = hy; this.from.z = z;
      for (let s = -1; s <= 1; s++) {
        const d = this.cast(x - uz * SHOULDER * s, hy, z + ux * SHOULDER * s, ux, uz, best, onlyFresh);
        if (d < best) { best = d; nx = this.nx; nz = this.nz; }
      }
    }
    const l = Math.hypot(nx, nz);
    this.nx = l > 1e-3 ? nx / l : -ux; this.nz = l > 1e-3 ? nz / l : -uz;
    return best;
  }
}
