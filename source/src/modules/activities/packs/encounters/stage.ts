import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { floorAt, Sidestep, Surroundings } from '../../nplay/sidestep.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance, Character } from '../../../characters/api.ts';
import type { FxEmitter, FxEmitterOpts, FxKind } from '../../../fx/api.ts';
import type { Actor, SayKind } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { Settle } from '../../../pedestrians/people-pop/settle.ts';
import { letOut } from '../../bugseat/dropoff.ts';
import { rejoining, walked } from '../../entry-thief/rejoin.ts';
import { calmPose, spares } from '../../peaceful-people/rules.ts';
import { giveWay, type Loose } from '../../play-real/traffic/loose.ts';
import { anim, walker } from './extras.ts';
import { clamp, fwd, right } from './layout.ts';
import { castMember, dropProp, held, stageProp, watchScene } from '../../play-real/sweep/encounters.ts';
import type { Scene } from '../../play-world/encounters/scene.ts';
import { castHurtable } from '../../peaceful-encounters/rules.ts';
import { fillPronouns, type Gender, type GenderVoice } from '../../../characters/api.ts';
import { actorOf, voiceFor } from '../../play-story/people.ts';
import { drivers, lookOf } from './common.ts';

const OWNER = 'activities';
export const xz = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];
const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);

export function groundAt(ctx: Ctx, x: number, z: number, near?: number) {
  const y = ctx.services.world?.groundY(x, z, near);
  return y !== undefined && Number.isFinite(y) ? y : ctx.geo.height(x, z);
}

const look = new THREE.Vector3(), inv = new THREE.Quaternion();
export function inSight(host: PackHost, p: { x: number; y: number; z: number }, far: number, size = 1) {
  const cam = host.ctx.camera, e = cam.position;
  if (host.indoors) return false;
  look.set(p.x - e.x, p.y + 1 - e.y, p.z - e.z);
  const d = look.length();
  if (d > far) return false;
  if (d < 5 + size) return true;
  look.applyQuaternion(inv.copy(cam.quaternion).invert());
  const depth = -look.z;
  if (depth < -size) return false;
  const up = Math.tan((cam.fov * Math.PI) / 360) * Math.max(depth, 0.5), pad = size + 1 + depth * 0.15;
  if (Math.abs(look.x) > up * cam.aspect + pad || Math.abs(look.y) > up + pad) return false;
  return d < 25 || host.sites.clearLine([e.x, e.z], [p.x, p.z]) || host.sites.clearLine([e.x + 3, e.z], [p.x, p.z]);
}

let nextId = 900000;

export class Person {
  readonly pos: XZ;
  readonly position = new THREE.Vector3();
  readonly ped: { id: number; position: THREE.Vector3; state: string; name: string; gender?: Gender; role: string; appearance: Appearance; voice: GenderVoice };
  readonly look: Appearance;
  yaw: number;
  speed = 0;
  name: string;
  ch: Character | null;
  face: (() => XZ) | XZ | null = null;
  pose: Anim;
  hidden = false;
  path: Path | null = null;
  s = 0;
  cruise = 1.5;
  stopAt = Infinity;
  goal: XZ | null = null;
  onArrive?: () => void;
  actor: Actor | null = null;
  private eyed = -1;
  private cmd = 0;
  private ctx: Ctx;
  private last: Anim | '' = '';
  private sample = -1;

  constructor(ctx: Ctx, root: THREE.Object3D, name: string, at: XZ, yaw: number, was: Appearance, pose: Anim = 'idle', free = false) {
    const look = lookOf(name, was);
    this.ctx = ctx; this.name = name; this.pos = [at[0], at[1]]; this.yaw = yaw; this.pose = pose;
    this.position.set(at[0], groundAt(ctx, at[0], at[1]), at[1]);
    this.look = look;
    this.ped = { id: nextId++, position: this.position, state: 'npc', name, gender: look.gender, role: look.role, appearance: look, voice: voiceFor(look, name) };
    if (free) this.actor = walker(ctx, at, yaw, { name, ...actorOf(look, was.role), anim: pose });
    this.ch = this.actor ? null : ctx.services.characters?.create(look) ?? null;
    if (this.ch) {
      const ch = this.ch, wear = ch.setAppearance?.bind(ch);
      if (wear) ch.setAppearance = (a) => wear({ ...a, gender: look.gender, role: look.role });
      const me = ctx.services.player.position;
      this.ch.lookAt?.(() => (!this.moving && !this.hidden && dist(this.pos, [me.x, me.z]) < 14 ? { x: me.x, y: me.y + 1.6, z: me.z } : null));
      this.ch.play(pose, 0); this.ch.update(1);
      this.last = pose;
      root.add(this.ch.object);
      this.sync();
    }
  }

  get moving() { return !!this.path || !!this.goal; }

  play(g: Anim) {
    const a = anim(this.ctx, g) ?? 'idle';
    if (a !== this.pose) this.actor?.play(a);
    this.pose = a; return this;
  }
  jolt(from: XZ) { if (spares('jolt') || !castHurtable()) return; this.ch?.impact?.({ x: from[0], y: this.position.y + 1.2, z: from[1] }, 0.6); }
  gesture(g: Anim) { if (held(this)) return; const a = anim(this.ctx, g); if (!a) return; if (this.actor) this.actor.play(a); else this.ch?.oneShot?.(a); }
  get rides() { return !!this.actor?.enter && !!this.actor.exit; }
  board(v: Vehicle, instant: boolean, then: (ok: boolean) => void) {
    const c = ++this.cmd; this.goal = null;
    this.actor?.enter?.(v, { seat: 'passenger', role: 'fare', run: true, instant }).then((ok) => { if (c === this.cmd) then(ok); }, () => { if (c === this.cmd) then(false); });
  }
  alight(hold?: (v: Vehicle) => void) { this.cmd++; if (hold && this.actor) this.waiting = letOut(this.actor, hold); else void this.actor?.exit?.(); if (this.actor) this.read(); }
  private waiting?: (dt: number) => void;
  stop() { this.path = null; this.goal = null; this.speed = 0; this.onArrive = undefined; if (this.actor) { this.cmd++; this.actor.stop(); } return this; }
  follow(path: Path, speed: number, from = 0, until = Infinity, then?: () => void) {
    if (this.actor) return this.goTo(path.sample(Math.min(until, path.length)).at, speed, then);
    this.path = path; this.goal = null; this.cruise = speed; this.s = from; this.stopAt = Math.min(until, path.length); this.onArrive = then;
    return this;
  }
  goTo(p: XZ, speed: number, then?: () => void) {
    if (this.actor) {
      const c = ++this.cmd;
      this.goal = p;
      void this.actor.walkTo(p, { speed }).then(() => { if (c === this.cmd) { this.goal = null; then?.(); } });
      return this;
    }
    this.path = null; this.goal = p; this.cruise = speed; this.onArrive = then; return this; }
  place(p: XZ, yaw = this.yaw) { if (this.actor) { this.actor.teleport?.(p, yaw); this.read(); return; } this.pos[0] = p[0]; this.pos[1] = p[1]; this.yaw = yaw; this.sample = -1; this.dodge.reset(); this.ground(); this.sync(); }
  show(on: boolean) { this.hidden = !on; if (this.ch) this.ch.object.visible = on; }
  say(text: string, kind: SayKind = 'greet') {
    if (this.actor) { this.actor.say(text); return; }
    const { x, y, z } = this.position;
    if (this.ped.gender) text = fillPronouns(text, this.ped.gender);
    this.ctx.events.emit('ped:say', { text, x, y: y + 2.05, z, ped: this.ped, name: this.name, kind, gender: this.ped.gender, voice: this.ped.voice });
  }

  private dodge = new Sidestep();
  private around: Surroundings | null | undefined;
  private ground() {
    const [x, z] = this.pos, near = this.sample < 0 ? undefined : this.position.y, g = groundAt(this.ctx, x, z, near);
    this.position.set(x, floorAt(this.ctx, x, z, g, near), z); this.sample = 0;
  }
  private sync() { if (this.ch) { this.ch.object.position.copy(this.position); this.ch.object.rotation.y = this.yaw; } }

  private advance(dt: number) {
    let tx = this.pos[0], tz = this.pos[1], arrived = false;
    const want = Math.min(this.cruise, Math.max(this.speed + 9 * dt, 0.8));
    this.speed = this.speed > this.cruise ? Math.max(this.cruise, this.speed - 12 * dt) : want;
    const step = this.speed * dt, me = this.ctx.services.player.position;
    if (this.around === undefined) this.around = Surroundings.of(this.ctx);
    const feel = this.around && Math.hypot(me.x - tx, me.z - tz) < 90 ? this.around : null;
    feel?.begin(this.position.y);
    let bent = false;
    const back = this.path && rejoining(this, feel, this.dodge);
    if (back) {
      const d = dist(this.pos, back), k = d <= step ? 1 : step / d;
      tx += (back[0] - tx) * k; tz += (back[1] - tz) * k; bent = true;
    } else if (this.path) {
      this.s = Math.min(this.stopAt, this.s + step); walked(this);
      const on = this.path.sample(this.s).at;
      [tx, tz] = feel ? this.dodge.along(feel, this.path, this.s, this.stopAt, this.pos) : on;
      bent = Math.abs(tx - on[0]) + Math.abs(tz - on[1]) > 0.01;
      arrived = this.s >= this.stopAt;
    } else if (this.goal) {
      const via = feel && this.dodge.toward(feel, this.pos, this.goal), to = via || this.goal;
      const d = dist(this.pos, to), k = d <= step ? 1 : step / d;
      tx += (to[0] - tx) * k; tz += (to[1] - tz) * k;
      arrived = !via && k === 1;
    }
    const dx = tx - this.pos[0], dz = tz - this.pos[1], d = Math.hypot(dx, dz), lim = step * 1.5 + 0.6 * dt, k = d > lim && d < 6 ? lim / d : 1;
    this.pos[0] += dx * k; this.pos[1] += dz * k;
    if (d > 1e-4) {
      const q = this.path?.sample(this.s + 0.5);
      const wantYaw = this.path && q && !bent && dist(this.pos, this.path.sample(this.s).at) < 1 ? yawFromDir(q.dx, q.dz) : yawFromDir(dx, dz);
      this.yaw = wrapAngle(this.yaw + clamp(wrapAngle(wantYaw - this.yaw), -9 * dt, 9 * dt));
    }
    this.sample += d * k;
    if (this.sample > 0.4) this.ground(); else { this.position.x = this.pos[0]; this.position.z = this.pos[1]; }
    if (arrived) {
      const f = this.onArrive;
      this.stop();
      f?.();
    }
  }

  private read() {
    const q = this.actor!.position;
    this.pos[0] = q.x; this.pos[1] = q.z; this.position.set(q.x, q.y, q.z);
    this.yaw = this.actor!.yaw; this.speed = this.actor!.speed ?? 0;
  }

  lent: (() => void) | null = null;
  private owed: (() => void)[] = [];
  whenFree(f: () => void) { if (this.lent) this.owed.push(f); else f(); }
  unlend() { this.lent = null; for (const f of this.owed.splice(0)) f(); }
  nudge(dx: number, dz: number, blocked: (p: XZ) => boolean) {
    if (dx || dz) {
      const [x, z] = this.pos;
      if (!blocked([x + dx, z + dz])) { this.pos[0] += dx; this.pos[1] += dz; }
      else if (dx && !blocked([x + dx, z])) this.pos[0] += dx;
      else if (dz && !blocked([x, z + dz])) this.pos[1] += dz;
      this.ground();
    }
    this.sync();
  }
  borrowPose(g: Anim, speed = 0) { const a = calmPose(anim(this.ctx, g) ?? 'idle', true); if (a !== this.last || speed > 0) { this.ch?.play(a, speed); this.last = a; } }

  update(dt: number) {
    if (held(this)) return;
    if (this.lent) { this.sync(); this.ch?.update(dt); return; }
    if (this.actor) {
      this.waiting?.(dt);
      this.read();
      if (this.face && !this.moving && (this.eyed -= dt) <= 0) { this.eyed = 0.5; this.actor.face(typeof this.face === 'function' ? this.face() : this.face); }
      return;
    }
    if (this.hidden) return;
    if (this.moving) this.advance(dt);
    else if (this.face) {
      const t = typeof this.face === 'function' ? this.face() : this.face;
      if (dist(t, this.pos) > 0.3) this.yaw = wrapAngle(this.yaw + clamp(wrapAngle(yawTo(this.pos, t) - this.yaw), -4 * dt, 4 * dt));
    }
    const ch = this.ch;
    if (!ch) return;
    const a: Anim = this.moving && this.speed > 0.2 ? (this.speed > 3 ? 'run' : 'walk') : this.settle.show(this.pose, dt, this.ctx.services.characters);
    if (a !== this.last || a === 'run' || a === 'walk') { ch.play(a, this.speed); this.last = a; }
    this.sync();
    const p = this.ctx.services.player.position, far = Math.hypot(p.x - this.pos[0], p.z - this.pos[1]);
    this.acc += dt;
    if (far < 60 || this.acc > 0.1) { ch.update(this.acc); this.acc = 0; }
  }
  private acc = 0;
  private settle = new Settle();

  remove() { this.owed = []; this.lent?.(); this.lent = null; this.cmd++; this.actor?.remove(); this.actor = null; if (this.ch) { this.ch.object.removeFromParent(); this.ch.dispose(); this.ch = null; } }
}

export class Rover {
  v: Vehicle;
  path: Path;
  s: number;
  speed = 0;
  want = 0;
  accel = 4;
  brake = 9;
  lane = 0;
  laneTo = 0;
  stopAt = Infinity;
  private ctx: Ctx;
  private yaw: number;

  private loose: Loose | null;
  constructor(ctx: Ctx, v: Vehicle, path: Path, s: number) {
    this.ctx = ctx; this.v = v; this.path = path; this.s = s; this.yaw = v.yaw; this.stopAt = path.length;
    this.loose = giveWay(v, { from: 4 }, (speed) => {
      const p = xz(v), q = this.path.project(p, Math.max(0, this.s - 30), this.s + 60), c = this.path.sample(q.s);
      this.s = Math.min(this.stopAt, q.s); this.speed = speed; this.yaw = v.yaw;
      this.lane = (p[0] - c.at[0]) * -c.dz + (p[1] - c.at[1]) * c.dx;
    });
  }
  get reeling() { return !!this.loose?.reeling(); }

  reroute(path: Path) {
    const p = xz(this.v), q = path.project(p, 0, 60), c = path.sample(q.s);
    this.path = path; this.s = q.s; this.stopAt = path.length;
    this.lane = (p[0] - c.at[0]) * -c.dz + (p[1] - c.at[1]) * c.dx;
  }

  get arrived() { return this.s >= this.stopAt - 0.05; }

  update(dt: number) {
    const left = this.stopAt - this.s, want = Math.min(this.want, Math.sqrt(Math.max(0, 2 * this.brake * 0.7 * left)));
    this.speed = this.speed < want ? Math.min(want, this.speed + this.accel * dt) : Math.max(want, this.speed - this.brake * dt);
    if (this.speed < 0.05 && left > 0.05 && this.want > 0) this.speed = 0.3;
    this.s = Math.min(this.stopAt, this.s + this.speed * dt);
    if (this.arrived) this.speed = 0;
    const rate = clamp(this.speed * 0.25, 0.5, 3) * dt;
    if (this.speed > 0.5) this.lane += clamp(this.laneTo - this.lane, -rate, rate);
    this.put(dt);
  }

  put(dt = 0) {
    const q = this.path.sample(this.s), a = this.path.sample(this.s - 1.5).at, b = this.path.sample(this.s + 1.5).at;
    const x = q.at[0] - q.dz * this.lane, z = q.at[1] + q.dx * this.lane;
    const target = yawFromDir(b[0] - a[0], b[1] - a[1]);
    this.yaw = dt && this.speed > 0.1 ? wrapAngle(this.yaw + wrapAngle(target - this.yaw) * Math.min(1, dt * 8)) : dt ? this.yaw : target;
    (this.loose ?? this.v).place(x, groundAt(this.ctx, x, z, this.v.position.y), z, this.yaw, this.speed);
  }
}

export function local(v: Vehicle, r: number, f: number): XZ {
  const F = fwd(v.yaw), R = right(v.yaw);
  return [v.position.x + R[0] * r + F[0] * f, v.position.z + R[1] * r + F[1] * f];
}

export class Stage {
  readonly root = new THREE.Group();
  host: PackHost;
  ctx: Ctx;
  people: Person[] = [];
  cars: Vehicle[] = [];
  rovers: Rover[] = [];
  gone = false;
  world: Scene | null = null;
  carried: (() => void)[] = [];
  private offs: (() => void)[] = [];
  private ticks: ((dt: number) => void)[] = [];
  private timers: { t: number; fn: () => void }[] = [];

  constructor(host: PackHost) { this.host = host; this.ctx = host.ctx; this.root.name = 'encounter'; this.ctx.scene.add(this.root); }

  person(name: string, at: XZ, yaw: number, look: Appearance, pose?: Anim, free = false) {
    const rode = name === 'Thief' && this.cars.map((v) => drivers.get(v)).find((a) => a?.role === 'thief');
    const p = new Person(this.ctx, this.root, name, at, yaw, rode ? { ...look, gender: rode.gender, role: rode.role } : look, pose, free);
    this.people.push(p); castMember(this, p, p.look);
    return p;
  }
  drop(p: Person) { p.remove(); this.people = this.people.filter((q) => q !== p); }

  car(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts = {}): Vehicle | null {
    try {
      const v = this.ctx.services.vehicles?.spawn(kind, at[0], at[1], yaw, { owner: OWNER, enterable: false, kinematic: true, driver: 'none', y: groundAt(this.ctx, at[0], at[1]), ...o });
      if (v) this.cars.push(v);
      return v ?? null;
    } catch (e) { console.warn('[encounters] spawn', e); return null; }
  }
  driver(v: Vehicle, name: string, look: Appearance) {
    const a = lookOf(name, look);
    drivers.set(v, a);
    this.ctx.services.characters?.setDriver?.(v, a);
    return a;
  }
  drive(v: Vehicle, path: Path, s = 0) { v.driver = 'ai'; const r = new Rover(this.ctx, v, path, s); this.rovers.push(r); return r; }
  alive(v: Vehicle | null | undefined): v is Vehicle { return !!v && !!this.ctx.services.vehicles?.all.includes(v); }
  removeCar(v: Vehicle) {
    this.cars = this.cars.filter((q) => q !== v); this.rovers = this.rovers.filter((r) => r.v !== v);
    if (!this.alive(v)) return;
    this.ctx.services.vehicles.remove(v);
  }

  prop<T extends THREE.Object3D>(o: T, at: XZ, yaw = 0, dy = 0): T {
    o.position.set(at[0], groundAt(this.ctx, at[0], at[1]) + dy, at[1]); o.rotation.y = yaw;
    this.root.add(o); stageProp(this, o);
    return o;
  }
  private emitters: FxEmitter[] = [];
  emit(kind: FxKind, at: { x: number; y: number; z: number }, o: FxEmitterOpts): FxEmitter | null {
    const e = this.ctx.services.fx?.emit(kind, at, o) ?? null;
    if (e) { this.emitters.push(e); this.own(() => e.stop()); }
    return e;
  }
  private taken = new WeakSet<THREE.Object3D>();
  take(o: THREE.Object3D | null) {
    if (!o?.parent || this.taken.has(o)) return;
    this.taken.add(o); dropProp(this, o); this.world?.fate(o, 'now');
    let t = 0;
    this.every((dt) => {
      if (!o.parent) return;
      t = Math.min(1, t + dt / 0.25);
      o.scale.setScalar(Math.max(0.01, 1 - t * t)); o.position.y += dt * 1.2;
      if (t === 1) o.removeFromParent();
    });
  }
  sound(name: string, at?: XZ, volume = 1, pitch = 1) { this.ctx.services.audio?.play(name, { volume, pitch, ...(at ? { at: this.host.ground(at, 1) } : {}) }); }

  own(fn: () => void) { this.offs.push(fn); }
  every(fn: (dt: number) => void) { this.ticks.push(fn); }
  after(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  hush() { for (const e of this.emitters.splice(0)) e.stop(); }
  strike(keep = false) {
    this.timers = []; this.ticks = [];
    if (keep) return;
    this.hush();
    const bodies = new Set(this.people.map((p) => p.ch?.object));
    for (const o of [...this.root.children]) if (!bodies.has(o)) { this.taken.delete(o); this.take(o); }
  }

  update(dt: number) {
    if (this.gone) return;
    for (const r of this.rovers) { if (r.reeling) continue; if (r.v.driver === 'player' || !r.v.kinematic) { this.rovers = this.rovers.filter((q) => q !== r); continue; } r.update(dt); }
    watchScene(this);
    for (const p of this.people) p.update(dt);
    for (const f of this.ticks) f(dt);
    for (const f of this.carried) f();
    if (this.timers.length) {
      for (const t of this.timers) t.t -= dt;
      const due = this.timers.filter((t) => t.t <= 0);
      if (due.length) { this.timers = this.timers.filter((t) => t.t > 0); for (const t of due) t.fn(); }
    }
  }

  clear() {
    if (this.gone) return;
    this.gone = true;
    for (const f of this.offs.splice(0).reverse()) try { f(); } catch (e) { console.warn('[encounters]', e); }
    for (const p of this.people) p.remove();
    this.people = []; this.rovers = []; this.ticks = []; this.timers = [];
    for (const v of [...this.cars]) this.removeCar(v);
    this.cars = [];
    this.root.removeFromParent(); this.root.clear();
  }
}
