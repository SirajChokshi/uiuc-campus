import * as THREE from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { OUT, jacking } from '../../vehicles/carin/state.ts';
import type { PlayerService } from '../api.ts';
import type { Body } from '../body.ts';
import { clamp, damp, ease, lerp, ramp } from '../camrig/math.ts';

type Climber = PlayerService & { readonly climbAt?: number; readonly climbSide?: number };
interface Hull { readonly position: V3; readonly yaw: number; readonly size: V3 }

const RELEASE = 0.3;
const WATCH = 0.25;
const LONGEST = 3.2, LONGEST_JACK = 6.5;
const OVER = 0.4, SCREEN = 0.9;
const BESIDE = 0.7;
const STEPS = 16;

const smooth = (t: number) => t * t * (3 - 2 * t);

export const glides = (v: Pick<Vehicle, 'kind' | 'size'>) => v.kind !== 'bike' && v.kind !== 'scooter' && v.kind !== 'bus' && v.size.z > 2.8 && v.size.z < 7;

function toLocal<T extends V3>(v: Hull, p: V3, out: T): T {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = p.x - v.position.x, dz = p.z - v.position.z;
  out.x = dx * c - dz * s; out.y = p.y - v.position.y; out.z = dx * s + dz * c;
  return out;
}
function toWorld<T extends V3>(v: Hull, p: V3, out: T): T {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), x = p.x, z = p.z;
  out.x = v.position.x + x * c + z * s; out.y = v.position.y + p.y; out.z = v.position.z - x * s + z * c;
  return out;
}

export class Way {
  readonly a: V3 = { x: 0, y: 0, z: 0 };
  readonly b: V3 = { x: 0, y: 0, z: 0 };
  lift = 0;
  private u0 = 0; private u1 = 1;
  bx = 0; bz = 0;
  private hw = 1; private hl = 2; private top = 1.5; private front = -1; private low = 1.2;

  fit(v: Hull, mount: V3) {
    this.hw = v.size.x / 2 + 0.2; this.hl = v.size.z / 2 + 0.2;
    this.top = v.size.y + OVER; this.front = mount.z; this.low = mount.y;
  }

  floor(x: number, z: number) {
    if (Math.abs(x) > this.hw || z > this.hl || z <= this.front) return -Infinity;
    return lerp(this.low, this.top, ramp(this.front, this.front + SCREEN, z));
  }

  set(a: V3, b: V3) {
    Object.assign(this.a, { x: a.x, y: a.y, z: a.z }); Object.assign(this.b, { x: b.x, y: b.y, z: b.z });
    this.lift = this.bx = this.bz = 0;
  }

  arch() {
    this.lift = this.bx = this.bz = 0;
    const { a, b } = this, len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let u0 = 1, u1 = 0, most = 0;
    for (let i = 1; i < 40; i++) {
      const u = i / 40, need = this.floor(lerp(a.x, b.x, u), lerp(a.z, b.z, u)) - lerp(a.y, b.y, u);
      if (need <= 0.02) continue;
      most = Math.max(most, need);
      if (need > 0.25) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
    }
    if (most <= 0.25) return;
    const r = clamp(0.9 / len, 0.12, 0.4);
    this.u0 = clamp(u0, r, 1 - r); this.u1 = clamp(u1, this.u0, 1 - r);
    this.lift = most;
  }

  round(side: number) {
    this.lift = 0;
    const mx = (this.a.x + this.b.x) / 2, mz = (this.a.z + this.b.z) / 2;
    this.bx = side * (this.hw + BESIDE) - mx;
    this.bz = clamp(mz, this.front, this.hl) - mz;
  }

  get length() { return Math.hypot(this.b.x - this.a.x, this.b.y - this.a.y, this.b.z - this.a.z) + this.lift + Math.hypot(this.bx, this.bz); }

  at<T extends V3>(u: number, out: T): T {
    const { a, b } = this, k = 4 * u * (1 - u);
    const w = !this.lift ? 0 : u < this.u0 ? smooth(u / this.u0) : u > this.u1 ? smooth((1 - u) / (1 - this.u1)) : 1;
    out.x = lerp(a.x, b.x, u) + this.bx * k; out.y = lerp(a.y, b.y, u) + this.lift * w; out.z = lerp(a.z, b.z, u) + this.bz * k;
    return out;
  }
}

export class HoodGlide {
  private ctx: Ctx;
  private body: Body;
  private blocks: (c: RAPIER.Collider) => boolean;
  private ball = new RAPIER.Ball(0.12);
  private v: Vehicle | null = null;
  private rode: Vehicle | null = null;
  private entering = false;
  private mounted = false;
  private holding = false;
  private t = 0;
  private time = 1;
  private way = new Way();
  private mount: V3 = { x: 0, y: 0, z: 0 };
  private frame0 = { position: { x: 0, y: 0, z: 0 }, yaw: 0, size: { x: 1, y: 1, z: 1 } };
  private yaw0 = 0; private pitch0 = 0; private fov0 = 60;
  private turn = 0;
  private bearing = 0; private pan = 0;
  private x = 0; private z = 0;
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private shown: V3 = { x: 0, y: 0, z: 60 };
  private p: V3 = { x: 0, y: 0, z: 0 };
  private q: V3 = { x: 0, y: 0, z: 0 };
  private d: V3 = { x: 0, y: 0, z: 0 };

  constructor(ctx: Ctx, body: Body, blocks: (c: RAPIER.Collider) => boolean) { this.ctx = ctx; this.body = body; this.blocks = blocks; }

  get on() { return !!this.v; }

  take(v: Vehicle | null, view: number, fresh: boolean, snap: boolean, off: boolean, anchor: V3, from: V3, rot: THREE.Quaternion, fov: number) {
    const mid = !!this.v, was = this.v ?? this.rode;
    this.rode = v && view === 1 ? v : null;
    if (!fresh) { if (snap || off) this.v = null; return false; }
    this.v = null;
    const car = v ?? was;
    if (off || !car || !glides(car) || (v && view !== 1)) return false;
    this.v = car; this.entering = this.mounted = !!v;
    const F = this.frame0;
    Object.assign(F.position, { x: car.position.x, y: car.position.y, z: car.position.z });
    Object.assign(F.size, { x: car.size.x, y: car.size.y, z: car.size.z });
    F.yaw = car.yaw;
    const start = toLocal(F, { x: anchor.x + from.x, y: anchor.y + from.y, z: anchor.z + from.z }, { x: 0, y: 0, z: 0 });
    const end = toLocal(F, this.ctx.camera.position, { x: 0, y: 0, z: 0 });
    if (!mid || v) Object.assign(this.mount, v ? end : start);
    this.way.fit(F, this.mount);
    this.way.set(start, end);
    this.e.setFromQuaternion(rot, 'YXZ');
    this.yaw0 = this.e.y - F.yaw; this.pitch0 = this.e.x; this.fov0 = fov;
    this.t = this.pan = 0;
    this.shown.x = this.pitch0; this.shown.y = this.yaw0; this.shown.z = fov;
    this.holding = !!v && this.watch();
    if (!this.holding && !this.plan()) this.v = null;
    return true;
  }

  private get who() { return this.ctx.services.player as Climber | undefined; }

  private watch() {
    const P = this.who, o = P?.character?.object?.position;
    if (P?.boarding !== 'enter' || P.climbAt === undefined || !o) return false;
    const b = toLocal(this.frame0, o, { x: 0, y: 0, z: 0 }), a = this.way.a;
    this.x = b.x; this.z = b.z;
    this.bearing = yawFromDir(b.x - a.x, b.z - a.z);
    return Math.hypot(b.x - a.x, b.z - a.z) > 1.2 && Math.abs(wrapAngle(this.bearing - this.yaw0)) < 0.8;
  }

  private plan() {
    const W = this.way, cam = this.ctx.camera;
    W.set(W.a, toLocal(this.frame0, cam.position, this.q));
    this.e.setFromQuaternion(cam.quaternion, 'YXZ');
    this.turn = wrapAngle(this.e.y - this.frame0.yaw - this.yaw0);
    this.t = 0;
    W.arch();
    let ok = this.open();
    if (!ok && W.lift) {
      const side = Math.sign(W.a.x + W.b.x) || -1;
      for (const s of [side, -side]) { W.round(s); if ((ok = this.open())) break; }
    }
    this.time = clamp(0.5 + W.length * 0.035 + Math.abs(this.turn) * 0.2, 0.6, 1.25);
    return ok;
  }

  private room(a: V3, b: V3) {
    const d = this.d; d.x = b.x - a.x; d.y = b.y - a.y; d.z = b.z - a.z;
    const l = Math.hypot(d.x, d.y, d.z);
    if (l < 1e-3) return 1;
    d.x /= l; d.y /= l; d.z /= l;
    const own = this.v?.body?.isValid() ? this.v.body : undefined;
    return this.body.sweep(a, d, l, this.ball, GROUP.ground | GROUP.static, own, this.blocks) / l;
  }

  private open() {
    const a = toWorld(this.frame0, this.way.a, { x: 0, y: 0, z: 0 }), b = { x: 0, y: 0, z: 0 };
    for (let i = 1; i <= STEPS; i++) {
      toWorld(this.frame0, this.way.at(i / STEPS, b), b);
      if (this.room(a, b) < 1) return false;
      Object.assign(a, b);
    }
    return true;
  }

  private wait(dt: number, looked: boolean) {
    const P = this.who, v = this.v!, at = P?.boarding === 'enter' ? P.climbAt : undefined, o = P?.character?.object?.position;
    if (at === undefined || !o || looked) return false;
    const j = jacking(), jack = j && (j.v as Vehicle) === v && j.plan.style !== 'scramble' ? j : null;
    const hurry = Math.abs(this.ctx.input.axis('back', 'forward')) > 0.1;
    this.t += dt;
    if (this.t > (jack ? LONGEST_JACK : LONGEST) || Math.abs(v.speed) > 1.5) return false;
    if (jack ? jack.t > OUT + WATCH || (hurry && jack.t > OUT) : at > RELEASE || (hurry && at >= 0)) return false;
    const a = this.way.a;
    if (at < 0) {
      const b = toLocal(this.frame0, o, this.q), k = damp(6, dt), dx = (b.x - this.x) * k, dz = (b.z - this.z) * k;
      this.x += dx; this.z += dz;
      const here = toWorld(this.frame0, a, { x: 0, y: 0, z: 0 }), next = toWorld(this.frame0, { x: a.x + dx * 0.6, y: a.y, z: a.z + dz * 0.6 }, { x: 0, y: 0, z: 0 });
      if (this.room(here, next) >= 1) { a.x += dx * 0.6; a.z += dz * 0.6; }
    }
    const gap = Math.hypot(this.x - a.x, this.z - a.z);
    if (gap < 1) return false;
    this.pan = wrapAngle(yawFromDir(this.x - a.x, this.z - a.z) - this.bearing);
    return Math.abs(this.pan) < 2.2;
  }

  frame(dt: number, cam: THREE.PerspectiveCamera, v: Vehicle | null, view: number, fov: number, looked: boolean, framed = false) {
    if (v !== (this.entering ? this.v : null) || (v && view !== 1 && !(framed && view === 0))) { this.v = null; return fov; }
    const F = this.frame0, W = this.way;
    if (v) {
      F.position.x = v.position.x; F.position.y = v.position.y; F.position.z = v.position.z; F.yaw = v.yaw;
      if ((view === 1) !== this.mounted) {
        this.mounted = view === 1;
        if (!this.holding) {
          const e = ease(this.t);
          W.at(e, W.a); this.yaw0 = this.shown.y; this.pitch0 = this.shown.x; this.fov0 = this.shown.z;
          if (!this.plan()) { this.v = null; return fov; }
        }
      }
    }
    if (this.holding) {
      if (this.wait(dt, looked)) {
        toWorld(F, W.a, cam.position);
        cam.quaternion.setFromEuler(this.e.set(this.pitch0, F.yaw + this.yaw0 + this.pan, 0));
        return this.fov0;
      }
      this.holding = false; this.shown.y = this.yaw0 += this.pan;
      if (!this.plan()) { this.v = null; return fov; }
    }
    this.t = Math.min(1, this.t + dt / this.time);
    if (this.t >= 1) { this.v = null; return fov; }
    const e = ease(this.t);
    toLocal(F, cam.position, W.b);
    toWorld(F, W.at(e, this.p), cam.position);
    this.e.setFromQuaternion(cam.quaternion, 'YXZ');
    const turn = this.turn + wrapAngle(this.e.y - F.yaw - this.yaw0 - this.turn);
    const S = this.shown;
    S.x = lerp(this.pitch0, this.e.x, e); S.y = this.yaw0 + turn * e; S.z = lerp(this.fov0, fov, e);
    cam.quaternion.setFromEuler(this.e.set(S.x, F.yaw + S.y, this.e.z * e));
    return S.z;
  }
}
