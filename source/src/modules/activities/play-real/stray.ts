import { Vector3 } from 'three/webgpu';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';

const v = new Vector3();
const PACE = 3.2, LONGEST = 40;

export function seen(ctx: Ctx, p: V3, far = 90) {
  const cam = ctx.camera;
  if (!cam?.isCamera) return false;
  const d = Math.hypot(p.x - cam.position.x, p.z - cam.position.z);
  if (d > far) return false;
  if (d < 6) return true;
  v.set(p.x, p.y + 1, p.z).project(cam);
  return v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.4;
}

function clear(ctx: Ctx, p: V3, dx: number, dz: number, len: number) {
  if (ctx.geo?.buildingAt?.(p.x + dx * len, p.z + dz * len) && !ctx.services.interiors?.inside) return false;
  return !ctx.physics?.raycast?.({ x: p.x, y: p.y + 1, z: p.z }, { x: dx, y: 0, z: dz }, len, GROUP.static | GROUP.prop);
}

export class Stray {
  readonly at: V3;
  yaw: number;
  private ctx: Ctx; private body: Character;
  private t = 0; private look = 0; private dx = 0; private dz = 0; private stuck = false;

  constructor(ctx: Ctx, body: Character, at: V3, yaw: number) {
    this.ctx = ctx; this.body = body; this.at = { x: at.x, y: at.y, z: at.z }; this.yaw = yaw;
    body.lookAt?.(null); body.oneShot?.(null);
    body.object.visible = true;
    body.play('idle');
    this.aim();
  }
  private aim() {
    const me = this.ctx.services.player.position, a = Math.atan2(this.at.x - me.x, this.at.z - me.z);
    this.stuck = true;
    for (const len of [8, 3]) for (const o of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
      const dx = Math.sin(a + o), dz = Math.cos(a + o);
      if (clear(this.ctx, this.at, dx, dz, len)) { this.dx = dx; this.dz = dz; this.stuck = false; return; }
    }
  }
  tick(dt: number) {
    const ctx = this.ctx, p = this.at, me = ctx.services.player.position, d = Math.hypot(p.x - me.x, p.z - me.z);
    this.t += dt;
    if (d > 90 || (this.t > 1 && !seen(ctx, p)) || (this.t > LONGEST && d > 20)) return false;
    if (this.t > 0.6 && !this.stuck) {
      if ((this.look -= dt) <= 0) { this.look = 0.5; if (!clear(ctx, p, this.dx, this.dz, 2.5)) this.aim(); }
      if (!this.stuck) {
        p.x += this.dx * PACE * dt; p.z += this.dz * PACE * dt;
        if (!ctx.services.interiors?.inside) {
          const y = ctx.services.world?.groundY(p.x, p.z, p.y) ?? ctx.geo?.height(p.x, p.z) ?? p.y;
          if (Number.isFinite(y) && Math.abs(y - p.y) < 1) p.y = y;
        }
        const want = Math.atan2(-this.dx, -this.dz), turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
        this.yaw += turn * Math.min(1, dt * 8);
        this.body.play('run', PACE);
      }
    }
    if (this.stuck && this.t > 0.6) this.body.play('cower');
    this.body.object.position.set(p.x, p.y, p.z); this.body.object.rotation.set(0, this.yaw, 0);
    this.body.update(dt);
    return true;
  }
}
