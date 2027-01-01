import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { B, BONES, JOINTS, LEGS, MOUTH, SIDE, TAIL, restLeg } from './skeleton.ts';

const v3 = (p: readonly number[]) => new Vector3(p[0], p[1], p[2]);
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const J = JOINTS.map(v3);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (cur: number, to: number, rate: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export interface Controls {
  speed: number;
  turn: number;
  sit: number;
  tall: number;
  crouch: number;
  sniff: number;
  dig: number;
  eat: number;
  groom: number;
  climb: number;
  lookYaw: number; lookPitch: number;
  curve: number; slant: number;
  tilt: number;
  tailUp: number;
  food: 'none' | 'paws' | 'mouth';
  tempo: number;
  style: number;
  frozen: number;
}

export const controls = (): Controls => ({ speed: 0, turn: 0, sit: 0, tall: 0, crouch: 0.3, sniff: 0, dig: 0, eat: 0, groom: 0, climb: 0, curve: 0, slant: 0, lookYaw: 0, lookPitch: 0, tilt: 0, tailUp: 0.6, food: 'none', tempo: 1, style: 0, frozen: 0 });

interface Leg { side: number; fore: boolean; j: Vector3[]; l1: number; l2: number; inv: [Quaternion, Quaternion]; off: number }

const T_LOW = [-0.45, -0.3, -0.05, 0.05, 0.1, 0.18, 0.3];
const T_MID = [0.0, 0.6, 1.15, 1.45, 1.45, 1.15, 0.7];
const T_UP = [0.3, 1.1, 1.7, 2.1, 2.25, 1.9, 1.25];
const T_SIT = [-0.75, 0.0, 0.95, 1.5, 1.7, 1.5, 1.0];
const T_RUN = [-0.05, 0.05, 0.12, 0.12, 0.08, 0.02, -0.05];
const T_CLIMB = [-0.12, -0.08, 0.02, 0.08, 0.12, 0.14, 0.12];

const m4 = new Matrix4(), ta = new Vector3(), tb = new Vector3(), tc = new Vector3(), td = new Vector3(), te = new Vector3(), tf = new Vector3(), tg = new Vector3();
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion();
const polar = new Vector3(), target = new Vector3(), alt = new Vector3(), knee = new Vector3();
const WRAP = new Vector3();
const MOUTH_P = new Vector3(), DIR_H = new Vector3(), CHEW = new Vector3(), REST_P = new Vector3(), REST = [0, 0.036, -0.05];

function frame(dir: Vector3, hint: Vector3, out: Quaternion) {
  tf.copy(dir).normalize();
  te.copy(hint).addScaledVector(tf, -hint.dot(tf));
  if (te.lengthSq() < 1e-6) te.set(1, 0, 0).addScaledVector(tf, -tf.x);
  te.normalize(); tg.crossVectors(te, tf);
  return out.setFromRotationMatrix(m4.makeBasis(te, tf, tg));
}
const rot = (q: Quaternion, yaw: number, pitch: number, roll = 0) =>
  q.setFromAxisAngle(Y, yaw).multiply(qc.setFromAxisAngle(X, pitch)).multiply(qc.setFromAxisAngle(Z, roll));

const legs: Leg[] = LEGS.map((_, i) => {
  const j = restLeg(i).map(v3), fore = i < 2;
  const axis = new Vector3().subVectors(j[2], j[0]).normalize();
  const hint = new Vector3().crossVectors(axis, new Vector3().subVectors(j[1], j[0])).normalize();
  const inv = [0, 1].map((k) => frame(new Vector3().subVectors(j[k + 1], j[k]), hint, new Quaternion()).invert()) as [Quaternion, Quaternion];
  return { side: SIDE[i], fore, j, l1: j[0].distanceTo(j[1]), l2: j[1].distanceTo(j[2]), inv, off: [0, 0.07, 0.5, 0.52][i] };
});

export interface Foot {
  down: boolean;
  x: number; z: number;
  yaw: number;
  u: number;
  ox: number; oy: number; oz: number;
  at: number; lifted: boolean; wait: boolean;
  lx: number; ly: number; lz: number;
  free: boolean;
}

export class Poser {
  readonly want = controls();
  readonly at = controls();
  readonly rot: Quaternion[] = Array.from({ length: BONES }, () => new Quaternion());
  readonly pos: Vector3[] = J.map((j) => j.clone());
  readonly scale = new Float32Array(BONES).fill(1);
  phase = 0;
  move = 0;
  run = 0;
  time: number;
  foodSize = 1;
  private shown = 0;
  readonly feet: Foot[] = legs.map(() => ({ down: true, x: 0, z: 0, yaw: 0, u: -1, ox: 0, oy: 0, oz: 0, at: 0, lifted: false, wait: false, lx: 0, ly: 0, lz: 0, free: false }));
  private bx = 0; private bz = 0; private byaw = 0; private bc = 1; private bs = 0; private size = 1;
  private tracked = false; private going = false; private moved = 0;
  stride = 0.3;
  private gaiting = false;
  private seed: number; private rnd: number; private quirk: number; private hopK: number;
  private chewOn = 1; private chewIn = 0; private spinFood = 0; private side = 0;
  private underChin = 0; private overEar = 0; private accel = 0; private lastV = 0;
  private tailA = new Float32Array(TAIL).fill(0.5);
  private tailV = new Float32Array(TAIL);
  private tailY = new Float32Array(TAIL); private tailW = new Float32Array(TAIL);
  private flickT = 9; private flickN = 0; private flickAmp = 0;
  private lift = 0;
  private ear = 0; private earAt = 2;
  private fresh = true;
  private held: Controls['food'] = 'none';
  strides = 0;

  constructor(seed = 0) {
    this.seed = seed; this.rnd = Math.floor(seed * 1e6) + 17;
    this.time = seed * 100; this.phase = seed; this.earAt = this.time + 1 + seed * 3;
    this.quirk = (this.rand() - 0.5) * 0.3; this.hopK = 0.85 + this.rand() * 0.3; this.side = this.rand() < 0.5 ? -1 : 1;
  }
  private rand() { this.rnd = (Math.imul(this.rnd, 1664525) + 1013904223) >>> 0; return this.rnd / 4294967296; }

  track(x: number, z: number, yaw: number, size: number, tracked: boolean) {
    this.moved = this.tracked && tracked ? Math.hypot(x - this.bx, z - this.bz) / size : 0;
    if ((tracked && !this.tracked) || this.moved > 1.5) { this.going = false; this.moved = 0; }
    this.tracked = tracked;
    this.bx = x; this.bz = z; this.byaw = yaw; this.size = size; this.bc = Math.cos(yaw); this.bs = Math.sin(yaw);
  }
  private toWorld(f: Foot, x: number, z: number) { const c = this.bc * this.size, s = this.bs * this.size; f.x = this.bx + x * c + z * s; f.z = this.bz - x * s + z * c; f.yaw = this.byaw; }
  private twist(f: Foot) { const d = f.yaw - this.byaw; return clamp(Math.atan2(Math.sin(d), Math.cos(d)), -0.6, 0.6); }
  private lx(f: Foot) { return ((f.x - this.bx) * this.bc - (f.z - this.bz) * this.bs) / this.size; }
  private lz(f: Foot) { return ((f.x - this.bx) * this.bs + (f.z - this.bz) * this.bc) / this.size; }

  flick(n = 3, amp = 1) { this.flickT = 0; this.flickN = n; this.flickAmp = amp; }

  snap() { this.fresh = true; }

  update(dt: number) {
    const w = this.want, a = this.at, k = this.fresh ? 1e9 : 0;
    a.frozen = ease(a.frozen, w.frozen, k || 6, dt);
    this.time += dt * w.tempo * (1 - 0.9 * a.frozen);
    const lock = this.tracked;
    const v = lock ? (dt > 0 ? this.moved / dt : this.lastV) : w.speed;
    if (this.fresh) { this.lastV = v; this.accel = 0; this.going = false; }
    if (dt > 0) this.accel = ease(this.accel, clamp((v - this.lastV) / dt, -25, 25), 12, dt);
    this.lastV = v;
    a.speed = ease(a.speed, v, k || 12, dt);
    a.turn = ease(a.turn, w.turn, k || 10, dt);
    this.move = ease(this.move, smooth(v / 0.35), k || (v > 0.2 ? 16 : 10), dt);
    this.run = ease(this.run, smooth((v - 0.8) / 3), k || 6, dt);
    const sitTo = v > 0.2 ? 0 : w.sit;
    a.sit = this.fresh ? sitTo : a.sit + clamp(sitTo - a.sit, -dt * 7 * w.tempo, dt * 4.5 * w.tempo);
    a.tall = ease(a.tall, w.tall, k || 5, dt);
    a.crouch = ease(a.crouch, w.crouch, k || 6, dt);
    a.sniff = ease(a.sniff, w.sniff, k || 6, dt);
    a.dig = ease(a.dig, w.dig, k || 7, dt);
    a.eat = ease(a.eat, w.eat, k || 7, dt);
    a.groom = ease(a.groom, w.groom, k || 7, dt);
    a.climb = ease(a.climb, w.climb, k || 10, dt);
    a.lookYaw = ease(a.lookYaw, w.lookYaw, k || 14 * w.tempo, dt);
    a.tempo = w.tempo;
    this.underChin = ease(this.underChin, w.style === 1 ? 1 : 0, k || 8, dt); this.overEar = ease(this.overEar, w.style === 2 ? 1 : 0, k || 8, dt);
    a.lookPitch = ease(a.lookPitch, w.lookPitch, k || 12, dt);
    a.tilt = ease(a.tilt, w.tilt, k || 10, dt);
    a.tailUp = ease(a.tailUp, w.tailUp, k || 4, dt);

    const stride = (this.stride = (0.16 + 0.16 * a.speed) * (0.95 + this.seed * 0.1));
    const before = Math.floor(this.phase);
    const gaiting = v > 0.12;
    if (gaiting && !this.gaiting && lock && !this.fresh && this.move < 0.3) this.phase = Math.ceil(this.phase) + 0.02;
    this.gaiting = gaiting;
    if (lock) this.phase += this.moved / stride;
    else this.phase += (this.move > 0.02 ? Math.max(v > 0.1 ? a.speed : 0.4, 0.2) / stride : 0) * dt;
    if (Math.floor(this.phase) !== before && (!lock || gaiting)) this.strides++;
    if ((this.chewIn -= dt) <= 0) { this.chewOn = this.chewOn ? 0 : 1; this.chewIn = this.chewOn ? 0.8 + this.rand() * 2.2 : 0.2 + this.rand() * 0.6; }
    this.spinFood += dt * (this.chewOn ? 3.2 : 0.6) * w.tempo;
    this.solve(dt, stride, lock);
    this.fresh = false; this.going = lock; this.moved = 0;
  }

  private solve(dt: number, stride: number, lock: boolean) {
    const a = this.at, t = this.time, mv = this.move, run = this.run, sit = smooth(a.sit), tall = a.tall * sit;
    const ph = this.phase * Math.PI * 2, still = 1 - mv;
    const sniff = a.sniff * still * (1 - sit), dig = a.dig * still * (1 - sit), eat = a.eat * still, groom = a.groom * still * sit, climb = a.climb;
    const crouch = a.crouch * still;
    const flex = Math.cos(ph + 0.3) * mv * (0.65 + 0.35 * run) * (1 - 0.7 * climb);
    const breath = Math.sin(t * 5.2) * 0.012 * still;

    const hop = (0.014 + 0.034 * run) * this.hopK * mv * (1 - 0.8 * climb);
    const cyc = ((this.phase % 1) + 1) % 1, long = Math.sin(Math.PI * clamp((cyc - 0.08) / 0.54, 0, 1)), short = Math.sin(Math.PI * clamp((cyc - 0.66) / 0.36, 0, 1));
    this.lift = hop * (long * long * (3 - 2 * long) * 0.4 + 0.6 * long + 0.35 * short * short);
    let py = 0.066 - 0.012 * crouch - 0.022 * climb + this.lift - 0.004 * mv + 0.006 * (dig + sniff * 0.4);
    let pz = 0.05 - 0.012 * crouch - 0.006 * flex;
    const brake = clamp(-this.accel / 14, -1, 1) * (1 - a.sit) * (1 - climb);
    let pitch = -0.04 * brake + 0.1 * (1 - climb) + 0.25 * crouch - 0.12 * dig - 0.06 * sniff + 0.22 * Math.sin(ph + 0.9) * mv * (0.6 + 0.4 * run) * (1 - 0.8 * climb) + 0.18 * flex;
    const sway = clamp(a.turn * 0.06, -0.3, 0.3);

    const busy = Math.max(eat, groom) * sit;
    py = lerp(py, 0.06 + 0.01 * tall, sit); pz = lerp(pz, 0.04, sit); pitch = lerp(pitch, 0.62 + 0.25 * tall, sit);
    this.pos[0].set(0, py, pz);
    const lean = sit * this.quirk * 0.4, twist = a.lookYaw * 0.3 * this.underChin * groom;
    rot(this.rot[0], -sway * 0.3, pitch, -sway * 0.45 + lean);

    let c1 = -0.18 * (1 - climb) - 0.2 * crouch - 0.22 * flex - 0.05 * dig ;
    let c2 = -0.08 * (1 - climb) - 0.14 * crouch - 0.22 * flex - 0.22 * dig - 0.16 * sniff + breath;
    c1 = lerp(c1, 0.42 + 0.05 * tall + breath + 0.38 * busy, sit);
    c2 = lerp(c2, 0.22 + 0.05 * tall - 0.25 * busy, sit);
    this.child(B.mid, rot(qa, sway * 0.6 + twist, c1 + 0.25 * Math.abs(twist), -lean * 0.5));
    this.child(B.chest, rot(qa, sway * 0.6 + twist, c2 - 0.5 * Math.abs(twist)));

    const chain = Math.sin(ph + 0.9) * 0.1 * mv;
    ta.set(0, 0, -1).applyQuaternion(this.rot[B.chest]);
    const torso = Math.asin(clamp(ta.y, -1, 1)), torsoYaw = Math.atan2(-ta.x, -ta.z);
    const nod = Math.sin(t * 13) * 0.06 * dig + eat * ((this.chewOn ? 0.025 : 0.008) * Math.sin(t * 17) + 0.04 * Math.sin(t * 3.1)) + 0.03 * sniff * Math.sin(t * 11) * (this.chewOn ? 1 : 0.4);
    let look = a.lookPitch - 0.55 * sniff - 0.45 * dig - 0.42 * eat - 0.5 * groom - 0.12 * still * (1 - sit) * (1 - sniff) + 0.1 * climb + chain + nod;
    look = lerp(look, a.lookPitch - 0.6 * eat - 0.4 * groom + nod - 0.05, sit);
    const ly = a.lookYaw + torsoYaw;
    const neckPitch = lerp(torso * 0.55 + 0.1 * (1 - sniff) - 0.25 * climb - 0.05 * dig, Math.max(torso, 0.5) - 0.35 - 0.65 * busy + a.lookPitch * 0.3, sit);
    rot(qb, lerp(torsoYaw, ly, 0.45), clamp(neckPitch, torso - 1.2, torso + 0.7));
    this.setChild(B.neck, B.chest, qb);
    rot(qb, ly, clamp(look, -1.1, 0.9), groom * Math.sin(t * 5) * 0.25 + a.tilt);
    this.setChild(B.head, B.neck, qb);
    const chew = Math.max(eat, groom * 0.6) * (0.12 + 0.12 * Math.sin(t * 34)) * (this.chewOn ? 1 : 0.2);
    this.child(B.jaw, rot(qa, 0, -chew), B.head);

    if (t > this.earAt) { this.ear = 1; this.earAt = t + 1.2 + this.rand() * 4; }
    this.ear = Math.max(0, this.ear - dt * 6);
    const back = 0.35 * run * mv + 0.5 * groom;
    for (const [b, s] of [[B.earL, -1], [B.earR, 1]]) this.child(b, rot(qa, s * -0.25 * this.ear, back + 0.2 * this.ear * (s > 0 ? 1 : 0.3), s * -0.25 * back), B.head);

    this.tail(dt, sit, mv, run, climb, sway, pitch);

    const mouth = this.point(B.head, MOUTH, MOUTH_P);
    const dirH = DIR_H.set(0, -0.9, -0.45).applyQuaternion(this.rot[B.head]).normalize();
    const chewSpot = CHEW.copy(mouth).addScaledVector(dirH, 0.011);
    const restSpot = this.point(B.chest, REST, REST_P);


    const duty = Math.min(0.55, lerp(0.085, 0.12, run) / stride), sweep = stride * duty;
    const gait = lock && this.gaiting;
    let stepping = 0;
    if (lock && this.going) for (const f of this.feet) if (!f.down && !f.free) stepping++;
    for (let i = 0; i < 4; i++) {
      const L = legs[i], b0 = LEGS[i], s = L.side, par = L.fore ? B.chest : B.pelvis;
      const root = this.point(par, JOINTS[b0], this.pos[b0]);
      const rest = L.j[2], F = this.feet[i];
      const cr = lock ? a.crouch * (1 - sit) : crouch;
      target.set(rest.x * (L.fore ? 0.92 : 1.04), rest.y, rest.z + (L.fore ? 0.008 + 0.01 * cr : -0.012 * cr));
      if (!L.fore) target.set(lerp(target.x, rest.x, sit), lerp(target.y, rest.y + 0.01 * tall, sit), lerp(target.z, 0.046, sit));
      let fp = 0, tuck = 0, held = 0;
      const free = L.fore && (dig > 0.05 || Math.max(sit, eat) > 0.02);
      if (L.fore) {
        target.z -= 0.016 * dig + (lock ? 0 : 0.004 * sniff);
        const dp = t * 26 + (s > 0 ? Math.PI : 0);
        target.z += Math.sin(dp) * 0.02 * dig; target.y += Math.max(0, Math.cos(dp)) * 0.018 * dig;
      }
      const c = (((this.phase + (0.5 - L.off)) % 1) + 1) % 1, center = L.fore ? -0.045 : 0.05, gx = rest.x * (L.fore ? 0.8 : 1.08);
      const stance = c < duty, u = stance ? c / duty : (c - duty) / (1 - duty);
      let gz = 0, gy = rest.y, gp = 0;
      if (mv > 0.01 || gait) {
        if (stance) {
          gz = center - sweep / 2 + sweep * u;
          gp = L.fore ? -0.5 * smooth((u - 0.6) / 0.4) : -0.6 * smooth((u - 0.4) / 0.6);
          if (!L.fore) gy += 0.02 * smooth((u - 0.4) / 0.6);
        } else {
          gz = center + sweep / 2 - sweep * smooth(L.fore ? u : u - 0.3 * run * Math.sin(u * Math.PI)) - (L.fore ? 0 : 0.015) * run * Math.sin(u * Math.PI * 0.8);
          gy = rest.y + (0.016 + 0.022 * run) * this.hopK * (1 - 0.6 * climb) * Math.sin(u * Math.PI) + (!L.fore ? 0.02 * (1 - smooth(u * 2)) : 0.01 * run * Math.sin(u * Math.PI));
          gp = lerp(L.fore ? -0.9 : -0.7, 0.1, smooth(u));
        }
      }
      const peel = L.fore ? 0 : 0.05 * (1 - Math.cos(Math.min(0, gp)));
      if (lock && this.going) {
        if (free) {
          if (!F.free) { F.free = true; F.u = -1; F.down = false; }
        } else {
          if (F.free) {
            F.free = false; F.down = false; F.u = 0; this.toWorld(F, F.lx, F.lz); F.oy = Math.min(0.03, Math.max(0, F.ly - target.y)); stepping++;
          }
          if (gait) {
            if (F.u >= 0) { F.u = -1; F.ox = F.lx - gx; F.oz = F.lz - (gz - peel); F.oy = F.ly - gy; F.at = u; F.wait = stance; F.lifted = true; }
            if (stance && !F.down && !F.wait) { this.toWorld(F, gx, gz); F.down = true; F.lifted = false; stepping--; }
            if (!stance && F.wait) { F.wait = false; F.at = u; F.oz = F.lz - (gz - peel); F.oy = F.ly - gy; }
            if (F.down) {
              const px = this.lx(F), pz = this.lz(F);
              if (stance && Math.abs(pz - gz) < 0.06 && Math.abs(px - gx) < 0.05) { target.set(px, gy, pz - peel); fp = gp; held = this.twist(F); }
              else { F.down = false; stepping++; F.wait = stance; F.lifted = stance; F.at = F.lifted ? u : 0; F.ox = F.lx - (gx); F.oz = F.lz - (gz - peel); F.oy = F.ly - gy; if (!F.lifted) { F.ox = px - gx; F.oz = pz - (center + sweep / 2); F.oy = 0; } }
            }
            if (!F.down) {
              const v = F.wait ? 0 : clamp((u - F.at) / Math.max(0.05, 1 - F.at), 0, 1), w = smooth(v), e = 1 - w;
              const arc = F.lifted ? Math.sin(v * Math.PI) * 0.012 : 0;
              target.set(gx + F.ox * e, Math.max(rest.y * 0.5, gy + F.oy * e + arc), gz - peel + F.oz * e); fp = F.lifted ? gp * w : gp;
            }
          } else {
            const px = F.down ? this.lx(F) : F.lx, pz = F.down ? this.lz(F) : F.lz;
            if (!F.down && F.u < 0) { this.toWorld(F, px, pz); F.oy = F.ly - target.y; F.u = 0; F.wait = false; }
            else if (F.down) {
              const off = Math.hypot(px - target.x, pz - target.z);
              const mate = this.feet[i ^ 1], other = this.feet[(i + 2) % 4];
              if (off > 0.05 || ((off > 0.016 || Math.abs(this.twist(F)) > 0.45) && mate.u < 0 && other.u < 0 && stepping < 2)) { F.down = false; F.u = 0; F.oy = 0; stepping++; }
            }
            if (F.down) { target.x = px; target.z = pz; held = this.twist(F); }
            else {
              F.u += dt / (0.13 / a.tempo);
              const e = smooth(F.u), left = Math.hypot(target.x - this.lx(F), target.z - this.lz(F));
              target.x = lerp(this.lx(F), target.x, e); target.z = lerp(this.lz(F), target.z, e);
              target.y += Math.sin(Math.min(1, F.u) * Math.PI) * Math.min(0.016, 0.004 + left * 0.4) + F.oy * (1 - e);
              if (F.u >= 1) { F.u = -1; F.down = true; this.toWorld(F, target.x, target.z); }
            }
          }
        }
        F.lx = target.x; F.ly = target.y; F.lz = target.z;
      } else {
        if (mv > 0.01) {
          target.x = lerp(target.x, gx, mv);
          target.y = lerp(target.y, gy, mv); target.z = lerp(target.z, gz - peel, mv); fp = gp * mv;
        }
        if (lock) {
          this.toWorld(F, target.x, target.z); F.down = !free && (!gait || stance); F.free = free; F.u = -1; F.wait = false;
          F.ox = F.oz = F.oy = F.at = 0; F.lifted = false; F.lx = target.x; F.ly = target.y; F.lz = target.z;
        }
      }
      target.x *= 1 + 0.35 * climb; target.z += (L.fore ? -0.012 : 0.005) * climb;
      if (L.fore) {
        const hold = Math.max(sit, eat);
        if (hold > 0.01) {
          alt.copy(restSpot); alt.x += s * 0.0115; alt.y += 0.008 * tall - 0.002 * Math.sin(t * 2.1);
          if (groom > 0.01) {
            const g = t * 14 + (s > 0 ? 1.2 : 0), ear = this.overEar, mine = s === this.side;
            tc.set(s * (mine ? lerp(0.02, 0.024, ear) : 0.02), (mine ? lerp(0.1, 0.112, ear) : 0.1) + 0.012 * Math.sin(g), (mine ? lerp(-0.125, -0.108, ear) : -0.125) + 0.014 * Math.cos(g));
            this.point(B.head, tc, td);
            tb.copy(chewSpot); tb.x += s * 0.013; tb.y += -0.016 + 0.004 * Math.sin(g); tb.z += 0.014;
            td.lerp(tb, this.underChin);
            alt.lerp(td, groom * (mine ? 1 : 1 - ear));
          }
          if (eat > 0.01) {
            tc.copy(chewSpot); tc.x += s * 0.013; tc.y += -0.012 + 0.004 * Math.sin(this.spinFood * 3 + s * 1.5); tc.z += 0.012 + 0.003 * Math.cos(this.spinFood * 3 + s * 1.5);
            alt.lerp(tc, eat);
          }
          target.lerp(alt, hold); tuck = hold;
        }
      } else fp = lerp(fp, -0.22 * tall, sit);
      if (L.fore) { polar.subVectors(target, root); const over = polar.length() - (L.l1 + L.l2) * 0.95; if (over > 0) root.addScaledVector(polar.normalize(), Math.min(0.012, over * 0.5)); }
      polar.subVectors(target, root);
      let d = polar.length();
      const maxD = (L.l1 + L.l2) * 0.985, stretch = clamp(d / maxD, 1, L.fore ? 1.25 : 1.15);
      const l1 = L.l1 * stretch, l2 = L.l2 * stretch;
      d = clamp(d, 0.012, (l1 + l2) * 0.995);
      polar.normalize();
      alt.copy(root).addScaledVector(polar, d);
      if (L.fore) td.set(s * (0.25 + 0.6 * climb), -0.2, 1).applyQuaternion(qb.identity().slerp(this.rot[B.chest], 0.7)).add(tc.set(s * 0.1, -0.6 * tuck, 0));
      else td.set(s * (0.15 + 0.6 * climb), 0, -1);
      td.addScaledVector(polar, -td.dot(polar)).normalize();
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      knee.copy(root).addScaledVector(polar, along).addScaledVector(td, out);
      const hint = tb.crossVectors(polar, td);
      hint.normalize();
      this.rot[b0].multiplyQuaternions(frame(ta.subVectors(knee, root), hint, qb), L.inv[0]);
      this.pos[b0 + 1].copy(knee);
      this.rot[b0 + 1].multiplyQuaternions(frame(ta.subVectors(alt, knee), hint, qb), L.inv[1]);
      this.pos[b0 + 2].copy(alt);
      const q = this.rot[b0 + 2];
      rot(q, held - s * (L.fore ? 0.12 : 0.14), fp);
      if (tuck > 0) {
        const clasp = Math.max(eat, groom);
        rot(qa, s * lerp(0.35, 0.45, clasp), lerp(-1.35, 0.6, clasp), s * lerp(-0.3, -1.1, clasp));
        q.slerp(qa, tuck);
      }
      if (climb > 0) q.slerp(rot(qa, -s * 0.5, fp), climb * 0.8);
    }
    const f = this.want.food;
    if (f !== 'none') this.held = f;
    this.shown = this.fresh ? (f === 'none' ? 0 : this.foodSize) : ease(this.shown, f === 'none' ? 0 : this.foodSize, f === 'none' ? 10 : 18, dt);
    this.scale[B.food] = this.shown < 0.02 ? 0 : this.shown;
    const fp3 = this.pos[B.food];
    if (this.held === 'mouth') { fp3.copy(mouth).addScaledVector(dirH, 0.006); rot(this.rot[B.food], 1.4, 0.1, 0).premultiply(this.rot[B.head]); }
    else {
      fp3.addVectors(this.pos[B.armL + 2], this.pos[B.armR + 2]).multiplyScalar(0.5);
      fp3.y += lerp(0.0, 0.012, eat); fp3.z -= 0.012;
      rot(this.rot[B.food], Math.sin(t * 1.3) * 0.8, 0.9 + this.spinFood * this.side, Math.sin(t * 4) * 0.6);
    }
  }

  private tail(dt: number, sit: number, mv: number, run: number, climb: number, sway: number, pitch: number) {
    const a = this.at, t = this.time;
    this.flickT += dt;
    const fl = this.flickT / (0.25 - this.seed * 0.07);
    const throwF = clamp(-this.accel, -15, 18) * 0.035 * (1 - climb);
    for (let i = 0; i < TAIL; i++) {
      const u = i / (TAIL - 1);
      const up = a.tailUp * 2;
      let g = up < 1 ? lerp(T_LOW[i], T_MID[i], up) : lerp(T_MID[i], T_UP[i], up - 1);
      g += 0.05 * Math.sin(t * 1.7 - i * 0.6) * u + this.quirk * u;
      g = lerp(g, T_SIT[i] + this.quirk * 1.5 * u + (a.tailUp - 0.6) * 0.6 * u + 0.04 * Math.sin(t * 1.3 - i), sit);
      const wave = Math.sin(this.phase * Math.PI * 2 - 0.5 - i * 0.8) * (0.16 + 0.5 * u) * (0.7 + 0.3 * run);
      const stream = T_RUN[i] + wave + 0.25 * (1 - run) * (i > 0 ? 1 : 0.3);
      g = lerp(g, lerp(g, stream, 0.55 + 0.45 * run), mv);
      if (i > 0) g += throwF * (0.4 + u);
      g = lerp(g, T_CLIMB[i] + wave * 0.5 * mv, climb);
      const local = fl - i * 0.12;
      if (local > 0 && local < this.flickN) { const env = Math.sin(Math.PI * (local / this.flickN)); g += Math.sin(local * Math.PI * 2) * 0.42 * env * this.flickAmp * (0.3 + u); }
      if (i === 0) g = lerp(g, -pitch, 0.7);
      if (i === 1) g += -clamp(pitch, -0.4, 0.4) * 0.2 * (1 - sit);
      if (this.fresh || dt > 0.2) { this.tailA[i] = g; this.tailV[i] = 0; }
      else {
        const stiff = 1 + 1.2 * run * mv, k = lerp(480, 170, u) * stiff, c = lerp(32, 12, u) * Math.sqrt(stiff), n = Math.ceil(dt / 0.017), h = dt / Math.max(1, n);
        for (let s = 0; s < n; s++) { this.tailV[i] += ((g - this.tailA[i]) * k - this.tailV[i] * c) * h; this.tailA[i] += this.tailV[i] * h; }
      }
      const flickSide = local > 0 && local < this.flickN ? 0.18 * this.side * this.flickAmp * u * Math.sin(local * Math.PI) : 0;
      const yaw = clamp(-a.turn * (0.04 + 0.16 * u), -1.1, 1.1) - sway * 0.3 + this.quirk * u * (1 - mv) + flickSide + 0.1 * Math.sin(t * 0.9 - i * 0.5) * u * (1 - mv);
      if (this.fresh || dt > 0.2) { this.tailY[i] = yaw; this.tailW[i] = 0; }
      else {
        const k = lerp(300, 90, u), c = lerp(26, 10, u), n = Math.ceil(dt / 0.017), h = dt / Math.max(1, n);
        for (let s = 0; s < n; s++) { this.tailW[i] += ((yaw - this.tailY[i]) * k - this.tailW[i] * c) * h; this.tailY[i] += this.tailW[i] * h; }
      }
    }
    const root = this.point(B.pelvis, JOINTS[B.tail], this.pos[B.tail]);
    let prev = root;
    for (let i = 0; i < TAIL; i++) {
      const b = B.tail + i;
      let ang = this.tailA[i];
      const floor = 0.02 + 0.022 * smooth((i + 1) / 3) - 0.012 * climb, segL = J[B.tail + 1].z - J[B.tail].z;
      const minA = Math.asin(clamp((floor - prev.y) / segL, -1, 1));
      if (ang < minA) { ang = minA; this.tailA[i] = ang; if (this.tailV[i] < 0) this.tailV[i] *= -0.2; }
      const q = this.rot[b];
      rot(q, this.tailY[i], -ang);
      if (i < TAIL - 1) prev = this.point(b, JOINTS[b + 1], this.pos[b + 1]);
    }
  }

  point(b: number, p: readonly number[] | Vector3, out: Vector3) {
    const P = p as readonly number[];
    if (Array.isArray(p)) out.set(P[0], P[1], P[2]); else out.copy(p as Vector3);
    return out.sub(J[b]).applyQuaternion(this.rot[b]).add(this.pos[b]);
  }
  private child(b: number, local: Quaternion, par = b - 1) {
    this.point(par, JOINTS[b], this.pos[b]);
    this.rot[b].multiplyQuaternions(this.rot[par], local);
  }
  private setChild(b: number, par: number, abs: Quaternion) {
    this.point(par, JOINTS[b], this.pos[b]);
    this.rot[b].copy(abs);
  }

  write(out: Float32Array, o: number, orient: Quaternion, size: number) {
    const R = this.want.curve, wrapK = R > 0 ? this.at.climb : 0, wc = Math.cos(this.want.slant), ws = Math.sin(this.want.slant);
    for (let b = 0; b < BONES; b++) {
      const s = size * this.scale[b], k = o + b * 8, P = this.pos[b];
      tc.copy(P).multiplyScalar(size);
      qb.copy(this.rot[b]);
      if (wrapK > 0) {
        const across = tc.x * wc + tc.z * ws, ang = clamp((across / R) * wrapK, -1.4, 1.4);
        tc.addScaledVector(WRAP.set(wc, 0, ws), Math.sin(ang) * R - across * wrapK);
        tc.y -= (1 - Math.cos(ang)) * R;
        qb.premultiply(qc.setFromAxisAngle(WRAP.set(-ws, 0, wc), -ang));
      }
      qa.multiplyQuaternions(orient, qb);
      ta.copy(J[b]).applyQuaternion(qa).multiplyScalar(-s);
      tb.copy(tc).applyQuaternion(orient).add(ta);
      out[k] = qa.x; out[k + 1] = qa.y; out[k + 2] = qa.z; out[k + 3] = qa.w;
      out[k + 4] = tb.x; out[k + 5] = tb.y; out[k + 6] = tb.z; out[k + 7] = s;
    }
  }
}
