import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { HIPS } from '../../characters/rig.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { bodyOf, keepBody, taken } from '../../pedestrians/drive-firecrew/kept.ts';
import type { Jet } from '../nchase/respond.ts';
import { Follow, authored, fitOf, posable, whoIs, type Frame } from './body.ts';
import { jobOf, type Outfit, type Scene } from './duty.ts';
import { HANDLE, gear } from './gear.ts';
import { Line } from './line.ts';
import type { Job } from './looks.ts';
import { FREE, Skinned, bones, clamp, matrices, mix, put, sm, type Shape } from './mesh.ts';
import { MADE, WORN, backUp, carryBag, fist, holdNozzle, holding, type Aim } from './pose.ts';

export const probe: { crew?: Crew } = {};

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const inv = new THREE.Matrix4(), M4 = new THREE.Matrix4(), want = V(), tmp = V(), hand = V(), q = new THREE.Quaternion(), one = V();
const toward = (x: number, to: number, step: number) => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));
const LOOSE = /^(down|get_up|roll|tumble|wobble|fall|hit|stagger|stumble|cower|duck|flinch|dodge|react_dodge|vault|mantle|car_|drive|sit|swim|wade|by_)/;

export class Hand {
  readonly a: Actor; readonly job: Job; readonly lead: boolean; own: boolean;
  follow: Follow | null = null;
  worn: Skinned | null = null;
  private shape: Shape | null = null;
  private who = ''; private made = true;
  private M = bones();
  private crew: Crew;
  holds = false;
  grip = 0; ready = 0;
  target: V3 | null = null;
  readonly aim: Aim = { at: V(), dir: V() };
  readonly at = V(); readonly dir = V(); readonly hip = V();
  drawn = -1;
  private last = V(); private skip = 0;
  private down = 0; private set = V(); private setYaw = 0; private bagAt = V(); private swing = 0; private dropped = false;

  constructor(crew: Crew, a: Actor, job: Job, lead: boolean, own: boolean) {
    this.crew = crew; this.a = a; this.job = job; this.lead = lead; this.own = own;
    if (a.ped) keepBody(a.ped, true);
  }

  get free() {
    const s = this.a.state;
    return !this.a.vehicle && s !== 'hurt' && s !== 'down' && s !== 'removed' && !taken(this.a);
  }

  bind(may = true) {
    const c = bodyOf(this.a);
    if (c === (this.follow?.body ?? null) && (!c || (c.object.parent && (!this.worn || this.worn.mesh.parent === c.object)))) return false;
    this.unbind();
    if (!c?.object.parent || !posable(c)) return false;
    if (this.own && !authored(c)) this.own = false;
    if (this.shape && this.who !== whoIs(c)) { this.worn?.dispose(); this.worn = null; this.shape = null; }
    const make = !this.own && !this.shape;
    if (make && !may && this.a.state === 'ride') return false;
    this.who = whoIs(c); this.made = !authored(c);
    if (!this.own) {
      this.shape ??= gear(this.job, fitOf(c), this.lead, this.crew.detail);
      this.worn ??= new Skinned(this.shape, `crew-gear-${this.job}`);
      this.worn.mesh.visible = false;
      c.object.add(this.worn.mesh);
    }
    this.follow = new Follow(c, this.pose, this.draw);
    return make;
  }
  private unbind() { this.follow?.release(); this.follow = null; this.worn?.mesh.removeFromParent(); }

  private mine(c: Character) { return bodyOf(this.a) === c && whoIs(c) === this.who; }

  private pose = (F: Frame) => {
    if (!this.mine(this.follow!.body)) return false;
    holding(this.made ? MADE : WORN);
    const r = F.rig, name = F.anim.cur.clip.name, able = this.free && !LOOSE.test(name) && !F.anim.cur.clip.door, dt = F.dt;
    if (this.job === 'paramedic') {
      if (this.own) return false;
      const low = able && r.at[HIPS].y < r.rest[HIPS].y - 0.2, kneel = name === 'kneel' || (this.down > 0 && low);
      if (kneel && this.down === 0) this.place(F);
      this.down = toward(this.down, kneel ? 1 : 0, dt / 0.45);
      this.swing += ((this.a.speed ?? 0) * 0.03 * Math.sin(F.anim.phase * Math.PI * 2) - this.swing) * Math.min(1, dt * 10);
      const k = able ? 1 - this.down : 0;
      this.grip = toward(this.grip, k, this.drawn < 0 ? 1 : dt * 4);
      if (this.grip <= 0) return false;
      carryBag(r, this.grip, this.swing);
      return true;
    }
    const on = this.holds && able;
    this.grip = on && this.lead && !this.crew.line?.mesh.visible ? 1 : toward(this.grip, on ? 1 : 0, dt * (on ? 3 : 4));
    this.ready = toward(this.ready, on && this.target ? 1 : 0, dt * 2.2);
    if (this.grip <= 0) return false;
    inv.copy(F.world).invert();
    const t = this.lead ? this.target : this.crew.front;
    if (t) want.set(t.x, t.y, t.z).applyMatrix4(inv).sub(tmp.set(0.1, 1.1, -0.3));
    if (this.lead) {
      if (t) { const L = Math.hypot(want.x, want.z); want.y += 4 * (0.15 + L * F.size * 0.07) / F.size; this.crew.sway(want, F.size); }
      holdNozzle(r, this.grip, this.ready, t || this.ready > 0 ? (t ? this.last.copy(want) : this.last) : null, this.crew.kick(), this.aim);
    } else backUp(r, this.grip, t ? want : want.set(0, 0, -1), this.aim);
    return true;
  };

  private place(F: Frame) {
    this.set.set(-0.62, 0, -0.05).applyMatrix4(F.world);
    const e = F.world.elements;
    this.set.y = e[13];
    this.setYaw = Math.atan2(e[8], e[10]) + 0.3;
  }

  private draw = (F: Frame) => {
    const c = this.follow!.body, W = this.worn;
    if (!this.mine(c)) { this.unbind(); return; }
    if (F.dist < 0) { if (W) W.mesh.visible = false; return; }
    if (this.grip > 0 && this.job === 'firefighter') {
      this.at.copy(this.aim.at).applyMatrix4(F.world);
      this.dir.copy(this.aim.dir).transformDirection(F.world);
      this.hip.set(0.32, 0.9, 0.25).add(tmp.set(F.rig.root.x, 0, F.rig.root.z)).applyMatrix4(F.world);
      this.drawn = this.crew.now;
      if (this.lead) this.crew.lay();
    } else if (this.job === 'paramedic') this.drawn = this.crew.now;
    if (!W) return;
    const m = W.mesh;
    if (F.dist < 35 || !m.visible || this.skip++ % 3 === 0) {
      const M = matrices(F.table, F.at, this.M, F.size, F.turn, F.lift);
      if (this.job === 'paramedic') this.bag(F, c);
      W.pose(M);
    }
    m.visible = true; m.castShadow = F.dist < 30;
    m.matrixWorld.copy(c.object.matrixWorld);
  };

  private bag(F: Frame, c: Character) {
    const k = F.size, aboard = !!this.a.vehicle || !!F.anim.cur.clip.door || F.anim.cur.clip.name === 'drive';
    if (aboard) { put(this.M, FREE, M4.makeScale(0, 0, 0)); return; }
    fist(F.rig, 0, hand).applyMatrix4(F.world);
    const e = F.world.elements, yaw = Math.atan2(e[8], e[10]);
    const kb = k * 0.85;
    hand.y -= HANDLE * kb;
    if (this.grip <= 0 && this.down === 0) {
      if (this.free) this.dropped = false;
      else if (this.dropped) hand.copy(this.bagAt);
      else { hand.y = e[13]; this.dropped = true; }
    } else this.dropped = false;
    const d = sm(0, 1, this.down);
    this.bagAt.lerpVectors(hand, this.set, d);
    this.bagAt.y = Math.max(this.bagAt.y, e[13]);
    let turn = this.setYaw - yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    M4.compose(this.bagAt, q.setFromAxisAngle(UP, yaw + turn * d), one.setScalar(kb)).premultiply(inv.copy(c.object.matrixWorld).invert());
    put(this.M, FREE, M4);
  }

  dispose() {
    this.unbind();
    this.worn?.dispose(); this.worn = null; this.shape = null;
    if (this.a.ped) keepBody(this.a.ped, false);
  }
}

interface Rest { at: THREE.Vector3; dir: THREE.Vector3; from: THREE.Vector3; was: THREE.Vector3; t: number }

export class Crew implements Outfit {
  readonly hands: Hand[] = [];
  readonly detail: number;
  line: Line | null = null;
  private ctx: Ctx;
  private ground: (x: number, z: number, y?: number) => number;
  private scene: Scene | null = null;
  private lead: Hand | null = null; private mate: Hand | null = null;
  private jet: Jet | null = null;
  private owed = 0; private to: V3 = { x: 0, y: 0, z: 0 };
  private t = 0; private rest: Rest | null = null; private stowing = false;
  private lost = false; private unseen = 0;
  private via = [V(), V(), V(), V()]; private one = [this.via[0]];
  private run: Jet['update'] | null = null; private dry = false;
  private at = V(); private dir = V(); private up = V();

  constructor(ctx: Ctx, ground: (x: number, z: number, y?: number) => number) {
    this.ctx = ctx; this.ground = ground;
    const ql = ctx.config?.quality;
    this.detail = ql === 'low' ? 0.6 : ql === 'medium' ? 0.8 : 1;
    if (ctx.config?.capture) probe.crew = this;
  }

  get now() { return this.ctx.time; }
  get busy() { return this.hands.length > 0; }
  get front(): V3 | null { return this.lead?.target ?? this.lead?.a.position ?? null; }

  tags(id: string) { return this.ctx.assets?.get?.(id)?.tags; }

  join(s: Scene, a: Actor, i: number, own: boolean) {
    if (this.scene !== s) { this.drop(); this.scene = s; this.stowing = false; }
    const h = new Hand(this, a, jobOf(s.kind), i === 0, own);
    this.hands.push(h);
    if (i === 0) this.lead = h; else this.mate = h;
  }
  private of(a: Actor) { return this.hands.find((h) => h.a === a) ?? null; }

  carry(a: Actor, on: boolean, to?: V3) {
    const h = this.of(a);
    if (!h || !this.scene) return;
    if (on && !this.line) {
      const s = this.scene;
      this.line = new Line(s.v, to ?? s, s.wrecks, (x, z, y) => this.ground(x, z, y));
      this.line.mesh.visible = false;
      this.ctx.scene.add(this.line.mesh);
    }
    if (on) this.rest = null;
    this.lost = false;
    h.holds = on;
    if (!on) { h.target = null; this.letGo(); }
  }

  aim(a: Actor, to: V3 | null, jet?: Jet | null) {
    const h = this.of(a);
    if (!h) return;
    if (to && !h.holds) this.carry(a, true);
    h.target = to;
    if (to) a.lookAt?.(to, 12); else a.lookAt?.(null);
    if (!jet || !this.line) return;
    const run = jet.update.bind(jet), end = jet.dispose.bind(jet);
    this.jet = jet; this.t = 0; this.owed = 0;
    jet.update = (dt, _from, goal) => {
      this.owed += dt; this.t += dt; this.to = goal;
      if (this.owed > 0.25 || !this.line?.mesh.visible) return this.flow(run, _from);
      return !this.dry;
    };
    jet.dispose = () => { if (this.jet === jet) this.jet = null; end(); };
    this.run = run; this.dry = false;
  }
  private flow(run: Jet['update'], or: V3) {
    const dt = this.owed; this.owed = 0;
    const ok = run(dt, this.line?.mesh.visible ? this.line.tip : or, this.to);
    if (!ok) this.dry = true;
    return ok;
  }
  sway(w: THREE.Vector3, size: number) {
    if (!this.jet) return;
    const l = Math.hypot(w.x, w.z) || 1, s = (Math.sin(this.t * 2.2) * 0.45) / size, x = w.x;
    w.x -= (w.z / l) * s; w.z += (x / l) * s;
  }
  kick() { return this.jet?.on ? 0.012 + 0.006 * Math.sin(this.t * 31) : 0; }

  back(a: Actor, on: boolean) {
    const h = this.of(a);
    if (!h) return;
    h.holds = on;
    a.lookAt?.(on ? this.lead?.target ?? null : null, 12);
  }

  private letGo() {
    const h = this.lead;
    if (!h || !this.line || this.rest) return;
    if (this.jet) this.jet.on = false;
    if (!this.line.mesh.visible) { this.drop(); return; }
    const dir = V().set(this.dir.x, 0, this.dir.z).normalize(), at = this.at.clone().addScaledVector(dir, 0.3);
    at.y = this.ground(at.x, at.z, at.y) + 0.05;
    this.rest = { at, dir, from: this.at.clone(), was: this.dir.clone(), t: 0 };
  }

  lay() {
    const L = this.line, h = this.lead;
    if (!L || !h || this.rest || !h.holds) return;
    this.at.copy(h.at); this.dir.copy(h.dir);
    const m = this.mate, via = this.via;
    via[0].copy(h.hip);
    let n = 1;
    if (m && m.grip > 0.05 && this.now - m.drawn < 0.5 && m.at.distanceTo(h.at) < 3.5) {
      const k = sm(0, 1, m.grip), g = m.a.position.y + 0.1;
      via[1].copy(m.at).addScaledVector(m.dir, 0.25); via[2].copy(m.at).addScaledVector(m.dir, -0.25);
      via[1].y = mix(g, via[1].y, k); via[2].y = mix(g, via[2].y, k);
      via[0].lerp(tmp.lerpVectors(h.at, via[1], 0.55).setY(mix(h.at.y, via[1].y, 0.55) - 0.06), k * 0.8);
      via[3].copy(m.hip); via[3].y = mix(g, m.hip.y - 0.08, k);
      n = 4;
    }
    L.lay(this.at, this.dir, UP, n === 4 ? via : this.one);
    L.mesh.visible = true;
    if (this.jet && this.run && this.owed > 0) this.flow(this.run, L.tip);
  }

  stow() {
    for (const h of [this.lead, this.mate]) if (h) { h.holds = false; h.target = null; h.a.lookAt?.(null); }
    this.letGo();
    this.stowing = true;
  }

  end() {
    this.drop();
    this.scene = this.lead = this.mate = null;
    this.sweep();
  }

  private drop() {
    this.line?.dispose(); this.line = null; this.rest = null; this.lost = false; this.unseen = 0; this.jet = null; this.run = null;
  }

  private sweep() {
    for (let i = this.hands.length - 1; i >= 0; i--) {
      const h = this.hands[i];
      if (h.a.state !== 'removed') continue;
      if (h === this.lead) this.letGo();
      h.dispose(); this.hands.splice(i, 1);
    }
  }

  update(dt: number) {
    this.sweep();
    let made = false;
    for (const h of this.hands) made = h.bind(!made) || made;
    const L = this.line, h = this.lead;
    if (!L || !h) return;
    if (h.holds && !h.free && L.mesh.visible) { h.holds = false; h.target = null; this.letGo(); this.lost = true; }
    else if (this.lost && h.free && !this.stowing && this.rest?.t === 1 && Math.hypot(h.a.position.x - this.rest.at.x, h.a.position.z - this.rest.at.z) < 2) this.carry(h.a, true);
    this.unseen = h.follow ? 0 : this.unseen + dt;
    if (h.holds && !this.rest && this.unseen > 0.5 && h.free) {
      const p = h.a.position, y = h.a.yaw;
      h.dir.set(-Math.sin(y), -0.2, -Math.cos(y)).normalize();
      h.at.set(p.x + h.dir.x * 0.25 - h.dir.z * 0.15, p.y + 1.05, p.z + h.dir.z * 0.25 + h.dir.x * 0.15);
      h.hip.set(p.x - h.dir.x * 0.3 - h.dir.z * 0.3, p.y + 0.85, p.z - h.dir.z * 0.3 + h.dir.x * 0.3);
      this.lay();
    }
    const R = this.rest;
    if (R && (R.t < 1 || this.stowing || (this.jet && this.owed > 0))) {
      R.t = Math.min(1, R.t + dt / 0.4);
      const k = R.t * R.t;
      this.at.lerpVectors(R.from, R.at, k); this.dir.lerpVectors(R.was, R.dir, k).normalize();
      this.up.set(-this.dir.z, 0.15, this.dir.x).lerp(UP, 1 - k).normalize();
      if (this.stowing && R.t >= 1) L.reeled = clamp(L.reeled + dt / 1.6);
      L.lay(this.at, this.dir, this.up, NONE);
      if (this.jet && this.run && this.owed > 0) this.flow(this.run, L.tip);
      if (L.reeled >= 1) this.drop();
    }
  }
}
const NONE: THREE.Vector3[] = [];
