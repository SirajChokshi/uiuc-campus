import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { Animator } from '../motion.ts';
import { WORLD } from '../motionfx/controls.ts';
import { addBend, bump, clamp, damp, ease, mix, wrap } from '../motionfx/pose.ts';
import { Rider } from '../motionfx/rider.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, clav, fing, foot, sx, thigh, toe } from '../rig.ts';
import { ENDS, LIMBS, bendOf, reachTo } from './limbs.ts';
import { resuming } from './resume.ts';
import { lastPose } from './thrown.ts';

interface Ride { object: Object3D; yaw: number; speed: number; ctl: { throttle: number }; model: { key?: string; anim: string; surface?: readonly number[]; fit?: { crank?: readonly number[] } } }
interface Body { object: Object3D }

export type Crossing = 'over' | 'through' | 'deck';
export function crossingOf(m: Ride['model']): Crossing {
  if (m.anim === 'ride_stand') return 'deck';
  return !m.fit?.crank || /veo|scooter|cruiser|step|city|share/.test(m.key ?? '') ? 'through' : 'over';
}

const SPAN: Record<Crossing, [number, number]> = { over: [0.7, 0.62], through: [0.6, 0.54], deck: [0.48, 0.44] };
const BESIDE: Record<Crossing, [number, number]> = { over: [0.28, 0.1], through: [0.3, 0.14], deck: [0.3, 0] };

const UP = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
const v = new Vector3(), w = new Vector3(), pole = new Vector3(), goal = new Vector3(), hip = new Vector3();
const q = new Quaternion(), q2 = new Quaternion(), m = new Matrix4(), m2 = new Matrix4(), e = new Euler(0, 0, 0, 'YXZ');
const spare = (R: Rig) => new Rig(R.rest.flatMap((p) => p.toArray()));
const yawOf = (o: Quaternion) => { v.set(1, 0, 0).applyQuaternion(o); return Math.atan2(-v.z, v.x); };
const flat = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const lin = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
const glide = (a: number, b: number, x: number) => { const t = lin(a, b, x); return mix(t, t * t * (3 - 2 * t), 0.75); };

interface Spot { at: Vector3; turn: Quaternion }
const spot = (): Spot => ({ at: new Vector3(), turn: new Quaternion() });

class Placed {
  rig: Rig;
  m = new Matrix4(); q = new Quaternion();
  hip = new Vector3(); hipQ = new Quaternion(); rel = new Quaternion(); face = 0;
  ends = ENDS.map(spot); bends = ENDS.map(() => new Vector3());
  constructor(R: Rig) { this.rig = spare(R); }
  set(R: Rig, to: Matrix4) {
    this.rig.copy(R).fk();
    this.m.copy(to); this.q.setFromRotationMatrix(m2.extractRotation(to));
    this.hip.copy(this.rig.at[HIPS]).applyMatrix4(to);
    this.hipQ.multiplyQuaternions(this.q, this.rig.world[HIPS]);
    this.face = yawOf(this.hipQ);
    this.rel.setFromAxisAngle(UP, -this.face).multiply(this.hipQ);
    ENDS.forEach((b, i) => {
      this.ends[i].at.copy(this.rig.at[b]).applyMatrix4(to);
      this.ends[i].turn.multiplyQuaternions(this.q, this.rig.world[b]);
      bendOf(this.rig, LIMBS[i], this.bends[i]).applyQuaternion(this.q);
    });
    return this;
  }
}

interface Move { t0: number; t1: number; from: Spot; to: Spot; how: 'step' | 'cross' | 'back'; live: boolean; lift: number }

function drawn(out: Matrix4, world: Matrix4, yaw: number, k: number, pivot: number) {
  out.makeScale(k, k, k).setPosition(0, pivot * (1 - k), 0);
  return out.premultiply(m2.makeRotationY(yaw)).premultiply(world);
}

interface Seen { rig: Rig; world: Matrix4; yaw: number; k: number; pivot: number }
const sizes = new WeakMap<Rig, [number, number]>();
function seenNow(o: Object3D | undefined): Seen | null {
  const p = lastPose(o), s = p && sizes.get(p.rig);
  return s ? { rig: spare(p.rig).copy(p.rig).fk(), world: o!.matrixWorld.clone(), yaw: p.yaw, k: s[0], pivot: s[1] } : null;
}

let now: Motion | null = null, cut: Motion | null = null;
let tailor: ((m: Motion) => void) | null = null;
export const tailorSwings = (f: (m: Motion) => void) => { tailor = f; };

export class Motion {
  span?: [number, number];
  settleDrop?: (drop: number) => number;
  bend?: (W: Rig, u: number) => void;
  dip?: (u: number) => number;
  t = 0; T = 1; pace = 1; planned = false;
  free = 0; going = false;
  frame = new Matrix4(); inv = new Matrix4();
  seatAt = new Vector3(); seatQ = new Quaternion();
  homeAt = new Vector3(); homeQ = new Quaternion();
  kind: Crossing; out = -1; near = 0; far = 1;
  from!: Placed; to!: Placed; live!: Placed; W!: Rig;
  stand!: Placed; sat!: Placed;
  moves: Move[][] = [[], []];
  w0 = 0; w1 = 0; c0 = 0; c1 = 0;
  G = new Vector3(); B = new Vector3(); via = new Vector3();
  turn = 0; swingBy = 0; faceB = 0;
  floor = 0; ankle = 0.08; leg = 0.84; arm = 0.5;
  short = false;
  gap: Quaternion[] | null = null; gapAt = new Vector3();
  settle = 0; age = 0; waited = 0;
  aim = new Vector3(); first: Rig | null = null; calm: Rig | null = null; stance!: Rig;
  ride: Ride; body: Object3D; off: boolean; start: Seen | null;
  reached = 1;

  constructor(r: Ride, o: Object3D, off: boolean, start: Seen | null) {
    this.ride = r; this.body = o; this.off = off; this.start = start; this.kind = crossingOf(r.model);
    this.place();
    tailor?.(this);
  }
  place() {
    this.frame.makeRotationY(this.ride.yaw).setPosition(this.ride.object.position);
    this.inv.copy(this.frame).invert();
  }
  get done() { return this.planned ? this.t >= this.T || this.free >= 1 : this.waited > 0.3; }
  get u() { const x = lin(this.c0, this.c1, this.t); return this.off ? 1 - x : x; }

  advance(dt: number, hurry: boolean) {
    if (dt <= 0) return;
    if (!this.planned) { this.waited += dt; return; }
    this.age += dt;
    this.pace += ((hurry ? 1.9 : 1) - this.pace) * damp(12, dt);
    this.t = Math.min(this.T, this.t + dt * this.pace);
    if (this.off && hurry) this.going = true;
    if (this.going) this.free = Math.min(1, this.free + dt / 0.28);
  }

  carry(o: Object3D) {
    const at = this.off ? this.homeAt : this.seatAt;
    o.quaternion.copy(this.off ? this.homeQ : this.seatQ);
    o.position.copy(at);
    if (!this.planned) return;
    this.hips(v).applyMatrix4(this.frame);
    w.copy(this.to.hip).applyMatrix4(this.frame);
    const dx = v.x - w.x, dz = v.z - w.z, d = Math.hypot(dx, dz), keep = this.off ? 1.2 : 0.6;
    if (d > keep) { const s = Math.min(d - keep, 1.1) / d; o.position.x += dx * s; o.position.z += dz * s; }
  }


  plan(R: Rig, a: Animator, data: Float32Array) {
    this.planned = true;
    this.from = new Placed(R); this.to = new Placed(R); this.live = new Placed(R); this.W = spare(R);
    this.stand = this.off ? this.to : this.from; this.sat = this.off ? this.from : this.to;
    const W = this.W, S = this.start;
    if (S) this.from.set(S.rig, drawn(m, S.world, S.yaw, S.k, S.pivot).premultiply(this.inv));
    else {
      const c = a.clip('idle');
      this.from.set(c ? W.read(data, c.start) : R, drawn(m, world.compose(this.homeAt, this.homeQ, one), 0, a.scale, 0).premultiply(this.inv));
    }
    if (this.off) {
      const c = a.clip('idle');
      if (c) W.read(data, c.start); else W.copy(R).fk();
      this.to.set(W, this.target(m, a.scale, 0, 0));
    } else {
      W.read(data, a.rowB);
      const r = WORLD.riding;
      if (r) {
        const L = new Rider(), lift = clamp(this.seatAt.y - r.y, -0.4, 0.4);
        const lean = Math.abs(r.lean) > 0.005 ? r.lean : -Math.sign(this.from.hip.x || -1) * 0.07;
        const still = { ...r, lean, speed: Math.abs(this.ride.ctl.throttle) > 0.1 ? Math.max(r.speed, 2) : r.speed };
        for (let i = 0; i < 12; i++) L.apply(W.read(data, a.rowB), still, 0.1, this.kind === 'deck', lift);
      }
      this.to.set(W, this.target(m, 1, 0, 0));
    }
    this.aim.copy(this.to.hip); this.first = spare(R).copy(this.to.rig);
    const idle = this.off ? undefined : a.clip('idle');
    this.stance = this.from.rig;
    if (idle) { this.calm = spare(R).read(data, idle.start); this.stance = spare(R); }
    const G = this.stand.hip;
    this.out = (this.off ? G.x : v.copy(this.homeAt).applyMatrix4(this.inv).x) > 0 ? 1 : -1;
    this.near = this.out > 0 ? 1 : 0; this.far = 1 - this.near;
    this.ankle = R.rest[foot(0)].y * a.scale;
    const low = Math.min(this.stand.ends[2].at.y, this.stand.ends[3].at.y) - this.ankle;
    this.floor = clamp(low, -0.4, 0.4);
    this.G.copy(G);
    const [beside, ahead] = BESIDE[this.kind], seat = this.ride.model.surface!;
    const bars = this.sat.ends[0].at.z;
    this.B.set(this.out * beside, clamp(G.y - this.floor, 0.88, 0.94), this.kind === 'deck' ? seat[2] : Math.min(seat[2] - ahead, bars + 0.5));
    this.via.lerpVectors(this.G, this.B, 0.5);
    if (Math.abs(G.x) < 0.5 && Math.abs(G.z - this.B.z) > 0.6) this.via.x = this.out * Math.max(0.75, Math.abs(G.x));
    this.faceB = this.out * (this.kind === 'deck' ? 0.35 : 0.25);
    if (this.off) this.planOff(); else this.planOn();
  }

  target(out: Matrix4, k: number, pivot: number, yaw: number) {
    world.compose(this.off ? this.homeAt : this.seatAt, this.off ? this.homeQ : this.seatQ, one);
    return drawn(out, world, yaw, k, pivot).premultiply(this.inv);
  }

  plant(s: number, x: number, z: number, face: number, y: number): Spot {
    const p = spot();
    p.at.set(x, y + this.ankle, z);
    p.turn.setFromAxisAngle(UP, face - sx(s) * 0.12);
    return p;
  }
  under(s: number, c: Vector3, face: number) {
    const x = sx(s) * 0.12, cs = Math.cos(face), sn = Math.sin(face);
    let px = c.x + x * cs;
    if (Math.abs(c.z) < 1 && px * this.out < 0.2) px = this.out * 0.2;
    return this.plant(s, px, c.z - x * sn, face, this.floorAt(c));
  }
  floorAt(c: Vector3) { return this.floor * clamp(flat(c, this.B) / Math.max(flat(this.G, this.B), 0.3)); }
  path(k: number, out: Vector3) {
    const a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k;
    return out.set(a * this.G.x + b * this.via.x + c * this.B.x, mix(this.G.y, this.B.y, k), a * this.G.z + b * this.via.z + c * this.B.z);
  }
  move(s: number, t0: number, t1: number, to: Spot, how: Move['how'] = 'step', live = false) {
    const L = this.moves[s], from = L.length ? L[L.length - 1].to : this.from.ends[s + 2];
    if (L.length) t0 = Math.max(t0, L[L.length - 1].t1);
    L.push({ t0, t1: Math.max(t1, t0 + 0.05), from, to, how, live, lift: clamp(0.04 + flat(from.at, to.at) * 0.13, 0.04, 0.16) });
  }
  bearing() {
    const p = this.sat.ends[this.near + 2];
    if (this.kind !== 'deck' && p.at.y < this.ankle + 0.13 && p.at.x * this.out > 0.15 && Math.abs(p.at.z - this.B.z) < 0.25) return p;
    return this.plant(this.near, this.out * 0.36, this.B.z + 0.04, this.faceB * 0.6, 0);
  }
  facing(k: number) {
    return this.stand.face + this.turn * k + this.swingBy * Math.sin(Math.PI * k);
  }
  route() {
    const d = flat(this.G, this.B);
    this.turn = wrap(this.faceB - this.stand.face);
    const dx = (this.B.x - this.G.x) * (this.off ? -1 : 1), dz = (this.B.z - this.G.z) * (this.off ? -1 : 1);
    const way = Math.atan2(-dx, -dz), half = this.stand.face + this.turn / 2;
    this.swingBy = clamp(wrap(way - half), -1.3, 1.3) * (this.off ? ease(0.3, 1.0, d) * 0.6 : ease(0.5, 1.6, d) * 0.8);
    return d;
  }

  planOn() {
    const d = this.route(), { near, far } = this, span = (this.span ?? SPAN[this.kind])[0], hold = this.bearing();
    const reach = flat(this.from.ends[near + 2].at, hold.at);
    const n = d < 0.12 && reach < 0.15 && Math.abs(this.turn) < 0.5 ? 0 : Math.max(d > 0.3 ? 2 : 1, Math.ceil((d - 0.05) / 0.55));
    const walk = n ? clamp(0.16 + d * 0.28 + Math.abs(this.turn) * 0.05, 0.2, 0.8) : 0.08;
    this.w0 = 0; this.w1 = walk + 0.06;
    this.c0 = n ? walk - Math.min(walk * 0.28, 0.12) : 0.02; this.c1 = this.c0 + span; this.T = this.c1;
    const each = walk / (n + 0.35);
    for (let i = 0; i < n; i++) {
      const s = (n - 1 - i) % 2 ? far : near, t1 = walk - (n - 1 - i) * each, t0 = Math.max(0, t1 - each * 1.35);
      if (i === n - 1) { this.move(s, t0, t1, hold); continue; }
      const k = Math.min(0.85, (i + 1.3) / (n + 0.2));
      this.move(s, t0, t1, this.under(s, this.path(k, w), this.facing(k)));
    }
    if (!n) this.move(near, 0, 0.16, hold);
    const [a, b] = this.kind === 'over' ? [0.1, 0.82] : this.kind === 'through' ? [0.08, 0.78] : [0.05, 0.6];
    const left = flat(this.moves[far].at(-1)?.to.at ?? this.from.ends[far + 2].at, this.B);
    this.move(far, this.c0 + span * (left > 0.5 ? -0.1 : a), this.c0 + span * b, this.sat.ends[far + 2], 'cross', true);
    if (hold !== this.sat.ends[near + 2]) this.move(near, this.c0 + span * (this.kind === 'deck' ? 0.45 : 0.62), this.c0 + span * 0.96, this.sat.ends[near + 2], 'step', true);
  }

  planOff() {
    const d = this.route(), { near, far } = this, hold = this.bearing();
    const F = this.from.ends[far + 2].at;
    this.short = this.reached < 0.5 && (F.x * this.out > 0.05 || this.reached < 0.2);
    const span = this.short ? 0.2 : (this.span ?? SPAN[this.kind])[1] * (this.reached < 1 ? 0.8 : 1);
    this.c0 = 0; this.c1 = span;
    const end = (s: number) => this.stand.ends[s + 2];
    if (this.short) {
      this.B.copy(this.from.hip); this.via.lerpVectors(this.G, this.B, 0.5);
      this.faceB = this.from.face; this.turn = wrap(this.faceB - this.stand.face); this.swingBy = 0;
      this.T = this.w1 = clamp(0.25 + flat(this.G, this.B) * 0.25, 0.3, 0.6); this.w0 = 0;
      this.move(near, 0, this.T * 0.6, end(near), 'step', true);
      this.move(far, this.T * 0.3, this.T * 0.92, end(far), 'step', true);
      return;
    }
    if (hold !== this.sat.ends[near + 2]) this.move(near, 0, span * 0.35, hold);
    const land = this.plant(far, this.out * 0.4, this.B.z + (this.kind === 'over' ? 0.1 : 0), this.faceB * 0.5, 0);
    const [a, b] = this.kind === 'over' ? [0.05, 0.88] : [0.08, 0.85];
        const walk = clamp(0.24 + d * 0.36, 0.3, 0.75);
    this.w0 = span * 0.55; this.w1 = this.w0 + walk; this.T = this.w1;
    if (d < 0.3) {
      this.move(far, span * a, span * b, end(far), 'back', true);
      this.move(near, span * 0.85, this.T - 0.04, end(near), 'step', true);
      return;
    }
    this.move(far, span * a, span * b, land, 'back');
    const n = d < 0.7 ? 2 : Math.ceil(d / 0.6) + 1, t = span * (b - 0.12), each = (this.T - 0.03 - t) / (n + 0.4);
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? far : near, t0 = t + i * each, t1 = t0 + each * 1.4;
      if (i >= n - 2) this.move(s, t0, t1, end(s), 'step', true);
      else { const k = 1 - (i + 1.2) / n; this.move(s, t0, t1, this.under(s, this.path(k, w), this.facing(k))); }
    }
  }


  get near01() { return this.off ? 1 - ease(this.w0, this.w1, this.t) : glide(this.w0, this.w1, this.t); }

  hips(out: Vector3) {
    const k = this.near01, u = this.u, H = this.sat.hip;
    this.path(k, out);
    if (this.off) { const f = 1 - k; out.x += (this.to.hip.x - this.aim.x) * f; out.y += (this.to.hip.y - this.aim.y) * f; out.z += (this.to.hip.z - this.aim.z) * f; }
    if (this.short) return out.lerp(this.from.hip, u);
    const over = this.kind === 'over', deck = this.kind === 'deck';
    const across = deck ? ease(0.15, 0.85, u) : over ? ease(0.42, 0.95, u) : ease(0.25, 0.9, u);
    const rise = over ? ease(0.1, 0.6, u) : ease(0.2, 0.85, u);
    out.x = mix(out.x, H.x, across); out.z = mix(out.z, H.z, across); out.y = mix(out.y, H.y, rise);
    out.y += -0.03 * bump(0, 0.12, 0.12, 0.3, u) + (this.kind === 'through' ? -0.03 : 0.02) * bump(0.2, 0.45, 0.55, 0.85, u) - (deck ? 0 : 0.025) * bump(0.75, 0.88, 0.88, 1, u);
    out.y -= 0.035 * Math.sin(Math.PI * k) * ease(0.2, 1, flat(this.G, this.B));
    return out;
  }

  pose(R: Rig, a: Animator, data: Float32Array, yaw: number) {
    this.place();
    if (!this.planned) this.plan(R, a, data);
    const o = this.body, W = this.W, { far, out } = this;
    for (let i = 0; i < NB; i++) W.rest[i].copy(R.rest[i]).multiplyScalar(a.size);
    this.leg = W.len(thigh(0), thigh(0) + 1) + W.len(thigh(0) + 1, foot(0));
    this.arm = W.len(LIMBS[0], LIMBS[0] + 1) + W.len(LIMBS[0] + 1, ENDS[0]);
    drawn(here, o.matrixWorld, yaw, a.size, a.pivot).premultiply(this.inv);
    this.live.set(R, this.target(m, a.size, a.pivot, yaw));
    this.settle = Math.max(this.settle, ease(this.off ? 0.3 : 0.35, this.off ? 0.5 : 0.6, this.age), ease(0.55, 0.85, this.t / this.T), this.free);
    this.to.set(this.to.rig.copy(this.first!).blend(this.live.rig, this.settle), this.live.m);

    const t = this.t, u = this.u, k = this.near01, kind = this.kind, over = kind === 'over', deck = kind === 'deck';
    const A = this.stand, Z = this.sat;
    const body = this.short ? u : ease(0.0, 0.65, u);
    let S = A.rig;
    q3.copy(A.rel);
    if (this.calm) {
      const c = ease(0, 0.3, t);
      S = this.stance.copy(A.rig).blend(this.calm, c);
      q3.slerp(q.setFromAxisAngle(UP, -yawOf(this.calm.local[HIPS])).multiply(this.calm.local[HIPS]), c);
    }
    W.copy(S).blend(Z.rig, body);
    const f = this.facing(k) + wrap(Z.face - this.faceB) * ease(0.1, 0.7, u);
    W.local[HIPS].setFromAxisAngle(UP, f).multiply(q.slerpQuaternions(q3, Z.rel, body));
    this.hips(hip);
    W.root.subVectors(hip, W.rest[HIPS]);

    const mid = this.short ? 0 : Math.sin(Math.PI * u), walking = Math.sin(Math.PI * k) * ease(0.3, 1.2, flat(this.G, this.B));
    const lead = clamp(wrap(this.facing(clamp(k + (this.off ? -0.25 : 0.25))) - this.facing(k)), -0.6, 0.6) * Math.sin(Math.PI * k);
    if (over) {
      const s = bump(0.05, 0.35, 0.6, 0.95, u) * (this.short ? 0 : 1);
      addBend(W, HIPS, 0.16 * s, out * 0.15 * s, out * 0.14 * s);
      addBend(W, SPINE, 0.12 * s, -out * 0.1 * s, -out * 0.08 * s); addBend(W, CHEST, 0.06 * s, 0, -out * 0.05 * s);
      addBend(W, NECK, -0.14 * s); addBend(W, HEAD, -0.1 * s);
    } else if (!deck) {
      const s = mid;
      addBend(W, HIPS, 0.06 * s, out * 0.15 * s, out * 0.08 * s);
      addBend(W, SPINE, 0.12 * s, -out * 0.1 * s, -out * 0.06 * s); addBend(W, CHEST, 0.08 * s);
    } else addBend(W, SPINE, 0.1 * mid);
    this.bend?.(W, u);
    addBend(W, SPINE, 0.1 * walking, lead * 0.4); addBend(W, CHEST, 0.04 * walking, lead * 0.4);
    const look = this.short ? 0 : this.off ? bump(0.3, 0.6, 0.7, 1, u) * 0.15 : bump(0, 0.2, 0.35, 0.75, t / this.T) * 0.2;
    addBend(W, NECK, look * 0.5, lead * 0.5); addBend(W, HEAD, look * 0.5, lead * 0.4);
    W.fk();

    let drop = 0;
    for (let s = 0; s < 2; s++) {
      const st = this.step(s);
      const sock = W.at[thigh(s)], h = flat(sock, st.at), most = this.leg * 0.985;
      const high = st.at.y + Math.sqrt(Math.max(most * most - h * h, 0.1));
      drop = Math.max(drop, (sock.y - high) * st.held);
    }
    drop = Math.min(drop, 0.14) * (1 - ease(0.75, 1, u)) * ease(0, 0.1, t);
    if (this.settleDrop) drop = this.settleDrop(drop);
    if (drop > 0) { W.root.y -= drop; W.fk(); }

    const grip = [0, 1].map((s) => this.gripAt(s)), give = 1 - ease(0.8, 1, u);
    for (let n = 0; n < 3 && give > 0; n++) {
      pull.set(0, 0, 0); v.set(0, 0, 0);
      for (let h = 0; h < 2; h++) {
        const sh = W.at[LIMBS[h]], d = Math.max(0, sh.distanceTo(Z.ends[h].at) - this.arm * 0.96) * ease(0.2, 1, grip[h]) * give;
        if (d > 0) pull.add(w.subVectors(Z.ends[h].at, sh).setLength(Math.min(d, 0.06) * 0.7));
        v.add(w.subVectors(sh, W.at[SPINE]));
      }
      if (pull.lengthSq() < 1e-6) break;
      v.multiplyScalar(0.5); w.addVectors(v, pull);
      q.setFromUnitVectors(v.normalize(), w.normalize());
      q2.copy(W.world[NECK]);
      W.turnTo(SPINE, q.multiply(W.world[SPINE])); W.fk();
      W.turnTo(NECK, q2.slerp(W.world[NECK], 0.4)); W.fk();
    }

    for (let s = 0; s < 2; s++) {
      const g = grip[s], i = LIMBS[s], E = Z.ends[s], c = clav(s);
      for (let j = c; j <= fing(s); j++) W.local[j].copy(S.local[j]);
      if (walking > 0) W.local[i].multiply(q.setFromAxisAngle(X, 0.3 * walking * this.stride(s)));
      for (let j = c; j <= fing(s); j++) W.fk1(j);
      const hang = ease(0, 0.3, u);
      if (hang > 0) {
        q.multiplyQuaternions(A.q, A.rig.world[i]).premultiply(q2.setFromAxisAngle(UP, f - A.face));
        if (this.calm) q.slerp(q2.setFromAxisAngle(UP, f - yawOf(this.calm.world[HIPS])).multiply(this.calm.world[i]), ease(0, 0.3, t));
        W.setWorld(i, q2.slerpQuaternions(W.world[i], q, hang));
        for (let j = i + 1; j <= fing(s); j++) W.fk1(j);
      }
      if (g <= 0.001) continue;
      for (let j = 0; j < 5; j++) loose[j].copy(W.local[c + j]);
      const arc = Math.sin(Math.PI * g);
      goal.lerpVectors(W.at[i + 2], E.at, g);
      goal.y += 0.03 * arc;
      pole.lerpVectors(bendOf(W, i, v), Z.bends[s], g);
      pole.x += sx(s) * 0.2 * arc; pole.y -= 0.4 * arc; pole.z += 0.3 * arc;
      q3.slerpQuaternions(W.world[i + 2], E.turn, g);
      for (let j = c; j <= fing(s); j++) { W.local[j].copy(Z.rig.local[j]); W.fk1(j); }
      reachTo(W, i, goal, pole.normalize(), q3);
      const take = ease(0, 0.35, g);
      for (let j = 0; j < 5; j++) { W.local[c + j].copy(loose[j].slerp(W.local[c + j], take)); W.fk1(c + j); }
    }

    for (let s = 0; s < 2; s++) {
      const st = this.step(s), i = thigh(s);
      const on = s === far ? st.crossed : ease(0.5, 0.95, u);
      for (let j = i; j <= toe(s); j++) W.local[j].slerpQuaternions(A.rig.local[j], Z.rig.local[j], on);
      W.fk1(i); W.fk1(i + 1); W.fk1(i + 2);
      pole.set(sx(s) * 0.15, 0, -1).applyAxisAngle(UP, yawOf(st.turn));
      pole.lerp(A.bends[s + 2], 1 - ease(0, 0.25, this.off ? 1 - k : k + u)).lerp(Z.bends[s + 2], on);
      if (st.air > 0) pole.lerp(st.pole, st.air);
      W.ik(i, i + 1, i + 2, st.at, pole.normalize(), FWD); W.turnTo(i + 2, st.turn);
    }

    const back = here.invert();
    q.setFromRotationMatrix(m2.extractRotation(back));
    for (let i = 1; i < NB; i++) R.local[i].copy(W.local[i]);
    R.local[HIPS].multiplyQuaternions(q, W.local[HIPS]);
    R.root.copy(W.at[HIPS]).applyMatrix4(back).sub(R.rest[HIPS]);
    if (!this.gap) {
      const F = this.from, g = (this.gap = F.rig.local.map((l) => l.clone()));
      g[HIPS].multiplyQuaternions(q, F.hipQ);
      for (let i = 0; i < NB; i++) g[i].multiply(q2.copy(R.local[i]).invert());
      this.gapAt.copy(F.hip).applyMatrix4(back).sub(R.rest[HIPS]).sub(R.root);
    }
    const left = 1 - ease(0, 0.2, t);
    if (left > 0) { for (let i = 0; i < NB; i++) R.local[i].premultiply(q2.identity().slerp(this.gap[i], left)); R.root.addScaledVector(this.gapAt, left); }
    const end = Math.max(ease(this.T - 0.14, this.T, t), ease(0, 1, this.free));
    if (end > 0) {
      const L = this.live;
      q2.multiplyQuaternions(q, L.hipQ);
      R.local[HIPS].slerp(q2, end);
      for (let i = 1; i < NB; i++) R.local[i].slerp(L.rig.local[i], end);
      R.root.lerp(v.copy(L.hip).applyMatrix4(back).sub(R.rest[HIPS]), end);
    }
    R.fk();
  }

  gripAt(s: number) {
    const u = this.u;
    if (this.short) return u;
    const inner = s === this.near;
    if (this.off) return inner ? ease(0.25, 0.7, u) : ease(0.5, 0.9, u);
    const pre = Math.min(0.2, this.c0), span = this.c1 - this.c0;
    const t0 = inner ? this.c0 - pre : this.c0, t1 = this.c0 + span * (inner ? 0.36 : 0.55);
    return ease(t0, t1, this.t);
  }
  stride(s: number) {
    const a = this.feet[s].at, b = this.feet[1 - s].at, f = this.facing(this.near01);
    return clamp(((a.x - b.x) * Math.sin(f) + (a.z - b.z) * Math.cos(f)) * 1.5, -1, 1);
  }

  feet = [0, 1].map(() => ({ at: new Vector3(), turn: new Quaternion(), pole: new Vector3(), air: 0, held: 1, crossed: 0 }));

  step(s: number) {
    const st = this.feet[s], L = this.moves[s], t = this.t, i = s + 2;
    let cur: Spot = this.from.ends[i];
    st.air = 0; st.held = 1; st.crossed = this.off && !this.short ? 1 : 0;
    for (const M of L) {
      if (t < M.t0) break;
      const to = M.live ? this.to.ends[i] : M.to, x = lin(M.t0, M.t1, t);
      if (M.how === 'cross') st.crossed = ease(0, 1, x);
      if (M.how === 'back') st.crossed = 1 - ease(0, 1, x);
      if (x >= 1) { cur = to; continue; }
      if (M.how === 'step') {
        const g = ease(0, 1, x), arc = Math.sin(Math.PI * x);
        st.at.lerpVectors(M.from.at, to.at, g); st.at.y += M.lift * arc;
        st.turn.slerpQuaternions(M.from.turn, to.turn, g);
        if (M.lift > 0) st.turn.multiply(q.setFromAxisAngle(X, -0.35 * arc * (1 - x) * clamp(M.lift / 0.1)));
        st.held = 1 - arc * 0.8;
        return st;
      }
      const c = M.how === 'cross' ? x : 1 - x;
      this.cross(s, M.how === 'cross' ? M.from : to, M.how === 'cross' ? to : M.from, c, st);
      st.held = 0;
      return st;
    }
    st.at.copy(cur.at); st.turn.copy(cur.turn);
    return st;
  }

  cross(s: number, A: Spot, Z: Spot, c: number, st: Motion['feet'][0]) {
    const sock = this.W.at[thigh(s)], inn = -this.out, L = this.leg, g = glide(0, 1, c), arc = Math.sin(Math.PI * c);
    const K = keys;
    K[0].subVectors(A.at, sock); K[4].subVectors(Z.at, sock);
    const set = (i: number, x: number, y: number, z: number) => K[i].set(inn * x * L, y * L, z * L);
    if (this.kind === 'over') {
      set(1, -0.08, -0.5, 0.68); set(2, 0.22, -0.02, 0.86); set(3, 0.6, -0.3, 0.42);
      const lift = ease(0.2, 0.55, c);
      st.pole.set(inn * mix(0.1, 0.9, lift), mix(-0.8, 0.1, lift), mix(-0.6, -0.3, lift)).normalize();
    } else if (this.kind === 'through') {
      set(1, 0.05, -0.62, -0.25); set(2, 0.3, -0.46, -0.38); set(3, 0.5, -0.6, -0.32);
      K[3].lerp(K[4], 0.4);
      st.pole.set(inn * 0.55, 0.45, -0.8).normalize();
    } else {
      for (let i = 1; i < 4; i++) { K[i].lerpVectors(K[0], K[4], i / 4); K[i].y += 0.14 * Math.sin((Math.PI * i) / 4); }
      st.pole.set(inn * 0.2, 0, -1).normalize();
    }
    spline(K, g, st.at);
    if (st.at.length() > L * 0.97) st.at.setLength(mix(L * 0.97, Math.max(L * 0.97, st.at.length()), 1 - ease(0, 0.3, arc)));
    st.at.add(sock);
    st.at.y = Math.max(st.at.y, Math.min(A.at.y, Z.at.y));
    st.air = ease(0, 0.6, arc);
    st.turn.slerpQuaternions(A.turn, Z.turn, g);
    if (this.kind === 'over') {
      q.setFromEuler(e.set(-1.0, -inn * 0.7, 0));
      st.turn.slerp(q, 0.85 * st.air);
    } else st.turn.multiply(q.setFromAxisAngle(X, -0.3 * arc));
  }
}

const pull = new Vector3(), q3 = new Quaternion(), loose = [0, 1, 2, 3, 4].map(() => new Quaternion()), FWD = new Vector3(0, 0, -1), world = new Matrix4(), here = new Matrix4(), X = new Vector3(1, 0, 0), keys = [0, 1, 2, 3, 4].map(() => new Vector3());

function spline(K: Vector3[], t: number, out: Vector3) {
  const n = K.length - 1, x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
  const p0 = K[Math.max(i - 1, 0)], p1 = K[i], p2 = K[i + 1], p3 = K[Math.min(i + 2, n)];
  const f2 = f * f, f3 = f2 * f;
  const c = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f2 + (3 * b - a - 3 * c + d) * f3);
  return out.set(c(p0.x, p1.x, p2.x, p3.x), c(p0.y, p1.y, p2.y, p3.y), c(p0.z, p1.z, p2.z, p3.z));
}

export function swingOn(ch: Body, r: Ride, stood: Vector3, face: number, anew: boolean) {
  now = cut = null;
  if (!r.model.surface || !lastPose(ch.object)) return;
  let start = anew ? null : seenNow(ch.object);
  if (start && flat(v.setFromMatrixPosition(start.world), stood) > 0.5) start = null;
  if (!start && !anew) return;
  now = new Motion(r, ch.object, false, start);
  now.homeAt.copy(stood); now.homeQ.setFromAxisAngle(UP, face);
}

export function swingOff(ch: Body, r: Ride, rider: Body | null) {
  const was = cut; now = cut = null;
  if (!r.model.surface) return;
  const part = was && was.ride === r && was.body === ch.object && was.planned && !rider ? was : null;
  const start = part ? seenNow(ch.object) : seenNow(rider?.object);
  if (!start) return;
  now = new Motion(r, ch.object, true, start);
  if (part) now.reached = Math.min(part.u, 0.99);
}

export const swinging = () => !!now;

export function stepOn(r: Ride, at: Vector3, turn: Quaternion, dt: number) {
  const M = now!, o = M.body;
  if (!M.planned && !M.start) M.start = seenNow(resuming(o));
  M.seatAt.copy(at); M.seatQ.copy(turn);
  M.advance(dt, Math.abs(r.ctl.throttle) > 0.1 || Math.abs(r.speed) > 1);
  M.carry(o);
  return M.done;
}

export function stepOff(at: Vector3, yaw: number, dt: number, going: boolean) {
  const M = now!, o = M.body;
  if (going || M.going) { M.homeAt.copy(o.position); M.homeQ.copy(o.quaternion); }
  else { M.homeAt.copy(at); M.homeQ.setFromAxisAngle(UP, yaw); }
  M.advance(dt, going);
  M.carry(o);
  return M.done;
}

export function swingAgain(M: Motion, at: Vector3) {
  const start = now === M ? seenNow(M.body) : null;
  if (!start) return null;
  const N = (now = new Motion(M.ride, M.body, false, start));
  N.homeAt.copy(at).applyMatrix4(N.frame); N.homeQ.copy(M.homeQ);
  N.seatAt.copy(M.seatAt); N.seatQ.copy(M.seatQ);
  return N;
}

export function endSwing(leaving = false) {
  cut = leaving && now && !now.off && !now.done ? now : null;
  now = null;
}

export function shapeSwing(R: Rig, a: Animator, data: Float32Array, x: number, z: number, yaw: number) {
  const s = sizes.get(R);
  if (s) { s[0] = a.size; s[1] = a.pivot; } else sizes.set(R, [a.size, a.pivot]);
  const M = now;
  cut = null;
  if (!M) return;
  const o = M.body;
  if (Math.abs(o.position.x - x) + Math.abs(o.position.z - z) > 0.05) return;
  if (!M.off && !a.cur.clip.name.startsWith('ride')) return;
  M.pose(R, a, data, yaw);
}

export function swingPhase() { return now && !now.off && now.planned ? (now.dip ? now.dip(now.u) : now.u) : null; }

export function swingSpot(r: object) {
  const M = now;
  if (!M || M.off || !M.planned || M.ride !== r) return null;
  const h = M.hips(new Vector3());
  if (Math.abs(h.z) < 1.2) h.x = M.out * Math.max(h.x * M.out, 0.6);
  h.y = M.floor;
  h.applyMatrix4(M.frame);
  return { x: h.x, y: h.y, z: h.z, yaw: M.ride.yaw + M.facing(M.near01), u: M.u };
}
