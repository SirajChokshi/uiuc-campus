import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import type { CamInput } from '../camera.ts';
import type { Focus } from '../camrig/focus.ts';
import type { EyeView } from './api.ts';
import { nextWhileHeld } from '../move-keep/held.ts';
import { HeadBob, still } from './bob.ts';
import { Choice } from './choice.ts';
import { DriveEyes } from './drive.ts';
import { Feed } from './flow-feed.ts';
import { settleOnEntry, Threshold } from './flow-threshold.ts';
import { aboard, inCabin, shown, sitting, type Newer } from './flow-view.ts';
import { FootEyes, type Held } from './foot.ts';
import { Shell } from './shell.ts';

interface Rig extends Held, Newer {
  ctx: Ctx; body: Body; focus: Focus;
  director: { weight: number };
  zoom: { foot: number; drive: number; ride: number };
  view: number; subject: Vehicle | null; indoors: boolean; blend: number;
  indoorCam?: { first: boolean; toggle(): void; seated?: { on: boolean } };
}
const all = new WeakMap<object, Eyes>();

export function eyesOf(r: object): Eyes {
  let e = all.get(r);
  if (!e) all.set(r, (e = new Eyes(r as Rig)));
  return e;
}

export class Eyes {
  private r: Rig;
  readonly choice = new Choice();
  readonly foot: FootEyes;
  readonly drive: DriveEyes;
  readonly shell: Shell;
  private head = new HeadBob();
  readonly bob = still();
  private seen: EyeView = 'off';
  private placed = new THREE.Vector3();
  private threshold = new Threshold();
  stepIn = false;
  get view() { return this.cab ? this.seen : shown(this.r.ctx, this.seen, this.placed); }
  set view(v: EyeView) { this.seen = v; }
  private cab = false;
  private feed?: Feed;
  get lent() {
    const r = this.r, P = r.ctx.services.player;
    return !P?.dead && !P?.wipingOut && !r.subject && (r.director.weight > 0 || P?.mode === 'locked' || !!P?.performing || this.seen !== 'off');
  }
  tell() { (this.feed ??= new Feed(this.r.ctx)).send(this); }
  out = false;
  private seated = false;
  private picked = false;
  private framed = false;
  private near = 0;
  private right = new THREE.Vector3();

  constructor(r: Rig) {
    this.r = r;
    this.foot = new FootEyes(r.ctx, r.body); this.foot.attach(this.head); this.drive = new DriveEyes(r.ctx); this.shell = new Shell(r.ctx);
  }

  get first() { const r = this.r; return r.indoors ? !!r.indoorCam?.first : this.choice.outdoors && !r.subject && (this.out || !this.lapsed); }
  private lapsed = false;
  private kept = false;
  get hides() { return this.foot.hides; }

  cycle() {
    const r = this.r;
    if (r.indoors && r.indoorCam) { const was = r.indoorCam.first; r.indoorCam.toggle(); if (was !== r.indoorCam.first) this.choice.swapped(r.indoorCam.first); }
    else { r.zoom.foot = nextWhileHeld(this.choice, r.zoom.foot, this.kept); this.lapsed = false; this.threshold.drop(); }
    return true;
  }
  nextDrive(i: number) {
    if (this.picked) { this.picked = false; return 0; }
    if (i === 3 && this.shell.has(this.r.subject)) { this.picked = true; return 3; }
    return (i + 1) % 4;
  }

  begin(s: CamInput, inside: boolean) {
    this.foot.before(this.r);
    if (!s.indoors && !this.r.ctx?.services?.interiors?.stairCrossings?.on) this.choice.leave();
    this.out = !s.indoors && this.choice.outdoors && !this.r.lead && this.foot.allows(s, this.r.focus);
    this.kept = !s.indoors && !this.out && (this.choice.outdoors || !!this.r.lead || !this.foot.free(s, this.r.focus));
    this.lapsed = !s.indoors && !this.out;
    this.stepIn = inside && !s.dead && this.threshold.was === 'out';
    if (this.stepIn) settleOnEntry(this.r.indoorCam, () => this.stepIn);
    return inside || this.out;
  }

  frame(dt: number, s: CamInput, fov: number, snap: boolean) {
    const r = this.r, v = s.vehicle, cam = r.ctx.camera;
    this.framed = true;
    const was = this.seated;
    this.seated = !!v && s.mode === 'drive' && this.picked && (r.view & 1) === 1 && !s.dead && this.shell.has(v);
    if (v || s.mode !== 'foot') this.out = false;
    this.shell.hold(this.seated ? v : null, dt);
    if (this.seated) {
      this.near ||= cam.near;
      if (cam.near !== 0.05) { cam.near = 0.05; cam.updateProjectionMatrix(); }
      r.blend = 1;
      fov = this.drive.frame(dt, v!, s, r, !was || snap);
    } else if (this.near) { cam.near = this.near; this.near = 0; cam.updateProjectionMatrix(); }
    const inside = r.indoors && !!r.indoorCam?.first;
    this.cab = false;
    if (this.out) {
      r.blend = 1;
      fov = this.foot.frame(dt, s, r, snap || this.threshold.was === 'in', fov);
    } else fov = this.foot.leave(dt, s, fov, snap);
    const sat = (this.out || inside) && ((inside && !!r.indoorCam?.seated?.on) || (this.out && this.foot.seated) || sitting(r.ctx));
    fov = this.threshold.carry(cam, s.target, s.dead || v ? null : this.out ? 'out' : inside && r.reach < 0.05 ? 'in' : null, r.yaw, fov, snap, dt);
    const b = this.seated ? this.drive.bob : this.head.update(r.ctx, ((this.out && this.foot.settled) || (inside && !sat)) && r.reach < 0.05 && !r.focus.showing, snap, dt);
    Object.assign(this.bob, b);
    if (!this.seated && (b.x || b.y || b.z)) {
      const c = Math.cos(r.yaw), n = Math.sin(r.yaw);
      cam.position.add(this.right.set(c * b.x - n * b.z, b.y, -n * b.x - c * b.z));
    }
    this.placed.copy(cam.position);
    this.view = v ? (s.dead ? 'off' : aboard(v, s.mode, r.view, this.seated && r.view === 1, r.blend, r))
      : s.dead ? 'off' : this.out || (inside && r.reach < 0.4) ? (sat ? 'seat' : 'foot') : 'off';
    return fov;
  }

  end(fov: number) {
    const r = this.r;
    if (!this.framed) { this.view = inCabin(r); this.cab = true; this.out = false; this.threshold.drop(); }
    this.framed = false;
    if (r.director.weight > 0.5) this.view = 'off';
    if (!this.seated || this.cab || this.drive.outside || r.director.weight > 0.5) this.shell.hold(null, 0);
    if (this.view === 'off') Object.assign(this.bob, still());
    return fov;
  }
}
