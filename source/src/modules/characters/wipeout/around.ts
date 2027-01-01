import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { HEAD, N, surround, type Doll, type Hull, type Wall } from './doll.ts';
import { overturned, wreckHull } from './overturned.ts';
import { Footing, MORE_RAYS, type Down } from './footing.ts';

const SOLID = GROUP.static | GROUP.prop;
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const PROBES = [0, 3, HEAD, 13, 14];
const NEAREST = [0, 0, 1, 1, 0, 1, 2, 1, 1, 1, 1, 3, 4, 3, 4];
export const MOST_RAYS = 16 + MORE_RAYS;

export interface Options { cars: boolean; ignore?: Vehicle | null; underground?: boolean; floor?: number }

export class Around {
  readonly S = surround();
  private ctx: Ctx;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private o: Options;
  private walls: Wall[] = [];
  private pool: Hull[] = [];
  private hulls: Hull[] = [];
  private skip: (c: RAPIER.Collider) => boolean;
  private mask: number;
  private base: number;
  private rays = 0;
  private until = Infinity;
  private fan = 0;
  private footing = new Footing();
  private down = (x: number, top: number, z: number, far: number, out: Down) => {
    const h = this.hit(x, top, z, 0, -1, 0, far);
    if (!h) return false;
    out.y = top - h.timeOfImpact; out.nx = h.normal.x; out.ny = h.normal.y; out.nz = h.normal.z;
    return true;
  };
  ground = 0;
  collider: RAPIER.Collider | null = null;

  constructor(ctx: Ctx, o: Options, y: number) {
    this.ctx = ctx; this.o = o; this.base = y;
    const g = ctx.physics.ground;
    this.mask = GROUP.ground | GROUP.static | GROUP.prop;
    this.skip = (c) => {
      if (o.underground && (c === g || c.collisionGroups() >>> 16 === GROUP.ground)) return false;
      const b = c.parent();
      return !b?.isDynamic() || b.mass() > 15;
    };
  }

  get cast() { return this.rays; }

  private hit(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number, mask = this.mask) {
    if (this.rays >= this.until) return null;
    const R = this.ray; this.rays++;
    R.origin.x = x; R.origin.y = y; R.origin.z = z; R.dir.x = dx; R.dir.y = dy; R.dir.z = dz;
    return this.ctx.physics.world.castRayAndGetNormal(R, far, false, NO_SENSORS, groups(GROUP.player, mask), undefined, undefined, this.skip);
  }

  floor(x: number, top: number, z: number, far = 40) {
    const h = this.hit(x, top, z, 0, -1, 0, far);
    if (h) return top - h.timeOfImpact;
    return this.o.floor ?? (this.o.underground ? NaN : this.ctx.geo.height(x, z));
  }

  solid(x: number, y: number, z: number, dx: number, dz: number, far: number) { return this.hit(x, y, z, dx, 0, dz, far, SOLID); }
  letCars() { this.o.ignore = null; }
  inside(d: Doll) {
    const v = this.o.ignore;
    if (!v || d.c[1] > v.position.y + v.size.y) return false;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), px = d.c[0] - v.position.x, pz = d.c[2] - v.position.z;
    return Math.abs(px * fx + pz * fz) < v.size.z / 2 + 0.4 && Math.abs(pz * fx - px * fz) < v.size.x / 2 + 0.4;
  }

  gather(d: Doll, dt: number) {
    this.until = this.rays + MOST_RAYS;
    const S = this.S, X = d.x, [cx, cy, cz] = d.c, vx = d.vel[0], vz = d.vel[2], sp = Math.hypot(vx, vz);
    const under = this.hit(cx, cy + 0.3, cz, 0, -1, 0, 60);
    const gy = under ? cy + 0.3 - under.timeOfImpact : this.o.floor ?? (this.o.underground ? this.base - 30 : this.ctx.geo.height(cx, cz));
    this.ground = gy;
    this.collider = under?.collider ?? null;
    const near = cy - gy < 2.5 + Math.max(0, -d.vel[1]) * dt * 2;
    for (let p = 0; p < PROBES.length; p++) {
      const i = PROBES[p] * 3, x = X[i], z = X[i + 2], top = Math.max(cy, X[i + 1]) + 0.25;
      let y = gy, nx = under?.normal.x ?? 0, ny = under?.normal.y ?? 1, nz = under?.normal.z ?? 0;
      const h = near ? this.hit(x, top, z, 0, -1, 0, Math.max(4, top - gy + 1)) : null;
      if (h) { y = top - h.timeOfImpact; nx = h.normal.x; ny = h.normal.y; nz = h.normal.z; }
      if (ny < 0.5) { nx = nz = 0; ny = 1; }
      for (let k = 0; k < N; k++) if (NEAREST[k] === p) { S.gx[k] = x; S.gz[k] = z; S.gy[k] = y; S.sx[k] = -nx / ny; S.sz[k] = -nz / ny; }
    }
    if (near) this.footing.fill(S, X, cy, gy, dt, this.down);
    this.scan(d, dt, sp);
    this.until = Infinity;
    this.gatherCars(cx, cy, cz);
  }
  private scan(d: Doll, dt: number, sp: number) {
    const [cx, cy, cz] = d.c, vx = d.vel[0], vy = d.vel[1], vz = d.vel[2];
    const W = this.walls;
    for (let i = W.length - 1; i >= 0; i--) {
      const w = W[i], dist = (cx - w.x) * w.nx + (cy - w.y) * w.ny + (cz - w.z) * w.nz;
      if (dist > 2.2 || dist < -0.3 || Math.hypot(cx - w.x, cz - w.z) > 2.5) W.splice(i, 1);
    }
    const look = (dx: number, dy: number, dz: number, far: number, y = cy) => {
      const h = this.hit(cx, y, cz, dx, dy, dz, far, SOLID);
      if (!h) return;
      let { x: nx, y: ny, z: nz } = h.normal;
      if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz; }
      if (ny > 0.7) return;
      const px = cx + dx * h.timeOfImpact, py = y + dy * h.timeOfImpact, pz = cz + dz * h.timeOfImpact;
      for (const w of W) if (w.nx * nx + w.ny * ny + w.nz * nz > 0.97 && Math.abs((px - w.x) * w.nx + (py - w.y) * w.ny + (pz - w.z) * w.nz) < 0.1) { w.x = px; w.y = py; w.z = pz; return; }
      let wide = 1.6, top = py + 6;
      const l = Math.hypot(nx, nz) || 1, ax = -nz / l, az = nx / l;
      if (Math.abs(ny) < 0.7 && this.until - this.rays >= 4) {
        const beside = (k: number, up = 0) => !!this.hit(px + nx * 0.3 + ax * k, py + up, pz + nz * 0.3 + az * k, -nx / l, 0, -nz / l, 0.8, SOLID);
        const left = beside(0.8), right = beside(-0.8);
        if (!left || !right) wide = left || right ? 0.9 : 0.4;
        if (!beside(0, 0.8)) { const cap = this.hit(px - nx * 0.08, py + 0.8, pz - nz * 0.08, 0, -1, 0, 0.8, SOLID); top = cap ? py + 0.8 - cap.timeOfImpact : py + 0.4; }
      }
      if (W.length > 5) W.shift();
      W.push({ x: px, y: py, z: pz, nx, ny, nz, wide, top });
    };
    const far = 1.3 + sp * dt * 3;
    if (sp > 0.5) {
      const l = Math.hypot(vx, vy, vz);
      look(vx / sp, 0, vz / sp, far);
      look(vx / l, vy / l, vz / l, far);
      look(vx / sp, 0, vz / sp, far, Math.max(this.ground + 0.6, cy - 0.3));
    }
    this.fan += 2.4;
    look(Math.sin(this.fan), 0, Math.cos(this.fan), 1.3);
    if (vy > 1) look(0, 1, 0, 1.2 + vy * dt * 2);
    this.S.walls = W;
  }

  private box(): Hull {
    const n = this.hulls.length;
    const h = (this.pool[n] ??= { x: 0, y: 0, z: 0, fx: 0, fz: -1, hw: 1, ahead: 1, behind: 1, y0: 0, y1: 1, vx: 0, vz: 0 });
    this.hulls.push(h);
    return h;
  }

  private gatherCars(x: number, y: number, z: number) {
    this.hulls.length = 0;
    this.S.hulls = this.hulls;
    if (!this.o.cars) return;
    for (const v of this.ctx.services.vehicles?.near(x, z, 10) ?? []) {
      if (v === this.o.ignore || v.kind === 'bike' || v.kind === 'scooter' || !v.object?.visible) continue;
      if (v.size.x < 1.2 || Math.abs(v.position.y - y) > 8) continue;
      const q = v.object.quaternion;
      if (q && overturned(q)) {
        const b = v.body?.isValid() && v.body.isDynamic() ? v.body.linvel() : null;
        wreckHull(v.position, q, v.size, b?.x ?? 0, b?.z ?? 0, this.box());
      } else hullsOf(v, () => this.box());
      if (this.hulls.length >= 8) break;
    }
  }
}

export function hullsOf(v: Pick<Vehicle, 'position' | 'yaw' | 'speed' | 'size' | 'body' | 'seat' | 'kind'>, box: () => Hull) {
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), hw = v.size.x / 2 - 0.08, L = v.size.z / 2 - 0.05, H = Math.min(v.size.y, 4.5);
  const b = v.body?.isValid() && v.body.isDynamic() ? v.body.linvel() : null;
  const put = (w: number, ahead: number, behind: number, y0: number, y1: number) => Object.assign(box(), { x: v.position.x, y: v.position.y, z: v.position.z, fx, fz, hw: w, ahead, behind, y0, y1, vx: b ? b.x : fx * v.speed, vz: b ? b.z : fz * v.speed });
  if (v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck' || v.size.z > 7) { put(hw, L, L, 0.2, H); return; }
  const deck = Math.min(H * 0.62, (v.seat?.y ?? H * 0.35) + 0.45), seat = -(v.seat?.z ?? 0);
  put(hw, L, L, -1, deck);
  const rear = v.kind === 'suv' || v.kind === 'van' || v.kind === 'hatchback' || v.kind === 'ambulance' ? L - 0.3 : v.kind === 'pickup' ? -seat + 0.8 : -seat + 1.25;
  put(hw * 0.8, Math.min(L - 0.3, seat + 0.55), Math.min(L - 0.2, rear), deck - 0.2, H - 0.03);
}
