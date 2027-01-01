import { sunk } from '../player/sunk-floor.ts';
import * as THREE from 'three/webgpu';
import { onComingIn } from '../../core/entry-ahead.ts';
import { yawForward } from '../../core/geo.ts';
import { GROUP } from '../../core/physics.ts';
import { idleState, portalsFor, type Crossing, type CrossingState, type PortalDoor } from '../../core/portals.ts';
import type { Ctx } from '../../core/types.ts';
import { prepareCovered } from '../../core/warmup.ts';
import type { PortalsService } from './api.ts';
import { seatDoor, seatModelled, type Seated } from './fit.ts';
import { modelledAt } from './modelled.ts';
import { Course, ease, glides, eyeAt, lerp, marks, span, type Eye } from './motion.ts';
import { FINISH_ID, Stage } from './stage.ts';

const GRAB = 0.15;
const PATIENCE = 2.5;

interface Trip {
  c: Crossing; d: Seated; glide: boolean; course: Course; go: () => void;
  phase: 'grab' | 'load' | 'arrive' | 'show';
  world: THREE.Matrix4; local: THREE.Matrix4;
  start: Eye; hold: Eye; end: Eye; from: THREE.Quaternion; to: THREE.Quaternion; tan: number;
  staged: boolean; blendIn: number; left: number; asked: boolean; slot: number; frames: number; drawn: boolean;
  entry: PortalsService['log'][number];
}

export class Crossings implements PortalsService {
  readonly state: CrossingState;
  readonly log: PortalsService['log'][number][] = [];
  private ctx: Ctx;
  private stage: Stage | null = null;
  private broken = false;
  private trip: Trip | null = null;
  private idle = 0;
  private size = new THREE.Vector2();
  private v = new THREE.Vector3(); private q = new THREE.Quaternion(); private m = new THREE.Matrix4(); private m2 = new THREE.Matrix4();
  private base: (() => void) | null = null;
  private kept = ['', ''];
  private free = 0;
  private due = false;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.state = portalsFor(ctx).state;
    ctx.events.on('game:ready', () => this.hook());
    ctx.events.on('player:died', () => this.cancel());
    onComingIn(ctx, () => {
      if (this.trip || ctx.config.capture || ctx.state.paused) return false;
      if (this.due) { this.due = false; this.stage?.prepare().catch(() => {}); return true; }
      if (this.stage) return false;
      this.stage = new Stage(ctx.renderer); this.due = true;
      return true;
    });
    ctx.events.on('player:teleport', () => { if (this.trip && (this.trip.phase === 'show' || this.trip.phase === 'arrive')) this.cancel(); });
  }
  get active() { return !!this.trip; }

  private hook() {
    if (this.base) return;
    const inner = (this.base = this.ctx.render);
    this.ctx.render = () => {
      this.idle = 0;
      if (!this.trip) { inner(); return; }
      try { this.frame(this.trip, inner); }
      catch (e) {
        console.warn('[portals] transition failed', e);
        this.broken = true; this.cancel(); inner();
      }
    };
  }

  private insides() { const S = this.ctx.services; return S.interiors?.inside || S.homes?.current ? 1 : 0; }

  cross(c: Crossing, go: () => Promise<unknown>): Promise<void> {
    this.cancel();
    const emit = <K extends 'portal:start' | 'portal:swap' | 'portal:end'>(k: K, failed?: boolean) => { try { this.ctx.events.emit(k, (failed ? { ...c, failed } : c) as Crossing); } catch (e) { console.warn('[portals]', e); } };
    const entry = { way: c.way, space: c.space, kind: c.door.kind, finish: c.door.finish, buildingId: c.buildingId, shown: false, staged: false, waited: 0, loadMs: 0, failed: false };
    this.log.push(entry); if (this.log.length > 20) this.log.shift();
    const from = this.insides();
    let resolve!: () => void, reject!: (e: unknown) => void, started = false;
    const done = new Promise<void>((a, b) => { resolve = a; reject = b; });
    const trip: Trip = {
      c, d: c.door, glide: glides(c), course: new Course(c, from), phase: 'grab', entry, world: new THREE.Matrix4(), local: new THREE.Matrix4(),
      start: { x: 0, y: 0, z: 0 }, hold: { x: 0, y: 0, z: 0 }, end: { x: 0, y: 0, z: 0 }, from: new THREE.Quaternion(), to: new THREE.Quaternion(), tan: 0.6,
      staged: false, blendIn: 0, left: 0, asked: false, frames: 0, slot: 0, drawn: false,
      go: () => {
        if (started) return;
        started = true; const t0 = performance.now();
        if (trip.phase === 'grab') this.finish(trip);
        let p: Promise<unknown>;
        try { p = Promise.resolve(go()); } catch (e) { p = Promise.reject(e); }
        const settle = (failed: boolean) => {
          entry.loadMs = Math.round(performance.now() - t0); entry.failed = failed;
          if (c.glide && !failed) { const to = this.insides(); c.way = entry.way = to === from ? 'within' : to ? 'enter' : 'leave'; }
          emit('portal:swap', failed);
          if (this.trip === trip) { trip.phase = 'arrive'; trip.course.failed = failed; trip.left = 0; this.free = 0; }
        };
        p.then(() => { settle(false); resolve(); }, (e) => { settle(true); reject(e); });
      },
    };
    emit('portal:start');
    this.hook();
    const visible = !this.broken && this.idle < 0.25 && !this.ctx.state.paused && !this.ctx.services.player?.dead;
    if (!visible) { queueMicrotask(trip.go); return done; }
    this.trip = trip;
    if (this.ctx.interactions) this.ctx.interactions.withheld = true;
    return done;
  }

  cancel() {
    const t = this.trip;
    if (!t) return;
    this.finish(t);
    t.go();
  }
  private finish(t: Trip) {
    if (this.trip !== t) return;
    this.trip = null;
    if (this.ctx.interactions) this.ctx.interactions.withheld = false;
    t.entry.waited = +t.course.waited.toFixed(2);
    const inside = this.insides();
    Object.assign(this.state, idleState(), { inside });
    t.c.room = null;
    this.free = 20;
    try { this.ctx.events.emit('portal:end', t.entry.failed ? { ...t.c, failed: true } : t.c); } catch (e) { console.warn('[portals]', e); }
  }

  update(dt: number) {
    if (this.ctx.state.paused) dt = 1 / 30;
    this.idle += dt;
    const t = this.trip;
    if (!t) {
      this.state.inside = this.insides();
      if (this.due && !this.ctx.state.paused && this.nearing()) { this.due = false; this.stage?.prepare().catch(() => {}); }
      if (!this.stage && !this.ctx.config.capture && !this.ctx.state.paused && this.nearing()) { this.stage = new Stage(this.ctx.renderer); this.stage.prepare().catch(() => {}); }
      if (this.free > 0 && (this.free -= dt) <= 0) this.stage?.release();
      return;
    }
    t.left += dt;
    if (t.phase === 'grab') { if (t.left >= GRAB - 1e-6) t.go(); return; }
    if (this.idle > (this.ctx.config.capture ? 0.7 : 3)) { this.finish(t); return; }
    if (t.phase === 'arrive') {
      if (t.course.failed) { t.course.ready = true; t.phase = 'show'; }
      else if (!t.asked) { t.asked = true; t.left = 0; void prepareCovered().then((full) => { if (full) t.drawn = true; else t.frames = 1; }); }
    }
    t.course.step(dt);
    t.course.fill(this.state);
    if (t.course.done) this.finish(t);
  }

  private nearing() {
    if (this.state.inside) return true;
    const list = this.ctx.interactions?.active;
    if (list) for (let i = 0; i < list.length; i++) if (list[i].label.startsWith('Enter ')) return true;
    return false;
  }

  private frame(t: Trip, draw: () => void) {
    const S = (this.stage ??= new Stage(this.ctx.renderer));
    this.ctx.renderer.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    if (t.phase === 'grab') { this.grab(t, S, draw, w, h); S.draw(); return; }
    if (t.phase === 'arrive' || t.phase === 'show') {
      if (!t.course.failed) {
        S.fit(S.far, w, h);
        if (t.asked) {
          this.shoot(t, () => S.into(S.far, draw));
          if (t.phase === 'arrive' && (t.drawn || (t.frames > 0 && t.frames++ > 1) || t.left > PATIENCE)) { t.course.ready = true; t.phase = 'show'; }
        }
      }
    }
    this.pose(t, S);
    S.draw();
  }

  private body() { return this.ctx.services.player?.character?.object as THREE.Object3D | undefined; }

  private shoot(t: Trip, draw: () => void) {
    const cam = this.ctx.camera, p = t.course.p, k = 1 - ease(p);
    const fov = cam.fov, pos = this.v.copy(cam.position), wide = 1 + 0.22 * k;
    const climb = t.c.door.climb ? (t.c.door.climb === 'up' ? -0.35 : 0.3) * k : 0;
    if (k > 0.001) { cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * wide)); cam.position.y += climb; cam.updateProjectionMatrix(); }
    try { draw(); } finally { if (k > 0.001) { cam.fov = fov; cam.position.copy(pos); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); } }
  }

  private seat(t: Trip) {
    const c = t.c, who = this.ctx.services.player?.position ?? this.ctx.camera.position;
    const keep = !!(c.spec?.kind || c.spec?.width || c.spec?.finish);
    if (c.door.exact || t.glide) return;
    const own = !!c.spec?.width, built = modelledAt(this.ctx, c);
    if (built) {
      const d = seatModelled(this.ctx.scene, c.door, who, built.model, built.measured, built.sure);
      if (d) t.d = d; else t.glide = t.course.glide = t.entry.glide = true;
    } else if (c.way === 'enter') t.d = seatDoor(this.ctx.scene, c.door, who, null, keep, own);
    else if (c.way === 'leave' && c.space === 'hero' && c.room) t.d = seatDoor(this.ctx.scene, c.door, who, c.room, keep, own);
  }

  private grab(t: Trip, S: Stage, draw: () => void, w: number, h: number) {
    try { this.seat(t); } catch (e) { console.warn('[portals] doorway', e); }
    const cam = this.ctx.camera, d = t.d, U = S.u;
    const [fx, fz] = yawForward(d.yaw);
    t.world.makeBasis(new THREE.Vector3(-fz, 0, fx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-fx, 0, -fz)).setPosition(d.at[0], d.y, d.at[1]);
    t.local.copy(t.world).invert();
    cam.updateMatrixWorld();
    const e = cam.position.clone().applyMatrix4(t.local), look = cam.getWorldDirection(new THREE.Vector3()).transformDirection(t.local);
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), aspect = cam.aspect;
    const mid = new THREE.Vector3(0, 1.3, 0).sub(e);
    const off = look.angleTo(mid.normalize());
    const fits = t.glide || (e.z > 0.6 && e.z < 9 && Math.abs(e.x) < e.z * 0.75 + 0.2 && off < 0.55 && e.y > -1 && e.y < 4.5);
    t.staged = t.entry.staged = !fits;
    const body = this.body(), shown = body?.visible ?? false;
    const savePos = cam.position.clone(), saveQ = cam.quaternion.clone();

    S.fit(S.near, w, h);
    if (shown || t.staged) { S.fit(S.first, w, h); S.into(S.first, draw); t.blendIn = t.staged ? 0.16 : 0.1; } else t.blendIn = 0;
    if (t.staged) {
      const back = this.room(d, Math.min(Math.max(e.z, 2.0), 2.8)), x = THREE.MathUtils.clamp(e.x * 0.3, -0.4, 0.4);
      e.set(x, 1.65, back);
      cam.position.copy(e).applyMatrix4(t.world);
      cam.lookAt(new THREE.Vector3(0, 1.45, 0).applyMatrix4(t.world));
      cam.updateMatrixWorld();
    }
    t.tan = tan;
    t.start = { x: e.x, y: e.y, z: e.z };
    Object.assign(t, marks(d, t.start, tan, aspect));
    if (t.glide) { cam.getWorldDirection(this.v).transformDirection(t.local); t.hold = { x: e.x + this.v.x * 0.5, y: e.y, z: e.z + this.v.z * 0.5 }; t.end = { x: e.x + this.v.x * 1.4, y: e.y + (d.climb === 'down' ? -0.2 : d.climb ? 0.2 : 0), z: e.z + this.v.z * 1.4 }; }
    this.m.multiplyMatrices(t.local, cam.matrixWorld);
    t.from.setFromRotationMatrix(this.m);
    (U.plate.value as THREE.Matrix4).multiplyMatrices(cam.projectionMatrix, this.m2.multiplyMatrices(cam.matrixWorldInverse.copy(cam.matrixWorld).invert(), t.world));
    const at = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyMatrix4(U.plate.value);
    const c0 = at(0, d.height * 0.55), c1 = at(d.width / 2, d.height * 0.55), c2 = at(0, d.height);
    U.meter.value.set(c0.x * 0.5 + 0.5, 0.5 - c0.y * 0.5, Math.abs(c1.x - c0.x) * 0.5, Math.abs(c2.y - c0.y) * 0.5);
    this.m.lookAt(new THREE.Vector3(t.hold.x, t.hold.y, t.hold.z), new THREE.Vector3(t.end.x, t.end.y - 0.05, -3), THREE.Object3D.DEFAULT_UP);
    t.to.setFromRotationMatrix(this.m);
    if (t.glide) t.to.copy(t.from);

    if (body) body.visible = false;
    try { S.into(S.near, draw); } finally { if (body) body.visible = shown; cam.position.copy(savePos); cam.quaternion.copy(saveQ); cam.updateMatrixWorld(); }
    S.meter();
    U.ghost.value.set(0, 0.6, 1.7, 0); S.setGhost(null);
    const want = this.keyOf(t.c), held = this.kept.indexOf(want ?? '-');
    if (held >= 0) { S.setGhost(S.kept[held].texture); U.ghost.value.x = 3; }
    else if (d.clear) U.ghost.value.x = 4;
    U.size.value.set(d.width, d.height);
    U.leaf.value.set(d.kind === 'open' ? 0 : d.leaves, d.hinge, FINISH_ID[d.finish], t.c.way === 'leave' && (d.finish === 'glass' || d.finish === 'metal') && t.c.space !== 'home' ? 1 : 0);
    const col = new THREE.Color(d.color);
    U.tint.value.set(col.r, col.g, col.b);
    U.wallTone.value.set(0.55, 0.5, 0.44);
    U.px.value = (2 * tan) / h;
    U.swing.value.set(1, 0, 0, d.kind === 'sliding' ? 1 : 0);
    t.phase = 'load'; t.left = 0; t.entry.shown = true;
    t.course.fill(this.state);
    const real = d.exact || d.seated === 'framed' || d.seated === 'measured';
    U.seat.value.set(d.exact || d.seated === 'measured' ? 0.02 : real ? 0.04 : 0.1, !d.exact && d.seated ? 0.7 : 0, 0);
    this.pose(t, S);
    queueMicrotask(t.go);
  }

  private room(d: PortalDoor, want: number) {
    const [fx, fz] = yawForward(d.yaw), ph = this.ctx.physics;
    if (!ph?.raycast) return want;
    const o = { x: d.at[0] - fx * 0.5, y: d.y + 1.6, z: d.at[1] - fz * 0.5 };
    const hit = ph.raycast(o, { x: -fx, y: 0, z: -fz }, want, sunk(ph, o.x, d.y, o.z) ? GROUP.static : GROUP.static | GROUP.ground);
    return hit ? Math.max(1.2, hit.dist + 0.5 - 0.3) : want;
  }

  private next = 0;
  private keyOf(c: Crossing) {
    if (c.way === 'within') return null;
    const k = `${c.way}:${c.space}:${c.buildingId}:${(this.ctx.services.env?.night ?? 0) > 0.5 ? 1 : 0}`;
    return c.street ? `${k}:${Math.round(c.street.at[0])},${Math.round(c.street.at[1])}` : k;
  }
  private keep(t: Trip, S: Stage) {
    const k = this.keyOf(t.c);
    t.slot = 1;
    if (!k || t.course.failed) return;
    let i = this.kept.indexOf(k);
    if (i < 0) this.next = i = (this.next + 1) % 2;
    this.kept[i] = k;
    S.copy(S.far, S.kept[i], 480, 270);
  }

  private eye: Eye = { x: 0, y: 0, z: 0 };
  private pose(t: Trip, S: Stage) {
    const U = S.u, c = t.course, d = t.d, cam = this.ctx.camera;
    const e = eyeAt(c, t.start, t.hold, t.end, this.eye);
    const bob = Math.sin(c.t * 11) * 0.012 * span(0, 0.15, c.t) * (1 - span(0, 0.4, c.waited) * (c.u < 0 ? 1 : 0));
    U.eye.value.set(e.x, e.y + bob, e.z);
    this.q.slerpQuaternions(t.from, t.to, ease(c.a));
    this.m.makeRotationFromQuaternion(this.q).multiply(this.m2.makeScale(t.tan * cam.aspect, t.tan, 1));
    U.rays.value.copy(this.m);
    const o = c.failed ? c.open() * (1 - c.p) : c.open();
    if (d.kind === 'sliding') U.swing.value.set(1, 0, o * (d.width / 2) * 0.95, 1);
    else { const a = o * 1.52; U.swing.value.set(Math.cos(a), Math.sin(a), 0, 0); }
    const p = c.p;
    const appear = t.blendIn ? span(0, t.blendIn, c.t) : span(0, 0.06, c.t);
    const real = !!d.exact || d.seated === 'framed' || d.seated === 'measured';
    U.blend.value.set(appear, real ? lerp(1, d.finish === 'glass' && t.c.way !== 'enter' ? 0.1 : d.seated === 'measured' ? 0.9 : d.exact ? 0.8 : 0.7, span(0, 0.6, o)) : 0, this.state.mix, c.failed ? 0 : t.glide ? this.state.mix : span(0.58, 0.9, p));
    U.misc.value.set(c.failed ? (t.blendIn ? ease(p) : 0) : t.blendIn ? 1 - span(0, t.blendIn, c.t) : 0, d.seated === 'measured' ? 0 : real ? 0.15 : (d.seated ? 0.55 : 1) * appear, c.t, 0);
    const day = 1 - (this.ctx.services.env?.night ?? 0);
    const out = t.c.way === 'leave' ? 1 : 0;
    const shift = t.c.way === 'leave' ? lerp(-0.2, 0.45, day) : t.c.way === 'enter' ? lerp(0.3, -0.25, day) : 0;
    U.beyond.value.set(out, day, 1 + shift * (1 - span(0.15, 1, p)), t.glide ? 1 : 0);
    if (p > 0.5 && !t.slot) this.keep(t, S);
  }
}
