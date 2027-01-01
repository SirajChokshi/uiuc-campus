

import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { along, aside, type Crossing, type Doorway } from '../hillclimb/walkin-api.ts';
import { Pull, type Approach } from './inwalk-blend-pace.ts';
import { around, claim, type Claim } from './inwalk-hooks.ts';
import { middle, onWay, sight, type Way } from './inwalk-way.ts';

const EYE = 1.6, FOV = 64;
const HIDE = 0.7, SHOW = 0.95;
const CLEAR = 0.2, GUARD = 6;
const BEFORE = 0.1;

interface Input { target: THREE.Vector3; dead: boolean; vehicle: unknown }
interface Indoor { off?: THREE.Vector3; rot?: THREE.Quaternion; fov?: number; live?: boolean }
interface Rig { yaw: number; pitch: number; readonly hides?: boolean; snapNext?: boolean; indoorCam?: Indoor; update(dt: number, s: Input): void }
interface Walker { cam?: Rig; wishX?: number; wishZ?: number; wishSpeed?: number }

export class View {
  readonly pull = new Pull();
  waits = false;
  way: Way | null = null;
  private shift = new THREE.Vector3();
  readonly drift = new THREE.Vector3();
  private passed = new THREE.Vector3();
  private owed = new THREE.Vector3();
  private passing = false;
  private ctx: Ctx;
  private who: Walker;
  private rig: Rig;
  private inner: (() => void) | null = null;
  private c: Crossing | null = null;
  private door: Doorway | null = null;
  private inside = false;
  private hid = false;
  private lent: Claim | null = null;
  private guard = false;
  private a: Approach = { left: 0, side: 0, half: 0, speed: 0, aim: 0 };
  private eye = new THREE.Vector3();
  private off = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');

  static of(ctx: Ctx) {
    const who = ctx.services.player as unknown as Walker | undefined, rig = who?.cam;
    return rig && typeof rig.update === 'function' && typeof rig.yaw === 'number' && typeof rig.pitch === 'number' ? new View(ctx, who!, rig) : null;
  }
  private constructor(ctx: Ctx, who: Walker, rig: Rig) { this.ctx = ctx; this.who = who; this.rig = rig; }

  get on() { return this.inner !== null; }

  open(c: Crossing) {
    if (this.door?.exit !== c.door.exit || this.inside !== c.inside) { this.pull.reset(); this.guard = false; }
    this.c = c; this.door = c.door; this.inside = c.inside; this.passing = false;
    this.hook();
  }

  crossed(c: Crossing) {
    if (this.c !== c) this.open(c);
    this.inside = c.inside; this.guard = true; this.passing = false;
    this.pull.crossed();
    const I = this.rig.indoorCam, cam = this.ctx.camera;
    if (!c.inside && this.pull.k > 0 && I?.live && I.off?.isVector3 && I.rot?.isQuaternion) { I.off.copy(this.off).sub(this.shift); I.rot.copy(cam.quaternion); I.fov = cam.fov; }
  }

  pass(by: { x: number; z: number }) { this.passing = true; this.owed.x += by.x; this.owed.z += by.z; }

  close(handed = false) {
    this.c = null; this.passing = false;
    if (handed) this.guard = false;
    if (!this.pull.k && !this.guard) this.unhook();
  }

  drop() { this.c = null; this.way = null; this.shift.set(0, 0, 0); this.drift.set(0, 0, 0); this.pull.reset(); this.guard = false; this.unhook(); }

  private hook() {
    if (this.inner) return;
    const rig = this.rig;
    this.inner = around<[number, Input], boolean>(rig, 'update', () => !!rig.snapNext, (cut, dt, s) => {
      this.lent?.raise();
      try { this.place(dt, s, cut); } catch (e) { console.warn('[inwalk] blend view', e); this.drop(); }
    });
    this.lent = claim(rig, 'hides', () => this.hid);
  }

  private unhook() {
    if (!this.inner) return;
    this.inner();
    this.lent?.drop(); this.lent = null;
    this.inner = null; this.door = null; this.hid = false; this.way = null; this.shift.set(0, 0, 0); this.drift.set(0, 0, 0);
  }

  private place(dt: number, s: Input, cut: boolean) {
    const d = this.door, P = this.ctx.services.player, cam = this.ctx.camera;
    if (!d) return;
    if (cut || s.dead || s.vehicle || P.cameraShotActive || P.cameraFocused || P.mode !== 'foot') {
      this.pull.reset(); this.guard = false; this.hid = false; this.shift.set(0, 0, 0); this.drift.set(0, 0, 0);
      if (!this.c) this.unhook();
      return;
    }
    const at = s.target, dir = this.inside ? 1 : -1, a = this.a, v: V3 = P.velocity, W = this.who;
    let mx = v.x, mz = v.z, sp = Math.hypot(mx, mz);
    if (W.wishSpeed && W.wishSpeed > 0.1) { mx = W.wishX ?? 0; mz = W.wishZ ?? 0; sp = Math.max(sp, W.wishSpeed); }
    a.aim = ((mx * d.nx + mz * d.nz) / (Math.hypot(mx, mz) || 1)) * dir;
    a.left = -dir * along(d, at.x, at.z); a.side = aside(d, at.x, at.z); a.half = d.width / 2; a.speed = sp * a.aim; a.waits = this.waits;
    const G = this.way?.across, w = this.way && (G || Math.abs(middle(this.way, this.way.out)) >= 0.2) ? this.way : null, q = w && onWay(w, at.x, at.z), seen = G && q ? G.sight(q.t, q.s, at.y, this.inside) : null;
    const side = seen ? seen.side : w && q ? sight(w, q.t, q.s, this.inside) : 0;
    if (w && q) a.side = q.s - middle(w, q.t);
    if (G && w!.held && sp > 0.3 && a.aim > -0.2) { a.aim = 1; a.speed = sp; a.side = 0; }
    const k = this.c ? this.pull.approach(a, dt) : this.pull.release(dt);

    this.shift.set(w ? -w.nz * side * k : 0, seen ? seen.lift * k : 0, w ? w.nx * side * k : 0);
    const off = w && q ? middle(w, Math.max(0, q.t)) + side * k : 0;
    this.drift.set(w ? -w.nz * off : 0, seen && w ? at.y + this.shift.y - w.b.y : 0, w ? w.nx * off : 0);
    if (k > 0) {
      cam.position.lerp(this.eye.set(at.x, at.y + EYE, at.z), k);
      cam.quaternion.slerp(this.q.setFromEuler(this.e.set(0.08 - this.rig.pitch, this.rig.yaw, 0)), k);
      const fov = cam.fov + Math.max(0, FOV - cam.fov) * k;
      if (fov - cam.fov > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    }
    let held = this.guard && this.keep(d, at, -dir);
    if (this.c && this.way?.held && !this.passing) held = this.stay(d, at, -dir) || held;
    cam.position.add(this.shift);
    this.passed.add(this.owed); this.owed.set(0, 0, 0);
    this.drift.add(this.passed);
    if (k > 0 || held) cam.updateMatrixWorld();
    this.off.subVectors(cam.position, at);
    this.hid = (k > 0 || held) && Math.hypot(this.off.x - this.shift.x, this.off.y - this.shift.y - EYE, this.off.z - this.shift.z) < (this.hid ? SHOW : HIDE);
    if (!this.c && !this.pull.k && !this.guard) this.unhook();
  }

  private stay(d: Doorway, at: V3, dir: number) {
    const p = this.ctx.camera.position, lens = dir * along(d, p.x, p.z), least = this.guard ? CLEAR : BEFORE;
    if (lens >= least || dir * along(d, at.x, at.z) > GUARD) return false;
    p.x += d.nx * dir * (least - lens); p.z += d.nz * dir * (least - lens);
    return true;
  }

  private keep(d: Doorway, at: V3, dir: number) {
    const p = this.ctx.camera.position;
    const feet = dir * along(d, at.x, at.z), lens = dir * along(d, p.x, p.z);
    if (feet > GUARD || (feet < -0.5 && !this.way?.held)) { this.guard = false; return false; }
    if (lens >= CLEAR) { if (this.pull.k === 0) this.guard = false; return false; }
    const back = feet - lens;
    if (back < 1e-3) return false;
    const f = Math.max(0, (feet - Math.min(CLEAR, feet)) / back), y = at.y + EYE;
    p.set(at.x + (p.x - at.x) * f, y + (p.y - y) * f, at.z + (p.z - at.z) * f);
    return true;
  }
}
