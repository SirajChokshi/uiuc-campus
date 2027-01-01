import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Live } from '../live.ts';
import type { Animator } from '../motion.ts';
import { HIPS, Rig } from '../rig.ts';
import type { Ragdoll, RagdollHit, RagdollRise, RagdollStart } from './api.ts';
import { Around } from './around.ts';
import { Doll, GRAVITY, N, type Hull } from './doll.ts';
import { Fall } from './fall.ts';
import { Passage } from './gate.ts';
import { Level } from './level.ts';
import { blendRise, chooseRise, forgetRises, holdRise, ownsRise, playRise, quitRise, riseBlend, warmRises } from './rise.ts';
import { drawnOf, keepDrawn, riderOf, watchRider } from './seated.ts';
import { Fitter, measure, readDoll, toWorld, type Frame } from './fit.ts';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3(), va = new THREE.Vector3(), vs = new THREE.Vector3(), qa = new THREE.Quaternion();

interface Body { readonly live: Live | null; readonly anim: Animator; readonly posed: boolean }
interface World { ctx: Ctx; joints: ArrayLike<number>; poses: () => Float32Array }
let world: World | null = null;
const bodies = new WeakMap<THREE.Object3D, Body>(), drawn: THREE.Object3D[] = [], seatedIn = new THREE.Matrix4();
let primed = false;
const frame: Frame = { x: 0, y: 0, z: 0, turn: new THREE.Quaternion(), s: 1 };

function frameOf(o: THREE.Object3D, a: Animator, lag = 0, fresh = true, size = a.size, lift = a.pivot * (1 - a.size), m = o.matrixWorld): Frame {
  if (fresh) o.updateWorldMatrix(true, false);
  m.decompose(va, frame.turn, vs);
  const e = m.elements;
  frame.x = va.x + e[4] * lift; frame.y = va.y + e[5] * lift; frame.z = va.z + e[6] * lift;
  frame.s = (size || 1) * (vs.y || 1);
  if (lag) frame.turn.multiply(qa.setFromAxisAngle(UP, lag));
  return frame;
}

class Loose implements Ragdoll {
  active = false;
  centre = { x: 0, y: 0, z: 0 };
  velocity = { x: 0, y: 0, z: 0 };
  ground = 0;
  hit: RagdollHit | null = null;
  private o: THREE.Object3D; private b: Body;
  private fall: Fall | null = null;
  private around: Around | null = null;
  private fit!: Fitter;
  private mine: Rig; private src: Rig;
  private was = new Float64Array(N * 3); private now = new Float64Array(N * 3);
  private phase: 'off' | 'fall' | 'out' = 'off';
  private out = 0; private span = 0;
  private blind = 0;
  private off: Fall['lead'] = null;
  private lane: RagdollStart['avoid'] | null = null;
  private way: Passage | null = null;
  private passing = false;
  private cross: RagdollStart['cross'] | null = null;
  private level: Level | null = null;
  private lately = 0;
  private placed = false;
  private risen = false;
  private rnd: (() => number) | null = null;
  private held = { x: 0, y: 0, z: 0 };

  constructor(o: THREE.Object3D, b: Body) { this.o = o; this.b = b; this.mine = new Rig(world!.joints); this.src = new Rig(world!.joints); }
  get owns() { return this.phase === 'fall' || (this.phase === 'out' && this.risen); }
  get settled() { return !!this.fall?.rest; }
  get landed() { return !!this.fall?.landed; }
  get time() { return (this.fall?.t ?? 0) || this.lately; }
  get slide() { return this.fall && this.phase === 'fall' && !this.fall.rest ? this.fall.slide : 0; }

  start(s: RagdollStart) {
    const W = world, { x, y, z } = s.velocity;
    if (!W || !Number.isFinite(x + y + z)) return false;
    const a = this.b.anim, poses = W.poses(), F = s.from;
    const given = (): Frame | null => {
      const c = F?.anim && F.at ? a.clip(F.anim) ?? a.clip('idle') : undefined;
      if (!c) return null;
      this.src.read(poses, c.start).fk();
      frame.x = F!.at!.x; frame.y = F!.at!.y; frame.z = F!.at!.z; frame.turn.setFromAxisAngle(UP, F!.yaw ?? 0); frame.s = F!.anim === 'drive' || F!.anim!.startsWith('ride') ? 1 : a.scale;
      return frame;
    };
    let f: Frame | null = null;
    const rider = F?.body ?? (F?.aboard ? riderOf(F.aboard, this.o) : null), other = rider && bodies.get(rider);
    if (other) f = lastDrawn(rider!, other, this.src, F!.body ? null : F!.aboard);
    if (f) {
      toWorld(f, this.src.at[HIPS], tmp);
      if (F!.at && !(Math.hypot(tmp.x - F!.at.x, tmp.y - 0.8 - F!.at.y, tmp.z - F!.at.z) < 1.2)) f = null;
    }
    if (!f) f = given();
    if (!f) {
      f = drawnOf(this.o)?.row || (this.b.live && this.b.live.rig.at[HIPS].lengthSq() < 9) ? lastDrawn(this.o, this.b, this.src) : null;
      if (!f) { this.src.read(poses, a.rowB).fk(); f = frameOf(this.o, a); }
    }
    const scale = a.scale || 1, doll = new Doll(measure(this.src, scale), scale);
    readDoll(doll, this.src, f);
    const sp = Math.hypot(x, z), style = s.style ?? (sp > 5 || y > 3 ? 'flung' : 'trip');
    const B = s.blow, struck = !!B && Number.isFinite(B.at.x + B.at.y + B.at.z + B.dv.x + B.dv.y + B.dv.z);
    const rnd = (this.rnd ??= W.ctx.rng('ragdoll'));
    if (s.spin) doll.fling(x, y, z, s.spin.x, s.spin.y, s.spin.z);
    else if (style === 'slump' || (struck && style === 'trip')) doll.fling(x, y, z, 0, 0, 0);
    else if (style === 'drop') doll.fling(x, y, z, (rnd() - 0.5) * 2 + z * 0.25, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 2 - x * 0.25);
    else {
      const w = style === 'trip' ? 2.6 + sp * 0.3 : Math.min(3.6, 1.2 + sp * 0.2) * (0.8 + rnd() * 0.4), dx = sp > 0.3 ? x / sp : -Math.sin(this.o.rotation.y), dz = sp > 0.3 ? z / sp : -Math.cos(this.o.rotation.y);
      doll.fling(x, y, z, dz * w, style === 'trip' ? (rnd() - 0.5) : (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 1.4), -dx * w);
    }
    if (struck) {
      const k = Math.min(1, 20 / (Math.hypot(B.dv.x, B.dv.y, B.dv.z) || 1));
      doll.strike(B.at.x, B.at.y, B.at.z, B.dv.x * k, B.dv.y * k, B.dv.z * k);
    }
    this.way = s.gate ? new Passage(s.gate, doll) : null; this.passing = !!s.gate; this.lately = 0;
    this.around = new Around(W.ctx, { cars: s.cars !== false, ignore: s.gate?.car ?? s.ignore, underground: s.underground, floor: s.floor }, doll.c[1]);
    this.blind = s.gate ? Infinity : s.ignore ? s.ignoreFor ?? Infinity : 0;
    this.around.gather(doll, 1 / 60);
    const aloft = style === 'drop' ? Math.sqrt((2 * Math.max(0, doll.c[1] - this.around.ground - 1.2)) / GRAVITY) : 0;
    const most = s.most ?? (style === 'drop' || style === 'slump' ? 2.2 + aloft : Math.min(3.2, 1.6 + sp * 0.13));
    this.fall = new Fall(doll, { style, most, least: s.least ?? 0.5, brake: s.brake ?? (style === 'trip' || style === 'slump' || style === 'drop' ? 6 : 4), seed: Math.floor(rnd() * 1e9), struck });
    this.off = null; this.lane = s.avoid ?? null; this.cross = s.cross ?? null; this.level = s.level ? new Level(s.level) : null;
    this.fit = new Fitter(this.mine, doll);
    this.fit.begin(this.src, this.mine, f);
    this.was.set(doll.x); this.now.set(doll.x);
    this.phase = 'fall'; this.active = true; this.hit = null; this.placed = true;
    live.set(this.o, this);
    this.read();
    return true;
  }

  private read() {
    const d = this.fall!.d;
    this.centre.x = d.c[0]; this.centre.y = d.c[1]; this.centre.z = d.c[2];
    this.velocity.x = d.vel[0]; this.velocity.y = d.vel[1]; this.velocity.z = d.vel[2];
    this.ground = this.fit.floor = this.around!.ground;
  }

  watch(carrier: THREE.Object3D | null) { watchRider(carrier); }

  prime() {
    const at = this.o.getWorldPosition(new THREE.Vector3());
    if (!this.start({ from: { anim: 'drive', at, yaw: 0 }, velocity: { x: 0, y: 2, z: -12 } })) return;
    for (let i = 0; i < 4; i++) this.step(1 / 60);
    const F = this.fall!, S = this.around!.S;
    F.d.shift(0, this.around!.ground + 0.3 - F.d.c[1], 0); F.d.fling(0, -4, -6, -2, 0, 0);
    for (let i = 0; i < 24; i++) F.step(1 / 60, S);
    warmRises(world!.poses(), this.b.anim, this.src);
    this.fit.write(this.mine, this.now, frameOf(this.o, this.b.anim, 0, true));
    this.drop();
  }

  step(dt: number) {
    const F = this.fall, A = this.around;
    this.hit = null;
    if (!F || !A || this.phase !== 'fall') return;
    this.was.set(F.d.x); this.fit.keep();
    this.fit.advance(dt);
    if (F.rest) { this.velocity.x = this.velocity.y = this.velocity.z = 0; return; }
    if (this.blind > 0 && (this.blind -= dt) <= 0) { if (F.t < 2 && A.inside(F.d)) this.blind = 0.1; else A.letCars(); }
    if (this.way && this.passing) {
      this.lately += dt;
      if (this.way.step(F.d, dt)) { this.read(); return; }
      this.blind = 0.45; this.passing = false;
      F.resume(this.lately); F.slow = this.way.o.slow ?? 0;
    }
    if (this.way && F.t < this.lately + 0.5) this.way.over(F.d, dt);
    A.gather(F.d, dt);
    if (this.cross) this.over(this.cross, F, A, dt);
    const Ln = this.lane;
    if (Ln) {
      if (F.t > Ln.seconds) this.lane = null;
      else {
        const d = F.d, rx = Ln.ox, rz = Ln.oz, car = Ln.car, px = d.c[0] - car.position.x, pz = d.c[2] - car.position.z, off = px * rx + pz * rz, has = d.vel[0] * rx + d.vel[2] * rz;
        const gap = px * Ln.ax + pz * Ln.az - car.size.z / 2;
        if (off < Ln.half && gap > -car.size.z - 1 && gap < 12) {
          const want = Math.min(5.5, 2 + (Ln.half - off) * 3.5);
          if (has < want) { const add = Math.min(want - has, 40 * dt); d.push(rx * add, 0, rz * add); }
          if (gap < 1 && gap > -0.8 && F.t < 0.25) {
            const along = d.vel[0] * Ln.ax + d.vel[2] * Ln.az, need = Math.min(Math.abs(car.speed) * 0.6, Ln.push + 1.5) - along;
            if (need > 0) { const add = Math.min(need, 40 * dt); d.push(Ln.ax * add, 0, Ln.az * add); }
          }
        }
      }
    }
    const d = F.d, over = F.landed && F.t < F.limit && d.c[1] - A.ground > 0.7 ? A.S.hulls.find((B) => B.y0 < 0 && onHull(B, d.c[0], d.c[2])) : undefined;
    if (over) {
      const rx = -over.fz, rz = over.fx, px = d.c[0] - over.x, pz = d.c[2] - over.z, s = px * rx + pz * rz, f = px * over.fx + pz * over.fz - (over.ahead - over.behind) / 2;
      const long = (over.ahead + over.behind) / 2 - Math.abs(f) < over.hw - Math.abs(s) - 0.3, k = (long ? f : s) >= 0 ? 1 : -1;
      this.off = { x: d.c[0], z: d.c[2], vx: over.vx + (long ? over.fx : rx) * k * 3.5, vz: over.vz + (long ? over.fz : rz) * k * 3.5, k: 8 };
      F.lead = this.off;
    } else if (this.off) { if (F.lead === this.off) F.lead = null; this.off = null; }
    d.vaulting = !!this.way && !F.landed && F.t < this.lately + 0.6;
    this.level?.step(d, F.t, F.down, dt);
    F.step(dt, A.S);
    this.read();
    const h = F.blow;
    if (h) this.hit = { speed: h.speed, against: h.against === 'floor' ? 'ground' : h.against === 'hull' ? 'car' : 'wall', first: h.first, x: h.x, y: h.y, z: h.z };
  }

  private over(C: NonNullable<RagdollStart['cross']>, F: Fall, A: Around, dt: number) {
    const d = F.d, S = A.S, s = (d.c[0] - C.x) * C.dx + (d.c[2] - C.z) * C.dz;
    if (s > C.far + 0.5 || F.landed || F.t > 1.2) { this.cross = null; return; }
    S.walls = []; S.hulls = [];
    for (let i = 0; i < N; i++) if (S.gy[i] > C.g + 0.3) { S.gy[i] = C.g; S.sx[i] = S.sz[i] = 0; }
    A.ground = Math.min(A.ground, C.g);
    if (s > C.far) return;
    const clear = C.top + 0.35 * d.scale, along = Math.max(2, d.vel[0] * C.dx + d.vel[2] * C.dz);
    const t = Math.max(0.1, (C.near - s) / along), G = d.gravity;
    const want = Math.min(7, (clear - d.c[1]) / t + G * t * 0.5);
    if (d.vel[1] < want) d.push(0, Math.min(want - d.vel[1], 80 * dt), 0);
    else { const most = Math.sqrt(2 * G * Math.max(0, clear + 0.25 - d.c[1])); if (d.vel[1] > most) d.push(0, most - d.vel[1], 0); }
  }

  shift(dx: number, dz: number) {
    this.fall?.d.shift(dx, 0, dz);
    for (let i = 0; i < N * 3; i += 3) { this.was[i] += dx; this.was[i + 2] += dz; }
    this.centre.x += dx; this.centre.z += dz;
  }
  push(x: number, y: number, z: number) { this.fall?.d.push(x, y, z); }
  lead(x: number, z: number, vx: number, vz: number, k: number) { if (this.fall) this.fall.lead = { x, z, vx, vz, k }; }

  rise(at?: V3, hurry?: boolean): RagdollRise | null {
    return this.fall && this.around ? chooseRise(world!.poses(), this.b.anim, this.src, this.fall.d.x, this.around, at, hurry) : null;
  }

  getUp(r: RagdollRise, seconds = r.seconds) {
    const len = playRise(this.b.anim, r, seconds, this.o, this.mine);
    this.out = 0; this.span = riseBlend(seconds);
    this.phase = 'out'; this.risen = true;
    this.held = { x: r.x, y: r.y, z: r.z };
    return len;
  }

  release(seconds = 0.25) {
    if (!this.active) return;
    if (seconds <= 0) { this.drop(); return; }
    if (this.phase === 'out' && this.risen && ownsRise(this.mine)) { quitRise(this.mine, seconds); return; }
    if (this.phase === 'out') { if (this.span - this.out > seconds) { const u = this.out / this.span; this.span = seconds / Math.max(0.2, 1 - u); this.out = u * this.span; } return; }
    this.phase = 'out'; this.out = 0; this.span = seconds; this.risen = false;
    this.held = { x: this.o.position.x, y: this.o.position.y, z: this.o.position.z };
  }
  private drop() { live.delete(this.o); this.active = false; this.phase = 'off'; this.fall = this.around = this.way = null; this.lately = 0; this.hit = null; }

  pose(L: Live, dt: number, at: THREE.Vector3) {
    const F = this.fall, a = this.b.anim;
    if (!F) return;
    const f = frameOf(this.o, a, 0, false);
    if (this.phase === 'out' && this.risen && ownsRise(this.mine)) { if (!holdRise(this.mine, L, dt, f, () => this.fit.write(this.mine, F.d.x, f))) this.drop(); return; }
    L.yaw = 0;
    if (this.phase === 'fall') {
      const k = Math.min(1, Math.max(0, world!.ctx.physics.alpha ?? 1)), X = F.d.x;
      for (let i = 0; i < N * 3; i++) this.now[i] = this.was[i] + (X[i] - this.was[i]) * k;
      this.fit.write(this.mine, this.now, f, k);
      L.rig.copy(this.mine).fk();
      return;
    }
    this.out += dt;
    const u = this.out / this.span;
    if (u >= 1) { this.drop(); return; }
    const X = F.d.x, far = Math.hypot(at.x - this.held.x, at.z - this.held.z);
    if (far > 4) { this.drop(); return; }
    const dx = at.x - this.held.x, dy = at.y - this.held.y, dz = at.z - this.held.z;
    for (let i = 0; i < N * 3; i += 3) { this.now[i] = X[i] + dx; this.now[i + 1] = X[i + 1] + dy; this.now[i + 2] = X[i + 2] + dz; }
    this.fit.write(this.mine, this.now, f);
    blendRise(this.mine, L.rig, u, this.risen);
    L.rig.copy(this.mine).fk();
  }

  before(L: Live) {
    if (this.phase === 'fall' || this.placed) L.reset();
    this.placed = false;
  }
}

const live = new Map<THREE.Object3D, Loose>();
const made = new WeakMap<THREE.Object3D, Loose>();

export function awakenWipeouts(ctx: Ctx, roster: { joints: ArrayLike<number>; poses: Float32Array }) {
  world = ctx.physics ? { ctx, joints: roster.joints, poses: () => roster.poses } : null;
  forgetRises(); primed = false; watchRider(null);
}

export function ragdollOf(o: THREE.Object3D, b: Body): Ragdoll {
  let r = made.get(o);
  if (!r) { made.set(o, (r = new Loose(o, b))); if (!primed && world) { primed = true; r.prime(); } }
  return r;
}

function lastDrawn(o: THREE.Object3D, b: Body, out: Rig, carrier?: THREE.Object3D | null): Frame | null {
  const d = drawnOf(o);
  let m = o.matrixWorld;
  if (carrier && d?.aboard) { carrier.updateWorldMatrix(true, false); m = seatedIn.multiplyMatrices(carrier.matrixWorld, d.aboard); }
  else o.updateWorldMatrix(true, false);
  if (d?.row) { out.read(d.row, 0).fk(); return frameOf(o, b.anim, d.turn, false, d.size, d.lift, m); }
  if (!b.live || !b.posed) return null;
  out.copy(b.live.rig).fk();
  return frameOf(o, b.anim, b.live.yaw, false, undefined, undefined, m);
}

export const falling = (o: THREE.Object3D) => !!live.size && !!live.get(o)?.owns;

export function noteDrawn(o: THREE.Object3D, b: () => Body, table: Float32Array | null, row: number, size: number, lift: number, turn: number, at?: THREE.Matrix4) {
  if (!bodies.has(o)) { bodies.set(o, b()); if (drawn.length > 5) bodies.delete(drawn.shift()!); drawn.push(o); }
  keepDrawn(o, table, row, size, lift, turn, at);
}

export const looseFor = (o: THREE.Object3D) => (live.size ? live.get(o) : undefined);

function onHull(B: Hull, x: number, z: number) {
  const px = x - B.x, pz = z - B.z, f = px * B.fx + pz * B.fz, s = -px * B.fz + pz * B.fx;
  return Math.abs(s) < B.hw + 0.15 && f < B.ahead + 0.15 && f > -B.behind - 0.15;
}
