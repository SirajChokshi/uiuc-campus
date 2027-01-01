
import * as THREE from 'three/webgpu';
import { wrapAngle } from '../../../core/geo.ts';
import { reach as lent } from '../../../core/hillclimb/walkin-folk-reach.ts';
import { wayIn } from '../../../core/hillclimb/walkin-way.ts';
import type { RAPIER, V3 } from '../../../core/physics.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../benches/api.ts';
import type {} from '../../police/api.ts';
import type {} from '../../skate/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import type { CamInput } from '../camera.ts';
import type { Clear } from '../camrig/boom.ts';
import type { Drawn } from '../camrig/drawn.ts';
import { clamp, damp } from '../camrig/math.ts';
import type { HoldKey } from '../camrig/onboard.ts';
import { LEVEL } from '../firstperson/foot.ts';
import { eyesOf } from '../firstperson/index.ts';
import { Hold } from './hold.ts';
import { RearView } from './rear.ts';
import { noteShown } from './shown.ts';

interface Rig {
  ctx: Ctx; body: Body; key: HoldKey;
  yaw: number; pitch: number; blend: number; drift: number; idle: number; grade: number; view: number;
  lead?: unknown;
  goal: THREE.Vector3; origin: THREE.Vector3;
  dist: { x: number }; fov: { x: number };
  foot: { tilt: number; shoulder: number };
  skate: { tilt: number; weight: number };
  fight: { weight: number };
  focus: { showing: boolean; zoom(from: V3): number };
  director: { showing: boolean };
  outdoorView: { drawn: Drawn; step: { reset(): void } };
  comeAround: { turn(dt: number, view: number, s: CamInput, idle: number, looking: boolean, free: boolean, down?: boolean): number };
  cabin: { view: string | null };
  indoorCam?: { busy: boolean };
  glide?: { on: boolean }; embark?: { on: boolean }; cabCam?: { on: boolean }; hood?: { on: boolean };
  blocks: (c: RAPIER.Collider) => boolean;
  free: Clear; ahead: Clear;
  clearance(v: Vehicle, p: THREE.Vector3): number;
}

interface Inner {
  moving?: number; mount?: unknown; floored?: boolean; knocked?: number;
  lent?: { driver?: unknown } | null; busWalk?: { on?: boolean };
  melee?: { eyesFight?: { live?: boolean } };
}

const DOORWAY = 6.5;
const JUMP = 5;
const ZERO = { x: 0, y: 0, z: 0 };
const UP = { x: 0, y: 1, z: 0 };

const all = new WeakMap<object, LookBack>();

export function lookBackOf(r: object): LookBack {
  let b = all.get(r);
  if (!b) all.set(r, (b = new LookBack(r as Rig)));
  return b;
}

export function hidesBehind(r: object, usual: boolean) {
  const b = all.get(r);
  return b?.shown ? b.hides : usual;
}

export function handBack(r: object, cut = false) {
  const b = all.get(r);
  if (!b) return;
  b.restore();
  if (cut) b.end();
}

export function keptYaw(r: object, yaw: number) {
  const b = all.get(r);
  if (!b) return yaw;
  b.restore();
  return b.ahead(yaw);
}

export class LookBack {
  private r: Rig;
  private hold = new Hold();
  private rear: RearView | null = null;
  shown = false;
  hides = false;
  private was = false;
  private held = false;
  private of: Vehicle | null = null;
  private last = new THREE.Vector3();
  private kept = false;
  private keptAt = new THREE.Vector3();
  private keptTurn = new THREE.Quaternion();
  private keptFov = 60;
  private putAt = new THREE.Vector3();
  private driven: number | null = null;
  private drivenBack = 0;
  private far = 0;
  private pivot = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private at = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private unhide: (() => void) | null = null;

  constructor(r: Rig) { this.r = r; }

  restore() {
    if (!this.kept) return;
    this.kept = false;
    const cam = this.r.ctx.camera;
    if (cam.position.distanceToSquared(this.putAt) > 1) return;
    cam.position.copy(this.keptAt); cam.quaternion.copy(this.keptTurn);
    if (cam.fov !== this.keptFov) { cam.fov = this.keptFov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  end() {
    this.hold.spend();
    this.was = this.held = this.shown = this.hides = false;
    this.driven = null;
    this.bare(false);
    noteShown(this.r.ctx, null);
  }

  ahead(yaw: number) {
    const r = this.r;
    if (this.driven === null || !r.ctx.input.controls || Math.abs(wrapAngle(yaw - this.drivenBack)) > 1e-6) return yaw;
    r.yaw = this.driven;
    return this.driven;
  }

  read(s: CamInput, driving: boolean) {
    const r = this.r, i = r.ctx.input;
    this.was = this.shown;
    this.shown = this.hides = false;
    this.driven = null;
    const v = s.vehicle;
    let on = this.hold.read(i);
    if (on && (inTransit(r.ctx) || (this.held && v !== this.of) || (this.was && this.last.distanceToSquared(s.target) > JUMP * JUMP))) on = false;
    if (on && !driving && !this.able(s)) on = false;
    if (!on) { this.hold.spend(); this.bare(false); noteShown(r.ctx, null); }
    this.of = v; this.held = on;
    if (on && !driving) {
      s.lookX = s.lookY = 0;
      if (!v) {
        s.strafe = 0; r.drift = 0;
        if (r.ctx.services.player.melee?.target || r.fight.weight > 0) r.idle = 0;
        r.outdoorView.step.reset();
        r.comeAround.turn(1e-3, r.yaw, s, r.idle, false, false);
      }
    }
    return r.key.split(on && driving, !driving || i.blocked);
  }

  private able(s: CamInput) {
    const r = this.r, ctx = r.ctx, S = ctx.services, P = S.player, W = (P ?? {}) as Inner, c = ctx.input.controls?.context;
    if (!P || s.dead || P.dead || P.wipingOut || P.boarding || W.moving || W.mount || W.busWalk?.on || r.lead) return false;
    if (r.director.showing || c === 'game' || (S as { portals?: { active?: boolean } }).portals?.active) return false;
    if (r.glide?.on || r.embark?.on || r.cabCam?.on || r.hood?.on) return false;
    if (s.vehicle) return s.mode === 'ride' && P.mode === 'ride' && r.cabin.view !== 'aisle';
    if (s.mode !== 'foot' || P.mode !== 'foot') return false;
    if (s.indoors || r.indoorCam?.busy || this.atDoor(s.target)) return false;
    if (P.performing || S.benches?.seated || S.benches?.seat || W.floored || (W.knocked ?? 0) > 0) return false;
    const skating = !!S.skate?.riding;
    if (W.lent?.driver && !skating) return false;
    return skating || !this.fighting(c);
  }

  private atDoor(at: V3) {
    const ctx = this.r.ctx, w = ctx.physics && wayIn(ctx.physics);
    if (w && (w.held || Math.hypot(w.m.x - at.x, w.m.z - at.z) < DOORWAY)) return true;
    const d = lent<{ open?: { at: V3 } | null }>(ctx, 'passing')?.open;
    return !!d && Math.hypot(d.at.x - at.x, d.at.z - at.z) < DOORWAY;
  }

  private fighting(c: string | undefined) {
    const S = this.r.ctx.services, M = S.player.melee, act = M?.action ?? 'none';
    if (act === 'attack' || act === 'dodge' || act === 'block' || (M as Inner['melee'])?.eyesFight?.live) return true;
    if ((S.police?.level ?? 0) > 0) return false;
    return act !== 'none' || c === 'fight' || !!M?.isFighting?.() || this.r.fight.weight > 0.05;
  }

  note() { this.driven = this.r.yaw; }

  frame(dt: number, s: CamInput, fov: number) {
    const r = this.r, cam = r.ctx.camera, v = s.vehicle;
    if (this.driven !== null) { if (r.view >= 2) this.drivenBack = r.yaw; else this.driven = null; }
    if (!this.hold.on || (v && s.mode === 'drive')) return fov;
    this.keptAt.copy(cam.position); this.keptTurn.copy(cam.quaternion); this.keptFov = cam.fov;
    const cut = !this.was;
    let yaw: number;
    if (v) {
      yaw = wrapAngle(v.yaw + Math.PI);
      this.bare(false);
      this.aboard(v, yaw, dt, cut);
    } else {
      yaw = wrapAngle(r.yaw + Math.PI);
      const E = eyesOf(r);
      if (E.out) {
        cam.quaternion.setFromEuler(this.euler.set(clamp(LEVEL - r.pitch, -0.6, 0.5), yaw, 0));
        this.hides = true;
        this.bare(true);
      } else {
        this.bare(false);
        const R = (this.rear ??= new RearView(r.ctx, r.body, r.blocks, r.outdoorView.drawn ?? null));
        this.pivot.set(r.goal.x, r.origin.y, r.goal.z);
        const K = r.skate;
        R.place(cam, dt, s.target, this.pivot, yaw, r.pitch + r.foot.tilt + K.tilt, r.dist.x, Math.min(0.6, r.foot.shoulder + 0.1) * (1 - K.weight), r.ctx.services.player.velocity ?? ZERO, cut, K.weight);
        this.hides = R.hides;
        fov = r.fov.x - (r.focus.showing ? r.focus.zoom(s.target) : 0);
      }
    }
    r.blend = 1;
    this.shown = this.kept = true;
    this.putAt.copy(cam.position);
    this.last.copy(s.target);
    noteShown(r.ctx, yaw);
    return fov;
  }

  cabin(s: CamInput) {
    const r = this.r, v = s.vehicle;
    if (!this.hold.on || !v) return;
    const cam = r.ctx.camera, yaw = wrapAngle(v.yaw + Math.PI);
    this.keptAt.copy(cam.position); this.keptTurn.copy(cam.quaternion); this.keptFov = cam.fov;
    cam.quaternion.setFromEuler(this.euler.set(-0.05, yaw, 0));
    this.bare(true);
    this.shown = this.kept = true;
    this.putAt.copy(cam.position);
    this.last.copy(s.target);
    noteShown(r.ctx, yaw);
  }

  private aboard(v: Vehicle, yaw: number, dt: number, cut: boolean) {
    const r = this.r, cam = r.ctx.camera, o = r.origin, len = r.dist.x;
    const pitch = clamp(0.2 + r.grade, 0.08, 0.5), c = Math.cos(pitch);
    const d = this.dir.set(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
    const free = r.free(o, d, len);
    const l = (this.far = cut || free < this.far ? free : this.far + (free - this.far) * damp(3, dt));
    cam.position.copy(o).addScaledVector(d, l);
    const half = v.size.z / 2;
    const up = v.size.z >= 7 ? r.clearance(v, cam.position) : v.size.z > 2.8 ? v.size.y * 0.8 * (1 - clamp((l - half - 0.3) / 1.2, 0, 1)) : 0;
    if (up > 0.01) cam.position.y += r.ahead(cam.position, UP, up);
    const past = 2 + up * 2;
    cam.lookAt(this.at.set(o.x - Math.sin(yaw) * past, o.y, o.z - Math.cos(yaw) * past));
  }

  private bare(on: boolean) {
    if (on === !!this.unhide) return;
    if (on) this.unhide = (this.r.ctx.services.characters as { firstPerson?: { hide?(w?: 'all'): () => void } | null } | undefined)?.firstPerson?.hide?.('all') ?? null;
    else { this.unhide!(); this.unhide = null; }
  }
}
