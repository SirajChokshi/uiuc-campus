import * as THREE from 'three/webgpu';
import { helmOfCar } from '../../../vehicles/cabinfit/helm.ts';
import type { CabinHelm } from '../../cabinfit/types.ts';
import { Spring, bump, clamp, damp, ramp, wrap } from '../gait/kit.ts';
import { Limb, stir } from '../fight/limb.ts';
import { ArmGoal, type Layer } from '../types.ts';
import { DriverArm } from './arm.ts';
import { handset } from './grip.ts';
import { TURN, ratioFor, turnFor } from './hands.ts';
import { holdWheel, type RimHold } from './hold.ts';
import { rimOf, type Part, type Rim, type Wheel } from './rim.ts';
import { tubeOf } from './rimfit.ts';
import { Steering } from './steer.ts';

const HOME = 0.25, LOW = -0.1, HIGH = 1.0;
const LOCK = 0.72;
const EDGE = 0.9, HIGHEST = 0.58;
const RISE = 0.35, GLIDE = 10;
const SPARE = 0.1;
const WRAP = -0.3;
const HOLD: RimHold = { wrap: WRAP, roll: 0.5, slant: 0.3, swing: 0.3, least: 0.84, most: 0.9 };

type Helm = CabinHelm & { ratio?: number; held?: number };
interface Lean { pitch: number; roll: number; heave: number }
interface Handling { lateral?: number; drift?: number }
interface Sprung extends Partial<Lean> { steer?: number; braking?: boolean; handling?: Handling; model?: { lods?: Part[][]; stream?: { state: string } } }

const V = () => new THREE.Vector3();
const g = new ArmGoal(), H = new Steering(), M = new THREE.Matrix4(), L = new THREE.Matrix4(), inv = new THREE.Matrix4();
const mid = V(), axis = V(), right = V(), up = V(), out = V(), tan = V(), at = V(), tmp = V(), eye = V(), pole = V(), near = V(), seat = V();
const A = new Limb(), wq = new THREE.Quaternion(), R3 = new THREE.Matrix4();
const arm = new DriverArm(), sway = V(), mAt = V(), mOut = V(), mTan = V(), mAxis = V(), mHub = V(), mEye = V(), spot = V(), eases = new Float32Array(5);
const cAt = V(), cAxis = V();
let cR = 0.18;
const jolt = new Spring();
let held: Helm | null = null, range = 0, lastSpeed = 0, rise = 1, waited = false, of: unknown = null;
let tube = 0.017, road = 0, effort = 0, lastHeave = 0;
let rim: Rim | null = null, rimFor: Wheel | null = null, rimIn: unknown = null, framed = false;

const rims = new WeakMap<object, { w: Wheel; rim: Rim | null; tube: number }>();
function find(w: Wheel, parts: Part[] | undefined, from?: string) {
  const same = w === rimFor && parts === rimIn;
  if (same && !parts) return false;
  rimFor = w; rimIn = parts;
  if (!parts) { rim = rimOf(undefined, w, from); tube = rim?.tube ?? 0.017; }
  else {
    let k = rims.get(parts);
    if (!k || k.w !== w) { const r = rimOf(parts, w, from); rims.set(parts, (k = { w, rim: r, tube: r ? (from === 'own' ? tubeOf(parts, r) : r.tube) : 0.017 })); }
    rim = k.rim; tube = k.tube;
  }
  return !same;
}

function release() { framed = false; of = null; waited = false; letGo(); }
function letGo() {
  if (!held) return;
  held.ratio = undefined; held.held = undefined; held.range = range; held = null;
}
function none() { letGo(); waited = true; of = null; }

function lean(o: THREE.Matrix4, b: Partial<Lean>) {
  const p = b.pitch ?? 0, r = b.roll ?? 0, h = b.heave ?? 0;
  return o.set(1, -r, 0, 0.4 * r, r, 1, -p, h, 0, p, 1, -0.4 * p, 0, 0, 0, 1);
}

function depth(a: number, r: number, down: number, half: number) {
  tmp.copy(mid).addScaledVector(out.copy(right).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)), r)
  const y = tmp.y - eye.y, z = eye.z - tmp.z, c = Math.cos(down), s = Math.sin(down);
  return -(y * c + z * s) / Math.max(0.05, z * c - y * s) / half;
}

function frame(r: number, down: number, half: number) {
  let home = HOME;
  while (home < HIGHEST && depth(home, r, down, half) > EDGE) home += 0.04;
  home = Math.min(home, HIGHEST);
  let low = Math.max(LOW, home - 0.5);
  while (low < home - 0.25 && depth(low, r, down, half) > 1.1) low += 0.04;
  const hi = Math.min(Math.max(HIGH, home + 0.4), Math.PI / 2 - 0.09 / r);
  H.fit(home, low, Math.max(hi, home + 0.3));
}

const wander = (t: number, p: number) => Math.sin(t * 1.3 + p) * 0.5 + Math.sin(t * 2.9 + p * 1.7) * 0.3 + Math.sin(t * 0.53 + p * 2.3) * 0.2;

function fidget(s: number, t: number, load: number) {
  const p = t + s * 5.1, cycle = 2.6 + s * 0.7, n = Math.floor(p / cycle), u = p - n * cycle;
  const down = (n + s) % 2 === 0, calm = 1 - load * 0.8;
  for (let i = 0; i < 4; i++) {
    const k = down ? i : 3 - i;
    const ripple = bump((u - 0.6 - k * 0.09) / 0.45);
    eases[i] = clamp((0.08 + 0.08 * wander(p * 0.8, i * 1.3 + s) + ripple * 0.9) * calm, 0, 1);
  }
  eases[4] = clamp((0.1 + 0.1 * wander(p * 0.6, 9 + s) + bump((u - 1.5) / 0.6) * 0.9) * calm, 0, 1);
}

const layer: Layer = {
  stop: release,
  pose(f, k) {
    const v = f.player.vehicle, on = f.view === 'drive', c = on ? f.cabin : null, D = on && v ? f.driver : null;
    const w = D ? D.wheel : c?.space?.wheel, b = v as unknown as Sprung | null;
    if (!on) { release(); return; }
    if (f.fresh) { waited = false; of = null; }
    if (!w) { none(); f.showArms = false; return; }
    let changed: boolean;
    if (D?.wheel && v) {
      const m = b!.model, st = m?.stream?.state;
      const parts = m?.lods?.[0];
      changed = find(w, parts, D.wheelFrom);
      if (!rim && (st === 'loading' || st === 'idle')) rim = rimOf(undefined, w);
      M.multiplyMatrices(v.object.matrixWorld, lean(L, D.lean ?? b!));
    } else {
      changed = find(w, undefined);
      M.multiplyMatrices(f.character.object.matrixWorld, c!.toBody);
    }
    if (!rim) { none(); f.showArms = false; return; }
    if (changed) framed = false;
    const from = D?.wheelFrom, helm: Helm | null = (from ? (from === 'fixed' || !v ? null : helmOfCar(v)) : c?.helm as Helm | undefined) ?? null;
    if (helm !== held) { letGo(); if (helm) { held = helm; range = helm.range; } }
    const steer = v?.steer ?? c?.steer ?? 0;
    const turned = helm ? (D ? D.turned : helm.turned) : !c && D ? D.turned : 0;

    const start = of !== (v ?? c);
    if (start) {
      of = v ?? c; rise = waited ? 0 : 1; waited = false;
      cAt.set(rim.at[0], rim.at[1], rim.at[2]); cAxis.set(rim.axis[0], rim.axis[1], rim.axis[2]).normalize(); cR = rim.r;
    } else {
      tmp.set(rim.at[0], rim.at[1], rim.at[2]);
      const e = cAt.distanceToSquared(tmp) > 0.09 ? 1 : damp(GLIDE, f.dt);
      cAt.lerp(tmp, e); cAxis.lerp(tmp.set(rim.axis[0], rim.axis[1], rim.axis[2]), e).normalize(); cR += (rim.r - cR) * e;
      rise = Math.min(1, rise + f.dt / RISE);
    }
    mid.copy(cAt); axis.copy(cAxis);
    right.set(1, 0, 0); right.addScaledVector(axis, -right.dot(axis)).normalize();
    up.crossVectors(axis, right);
    inv.copy(M).invert(); eye.copy(f.eye).applyMatrix4(inv);

    if (!framed || start) {
      const e = M.elements, ahead = Math.abs(wrap(f.yaw - Math.atan2(e[8], e[10]))) < 0.25;
      if (ahead) { frame(rim.r, clamp(-f.pitch - Math.asin(clamp(e[9], -1, 1)), -0.1, 0.3), Math.tan((f.camera.fov * Math.PI) / 360)); framed = true; }
      else if (start) H.fit(HOME, LOW, HIGH);
    }
    const speed = Math.abs(v?.speed ?? 0), dt = f.dt, t = f.time, heave = D?.lean?.heave ?? b?.heave ?? 0;
    const flat = ramp(0.6, 0.85, axis.y);
    if (start) { H.reset(turned); jolt.reset(); lastSpeed = speed; lastHeave = heave; road = ramp(1, 20, speed); effort = 0; }
    H.live = !!helm;
    if (helm) {
      const most = Math.min(LOCK, Math.max(0.4, H.hi - H.home - 0.03)) * (1 - 0.4 * ramp(8, 28, speed)) * (1 - 0.15 * flat);
      road += (ramp(1, 20, speed) - road) * damp(4, dt);
      const hd: Handling | undefined = b?.handling ?? c?.carrier?.handling;
      const work = Math.max(clamp(Math.abs(hd?.lateral ?? 0) / 9, 0, 1), b?.braking && speed > 3 ? 0.6 : 0, clamp(hd?.drift ?? 0, 0, 1));
      effort += (work - effort) * damp(6, dt);
      H.drive(turnFor(steer, most), dt);
      const buzz = (Math.sin(t * 31) * 0.5 + Math.sin(t * 47.3 + 1) * 0.3 + Math.sin(t * 13.1) * 0.4) * 0.008 + wander(t * 0.7, 3) * 0.015;
      helm.held = H.angle + buzz * road;
      helm.range = TURN; helm.ratio = ratioFor(steer, most);
    } else H.follow(turned, dt);
    if (dt > 0) {
      jolt.v += clamp((speed - lastSpeed) / dt, -15, 15) * dt * 0.03 + clamp((heave - lastHeave) / dt, -1, 1) * dt * 0.5;
      lastSpeed = speed; lastHeave = heave;
      jolt.step(0, 12, 0.6, dt);
    }

    if (!c) f.showBody = false;
    if (start) seat.copy(eye); else seat.lerp(eye, damp(4, f.dt));
    const low = 1 - ramp(0, 1, rise);
    f.ownShoulders = true;
    wq.setFromRotationMatrix(R3.extractRotation(M));
    A.size(f.arms); arm.upper = f.arms.upper; arm.lower = f.arms.fore;
    const radius = rim.tube, set = handset(f.arms), grips = set?.fit(rim.r, tube);
    for (let s = 0; s < 2; s++) {
      const x = s ? 1 : -1, h = H.h[s], a = s ? h : Math.PI - h, lift = H.lift[s], cs = Math.cos(a), sn = Math.sin(a);
      out.copy(right).multiplyScalar(cs).addScaledVector(up, sn);
      at.copy(mid).addScaledVector(out, cR + lift * 0.018).addScaledVector(axis, lift * 0.04);
      if (low > 0) at.addScaledVector(up, -0.3 * low).addScaledVector(axis, 0.1 * low);
      tan.copy(right).multiplyScalar(-sn * x).addScaledVector(up, cs * x);
      g.reset(); g.weight = 1;
      g.shape = g.shape2 = 'grip'; g.radius = radius;
      const open = Math.max(H.open[s], low * 0.7);
      if (set && grips) {
        const F = set.fingers[s], live = helm ? 1 : 0, shake = road * 0.005;
        mAt.set(at.x * x, at.y, at.z); mOut.set(out.x * x, out.y, out.z); mTan.set(tan.x * x, tan.y, tan.z);
        mAxis.set(axis.x * x, axis.y, axis.z); mHub.set(mid.x * x, mid.y, mid.z); mEye.set(seat.x * x, seat.y, seat.z);
        sway.set(live * (wander(t * 0.5, s * 3) * 0.012 + Math.sin(t * 23 + s) * shake),
          live * (jolt.x * 0.6 + wander(t * 0.6, s * 5 + 1) * 0.01 + Math.sin(t * 29 + s * 2) * shake + lift * 0.03), 0);
        arm.lay(grips, F.grip, mAt, mOut, mTan, mAxis, mHub, mEye, sway, -(h - H.home) * SPARE, flat * 0.25);
        fidget(s, t, Math.max(H.load[s], effort));
        g.digits = F.set(open, eases).pose;
        A.S.set(arm.S.x * x, arm.S.y, arm.S.z); A.W.set(arm.W.x * x, arm.W.y, arm.W.z); A.pole.set(arm.pole.x * x, arm.pole.y, arm.pole.z);
        A.q.copy(arm.q); if (!s) A.q.set(A.q.x, -A.q.y, -A.q.z, A.q.w);
        spot.copy(f.arms.hold(s, 'grip', radius).at).applyQuaternion(A.q).add(A.W).applyMatrix4(M);
        A.S.applyMatrix4(M); A.W.applyMatrix4(M); A.pole.transformDirection(M); A.q.premultiply(wq);
        A.write(g, f.shoulders[s], spot);
      } else {
        near.set(seat.x + x * 0.24, seat.y - 0.27 + jolt.x * 0.3, seat.z + 0.05);
        pole.set(x * 0.7, -1 + jolt.x * 3, 0.2);
        HOLD.wrap = WRAP + flat * 0.5; HOLD.roll = 0.5 + flat * 0.4;
        holdWheel(A, s, f.arms.hold(s, 'grip', radius), at, tan, out, axis, near, pole, HOLD);
        A.S.applyMatrix4(M); A.W.applyMatrix4(M); A.pole.transformDirection(M); A.q.premultiply(wq);
        A.write(g, f.shoulders[s]);
        if (open > 0) { g.shape2 = 'relaxed'; g.mix = open * 0.5; }
        stir(g.curl, s, t, 0.16, 0.1);
      }
      k.put(s, g);
    }
  },
};
export default layer;
