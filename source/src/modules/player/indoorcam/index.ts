import { lowerView } from '../nwater/indoors.ts';
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import type { Focus } from '../camrig/focus.ts';
import { Authored } from '../tightrooms/authored.ts';
import { SeatedEyes } from '../nincam/seated.ts';
import { Fade } from '../steadyview/fade.ts';
import { Crossed } from '../steadyview/crossed.ts';
import { Stay, tightSpace } from '../steadyview/view.ts';
import { Ceilings } from '../tightrooms/ceiling.ts';
import { Arrival } from './arrival.ts';
import { House } from './house.ts';
import { ANCHOR, clamp, IndoorRig, lerp, wrap, type RigInput } from './rig.ts';
import { Space } from './space.ts';
import { frameIndoors } from '../entry-roomcam/link.ts';

interface Rig { yaw: number; pitch: number; reach: number; close: boolean; fight?: object }
interface Input { target: THREE.Vector3; indoors: boolean; dead: boolean; vehicle: unknown }

const UP = { x: 0, y: 1, z: 0 }, UPV = new THREE.Vector3(0, 1, 0);
const ease = (t: number) => t * t * (3 - 2 * t);

export class IndoorCam {
  private ctx: Ctx;
  private space: Space;
  private rig: IndoorRig;
  private live = false;
  private leave = 0;
  private tilt = 0;
  private seen = false;
  private seenIn = new THREE.Euler(0, 0, 0, 'YXZ');
  private lean = new THREE.Euler(0, 0, 0, 'YXZ');
  private spin = new THREE.Quaternion();
  private out = new THREE.Vector3();
  private outFov = 60;
  private off = new THREE.Vector3();
  private rot = new THREE.Quaternion();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private tmp = new THREE.Vector3();
  private fov = 60;
  private sensed = 1;
  private lastYaw = 0;
  private from = { x: 0, y: 0, z: 0 };
  private s: RigInput = { at: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, turn: 0, zoom: 0, dead: false, home: false, vx: 0, vz: 0, ceiling: 0, width: 0, run: 0, half: 0.9, focus: 0, focusDist: 0, focusPitch: 0, world: 0 };
  private house: House;
  private ceilings: Ceilings;
  private authored: Authored;
  private arrival: Arrival;
  private stay = new Stay();
  private crossed = new Crossed();
  private seated = new SeatedEyes();
  private fade = new Fade();
  private faded = false;
  private layout: unknown = null;
  private place = '';

  constructor(ctx: Ctx, body: Body) {
    this.ctx = ctx;
    this.space = new Space(ctx.physics, body);
    this.rig = new IndoorRig(this.space.clear, this.space.sight);
    this.rig.doorway = this.space.doorway;
    this.rig.tight.slim = this.space.slim;
    this.house = new House(ctx, this.space.leaves, this.space.cabs);
    this.ceilings = new Ceilings(ctx);
    this.authored = new Authored(ctx);
    this.arrival = new Arrival(ctx);
  }

  carry(d: THREE.Vector3, turn: number) {
    this.arrival.drop(); this.rig.kept = null;
    this.lastYaw = wrap(this.lastYaw + turn);
    this.s.ceiling += d.y; this.sensed = 1;
    this.off.applyAxisAngle(UPV, turn); this.rot.premultiply(this.spin.setFromAxisAngle(UPV, turn));
    this.rig.carry(d, turn);
    this.carried = 1;
  }
  settle(to: THREE.Vector3) {
    if (!this.live) return;
    const S = this.ctx.services, sp = this.space;
    if (S.interiors?.clearance) sp.parked.update(S.interiors); else sp.parked.forget();
    sp.begin(to, S.interiors?.floor ?? null, S.interiors?.clearance, 0, true);
    this.rig.settle(this.lastYaw, this.ctx.camera.position);
    sp.cabs.saw(this.ctx.camera.position);
    this.off.subVectors(this.ctx.camera.position, to);
  }
  private carried = 0;

  ahead(c: Parameters<House['ahead']>[0]) { return !this.live && this.house.ahead(c); }

  watch(at: THREE.Vector3, yaw: number) {
    const c = this.ctx.camera;
    if (!this.live) { this.seen = true; this.out.subVectors(c.position, at); this.seenIn.setFromQuaternion(c.quaternion, 'YXZ'); this.outFov = c.fov; this.lastYaw = yaw; }
  }

  get first() { return this.stay.first; }
  toggle() { if (this.stay.on) this.stay.toggle(); this.crossed.note(this.stay, this.ctx.services.interiors?.stairCrossings?.count ?? 0); }

  arrive(at: THREE.Vector3, choice?: { arrive(usual: () => boolean): boolean }) {
    const S = this.ctx.services, inside = S.interiors?.inside, home = S.homes?.current;
    const layout = inside ? inside.interior ?? inside.building ?? inside : home ?? null;
    if (layout !== this.layout || !this.place) {
      this.layout = layout;
      const id = inside?.building?.id ?? '';
      this.place = inside ? `${id}|${inside.interior?.id ?? ''}|${S.interiors?.floor?.rooms?.length ? 'built' : 'made'}` : `home:${home?.id ?? ''}`;
    }
    const usual = () => {
      if (home) return true;
      const id = inside?.building?.id, floor = S.interiors?.floor;
      if (id && !floor?.rooms?.length && this.ctx.data?.homes?.some((h) => h.buildingId === id)) return true;
      return tightSpace(inside?.interior, inside?.building) ?? this.cramped(at);
    };
    const c = S.interiors?.stairCrossings, n = c?.count ?? 0;
    this.crossed.note(this.stay, n);
    this.stay.enter(this.place, () => (choice ? choice.arrive(usual) : usual()));
    this.crossed.keep(this.stay, n, !!c?.on);
    return this.stay.first;
  }

  private cramped(at: THREE.Vector3) {
    const f = this.from, d = { x: 0, y: 0, z: 0 }; f.x = at.x; f.y = at.y + ANCHOR; f.z = at.z;
    let least = Infinity;
    for (let i = 0; i < 4; i++) {
      d.x = Math.cos((i * Math.PI) / 4); d.z = Math.sin((i * Math.PI) / 4);
      const a = this.space.sight(f, d, 8); d.x = -d.x; d.z = -d.z;
      least = Math.min(least, a + this.space.sight(f, d, 8));
    }
    return least < 4;
  }

  get busy() { return this.live || this.leave > 0; }

  get hides() { return this.live ? this.rig.hidden : this.leave > 0 && this.rig.hidden && this.gap < 0.4 ? true : undefined; }
  private gap = 9;

  keep() {
    if (!this.live) return;
    const p = this.ctx.camera.position, x = p.x, y = p.y, z = p.z;
    this.rig.keep(p);
    this.space.cabs.saw(p);
    if (x !== p.x || y !== p.y || z !== p.z) this.ctx.camera.updateMatrixWorld();
  }

  frame(dt: number, s: Input, cam: Rig, zoom: number, snap: boolean, focus: Focus, fov: number) {
    const view = this.ctx.camera, at = s.target, R = this.rig, I = this.s;
    if (!s.indoors || s.vehicle) {
      if (!s.indoors) {
        this.stay.end(); this.layout = null; this.place = '';
        const c = this.ctx.services.interiors?.stairCrossings;
        if (!c?.on) this.crossed.drop(c?.count ?? 0);
      }
      if (this.live) { this.live = false; this.leave = 1; this.arrival.drop(); this.fade.release(); this.authored.leave(); this.house.forget(); this.space.forget(); this.ceilings.update('', 0, 0, at, 0); I.gauge = R.tight.drawn = R.tight.exit = null; }
      if (snap || s.vehicle) this.leave = 0;
      if (this.leave <= 0) return fov;
      const turn = wrap(cam.yaw - this.lastYaw); this.lastYaw = cam.yaw;
      this.off.applyAxisAngle(UPV, turn); this.rot.premultiply(this.spin.setFromAxisAngle(UPV, turn));
      this.leave = Math.max(0, this.leave - dt / 0.8);
      const w = ease(this.leave);
      view.position.lerp(this.tmp.copy(at).add(this.off), w);
      this.gap = this.tmp.subVectors(view.position, at).setY(view.position.y - at.y - ANCHOR).length();
      view.quaternion.slerp(this.rot, w);
      return lerp(fov, this.fov, w);
    }
    const S = this.ctx.services, vel = S.player?.velocity;
    const sp = this.space, floor = S.interiors?.floor ?? null;
    const house = floor && !floor.rooms.length ? S.interiors?.inside?.building.id ?? '' : '';
    sp.bulk = this.house.update(house, at, floor?.level ?? 0, floor?.floorY ?? at.y, dt, snap);
    if (S.interiors?.clearance) sp.parked.update(S.interiors); else sp.parked.forget();
    sp.begin(at, floor, S.interiors?.clearance, dt, this.live && !snap);
    const entering = !this.live && !snap;
    if (snap) this.tilt = 0;
    if (entering) {
      if (this.seen) {
        const turn = wrap(cam.yaw - this.lastYaw);
        this.tmp.copy(this.out).applyAxisAngle(UPV, turn); this.lean.set(this.seenIn.x, this.seenIn.y + turn, 0);
      } else { this.tmp.subVectors(view.position, at); this.lean.setFromQuaternion(view.quaternion, 'YXZ'); }
      this.tmp.y -= ANCHOR;
      R.adopt(this.tmp, cam.yaw, this.seen ? this.outFov : fov, at.y);
    }
    this.seen = false;
    const seat = this.seated.update(this.ctx, at, cam, this.stay.first, snap, dt);
    I.at = at; I.yaw = cam.yaw; I.pitch = cam.pitch; I.zoom = zoom; I.dead = s.dead; I.first = this.stay.first; I.home = !!S.homes?.current || (!!floor && !floor.rooms.length && floor.height < 3);
    I.turn = this.live && !snap ? wrap(cam.yaw - this.lastYaw) : 0;
    I.vx = vel?.x ?? 0; I.vz = vel?.z ?? 0;
    I.width = sp.width; I.run = sp.run;
    const A = this.authored;
    const carried = this.carried > 0 && !snap, first = carried && this.carried === 1; this.carried = carried ? this.carried - dt : 0;
    I.gauge = house ? A.gauge(at, sp.sight, dt, snap) : A.leave();
    R.tight.exit = I.gauge ? A.exit : null;
    I.world = sp.leaves.moved + sp.cabs.moved + sp.parked.moved + A.moved;
    if (carried) R.heed(I.world);
    R.cab = sp.cabs.inside ? sp.cabs : null;
    R.holdCab = S.player?.mode === 'locked';
    if (!I.gauge) R.tight.drawn = this.ceilings.update(house, floor?.level ?? 0, floor?.floorY ?? at.y, at, dt);
    else R.tight.drawn = R.tight.w > 0 || A.tight ? A.overhead(at, snap || first) : null;
    I.kind = sp.width ? sp.kind : S.interiors?.inside?.room?.kind ?? '';
    if (sp.width) I.ceiling = sp.ceiling;
    else if (snap || (this.sensed += dt) > 0.1) {
      this.sensed = 0; const f = this.from; f.x = at.x; f.y = at.y + 1.4; f.z = at.z;
      I.ceiling = f.y + sp.sight(f, UP, 5);
    }
    I.tall = (view.fov * Math.PI) / 360; I.half = Math.atan(Math.tan(I.tall) * view.aspect);
    I.focus = focus.showing ? focus.weight : 0;
    I.focusDist = I.focus ? focus.distance : 0;
    if (I.focus) {
      const span = Math.max(1, Math.hypot(focus.at.x - at.x, focus.at.z - at.z));
      I.focusPitch = clamp(Math.atan2(at.y + ANCHOR + 0.3 - focus.at.y, span + R.reach), -0.4, 0.4);
    }
    const N = this.arrival, calm = !s.dead && !I.first && !focus.active && !I.focus && (S.player?.mode ?? 'foot') === 'foot';
    frameIndoors(this.ctx, cam.fight, R, I, A, calm, dt, snap);
    R.kept = snap ? null : N.keep(dt, at, cam.yaw, cam.pitch, zoom, calm && !R.bout);
    if (R.cab) R.kept = null;
    R.update(dt, I, snap);
    if (snap || (N.settling && N.spoiled(R.chosen, R, view.aspect))) {
      const viewAt = (k: typeof R.kept) => { if (k || R.kept || !snap) { R.kept = k; R.update(0, I, true); } return { yaw: R.yaw, pitch: R.pitch, fov: R.fov }; };
      if (!snap) viewAt(null);
      const c = calm && house && !R.cab ? R.chosen : null, usual = c && { ...c, yaw: cam.yaw, aspect: view.aspect, clear: sp.clear, viewAt };
      if (snap) N.choose(house, at, floor?.level ?? 0, usual, cam.pitch, zoom);
      else if (usual) N.judge(usual);
    }
    const body = S.player?.character?.object;
    if (body && (!I.first || this.faded)) {
      this.faded = true;
      const borrowed = !!S.player?.cameraShotActive || (!sp.cabs.inside && (this.ctx.input.blocked || (I.home && S.player?.mode === 'locked')));
      this.fade.set(body, borrowed ? 1 : R.solid, dt);
    }
    this.live = true; this.leave = 0; this.lastYaw = cam.yaw;
    this.off.set(R.pos.x, R.pos.y + ANCHOR, R.pos.z);
    if (seat) this.off.set(this.off.x + seat.x, this.off.y + seat.y, this.off.z + seat.z);
    if (entering) {
      this.lean.x += R.pitch; this.lean.y = wrap(this.lean.y - R.yaw);
      this.tilt = Math.abs(this.lean.y) > 1.6 ? 0 : 1;
    } else this.tilt = Math.max(0, this.tilt - dt / clamp(Math.hypot(this.lean.x, this.lean.y) * 1.5, 0.6, 1.4));
    const w = ease(this.tilt);
    const dip = lowerView(this.ctx, at, this.off, R.reach, sp.clear, dt, snap, s.dead || I.focus > 0.5);
    this.rot.setFromEuler(this.euler.set(-R.pitch - dip + this.lean.x * w, R.yaw + this.lean.y * w, 0));
    this.fov = R.fov + (I.focus ? focus.zoom(at) : 0);
    view.position.copy(at).add(this.off);
    R.keep(view.position);
    sp.cabs.saw(view.position);
    view.quaternion.copy(this.rot);
    cam.close = R.hidden;
    cam.reach = R.reach;
    return this.fov;
  }
}
