import * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import { dist } from './util.ts';

const GLIDE = 2.2;
let gliding = false;
export const descending = () => gliding;

export class Vista {
  private ctx: Ctx;
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private side = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private cam = new THREE.PerspectiveCamera();
  private t = 0;
  private out = -1;
  private ok = false;
  private fov = 0;
  private wroteFov = -1;
  private pos = new THREE.Vector3();
  private rot = new THREE.Quaternion();
  private wrotePos = new THREE.Vector3(NaN, NaN, NaN);

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const S = ctx.services, p = S.player?.position;
    if (!p || S.player.mode !== 'foot' || S.interiors?.inside || S.homes?.current) return;
    const me: XZ = [p.x, p.z], yaw = S.player.cameraYaw || 0;
    let fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let back = 28, lift = 22, ahead = 220;
    const tower = S.landmarks?.get('altgeld');
    if (tower && dist(me, ctx.data.manifest.spawn.at) < 40) {
      const d = dist(tower.at, me) || 1, ux = (tower.at[0] - me[0]) / d, uz = (tower.at[1] - me[1]) / d;
      if (d > 60 && d < 500 && ux * fx + uz * fz > 0.6) { fx = ux; fz = uz; back = 60; lift = 22; ahead = d + back }
    }
    const from: XZ = [me[0] - fx * back, me[1] - fz * back];
    const turn = 0.2, c = Math.cos(turn), s = Math.sin(turn), to: XZ = [from[0] + (fx * c + fz * s) * ahead, from[1] + (fz * c - fx * s) * ahead];
    for (const b of ctx.geo.buildingsNear(from[0], from[1], 25)) lift = Math.max(lift, (b.height || 0) + 12);
    if (lift > 60) return;
    this.eye.set(from[0], ctx.geo.height(from[0], from[1]) + lift, from[1]);
    this.look.set(to[0], ctx.geo.height(to[0], to[1]) + lift - ahead * 0.07, to[1]);
    this.fwd.subVectors(this.look, this.eye).setY(0).normalize();
    this.side.set(-this.fwd.z, 0, this.fwd.x);
    this.ok = true;
  }

  get active() { return this.ok; }
  get yaw() { return this.ok ? Math.atan2(-this.fwd.x, -this.fwd.z) : null; }
  get arriving() { return this.ok && this.out < 0.6; }

  release(instant: boolean) { if (instant) this.finish(); else if (this.out < 0) { this.out = 0; gliding = this.ok; } }

  private finish() {
    const c = this.ctx.camera;
    if (this.ok && this.fov) { c.fov = this.fov; c.position.copy(this.pos); c.quaternion.copy(this.rot); c.updateProjectionMatrix(); c.updateMatrixWorld(); }
    if (this.ok) gliding = false;
    this.ok = false;
  }

  update(dt: number) {
    if (!this.ok) return;
    const c = this.ctx.camera, S = this.ctx.services;
    if (c.fov !== this.wroteFov) this.fov = c.fov;
    if (!c.position.equals(this.wrotePos)) { this.pos.copy(c.position); this.rot.copy(c.quaternion); }
    if (S.interiors?.inside || S.homes?.current || S.player?.mode !== 'foot' || this.pos.distanceTo(this.eye) > 150) return this.finish();
    this.t += dt;
    const sway = Math.sin(this.t * 0.07), drift = 1 - Math.cos(this.t * 0.05);
    this.cam.position.copy(this.eye).addScaledVector(this.side, sway * 6).addScaledVector(this.fwd, drift * 8);
    this.cam.lookAt(this.look);
    let fov = Math.min(75, 50 * Math.max(1, 1.5 / (c.aspect || 1.78)) ** 0.7);
    if (this.out < 0) { c.position.copy(this.cam.position); c.quaternion.copy(this.cam.quaternion); }
    else {
      this.out += dt / GLIDE;
      if (Math.hypot(S.player.velocity.x, S.player.velocity.z) > 1) this.out += dt * 0.8;
      if (this.out >= 1) return this.finish();
      const x = this.out, k = x * x * x * (x * (x * 6 - 15) + 10);
      c.position.lerpVectors(this.cam.position, this.pos, k);
      c.quaternion.slerpQuaternions(this.cam.quaternion, this.rot, k);
      fov += (this.fov - fov) * k;
    }
    this.wrotePos.copy(c.position);
    this.wroteFov = c.fov = fov;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
}
