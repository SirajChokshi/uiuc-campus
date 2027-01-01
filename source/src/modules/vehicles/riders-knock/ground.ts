import { Frustum, Matrix4, Sphere, Vector3 } from 'three/webgpu';
import { GROUP, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { MoverAgent, RiderMover } from '../riders-shared/mover.ts';

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle, FLOOR = GROUP.ground | GROUP.static;
const DOWN = { x: 0, y: -1, z: 0 }, from = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 };
const PROBE: MoverAgent = { kind: 'foot', halfWidth: 0.25, length: 0.5, height: 1.5 };

export class Ground {
  private ctx: Ctx;
  skip: RAPIER.RigidBody | undefined;
  private indoors: boolean;
  private mover: RiderMover | null = null;
  private agent: MoverAgent = PROBE;
  private frame: string | null = null;
  private rider: string | null = null;

  constructor(ctx: Ctx, at: V3, skip?: RAPIER.RigidBody | null) {
    this.ctx = ctx; this.skip = skip ?? undefined;
    this.indoors = !!ctx.geo.buildingAt?.(at.x, at.z);
  }

  use(m: RiderMover, frame: string, rider: string) {
    this.mover = m; this.frame = frame; this.rider = rider;
    const a = m.get(rider)?.agent;
    if (a) this.agent = { ...a, halfWidth: PROBE.halfWidth };
  }

  floor(x: number, z: number, near: number) {
    if (this.mover) {
      const f = this.mover.floor(x, near, z);
      if (Number.isFinite(f)) {
        const d = this.ctx.services.world?.groundY(x, z, near);
        return d !== undefined && d > f && d - f < 0.3 ? d : f;
      }
    }
    const drawn = this.ctx.services.world?.groundY(x, z, near) ?? this.ctx.geo.height(x, z);
    from.x = x; from.y = near + 0.6; from.z = z;
    const hit = this.ctx.physics.raycast(from, DOWN, 1.6, FLOOR, this.skip);
    if (!hit) return drawn;
    return drawn > hit.point.y && drawn - hit.point.y < 0.3 ? drawn : hit.point.y;
  }

  free(x: number, y: number, z: number, dx: number, dz: number, far: number) {
    let out = far;
    dir.x = dx; dir.z = dz;
    for (let i = 0; i < 4; i++) {
      const w = i === 2 ? 0.25 : i === 3 ? -0.25 : 0;
      from.x = x - dz * w; from.y = y + (i === 1 ? 0.9 : i === 0 ? 0.3 : 0.45); from.z = z + dx * w;
      const hit = this.ctx.physics.raycast(from, dir, out, SOLID, this.skip);
      if (hit) out = Math.min(out, hit.dist);
    }
    return this.mover ? this.room(x, y, z, dx, dz, out) : out;
  }

  private room(x: number, y: number, z: number, dx: number, dz: number, far: number) {
    const m = this.mover!, r = this.agent.halfWidth;
    from.x = x; from.y = y; from.z = z;
    const open = (d: number) => {
      to.x = x + dx * d; to.z = z + dz * d; to.y = this.floor(to.x, to.z, y);
      return m.clear(from, to, this.agent, this.frame, this.rider);
    };
    if (far <= r || open(far - r)) return far;
    let lo = 0, hi = far - r;
    for (let i = 0; i < 5; i++) { const mid = (lo + hi) / 2; if (open(mid)) lo = mid; else hi = mid; }
    return lo + r;
  }

  footing(x: number, y: number, z: number) {
    const g = this.floor(x, z, y);
    if (Math.abs(g - y) > 0.35) return false;
    if (this.ctx.services.world?.surfaceAt(x, z, g) === 'water') return false;
    if (this.mover) {
      to.x = x; to.y = g; to.z = z;
      if (!this.mover.fits(to, this.agent, 0, this.rider, this.frame)) return false;
    }
    return this.indoors || !this.ctx.geo.buildingAt?.(x, z);
  }

  open(p: V3, dx: number, dz: number, d: number, reach: number) {
    from.x = p.x; from.y = p.y + 0.6; from.z = p.z; dir.x = dx; dir.z = dz;
    if (this.ctx.physics.raycast(from, dir, d + reach, SOLID, this.skip)) return false;
    return this.footing(p.x + dx * d, p.y, p.z + dz * d);
  }
}

export class Sight {
  private frustum = new Frustum();
  private m = new Matrix4();
  private ball = new Sphere(new Vector3(), 3);
  private ctx: Ctx;
  private at = -1;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  sees(p: V3, reach = 210) {
    const cam = this.ctx.camera;
    if (Math.hypot(p.x - cam.position.x, p.z - cam.position.z) > reach) return false;
    if (this.at !== this.ctx.time) {
      this.at = this.ctx.time;
      cam.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    }
    this.ball.center.set(p.x, p.y + 0.8, p.z);
    return this.frustum.intersectsSphere(this.ball);
  }
  forget() { this.at = -1; }
}
