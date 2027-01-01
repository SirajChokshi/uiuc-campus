import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Corridor } from '../ngen/corridor.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);
const FLOORS = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const R = 0.295;
export const ROUND = 0.4, FUNNEL = 0.65;
const GAP = 1.3;
export const APART = 0.74;

export interface Other { x: number; z: number; vx: number; vz: number; seated: boolean }
const gapFor = (q: Other) => (q.seated ? 0.64 : APART + 0.04);
const TIGHT = 0.6;

export class Guide {
  dx = 0; dz = 0;
  readonly others: Other[] = Array.from({ length: 8 }, () => ({ x: 0, z: 0, vx: 0, vz: 0, seated: false }));
  count = 0;
  corridor: Corridor | null = null;
  meeting = false;
  underground = false;

  private physics: Physics;
  private self: RAPIER.Collider;
  private shape = new RAPIER.Capsule(0.32, R);
  private slim = new RAPIER.Capsule(0.32, R - 0.02);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private p = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private ux = 0; private uz = -1;
  private lane = false;
  private lx = 0; private lz = 0; private ex = 0; private ez = 0;
  private drift = 0;
  private wait = 0;
  private side = 1;
  private less = 0; private more = 0; private k = 1;
  private held = 0; private through = 0;
  private space = APART;
  private passing = 0; private passWas = 0; private fresh = true; private passFor = -1;
  private noGround = (c: RAPIER.Collider) => c !== this.physics.ground && c.collisionGroups() >>> 16 !== GROUP.ground;

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  reset() { this.corridor?.reset(); this.lane = false; this.fresh = true; this.drift = this.wait = this.less = this.more = this.held = this.through = this.passing = 0; this.k = 1; }

  private cast(x: number, z: number, dx: number, dz: number, max: number, shape: RAPIER.Shape = this.shape) {
    this.p.x = x; this.p.z = z; this.d.x = dx; this.d.z = dz;
    return this.physics.world.castShape(this.p, ID, this.d, shape, 0, Math.max(max, 1e-3), false, NS, MASK, this.self);
  }
  private free(x: number, z: number, dx: number, dz: number, max: number, shape?: RAPIER.Shape) { return this.cast(x, z, dx, dz, max, shape)?.time_of_impact ?? max; }
  private clear(x: number, z: number, dx: number, dz: number, max: number, shape?: RAPIER.Shape) { return !this.cast(x, z, dx, dz, max, shape); }

  private floor(x: number, y: number, z: number, up = 0.45) {
    const r = this.ray.origin; r.x = x; r.y = y + up; r.z = z;
    const h = this.physics.world.castRay(this.ray, up + 0.6, false, NS, FLOORS, this.self, undefined, this.underground ? this.noGround : undefined);
    return h ? r.y - h.timeOfImpact : NaN;
  }

  step(f: V3, dx: number, dz: number, dt: number) {
    this.dx = dx; this.dz = dz;
    const len = Math.hypot(dx, dz), speed = len / dt;
    if (speed < 0.3) { this.lane = false; this.drift = this.less = this.more = this.wait = 0; this.k = 1; return; }
    const ux = dx / len, uz = dz / len, sx = -uz, sz = ux;
    if ((this.wait -= dt) <= 0 || ux * this.ux + uz * this.uz < 0.985) { this.wait = 0.05; this.fresh = true; this.look(f, ux, uz, speed); }

    let across = this.drift, k = 1;
    if (this.lane) {
      const off = (this.lx - f.x) * sx + (this.lz - f.z) * sz, ahead = (this.ex - f.x) * ux + (this.ez - f.z) * uz;
      const most = Math.min(2.4, (Math.abs(off) * 10) / speed);
      across = clamp(off / Math.max(0.15, ahead + 0.1), -most, most);
    }

    let stopped = false, met = false;
    const best = this.through <= 0 ? this.nearest(f, ux, uz, speed) : -1;
    if (best >= 0) {
      const q = this.others[best], d0 = Math.hypot(q.x - f.x, q.z - f.z);
      const closing = speed - (q.vx * ux + q.vz * uz), t = clamp(d0 / Math.max(1, closing), 0, 0.5) * 0.6;
      const ox = q.x + q.vx * t - f.x, oz = q.z + q.vz * t - f.z, fore = ox * ux + oz * uz, lat = ox * sx + oz * sz;
      met = true;
      if (this.fresh || this.passFor !== best) {
        this.space = gapFor(q); this.passWas = this.passSide(f, best, ux, uz, fore, lat, this.space);
        if (!this.passWas && !q.seated && (this.passWas = this.passSide(f, best, ux, uz, fore, lat, TIGHT + 0.02))) this.space = TIGHT + 0.02;
        this.passFor = best; this.fresh = false;
      }
      const gap = this.space;
      const s = this.passWas;
      if (s) {
        this.passing = s;
        const a = clamp((lat + s * gap) / Math.max(0.25, fore - 0.3), -1.5, 1.5);
        if (!this.lane || Math.abs(a) > Math.abs(across) || a * across < 0) across = a;
        if (d0 < gap + 0.1) k = 0.75;
      } else if (Math.abs(lat) < gap * 0.85) {
        const room = d0 - gap;
        k = Math.max(clamp(room / 0.45, 0, 1), clamp((q.vx * ux + q.vz * uz) / speed, 0, 1));
        stopped = room < 0.3;
      }
    }
    if (!met && this.fresh) { this.passing = 0; this.space = APART + 0.04; }
    if (stopped) { if ((this.held += dt) > 0.7) { this.through = 1.2; this.held = 0; } }
    else this.held = Math.max(0, this.held - dt);
    if (this.through > 0) { this.through -= dt; k = 0.6; }

    const n = Math.hypot(1, across), rate = 10 * dt;
    this.less += clamp(1 / n - 1 - this.less, -rate, rate);
    this.more += clamp(across / n - this.more, -rate, rate);
    this.k += clamp(k - this.k, -8 * dt, 5 * dt);
    const a = 1 + this.less, c = this.more, m = (len * this.k) / (Math.hypot(a, c) || 1);
    let mx = (ux * a + sx * c) * m, mz = (uz * a + sz * c) * m;

    if (this.through <= 0) for (let i = 0; i < this.count; i++) {
      const q = this.others[i], ox = q.x - f.x, oz = q.z - f.z, d0 = Math.hypot(ox, oz), gap = q.seated ? 0.58 : this.passing && this.space < APART ? TIGHT - 0.02 : APART;
      if (d0 > gap + 0.15 || d0 < 1e-3) continue;
      const nx = ox / d0, nz = oz / d0, into = mx * nx + mz * nz, allow = Math.max(0, d0 - gap) + Math.max(0, (q.vx * nx + q.vz * nz) * dt);
      if (into <= allow) continue;
      mx -= nx * (into - allow); mz -= nz * (into - allow);
      if (!stopped && !this.passing && into > len * 0.5 && (this.held += 2 * dt) > 0.7) { this.through = 1.2; this.held = 0; }
    }
    this.dx = mx; this.dz = mz;
    if (this.meeting && this.corridor && !this.lane && best < 0) { this.corridor.step(f, mx, mz, dt); this.dx = this.corridor.dx; this.dz = this.corridor.dz; }
  }

  private nearest(f: V3, ux: number, uz: number, speed: number) {
    let best = -1, least = Infinity;
    for (let i = 0; i < this.count; i++) {
      const q = this.others[i], d0 = Math.hypot(q.x - f.x, q.z - f.z), gap = gapFor(q);
      if (d0 < 1e-3 || d0 > 3) continue;
      const closing = speed - (q.vx * ux + q.vz * uz), t = clamp(d0 / Math.max(1, closing), 0, 0.5) * 0.6;
      const ox = q.x + q.vx * t - f.x, oz = q.z + q.vz * t - f.z, fore = ox * ux + oz * uz, lat = oz * ux - ox * uz;
      if (fore <= 0 || fore > gap + 0.7 + clamp(closing, 0.5, 4) * 0.4 || Math.abs(lat) >= gap || (closing < 0.2 && d0 > gap)) continue;
      if (fore < least) { least = fore; best = i; }
    }
    return best;
  }

  private passSide(f: V3, i: number, ux: number, uz: number, fore: number, lat: number, gap: number) {
    const sx = -uz, sz = ux, adv = Math.max(0, fore - 0.6);
    const first = this.passing && Math.abs(lat) < 0.3 ? this.passing : Math.abs(lat) > 0.04 ? -Math.sign(lat) : this.side;
    for (let n = 0; n < 2; n++) {
      const s = n ? -first : first, off = s * lat + gap;
      if (off > (n ? 0.95 : 1.15)) continue;
      const x0 = f.x + ux * adv, z0 = f.z + uz * adv;
      if (!this.clear(f.x, f.z, sx * s, sz * s, off, this.slim) && (adv < 0.1 || !this.clear(x0, z0, sx * s, sz * s, off, this.slim))) continue;
      const x = f.x + ux * fore + sx * s * off, z = f.z + uz * fore + sz * s * off;
      if (!this.clear(x - ux * 0.3, z - uz * 0.3, ux, uz, 0.5, this.slim)) continue;
      let taken = false;
      for (let j = 0; j < this.count && !taken; j++) if (j !== i && Math.hypot(this.others[j].x - x, this.others[j].z - z) < 0.6) taken = true;
      if (!taken) return s;
    }
    return 0;
  }

  private look(f: V3, ux: number, uz: number, speed: number) {
    if (ux * this.ux + uz * this.uz < 0.9) this.lane = false;
    this.ux = ux; this.uz = uz; this.drift = 0;
    const sx = -uz, sz = ux, reach = clamp(0.45 + speed * 0.38, 0.7, 1.6);
    const here = this.floor(f.x, f.y, f.z), there = this.floor(f.x + ux * 0.6, f.y, f.z + uz * 0.6, 0.6), rise = there - (Number.isNaN(here) ? f.y : here);
    this.p.y = f.y + 1.08 + (rise > 0.06 ? Math.min(0.5, rise + 0.05) : 0);
    const hit = this.cast(f.x, f.z, ux, uz, reach);

    if (this.lane) {
      const ahead = (this.ex - f.x) * ux + (this.ez - f.z) * uz, off = (this.lx - f.x) * sx + (this.lz - f.z) * sz;
      if (ahead < -0.25 || off * this.side < 0 || (!hit && (ahead < -0.05 || off * this.side < 0.05))) this.lane = false;
    }
    if (!hit) {
      if (!this.lane) {
        const r = this.free(f.x, f.z, sx, sz, 0.14), l = this.free(f.x, f.z, -sx, -sz, 0.14);
        if (r < 0.08 || l < 0.08) this.drift = clamp((r - l), -0.08, 0.08);
      }
      return;
    }
    if (hit.collider.parent()?.isDynamic()) { this.lane = false; return; }
    const ahead = hit.time_of_impact, nl = Math.hypot(hit.normal1.x, hit.normal1.z) || 1;
    const slant = -(hit.normal1.x * ux + hit.normal1.z * uz) / nl < 0.8;
    const back = Math.max(0, ahead - 0.02), bx = f.x + ux * back, bz = f.z + uz * back, deep = 0.55 + ahead - back;

    let best = 0, shift = 0, cost = Infinity;
    for (let i = 0; i < 2; i++) {
      const s = i ? -this.side : this.side, ax = sx * s, az = sz * s, room = this.free(bx, bz, ax, az, FUNNEL + 0.45) - 0.01;
      if (room < 0.03) continue;
      const keep = this.lane && s === this.side, limit = Math.min(room, FUNNEL + (keep ? 0.1 : 0));
      let lo = 0, hi = -1;
      for (let off = 0.1; lo < room; off += 0.12) {
        const t = Math.min(off, room);
        if (this.clear(bx + ax * t, bz + az * t, ux, uz, deep)) { hi = t; break; }
        if ((lo = t) >= limit) break;
      }
      if (hi < 0) continue;
      for (let j = 0; j < 3; j++) { const t = (lo + hi) / 2; if (this.clear(bx + ax * t, bz + az * t, ux, uz, deep)) hi = t; else lo = t; }
      if (hi > limit) continue;
      const inn = Math.min(deep - 0.05, ahead - back + R + 0.1), wide = 0.03 + this.free(bx + ax * (hi + 0.03) + ux * inn, bz + az * (hi + 0.03) + uz * inn, ax, az, GAP);
      const gap = wide < GAP;
      const most = (gap ? FUNNEL * (slant ? 0.75 : 1) : slant ? 0.25 : ROUND) + (keep ? 0.15 : -Math.max(0, ahead - 0.6) * 0.3);
      const price = hi - (keep ? 0.3 : 0) - (gap ? 0.05 : 0);
      if (hi > most || price >= cost) continue;
      cost = price; best = s;
      shift = Math.min(room, hi + (gap ? Math.min(wide / 2, 0.25) : 0.12));
    }
    if (best && !Number.isNaN(here) && Number.isNaN(this.floor(bx + sx * best * shift + ux * deep, f.y, bz + sz * best * shift + uz * deep, 0.55))) best = 0;
    if (!best) { this.lane = false; return; }
    this.lane = true; this.side = best;
    this.lx = f.x + sx * best * shift; this.lz = f.z + sz * best * shift;
    this.ex = f.x + ux * ahead; this.ez = f.z + uz * ahead;
  }
}
