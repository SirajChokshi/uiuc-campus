import * as THREE from 'three/webgpu';
import { inPolygon, wrapAngle, yawForward, yawFromDir } from '../../../../core/geo.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Estate } from '../../estate.ts';
import { toLocal2, type Frame2 } from '../../fit.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (k: number) => k * k * (3 - 2 * k);
const RAD = Math.PI / 180;

const EYES = 1.2, PIVOT = 1.25;
const REACH = 2.2, GAP = 0.25, ROOMY = 1.3, CLOSE = 0.75;
const NECK = 1.9;
const IN = 0.5, OUT = 0.35;
const FILL = 0.38, NARROWEST = 34;
const SCREEN = 0.6;
const AWAY = 0.25, LET_GO = 0.6;

export function watchFov(height: number, far: number, usual: number) {
  return Math.min(usual, Math.max(NARROWEST, (2 * Math.atan(height / (2 * FILL * Math.max(far, 0.5)))) / RAD));
}

export interface SeatPlace {
  at: V3; yaw: number;
  tv?: V3 | null;
  screen?: Screen | null;
  found?: V3 | null;
  inside: (x: number, z: number) => boolean;
  top: number;
}

export interface Screen { at: V3; height: number }

export function bounds(u: { f: Frame2; y: number; h: number; estate?: Estate }, room: string | undefined): Pick<SeatPlace, 'inside' | 'top'> {
  const e = u.estate;
  if (!e) return { top: u.y + u.h - 0.2, inside: (x, z) => { const [lx, lz] = toLocal2(u.f, x, z); return lx > 0.15 && lz > 0.15 && lx < u.f.w - 0.15 && lz < u.f.d - 0.15; } };
  const own = e.spec.rooms.find((r) => r.id === room), s = e.spec.floors.find((f) => f.level === own?.level) ?? e.here?.s;
  const [x0, , z0] = e.U([0, 0, 0]);
  return {
    top: s ? u.y + s.y + s.clear - 0.2 : Infinity,
    inside: (x, z) => { if (!own) return true; const [lx, lz] = toLocal2(u.f, x, z); return inPolygon(own.poly, lx - x0, lz - z0); },
  };
}

export class SeatLook {
  private ctx: Ctx;
  private place: SeatPlace | null = null;
  private first = false;
  private yaw = 0;
  private pitch = 0;
  private reach = REACH;
  private dist = REACH;
  private aim = new THREE.Vector3();
  private lean = 0;
  private home = 0;
  private pan = 0;
  private pivot = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private rot = new THREE.Quaternion();
  private fromPos = new THREE.Vector3();
  private fromRot = new THREE.Quaternion();
  private k = 1;
  private time = IN;
  private leaving = false;
  private shown: boolean | null = null;
  private drew = true;
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private lens: { usual: number; set: number } | null = null;
  private fromFov = 0;
  private fov = 0;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  sit(place: SeatPlace) {
    const cam = this.ctx.camera, p = place.at;
    this.place = place; this.leaving = false;
    this.pivot.set(p.x, p.y + PIVOT, p.z);
    this.first = !!this.ctx.services.player.firstPerson;
    this.frame();
    this.fromFov = cam.fov;
    const far = cam.position.distanceTo(this.pos);
    this.begin(cam.position, cam.quaternion, far > 7 || this.blocked(cam.position, this.pos) ? 0 : clamp(0.35 + far * 0.08, 0.4, 0.7));
  }

  watch(tv: V3, screen: Screen | null = null) {
    if (!this.place) return;
    this.place = { ...this.place, tv, screen, found: null };
    const pos = this.pos.clone(), rot = this.rot.clone();
    this.frame();
    this.fromFov = this.ctx.camera.fov;
    this.begin(pos, rot, this.blocked(pos, this.pos) ? 0 : IN);
  }

  stand(cut = false) {
    if (!this.place) { if (cut) this.release(); return; }
    this.place = null;
    const cam = this.ctx.camera;
    this.fromPos.copy(cam.position); this.fromRot.copy(cam.quaternion);
    this.leaving = !cut; this.k = 0; this.time = OUT;
    this.fromFov = cam.fov;
    if (cut) this.open();
    this.restore();
  }

  release() { if (!this.place) { this.leaving = false; this.open(); } }

  private begin(pos: THREE.Vector3, rot: THREE.Quaternion, time: number) {
    this.fromPos.copy(pos); this.fromRot.copy(rot);
    this.time = time; this.k = time > 0 ? 0 : 1;
  }

  private usual() {
    const fov = this.ctx.camera.fov;
    return this.lens && Math.abs(fov - this.lens.set) < 1e-6 ? this.lens.usual : fov;
  }
  private setFov(fov: number, usual: number) {
    const cam = this.ctx.camera;
    this.lens = { usual, set: fov };
    if (Math.abs(cam.fov - fov) < 1e-3) { this.lens.set = cam.fov; return; }
    cam.fov = fov; cam.updateProjectionMatrix();
  }
  private open() {
    if (!this.lens) return;
    const cam = this.ctx.camera, fov = this.usual();
    this.lens = null;
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  private restore() {
    if (this.shown === null) return;
    const P = this.ctx.services.player;
    const o = P.character.object;
    if (o.visible === this.drew) o.visible = P.firstPerson ? !!P.cameraShotActive : this.shown;
    this.shown = null;
  }

  private ray(o: V3, dx: number, dy: number, dz: number, max: number) {
    return this.ctx.physics?.raycast(o, { x: dx, y: dy, z: dz }, max, GROUP.static)?.dist ?? max;
  }
  private blocked(a: THREE.Vector3, b: THREE.Vector3) {
    const d = a.distanceTo(b);
    return d > 0.05 && this.ray(a, (b.x - a.x) / d, (b.y - a.y) / d, (b.z - a.z) / d, d) < d;
  }

  private back(yaw: number, pitch: number) {
    const [fx, fz] = yawForward(yaw), c = Math.cos(pitch);
    return this.v.set(-fx * c, Math.sin(pitch), -fz * c);
  }
  private space(yaw: number, pitch: number, max: number) {
    const { x, y, z } = this.back(yaw, pitch), o = this.pivot, s = this.place!;
    let d = this.ray(o, x, y, z, max + GAP) - GAP;
    if (y > 0.01) d = Math.min(d, Math.max(0, (s.top - o.y) / y));
    for (let t = 0.1; t <= d + 0.15; t += 0.1) if (!s.inside(o.x + x * t, o.z + z * t)) { d = Math.min(d, t - 0.2); break; }
    return Math.max(0, Math.min(max, d));
  }

  private eyes() {
    const s = this.place!, [fx, fz] = yawForward(s.yaw);
    return this.v.set(s.at.x + fx * 0.1, s.at.y + EYES, s.at.z + fz * 0.1);
  }

  private frame() {
    const s = this.place!, tv = s.tv;
    this.pan = 0;
    if (this.first) {
      const e = this.eyes();
      if (tv) {
        const to = s.screen?.at ?? tv;
        this.yaw = s.yaw + clamp(wrapAngle(yawFromDir(to.x - e.x, to.z - e.z) - s.yaw), -NECK, NECK);
        this.pitch = clamp(Math.atan2(e.y - to.y, Math.hypot(to.x - e.x, to.z - e.z)), -0.6, 0.6);
      } else { this.yaw = s.yaw; this.pitch = 0.08; }
      this.home = this.yaw;
      this.fov = tv ? watchFov(s.screen?.height ?? SCREEN, Math.hypot(tv.x - e.x, tv.y - e.y, tv.z - e.z), 180) : 0;
      this.pose(); return;
    }
    const o = this.pivot, ahead = tv ? yawFromDir(tv.x - o.x, tv.z - o.z) : s.yaw;
    const [fx, fz] = yawForward(s.yaw);
    if (tv) this.aim.set(tv.x, tv.y, tv.z); else this.aim.set(o.x + fx * 1.5, o.y - 0.2, o.z + fz * 1.5);
    this.reach = REACH; this.lean = tv ? 0.55 : 0.25; this.fov = 0;
    let want = 40, weight = 1 / 90;
    if (s.found && !tv) {
      const f = s.found, flat = Math.hypot(f.x - o.x, f.z - o.z);
      want = wrapAngle(yawFromDir(o.x - f.x, o.z - f.z) - ahead) / RAD; weight = 1 / 30;
      this.reach = clamp(Math.hypot(flat, f.y - o.y), 1.8, 2.6);
    }
    const chest = new THREE.Vector3(o.x, o.y - 0.3, o.z), c = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let best = -Infinity;
    for (let t = -165; t <= 180; t += 15) for (const pitch of [0.2, 0.4]) {
      const yaw = wrapAngle(ahead + t * RAD), d = this.space(yaw, pitch, this.reach);
      c.copy(o).addScaledVector(this.back(yaw, pitch), d);
      let score = Math.min(d, 2) * 2 - (d < ROOMY ? 6 : 0) - pitch;
      if (tv) {
        const spread = a.subVectors(chest, c).angleTo(b.subVectors(this.aim, c));
        score -= spread * 3 + (spread > 1.2 ? 4 : 0) + (Math.abs(t) < 15 ? 1 : 0);
      } else score -= Math.abs(s.found ? Math.abs(wrapAngle((t - want) * RAD)) / RAD : Math.abs(Math.abs(t) - want)) * weight;
      if (score <= best) continue;
      if (this.blocked(chest, c)) score -= 3;
      if (tv && this.ray(c, b.x / b.length(), b.y / b.length(), b.z / b.length(), b.length() - 0.4) < b.length() - 0.4) score -= 3;
      const [rx, rz] = yawForward(yaw + Math.PI / 2);
      score -= (0.6 - this.ray(c, rx, 0, rz, 0.6)) + (0.6 - this.ray(c, -rx, 0, -rz, 0.6));
      if (score > best) { best = score; this.yaw = yaw; this.pitch = pitch; this.dist = d; }
    }
    if (tv) {
      c.copy(o).addScaledVector(this.back(this.yaw, this.pitch), this.dist);
      if (a.subVectors(chest, c).angleTo(b.subVectors(this.aim, c)) > 1.3) this.lean = 0;
    }
    this.home = this.yaw;
    this.pose();
  }

  private pose() {
    if (this.first) {
      const [fx, fz] = yawForward(this.yaw), c = Math.cos(this.pitch);
      this.pos.copy(this.eyes());
      this.v.set(this.pos.x + fx * c, this.pos.y - Math.sin(this.pitch), this.pos.z + fz * c);
    } else {
      const o = this.pivot;
      this.pos.copy(o).addScaledVector(this.back(this.yaw, this.pitch), this.dist);
      const cx = o.x - this.pos.x, cy = o.y - 0.3 - this.pos.y, cz = o.z - this.pos.z;
      const tx = this.aim.x - this.pos.x, ty = this.aim.y - this.pos.y, tz = this.aim.z - this.pos.z;
      const base = yawFromDir(cx, cz), off = wrapAngle(yawFromDir(tx, tz) - base);
      const hold = this.lean && clamp(1 - (Math.abs(wrapAngle(this.yaw - this.home)) - 0.5) / 0.8, 0, 1);
      const most = this.place!.tv ? 0.7 : 0.3, w = hold * Math.min(this.lean, most / Math.max(Math.abs(off), 1e-3));
      const up = Math.atan2(cy, Math.hypot(cx, cz)), tilt = up + clamp((Math.atan2(ty, Math.hypot(tx, tz)) - up) * w, -0.25, 0.25);
      const [fx, fz] = yawForward(base + off * w + this.pan), c = Math.cos(tilt);
      this.v.set(this.pos.x + fx * c, this.pos.y + Math.sin(tilt), this.pos.z + fz * c);
    }
    this.rot.setFromRotationMatrix(this.m.lookAt(this.pos, this.v, THREE.Object3D.DEFAULT_UP));
  }

  private steer(dt: number) {
    const i = this.ctx.input, s = this.place!;
    let x = 0, y = 0;
    if (!i.blocked) {
      const gain = clamp(i.sensitivity || 1, 0.1, 5), most = 300 * clamp(dt * 60, 1, 3);
      const sx = i.stickX || 0, sy = i.stickY || 0, curve = 0.3 + 0.7 * Math.pow(Math.min(1, Math.hypot(sx, sy)), 1.5);
      const key = (i.value?.('lookRight') ?? 0) - (i.value?.('lookLeft') ?? 0);
      x = clamp(i.lookX || 0, -most, most) * 0.0026 * gain + (key * 2.4 + sx * curve * 3.3 * gain) * dt;
      y = (clamp(i.lookY || 0, -most, most) * 0.0024 + sy * curve * 2.2 * dt) * gain * (i.invertY ? -1 : 1);
    }
    if (this.first) {
      const slow = this.lens ? this.lens.set / this.lens.usual : 1;
      x *= slow; y *= slow;
      this.yaw = s.yaw + clamp(wrapAngle(this.yaw - x - s.yaw), -NECK, NECK);
      this.pitch = clamp(this.pitch + y, -0.9, 1.0);
      return;
    }
    if (i.wheel && !i.blocked) this.reach = clamp(this.reach * (i.wheel > 0 ? 1.1 : 0.9), ROOMY, 3);
    let turn = -x;
    if (this.pan && turn * this.pan < 0) { const back = Math.abs(turn) < Math.abs(this.pan) ? turn : -this.pan; this.pan += back; turn -= back; }
    let yaw = wrapAngle(this.yaw + turn), pitch = clamp(this.pitch + y, -0.1, 0.9);
    if (x || y) {
      const now = this.space(this.yaw, this.pitch, this.reach), fits = (a: number, b: number) => { const d = this.space(a, b, this.reach); return d >= 1.1 || d >= now - 1e-3; };
      if (!fits(this.yaw, pitch)) pitch = this.pitch;
      if (turn && (this.pan || !fits(yaw, pitch))) { yaw = this.yaw; this.pan = clamp(this.pan + turn, -1.2, 1.2); }
    }
    this.yaw = yaw; this.pitch = pitch;
    const d = this.space(yaw, pitch, this.reach);
    this.dist = d < this.dist ? d : this.dist + (d - this.dist) * (1 - Math.exp(-6 * dt));
  }

  late(dt: number) {
    const cam = this.ctx.camera, P = this.ctx.services.player;
    if (this.leaving) {
      this.k += dt / this.time;
      if (this.k >= 1 || P.dead || P.cameraShotActive || cam.position.distanceTo(this.fromPos) > 7) { this.leaving = false; this.open(); return false; }
      const e = ease(this.k);
      if (this.lens) { const usual = this.usual(); this.setFov(this.fromFov + (usual - this.fromFov) * e, usual); }
      cam.position.lerpVectors(this.fromPos, cam.position, e);
      cam.quaternion.slerp(this.fromRot, 1 - e);
      return false;
    }
    if (!this.place) return false;
    const o = P.character.object;
    if (this.shown === null || o.visible !== this.drew) this.shown = o.visible;
    if (!!P.firstPerson !== this.first) { this.first = !!P.firstPerson; this.frame(); this.k = 1; this.fromFov = cam.fov; }
    this.steer(dt);
    this.pose();
    this.k = Math.min(1, this.k + dt / (this.time || 1));
    const e = ease(this.k);
    cam.position.lerpVectors(this.fromPos, this.pos, e);
    cam.quaternion.slerpQuaternions(this.fromRot, this.rot, e);
    if (this.fov || this.lens) {
      const usual = this.usual(), hold = clamp(1 - (Math.abs(wrapAngle(this.yaw - this.home)) - AWAY) / (LET_GO - AWAY), 0, 1);
      const to = this.fov ? usual + (Math.min(usual, this.fov) - usual) * ease(hold) : usual;
      if (!this.fov && this.k >= 1) this.open();
      else this.setFov(this.fromFov + (to - this.fromFov) * e, usual);
    }
    const show = !this.first && cam.position.distanceTo(this.pivot) > CLOSE;
    o.visible = this.drew = show;
    return true;
  }
}
