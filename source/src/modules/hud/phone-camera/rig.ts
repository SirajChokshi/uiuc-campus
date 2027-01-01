
import * as THREE from 'three/webgpu';
import { pacingOf } from '../../../core/pipelines.ts';
import { watchLock } from '../../../core/seamless/lock.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { bodyDrawn, faceOf } from './rig-body.ts';
import { blank, interruption, refusal, WHY, type Moment } from './rig-gate.ts';
import { Borrowed, Hooks, Shown } from './rig-hold.ts';
import { Aim, aimGain, Arm, BARS, CABIN, clamp, damp, ease, FOOT, fovAt, Glide, REAR_FOV, SELFIE, selfieArm, selfieFit, selfieZoom, wrap, Zoom, type Spread } from './rig-lens.ts';
import { available, poseIndex, Poser, type Chosen } from './rig-pose.ts';
import { Aboard, berthOf } from './rig-seat.ts';
import { hostOf, indoors, readMoment, Room, type Host } from './rig-world.ts';
import { frameRect, type Facing, type MakeRig, type Rig } from './types.ts';

export interface PhoneRig extends Rig {
  readonly ended: string;
  onEnd(f: (why: string) => void): () => void;
  readonly heading: number;
  readonly zoomNow: number;
  crop(aspect: number, fill?: number): void;
  readonly ready: boolean;
}

export const FORGOTTEN = 3, LEFT = 0.3;
const ARM = 0.62, LEAST = 0.42, CRAMPED = 0.3;
const BROW = 0.06;
const RAISED = 0.12;
const STROLL = 1.65;
const NEAR = 0.05;
const SETTLE = 0.28;
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
const CENTER: readonly [number, number] = Object.freeze([0.5, 0.5] as const);
const NONE: readonly string[] = Object.freeze([]);
const TRIES = [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.1, -2.1, 2.6, -2.6, Math.PI];

const ENDS: [keyof GameEvents, string][] = [
  ['player:teleport', WHY.moving], ['player:died', WHY.dead], ['player:respawn', WHY.moved], ['player:mode', WHY.moved],
  ['activity:start', WHY.started], ['police:busted', WHY.chase], ['portal:start', WHY.moving],
  ['melee:engage', WHY.fight], ['player:attack', WHY.fight], ['vehicle:enter', WHY.moved], ['vehicle:exit', WHY.moved],
];

interface Hold {
  P: Host;
  was: Moment;
  view: Borrowed;
  shown: Shown;
  hooks: Hooks;
  room: Room;
  seat: Aboard | null;
  quiet: number;
  last: THREE.Vector3;
  drawn: Character | null;
  watched: Character | null;
  menu: boolean;
  app: string | null;
}

export class CameraRig implements PhoneRig {
  readonly center = CENTER;
  ended = '';
  private ctx: Ctx;
  private hold: Hold | null = null;
  private side: Facing = 'rear';
  private lens = new Zoom();
  private look = new Aim();
  private index = 0;
  private chosen: Chosen[] | null = null;
  private names: string[] = [];
  private poser = new Poser();
  private now = blank();
  private ears = new Set<(why: string) => void>();

  private glide = new Glide();
  private arm = new Arm();
  private face = 0;
  private head = new THREE.Vector3();
  private known = false;
  private reach = ARM;
  private shape = 4 / 3;
  private fill = 0.82;
  private whole = 0;
  private seenAt = -1;
  private span = 0;
  private lift = 0.37;
  private across = 0.5;
  private settle = 1;
  private dodge = 0;
  private dodgeTo = 0;
  private seek = 0;
  private turnTo: number | null = null;

  private at = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private from = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private gaze = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private m4 = new THREE.Matrix4();
  private seeMe = () => this.gaze;

  constructor(ctx: Ctx) { this.ctx = ctx; }


  get active() { return !!this.hold; }
  get facing() { return this.side; }
  set facing(f: Facing) {
    if ((f !== 'rear' && f !== 'front') || f === this.side) return;
    this.side = f;
    if (this.hold) this.guard(() => { this.flip(this.hold!, true); this.draw(this.hold!, 0); });
  }
  get zoom() { return this.lens.want; }
  set zoom(z: number) { this.lens.set(z); if (!this.hold) this.lens.snap(); }
  get zoomNow() { return this.lens.now; }
  get pose() { return this.index; }
  set pose(i: number) { if (!this.astride()) this.index = poseIndex(i, this.list().length); }
  get poses(): readonly string[] { if (this.astride()) return NONE; this.list(); return this.names; }
  private astride() { return !!this.ctx.services.player?.vehicle; }
  get heading() { return this.hold ? this.e.setFromQuaternion(this.hold.view.ours.rot, 'YXZ').y : this.ctx.services.player?.cameraYaw ?? 0; }

  get ready() {
    const h = this.hold;
    if (!h || this.side !== 'front') return true;
    const c = h.seat ? h.seat.body : h.P.character;
    if (!c || typeof (c as { sync?: unknown }).sync !== 'function') return true;
    return this.whole >= (this.ctx.config?.capture ? 1 : 3);
  }

  crop(aspect: number, fill = 0.82) {
    if (aspect > 0 && Number.isFinite(aspect)) this.shape = aspect;
    if (fill > 0.2 && fill <= 1) this.fill = fill;
  }

  onEnd(f: (why: string) => void) { this.ears.add(f); return () => { this.ears.delete(f); }; }

  private list() {
    if (!this.chosen) {
      const C = this.ctx.services.characters;
      const got = available(C?.clipInfo ? (a) => C.clipInfo!(a) : undefined);
      this.names = got.map((c) => c.pose.name);
      if (!C) return got;
      this.chosen = got;
    }
    return this.chosen;
  }

  private seated = (P: Host, v: NonNullable<Host['vehicle']>) => (this.hold?.seat?.v === v) || !!berthOf(this.ctx, P, v);
  private read() { return readMoment(this.ctx, this.now, this.seated); }

  blocked() {
    try { return refusal(this.read(), !!this.hold); } catch (e) { console.warn('[phone] camera', e); return WHY.none; }
  }

  start() {
    if (this.hold) { this.hold.quiet = 0; return; }
    this.ended = '';
    if (this.blocked()) return;
    this.guard(() => this.raise());
  }

  stop() { if (this.hold) { this.ended = ''; this.lower(); } }

  aim(yaw: number, pitch: number) {
    if (!this.hold) return;
    this.hold.quiet = 0;
    this.look.turn(yaw, pitch, aimGain(this.side === 'front' ? selfieZoom(this.lens.now) : this.lens.now));
  }

  frame(_dt: number) {
    const h = this.hold;
    if (!h) return;
    h.quiet = 0;
    this.guard(() => { if (this.check(h)) this.draw(h, 0); });
  }


  private guard(f: () => void) {
    try { f(); } catch (e) { console.warn('[phone] camera', e); this.end(WHY.none); }
  }

  private end(why: string) {
    if (!this.hold) return;
    this.lower();
    this.ended = why;
    for (const f of [...this.ears]) { try { f(why); } catch (e) { console.warn('[phone] camera', e); } }
  }

  private raise() {
    const ctx = this.ctx, P = hostOf(ctx)!, cam = P.cam!, v = P.vehicle;
    const h: Hold = this.hold = {
      P, was: { ...this.read() }, view: new Borrowed(ctx.camera), shown: new Shown(), hooks: new Hooks(), room: new Room(ctx, P),
      seat: v ? new Aboard(v, berthOf(ctx, P, v)!) : null, quiet: 0, last: P.position.clone(), drawn: null, watched: null, menu: !!ctx.input?.blocked, app: ctx.services.phone?.current ?? null,
    };
    const K = h.hooks;
    h.view.take();
    if (!v && P.character.object.visible) h.drawn = P.character;

    K.around(P, 'lateUpdate', (inner) => (dt: number) => {
      this.give(h);
      inner(dt);
      if (this.hold === h) this.guard(() => this.step(h, dt));
    });
    K.around(P, 'tellEyes', (inner) => () => { this.give(h); inner(); if (this.hold === h) this.guard(() => this.draw(h, 0)); });
    K.around(P, 'update', (inner) => (dt: number) => this.steer(h, inner, dt));
    K.around(P.eyes, 'pace', (inner) => (free: boolean, view: number, w: unknown, pace: number, gait: unknown) =>
      (P.active !== false && !P.vehicle ? inner(true, this.bearing(), w, Math.min(pace, STROLL), gait) : inner(free, view, w, pace, gait)));
    const before = (o: object, k: string, why: (a: unknown[]) => string) => K.around(o, k, (inner) => (...a: unknown[]) => {
      const w = why(a);
      if (w) this.end(w);
      return inner(...a);
    });
    before(P, 'teleport', () => WHY.moving);
    before(P, 'attach', (a) => ((a[0] ?? null) !== h.was.vehicle ? WHY.moved : ''));
    before(P, 'setLocked', (a) => (a[0] ? WHY.scene : ''));
    before(P, 'unstick', () => WHY.moving);
    before(cam, 'snap', () => WHY.moving);
    before(cam, 'carry', () => WHY.moving);
    before(cam, 'transition', () => WHY.moved);
    before(cam, 'shot', (a) => (a[0] ? WHY.scene : ''));
    K.around(cam, 'cycle', () => () => {});

    for (const [name, why] of ENDS) K.add(ctx.events.on(name, () => this.end(why)));
    K.add(ctx.events.on('player:knocked', () => this.end(WHY.down)));
    K.add(ctx.events.on('player:damaged', (e) => { if (e.amount >= 5) this.end(WHY.busy); }));
    K.add(ctx.events.on('police:level', (e) => { if (e.level > 0) this.end(WHY.chase); }));
    K.add(watchLock(ctx, (on) => { if (on) this.end(WHY.moving); }));
    K.add(ctx.services.characters?.firstPerson?.hide?.('all'));

    this.lens.snap();
    this.flip(h, false);
    this.draw(h, 0);
  }

  private give(h: Hold) { h.view.give(); h.shown.give(); }

  private lower() {
    const h = this.hold;
    if (!h) return;
    this.hold = null;
    const safe = (f: () => void) => { try { f(); } catch (e) { console.warn('[phone] camera', e); } };
    safe(() => h.hooks.release());
    safe(() => this.poser.end());
    safe(() => this.give(h));
    if (h.seat) safe(() => {
      const S = h.seat!, b = S.body;
      S.close();
      if (b) b.object.visible = S.seenFrom(this.ctx.camera.position);
    });
  }


  private check(h: Hold) {
    const why = interruption(h.was, this.read());
    if (why) { this.end(why); return false; }
    return true;
  }

  private step(h: Hold, dt: number) {
    h.view.take();
    if (!this.check(h)) return;
    const p = h.P.position;
    if (p.distanceTo(h.last) > (h.seat ? 8 : 3)) { this.end(WHY.moving); return; }
    h.last.copy(p);
    h.quiet += dt;
    if (h.quiet > LEFT && this.forgotten(h)) { this.end(WHY.moved); return; }
    this.lens.step(dt);
    this.look.step(dt, this.side === 'front' ? 10 : 18);
    this.settle = Math.min(1, this.settle + dt / SETTLE);
    this.draw(h, dt);
  }

  private forgotten(h: Hold) {
    const free = !this.ctx.input?.blocked;
    if (h.menu && free) return true;
    if (h.app) return this.ctx.services.phone?.current !== h.app;
    return h.quiet > FORGOTTEN;
  }

  private bearing() { return this.side === 'front' ? this.face : this.look.yaw; }

  private steer(h: Hold, inner: (dt: number) => void, dt: number) {
    const P = h.P, cam = P.cam!;
    if (P.vehicle) { inner(dt); P.lookX = P.lookY = 0; return; }
    const was = cam.yaw, to = this.bearing();
    cam.yaw = to;
    try { inner(dt); } finally { if (this.hold === h || cam.yaw === to) cam.yaw = was; }
    if (this.hold !== h) return;
    P.lookX = P.lookY = 0;
    if ((P.wishSpeed ?? 0) > STROLL) P.wishSpeed = STROLL;
    if (P.sprinting) P.sprinting = false;
  }

  private flip(h: Hold, again: boolean) {
    const P = h.P, g = h.view.game;
    this.poser.end();
    this.glide.reset(); this.arm.reset();
    this.whole = 0; this.seenAt = -1; this.span = 0; this.known = false; this.dodge = this.dodgeTo = this.seek = 0; this.turnTo = null;
    this.settle = this.ctx.config?.capture ? 1 : 0;
    if (again) this.lens.snap();
    const e = this.e.setFromQuaternion(g.rot, 'YXZ'), yaw = e.y, pitch = e.x;
    if (this.side === 'front') {
      this.look.reset(SELFIE);
      this.reach = selfieArm(ARM, this.shape, this.list()[this.index]?.pose.spread);
      if (!h.seat) {
        this.face = this.roomy(h, P.yaw);
        P.yaw = this.face;
        if (P.turnVel !== undefined) P.turnVel = 0;
        if (P.facing) P.facing.vel = 0;
        P.character.object.rotation.set(0, this.face, 0);
        h.drawn = null;
        this.poser.begin(P.character, this.seeMe);
      }
      return;
    }
    if (h.seat) {
      const S = h.seat;
      this.look.reset(S.kind === 'bars' ? BARS : CABIN, again ? 0 : clamp(wrap(yaw - S.v.yaw), -0.6, 0.6), -S.down);
      return;
    }
    const eyes = !!P.firstPerson && g.pos.distanceTo(this.tmp.copy(P.position).setY(P.position.y + 1.6)) < 0.8;
    this.look.reset(FOOT, again ? P.yaw : eyes ? yaw : P.cam!.yaw, eyes && !again ? pitch : 0);
  }

  private roomy(h: Hold, yaw: number) {
    const o = h.P.character.object.position, f = this.from.set(o.x, o.y + this.eyeHeight(h.P), o.z);
    let best = yaw, most = -1;
    for (const t of TRIES) {
      const a = wrap(yaw + t), r = h.room.free(f, this.dir.set(-Math.sin(a), 0, -Math.cos(a)), ARM + 0.2);
      if (r >= ARM) return a;
      if (r > most + 0.1) { most = r; best = a; }
    }
    return best;
  }

  private eyeHeight(P: Host) { return clamp((P.character.height || 1.72) * 0.93, 1.3, 1.85); }

  private watch(h: Hold, c: Character | null) {
    if (!c || h.watched === c) return;
    h.watched = c;
    h.hooks.around(c, 'sync', (inner) => (...a: unknown[]) => {
      const r = inner(...a); h.drawn = c;
      if (this.whole < 3) {
        const pace = this.ctx.renderer ? pacingOf(this.ctx.renderer) : undefined;
        if (!bodyDrawn(c, pace)) this.whole = 0;
        else if (!pace || pace.frames !== this.seenAt) this.whole++;
        this.seenAt = pace?.frames ?? -1;
      }
      return r;
    });
  }

  private draw(h: Hold, dt: number) {
    const L = h.view.ours, front = this.side === 'front';
    h.shown.give();
    let fov: number;
    if (h.seat) fov = this.aboard(h, h.seat, front, dt);
    else fov = front ? this.selfie(h, dt) : this.rear(h, dt);
    if (this.settle < 1) fov *= 1 + 0.06 * (1 - ease(this.settle));
    L.fov = fov;
    L.near = Math.min(h.view.game.near, front || h.seat || indoors(this.ctx) ? NEAR : h.view.game.near);
    if (!Number.isFinite(L.pos.x + L.pos.y + L.pos.z + L.rot.x + L.rot.w + fov)) throw new Error('bad lens');
    h.view.show();
  }

  private rear(h: Hold, dt: number) {
    const P = h.P, o = P.character.object, L = h.view.ours;
    h.shown.set(o, false);
    const y = this.glide.step(o.position.y, dt) + this.eyeHeight(P);
    const f = this.from.set(o.position.x, o.position.y + 1, o.position.z), up = y - f.y;
    L.pos.set(f.x, f.y + h.room.free(f, UP, up), f.z);
    L.rot.setFromEuler(this.e.set(this.look.pitch, this.look.yaw, 0));
    return fovAt(REAR_FOV, this.lens.now);
  }

  private track(h: Hold, c: Character, guess: THREE.Vector3, dt: number, most: number) {
    this.watch(h, c);
    const got = h.drawn === c && faceOf(c, this.tmp) && this.tmp.distanceTo(guess) < most;
    if (!got) { if (!this.known) this.head.copy(guess); return; }
    if (!this.known) { this.head.copy(this.tmp); this.known = true; }
    else if (dt > 0) this.head.lerp(this.tmp, damp(4, dt));
  }

  private selfie(h: Hold, dt: number) {
    const P = h.P, c = P.character, o = c.object, L = h.view.ours, want = this.list()[this.index];
    h.shown.set(o, true);
    const I = P.cam!.indoorCam;
    if (I?.faded && I.fade?.set && (I.fade.value ?? 1) < 1) I.fade.set(o, 1, dt);
    this.poser.update(want, dt);
    const spread = want?.pose.spread;
    this.reach += (selfieArm(ARM, this.shape, spread) - this.reach) * damp(5, dt);
    const reach = this.reach;

    this.track(h, c, this.at.set(0, this.eyeHeight(P), -0.08), dt, 0.6);
    const base = this.glide.step(o.position.y, dt, 14);
    const face = this.at.copy(this.head).applyAxisAngle(UP, o.rotation.y);
    face.x += o.position.x; face.y += base; face.z += o.position.z;

    if ((this.seek -= dt) <= 0) {
      this.seek = 0.15;
      const room = (off: number) => h.room.free(face, this.orbit(off), reach);
      if (room(this.dodgeTo) < CRAMPED) {
        const to = this.roomy(h, this.face);
        if (to !== this.face) { this.turnTo = to; this.dodgeTo = 0; }
      } else if (room(this.dodgeTo) < LEAST) {
        let best = this.dodgeTo, most = room(best);
        for (const t of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) { const r = room(t); if (r > most + 0.15) { most = r; best = t; if (r >= reach) break; } }
        this.dodgeTo = best;
      } else if (this.dodgeTo && room(0) >= reach) this.dodgeTo = 0;
    }
    if (this.turnTo !== null && dt > 0) {
      const t = wrap(this.turnTo - this.face), most = 5 * dt;
      if (Math.abs(t) <= most) { this.face = this.turnTo; this.turnTo = null; } else { this.face = wrap(this.face + Math.sign(t) * most); this.seek = 0.15; }
    }
    this.dodge += (this.dodgeTo - this.dodge) * damp(4, dt);

    const d = this.orbit(this.dodge);
    const f = this.from.set(o.position.x, face.y, o.position.z), off = this.tmp.subVectors(face, f), l = off.length();
    if (l > 1e-3) { off.divideScalar(l); const r = h.room.free(f, off, l); if (r < l) face.copy(f).addScaledVector(off, r); }
    const arm = this.arm.step(h.room.free(face, d, reach), dt);
    L.pos.copy(face).addScaledVector(d, Math.max(arm, 0.05));
    return this.frameFace(L, face, arm, spread, dt);
  }

  private orbit(off: number) {
    const a = this.face - this.look.yaw + off, up = RAISED - this.look.pitch, k = Math.cos(up);
    return this.dir.set(-Math.sin(a) * k, Math.sin(up), -Math.cos(a) * k);
  }

  private frameFace(L: { pos: THREE.Vector3; rot: THREE.Quaternion }, face: THREE.Vector3, arm: number, spread: Spread | undefined, dt: number) {
    this.gaze.copy(L.pos);
    const fit = selfieFit(this.shape, spread, this.lens.now, Math.max(arm, 0.3));
    if (!this.span || this.ctx.config?.capture) { this.span = fit.span; this.lift = fit.at; this.across = fit.across; }
    else if (dt > 0) { const k = damp(10, dt); this.span += (fit.span - this.span) * k; this.lift += (fit.at - this.lift) * k; this.across += (fit.across - this.across) * k; }
    const view = this.ctx.camera.aspect || 16 / 9, tall = frameRect(view, 1, this.shape, this.fill).h;
    const d = Math.max(arm, 0.05), half = clamp(this.span / 2 / tall / d, 0.07, 1.19);
    const span = 2 * half * tall * d;
    const t = this.tmp.copy(face);
    t.y -= BROW;
    L.rot.setFromRotationMatrix(this.m4.lookAt(L.pos, t, UP));
    if (Math.abs(this.across - 0.5) > 1e-3) L.rot.multiply(this.tip.setFromAxisAngle(UP, -Math.atan(((0.5 - this.across) * span * this.shape) / d)));
    L.rot.multiply(this.tip.setFromAxisAngle(RIGHT, -Math.atan(((0.5 - this.lift) * span) / d)));
    return (2 * Math.atan(half) * 180) / Math.PI;
  }
  private tip = new THREE.Quaternion();

  private aboard(h: Hold, S: Aboard, front: boolean, dt: number) {
    const L = h.view.ours, b = S.body, bars = S.kind === 'bars';
    S.measure(); S.open();
    h.shown.set(h.P.character.object, false);
    if (b) h.shown.set(b.object, front);
    if (!front) {
      S.toWorld(S.eye, L.pos);
      if (bars) this.keepOut(h, S);
      S.orient(this.look.yaw, this.look.pitch, L.rot);
      return fovAt(bars ? REAR_FOV : REAR_FOV + 6, this.lens.now);
    }
    const c = S.cushion, guess = this.at.set(c.x, c.y + 0.68, c.z);
    if (b?.object.parent) {
      this.watch(h, b);
      this.poser.begin(b, this.seeMe);
      if (h.drawn === b && faceOf(b, this.tmp)) {
        b.object.updateWorldMatrix(true, false);
        S.v.object.worldToLocal(b.object.localToWorld(this.tmp));
        if (this.tmp.distanceTo(guess) < 0.6) {
          if (!this.known) { this.head.copy(this.tmp); this.known = true; } else if (dt > 0) this.head.lerp(this.tmp, damp(4, dt));
        }
      }
    }
    if (!this.known) this.head.copy(guess);
    const face = S.toWorld(this.head, this.at);
    if (bars) {
      if ((this.seek -= dt) <= 0) {
        this.seek = 0.2;
        const ok = (off: number) => { this.saddle(h, S, face, off); return S.draws(L.pos); };
        if (this.dodgeTo && ok(0)) this.dodgeTo = 0;
        else if (!ok(this.dodgeTo)) this.dodgeTo = [0.7, -0.7, 1.2, -1.2].find(ok) ?? 0;
      }
      this.dodge += (this.dodgeTo - this.dodge) * (this.span ? damp(5, dt) : 1);
    }
    this.saddle(h, S, face, this.dodge);
    const arm = L.pos.distanceTo(face);
    return this.frameFace(L, face, arm, undefined, dt);
  }

  private saddle(h: Hold, S: Aboard, face: THREE.Vector3, off: number) {
    const L = h.view.ours, bars = S.kind === 'bars';
    const a = off - this.look.yaw - (bars ? 0 : S.inward * 0.22), up = (bars ? 0.06 : 0.12) - this.look.pitch * 0.6, k = Math.cos(up);
    const p = this.from.set(-Math.sin(a) * k, Math.sin(up), -Math.cos(a) * k).multiplyScalar(bars ? 0.65 : 0.55).add(this.head);
    S.outside(this.head, S.keep(p));
    S.toWorld(p, L.pos);
    if (bars) this.keepOut(h, S, face);
  }

  private keepOut(h: Hold, S: Aboard, from?: THREE.Vector3) {
    const L = h.view.ours, f = from ?? this.from.set(S.v.position.x, L.pos.y, S.v.position.z);
    const d = this.dir.subVectors(L.pos, f), l = d.length();
    if (l < 1e-3) return;
    d.divideScalar(l);
    L.pos.copy(f).addScaledVector(d, h.room.free(f, d, l, S.v));
  }
}

let current: CameraRig | null = null;

export const makeRig: MakeRig = (hud) => {
  const rig = new CameraRig(hud.ctx), start = rig.start.bind(rig);
  rig.start = () => { if (current && current !== rig) current.stop(); current = rig; start(); };
  return rig;
};
