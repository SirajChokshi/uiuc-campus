import * as THREE from 'three/webgpu';
import { wrapAngle } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { PlayerService } from '../api.ts';
import { damp, lerp, ramp, Spring } from '../camrig/math.ts';

type Climber = PlayerService & { readonly climbAt?: number; readonly climbSide?: number };

const RELEASE = 0.1;
const LONGEST = 2.2;
const ESCORT = 2.2;
const NEAR = 1.8;

export class Linger {
  private ctx: Ctx;
  private on = false;
  private escort = false;
  private t = 0;
  private rate = 1;
  private x = 0; private z = 0;
  private bearing = 0;
  private angle = new Spring();
  private walked = 0;
  private was = 0;
  private angle0 = 0;
  private dist = 0;
  private led = false;
  private cx = 0; private cz = 0;
  private end = 0;
  private skew = 0;
  private rot = new THREE.Quaternion();
  private lead = new THREE.Quaternion();
  private q = new THREE.Quaternion();
  private dir = new THREE.Vector3();

  constructor(ctx: Ctx) { this.ctx = ctx; }

  private facing(rot: THREE.Quaternion) { const d = this.dir.set(0, 0, -1).applyQuaternion(rot); return Math.atan2(-d.x, -d.z); }

  pace(dt: number, span: number, yaw: number, v: Vehicle | null, fresh: boolean, looked: boolean, anchor: THREE.Vector3, from: THREE.Vector3, rot: THREE.Quaternion) {
    if (fresh) { this.rate = 1; this.led = false; }
    else if (!this.on) { if (this.led) this.aim(v); return dt * this.rate; }
    const P = this.ctx.services.player as Climber | undefined, at = P?.boarding === 'enter' ? P.climbAt : undefined;
    const body = P?.character?.object.position;
    if (fresh) {
      this.on = false;
      if (!v || at === undefined || !body) return dt;
      const lx = anchor.x + from.x - v.position.x, lz = anchor.z + from.z - v.position.z;
      const bx = body.x - v.position.x, bz = body.z - v.position.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
      this.angle0 = this.angle.set(Math.atan2(lx, lz)); this.dist = Math.hypot(lx, lz);
      this.was = Math.atan2(bx, bz);
      this.bearing = Math.atan2(bx - lx, bz - lz);
      if (Math.abs(wrapAngle(this.angle0 - v.yaw)) < 0.6 || Math.abs(wrapAngle(this.angle0 - this.was)) > 1
        || Math.hypot(bx - lx, bz - lz) < NEAR || this.dist < Math.hypot(bx, bz) + 1 || Math.abs(wrapAngle(this.bearing + Math.PI - this.facing(rot))) > 0.7) return dt;
      const side = P!.climbSide || -1, lens = (lx * c - lz * s) * side, walker = (bx * c - bz * s) * side;
      this.escort = !(lens > v.size.x / 2 && walker > v.size.x / 2 - 0.2);
      this.on = true;
      this.t = this.walked = 0; this.x = body.x; this.z = body.z; this.rot.copy(rot);
    }
    const gap = Math.hypot(this.x - anchor.x - from.x, this.z - anchor.z - from.z);
    const turn = wrapAngle(Math.atan2(this.x - anchor.x - from.x, this.z - anchor.z - from.z) - this.bearing);
    const hurry = Math.abs(this.ctx.input.axis('back', 'forward')) > 0.1;
    if (!v || at === undefined || at > RELEASE || looked || (this.t += dt) > LONGEST || Math.abs(v.speed) > 1 || (hurry && at >= 0)
      || gap < NEAR * 0.8 || Math.abs(turn) > 2.4) {
      this.on = false;
      if (v) {
        this.led = true; this.aim(v);
        this.skew = wrapAngle(this.facing(rot) - Math.atan2(anchor.x + from.x - this.cx, anchor.z + from.z - this.cz));
      }
      const left = Math.max(Math.abs(wrapAngle(yaw - this.facing(rot))), v ? Math.abs(wrapAngle(Math.atan2(anchor.x + from.x - v.position.x, anchor.z + from.z - v.position.z) - yaw)) : 0);
      this.rate = span / Math.max(span, 0.7 + left * 0.3);
      return dt * this.rate;
    }
    if (at < 0) {
      const k = damp(8, dt);
      this.x += (body!.x - this.x) * k; this.z += (body!.z - this.z) * k;
      const now = Math.atan2(body!.x - v.position.x, body!.z - v.position.z);
      this.walked += wrapAngle(now - this.was); this.was = now;
    }
    if (this.escort) {
      const a = this.angle.to(this.angle0 + this.walked * 0.9 * ramp(0.1, 0.4, Math.abs(this.walked)), 0.3, dt, ESCORT);
      const r = Math.max(this.dist, this.dist + (v.size.z / 2 + 2.5 - this.dist) * ramp(0, 0.8, Math.abs(a - this.angle0)));
      anchor.x = this.x; anchor.z = this.z;
      from.x = v.position.x + Math.sin(a) * r - anchor.x; from.z = v.position.z + Math.cos(a) * r - anchor.z;
    }
    const now = wrapAngle(Math.atan2(this.x - anchor.x - from.x, this.z - anchor.z - from.z) - this.bearing);
    rot.copy(this.rot).premultiply(this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, now));
    return 0;
  }

  private aim(v: Vehicle | null) {
    if (!v) { this.led = false; return; }
    const p = this.ctx.camera.position;
    this.cx = v.position.x; this.cz = v.position.z;
    this.end = Math.atan2(p.x - this.cx, p.z - this.cz);
  }

  swing(to: THREE.Quaternion, from: THREE.Quaternion, e: number, at: THREE.Vector3) {
    if (!this.led) { to.slerp(from, 1 - e); return; }
    const f0 = this.facing(from), f1 = this.facing(to);
    const head = Math.atan2(at.x - this.cx, at.z - this.cz) + lerp(this.skew, wrapAngle(f1 - this.end), e);
    this.lead.copy(from).premultiply(this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, head - f0));
    to.premultiply(this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, head - f1)).slerp(this.lead, 1 - e);
  }
}
