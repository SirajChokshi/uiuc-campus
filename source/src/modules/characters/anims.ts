import { withIndoor } from './climb/indoor/fit.ts';
import { Quaternion, Vector3 } from 'three/webgpu';
import type { ActionAnim, Anim, IndoorAnim, RideFit } from './api.ts';
import { FLIGHTS } from './motionfx/air.ts';
import { ACTION_CLIPS, MORE_IDLES, getUp } from './motionfx/clips.ts';
import { REACTIONS } from './motionfx/reactions.ts';
import { adaptToIdle } from './motionfx/variety.ts';
import { groundedCopies, hangCopies } from './traverse/grounded.ts';
import { hangPostures, withPostures } from './climb/sit/postures.ts';
import { contacts, type Contacts } from './motionfx/footing.ts';
import { TUMBLE_CLIPS } from './tumble/clips.ts';
import { bakeModest, modestRows } from './animdeform/modest.ts';
import type { TumbleAnim } from './tumble/names.ts';
import type { HomeAnim } from './climb/home/names.ts';
import type { ParadeAnim } from './climb/parade/names.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, SPINE, Rig, foot, fore, hand, shin, sx, thigh, toe, upper } from './rig.ts';

export interface Clip {
  name: string;
  dur: number;
  loop: boolean;
  stride?: number;
  speed?: number;
  fade?: number;
  frames?: number;
  seat?: [number, number];
  door?: [number, number, number];
  held?: Held;
  impact?: number;
  upper?: boolean;
  planted?: boolean;
  pose: (r: Rig, t: number) => void;
}

export interface Held {
  item: string; side: number; offset?: number[]; rotation?: number[];
  flat?: (rig: Rig) => { at: Vector3; along: Vector3; screen: Vector3 };   during?: [number, number]
}

const TAU = Math.PI * 2;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const sin = (t: number, k = 1, ph = 0) => Math.sin(TAU * (t * k + ph));
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const bump = (a: number, b: number, c: number, d: number, x: number) => ease(a, b, x) * (1 - ease(c, d, x));
function keys(k: number[], t: number) {
  const n = k.length - 1, f = clamp(t) * n, i = Math.min(Math.floor(f), n - 1), u = f - i;
  const p0 = k[Math.max(i - 1, 0)], p1 = k[i], p2 = k[i + 1], p3 = k[Math.min(i + 2, n)];
  return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
}

const ankle = (r: Rig) => r.rest[foot(0)].y;
const hipY = (r: Rig) => r.rest[HIPS].y;

function plant(r: Rig, s: number, x: number, z: number, pitch = 0, lift = 0, yaw = -sx(s) * 0.1, splay = 0.1) {
  const h = ankle(r), piv = pitch > 0 ? 0.05 : -0.13;
  const c = Math.cos(pitch), sn = Math.sin(pitch);
  const dy = h, dz = -piv;
  r.leg(s, x, lift + dy * c - dz * sn, z + piv + dy * sn + dz * c, pitch, yaw, splay);
  if (lift > 0.01) { r.rot(toe(s), Math.max(0, -pitch) * clamp(1 - lift / 0.08)); r.fk1(toe(s)); }
}

function stand(r: Rig, width = 0.11, drop = 0.012) {
  r.root.y -= drop;
  r.fk();
  for (const s of [0, 1]) plant(r, s, sx(s) * width, s ? 0.02 : -0.02);
}
function torso(r: Rig, lean: number, turn = 0, tilt = 0) {
  r.bend(SPINE, lean * 0.5, turn * 0.5, tilt * 0.5).bend(CHEST, lean * 0.5, turn * 0.5, tilt * 0.5);
}
function look(r: Rig, down: number, turn = 0, tilt = 0) {
  r.bend(NECK, down * 0.4, turn * 0.4, tilt * 0.4).bend(HEAD, down * 0.6, turn * 0.6, tilt * 0.6);
}
function hang(r: Rig, s: number, fwd = 0.02, out = 0.13, elbow = 0.2) { r.swing(s, fwd, out, elbow, 0.15, 0.2); r.grip(s, 0.15); }
const chestPt = (r: Rig, x: number, y: number, z: number) => r.carry(CHEST, x, y, z);
const headPt = (r: Rig, x: number, y: number, z: number) => r.carry(HEAD, x, y, z);
const dirIn = (r: Rig, b: number, x: number, y: number, z: number) => V(x, y, z).applyQuaternion(r.world[b]);

interface Gait { speed: number; stride: number; duty: number; run: number }

function gait(g: Gait): Clip {
  const { speed, stride, duty, run } = g;
  return {
    name: `gait${speed}`, dur: stride / speed, loop: true, stride, speed, fade: 0.22,
    pose(r, t) {
      const amp = clamp(speed / 1.4, 0.45, 1.15), hard = clamp((speed - 3) / 4.5);
      const reach = stride * duty;
      const mid = duty / 2;
      const bob = Math.cos(TAU * 2 * (t - mid));
      const drop = mix(0.035 + 0.02 * amp, 0.075 + 0.02 * hard, run);
      const bounce = mix(0.018 * amp, -0.032, run);
      const sway = mix(0.022, 0.008, run) * Math.cos(TAU * (t - mid));
      const yawA = mix(0.1, 0.16, run) * amp, turn = -Math.cos(TAU * t) * yawA;
      const roll = mix(0.05, 0.04, run) * Math.cos(TAU * (t - mid));
      const lean = mix(0.04 + 0.04 * amp, 0.16 + 0.16 * hard, run);
      r.root.set(-sway, -drop + bounce * bob, 0);
      r.bend(HIPS, lean * 0.4, turn, roll);
      torso(r, lean * 0.6, -turn * mix(1.9, 2.3, run), -roll * 1.3);
      look(r, -lean * 0.85, turn * mix(0.9, 1.3, run), roll * 0.3);
      r.fk();
      const bias = mix(0.02, 0.1 + 0.06 * hard, run);
      for (const s of [0, 1]) {
        const p = (t + s * 0.5) % 1, x = sx(s) * mix(0.085, 0.06, run);
        const strike = mix(0.3, 0.12, run) * amp, off = mix(-0.75, -0.95, run);
        let z: number, pitch: number, lift = 0;
        if (p < duty) {
          const u = p / duty;
          z = -reach / 2 + reach * u;
          pitch = strike * (1 - ease(0, 0.18, u)) + off * ease(mix(0.6, 0.45, run), 1, u);
        } else {
          const u = (p - duty) / (1 - duty);
          const w = mix(ease(0, 1, u), keys([0, 0.02, 0.2, 0.55, 0.88, 1.04, 1], u), run);
          z = reach / 2 - reach * w;
          const walkLift = keys([0, 0.07, 0.1, 0.07, 0.035, 0], u) * amp;
          const runLift = keys([0, 0.2, 0.33, 0.3, 0.2, 0.1, 0], u) * (0.75 + 0.6 * hard);
          lift = Math.max(0, mix(walkLift, runLift, run));
          pitch = keys([off, off * 0.8, mix(-0.1, -0.6, run), mix(0.1, -0.1, run), strike], u);
        }
        plant(r, s, x, z + bias, pitch, lift, -sx(s) * 0.06, 0.05);
        const sw = -Math.cos(TAU * (p - 0.04));
        const fwd = mix(sw * 0.32 * amp + 0.03, sw * (0.6 + 0.3 * hard) + 0.05, run);
        const elb = mix(0.25 + 0.25 * Math.max(sw, 0) * amp, 1.45 + 0.2 * sw, run);
        r.swing(s, fwd, mix(0.12, 0.14, run), elb, mix(0.15, 0.35, run), 0.2);
        r.grip(s, mix(0.2, 0.55, run));
      }
      r.fk();
    },
  };
}

export function gaitFor(speed: number): Gait {
  const run = speed >= 2.4 ? 1 : 0;
  const stride = run ? 0.9 + 0.46 * speed : 0.55 + 0.6 * speed;
  return { speed, stride, duty: run ? Math.min(0.4, 0.85 / stride) : 0.66 - 0.04 * speed, run };
}
export const GAIT_SPEEDS = [0.5, 0.65, 0.8, 1, 1.2, 1.4, 1.65, 1.95, 2.25, 2.6, 3.1, 3.7, 4.3, 5, 5.8, 6.6, 7.5, 8.6];
export const GAITS: Clip[] = GAIT_SPEEDS.map((v) => gait(gaitFor(v)));

function idle(r: Rig, t: number, shift = 1) {
  const w = sin(t) * shift, br = sin(t, 2);
  r.root.set(0.018 * w, 0.003 * br, 0);
  r.bend(HIPS, 0.02, 0.04 * w, -0.035 * w);
  torso(r, 0.02 + 0.012 * br, -0.03 * w, 0.05 * w);
  look(r, -0.02, 0.25 * sin(t, 1, 0.2) * shift, -0.015 * w);
  for (const s of [0, 1]) { r.shrug(s, 0.012 * br); hang(r, s, 0.02 + 0.02 * sin(t, 1, s * 0.3), 0.13 + 0.01 * br); }
  stand(r);
}

function guard(r: Rig, k = 1) {
  for (const s of [0, 1]) {
    r.arm(s, chestPt(r, sx(s) * 0.13, mix(0.95, 1.36, k), mix(-0.08, -0.27, k)), dirIn(r, CHEST, sx(s) * 0.5, -1, 0.3), dirIn(r, CHEST, -sx(s), 0, 0.3));
    r.grip(s, k);
  }
}

export const SEATS: Record<string, number> = { sit: 0.45, sit_eat: 0.45, sit_drink: 0.45, sit_type: 0.45, sit_read: 0.45, sit_talk: 0.45, sit_table: 0.45, sit_work: 0.45, sit_low: 0.45, drive: 0.47, ride: 0.9, ride_stand: 0 };
const JOINT_OVER: Record<string, number> = { sit: 0.09, sit_eat: 0.09, sit_drink: 0.09, sit_type: 0.09, sit_read: 0.09, sit_talk: 0.09, sit_table: 0.09, sit_work: 0.09, sit_low: 0.09, drive: 0.09, ride: 0.07, ride_stand: 0.87 };

function seatHips(r: Rig, y: number, z: number) {
  r.fk();
  r.root.x -= (r.at[thigh(0)].x + r.at[thigh(1)].x) / 2; r.root.y += y - r.at[thigh(0)].y; r.root.z += z - r.at[thigh(0)].z;
  r.fk();
}
function seated(r: Rig, seat: number, recline: number, feetZ: number, feetY = 0, width = 0.13) {
  r.bend(HIPS, -recline);
  torso(r, 0.08);
  look(r, recline - 0.06);
  seatHips(r, seat + JOINT_OVER.sit, 0.03);
  for (const s of [0, 1]) r.leg(s, sx(s) * width, ankle(r) + feetY, feetZ, feetY > 0.05 ? 0.5 : 0, -sx(s) * 0.08, 0.15);
}

const loop = (name: string, dur: number, pose: Clip['pose'], fade = 0.3): Clip => ({ name, dur, loop: true, pose, fade });
const once = (name: string, dur: number, pose: Clip['pose'], fade = 0.15): Clip => ({ name, dur, loop: false, pose, fade });

const FLOOR_HIP = 0.115;
function floorLeg(r: Rig, s: number, x: number, y: number, z: number, pole: Vector3, pitch: number, yaw: number, roll: number) {
  r.ik(thigh(s), shin(s), foot(s), V(x, y, z), pole, V(0, 0, -1));
  r.setWorld(foot(s), new Quaternion().setFromAxisAngle(V(0, 1, 0), yaw).multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), pitch)).multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), roll)));
  r.fk1(toe(s));
}
const kneesUp = (r: Rig, s: number, x: number, z: number, out: number) => floorLeg(r, s, x, ankle(r), z, V(sx(s) * out, 1, -0.4), 0, -sx(s) * 0.12, 0);
const onKnee = (r: Rig, s: number, dx = 0, dy = 0.1, dz = 0) => r.at[shin(s)].clone().add(V(dx, dy, dz));

const FLOOR_SITS: Clip[] = [
  loop('sit_ground2', 7, (r, t) => {
    r.bend(HIPS, -0.62); torso(r, 0.22 + 0.015 * sin(t, 2)); look(r, 0.38, 0.45 * sin(t, 1, 0.1));
    seatHips(r, FLOOR_HIP, 0.1); r.shrug(0, 0.1, -0.1); r.shrug(1, 0.1, -0.1); r.fk();
    r.leg(0, -0.17, 0.1, -0.68, 1.15, 0.3, 0.4);
    kneesUp(r, 1, 0.17, -0.4, 0.35);
    for (const s of [0, 1]) { r.arm(s, V(sx(s) * 0.27, 0.045, 0.5), V(sx(s) * 0.3, 0, 1), V(0, -1, 0.1), V(sx(s) * 0.5, -0.1, 0.8)); r.grip(s, 0); }
    r.fk();
  }, 0.8),
  loop('sit_ground3', 6, (r, t) => {
    r.bend(HIPS, -0.05); torso(r, 0.16 + 0.015 * sin(t, 2), 0.1 * sin(t)); look(r, 0.02 + 0.05 * sin(t, 3), 0.25 * sin(t, 1, 0.15), 0.04 * sin(t));
    seatHips(r, FLOOR_HIP, 0.05);
    floorLeg(r, 0, 0.1, 0.06, -0.26, V(-1, 0.25, -0.3), -0.15, -2.0, -1.1);
    floorLeg(r, 1, -0.11, 0.08, -0.34, V(1, 0.3, -0.3), -0.15, 1.9, 1.1);
    r.arm(0, onKnee(r, 0, 0.04, 0.1, 0.02), V(-0.8, -0.4, 0.6), V(0, -1, 0)); r.grip(0, 0.2);
    const g = bump(0.2, 0.32, 0.7, 0.82, t);
    r.arm(1, onKnee(r, 1, -0.04, 0.1, 0.02).lerp(chestPt(r, 0.24 + 0.05 * sin(t, 5), 1.15 + 0.05 * sin(t, 6), -0.3), g), V(0.8, -0.5, 0.6), V(-0.6, mix(-1, 0.8, g), -0.1));
    r.grip(1, 0.2 - 0.3 * g); r.fk();
  }, 0.8),
];

function punch(s: number, name: string): Clip {
  return once(name, 0.45, (r, t) => {
    const k = sx(s), hitK = bump(0, 0.27, 0.4, 1, t), on = bump(-0.3, 0.1, 0.8, 1.3, t);
    r.root.set(0, -0.05, -0.08 * hitK);
    r.bend(HIPS, 0.08, k * 0.35 * hitK);
    torso(r, 0.1 + 0.1 * hitK, k * 0.5 * hitK - k * 0.1 * (1 - hitK));
    look(r, -0.12, -k * 0.75 * hitK);
    r.shrug(s, 0.05, 0.25 * hitK);
    r.fk();
    plant(r, 0, -0.14, -0.16, 0, 0, 0.1); plant(r, 1, 0.15, 0.16, -0.15 - 0.2 * hitK, 0, -0.4);
    guard(r, on);
    const from = r.at[hand(s)].clone(), to = V(k * 0.03, 1.4, -0.6);
    r.arm(s, from.lerp(to, hitK), V(k * 0.8, -1, 0.2), V(-k * (1 - hitK) - k * 0.05, -hitK, 0));
    r.grip(s, 1);
    r.fk();
  }, 0.06);
}

const STOCK_BIKE: RideFit = { hand: [0.25, 0.13, -0.44], crank: [0, -0.65, -0.14], crankRadius: 0.155 };
const STOCK_SCOOTER: RideFit = { hand: [0.19, 1.0, -0.17] };

export function rideClip(fit: RideFit, stand = false): Clip {
  const name = stand ? 'ride_stand' : 'ride', base = SEATS[name];
  const at = (s: number, p: readonly number[]) => V(sx(s) * Math.abs(p[0]), base + p[1], p[2]);
  const wrist = (s: number) => at(s, fit.hand).add(V(-sx(s) * 0.01, 0.055, 0.07));
  const radius = fit.crankRadius ?? 0.16, W = [wrist(0), wrist(1)];
  let lean = NaN;
  const body = (r: Rig, L: number, t: number) => {
    r.reset();
    if (stand) {
      const sway = sin(t);
      r.bend(HIPS, L * 0.4, -0.26); torso(r, L * 0.6 + 0.01 * sin(t, 2), 0.2, 0.02 * sway); look(r, -L * 0.9, 0.06);
      seatHips(r, JOINT_OVER.ride_stand + 0.006 * sin(t, 2), 0.05); r.root.x += 0.01 * sway;
    } else {
      r.bend(HIPS, L * 0.5, 0, fit.crank ? 0.03 * sin(t) : 0); torso(r, L * 0.5, fit.crank ? 0.03 * sin(t) : 0); look(r, -L * 0.9);
      seatHips(r, base + JOINT_OVER.ride, 0);
    }
    r.fk();
  };
  return { name, dur: stand || !fit.crank ? 3 : 0.9, loop: true, fade: 0.35, frames: 24, seat: [base, 0], pose(r, t) {
    if (Number.isNaN(lean)) {
      const reach = (r.len(upper(0), fore(0)) + r.len(fore(0), hand(0))) * (stand ? 0.8 : 0.9);
      for (lean = 0.1; lean < 1.1; lean += 0.02) { body(r, lean, 0); if (r.at[upper(1)].distanceTo(W[1]) < reach) break; }
    }
    body(r, lean, t);
    for (const s of [0, 1]) {
      if (stand) r.leg(s, sx(s) * 0.02, ankle(r), s ? 0.2 : -0.08, 0, s ? -0.75 : 0, 0.15);
      else if (fit.crank) {
        const a = TAU * t + s * Math.PI, width = Math.abs(fit.foot?.[0] ?? 0) || 0.14;
        r.leg(s, sx(s) * width, base + fit.crank[1] + ankle(r) + radius * Math.cos(a), fit.crank[2] + 0.09 - radius * Math.sin(a), -0.15 + 0.15 * Math.sin(a), 0, 0.12);
      } else {
        const p = at(s, fit.foot ?? [0.12, -0.5, -0.4]);
        r.leg(s, p.x, p.y + ankle(r), p.z + 0.07, 0, 0, 0.2);
      }
      r.arm(s, W[s], V(sx(s) * 0.8, -0.5, 0.5), V(0, -1, 0.3), V(0, -0.4, -1));
      r.grip(s, 0.8);
    }
    r.fk();
  } };
}

let other: Rig | undefined;
const UP = V(0, 1, 0), turn = new Quaternion();
function board(r: Rig, k: number) {
  const o = (other ??= new Rig(r.rest.flatMap((p) => p.toArray()))).reset();
  idle(o, 0);
  CLIPS.drive.pose(r, 0);
  for (let i = 0; i < NB; i++) r.local[i].copy(o.local[i].slerp(r.local[i], k));
  const swing = Math.sin(Math.PI * k);
  r.local[HIPS].premultiply(turn.setFromAxisAngle(UP, -0.8 * swing));
  r.root.lerpVectors(o.root, r.root, k); r.root.x -= 0.95 * (1 - k);
  r.fk();
}

export const CLIPS: Record<Exclude<Anim, 'walk' | 'run' | 'sprint' | ActionAnim | TumbleAnim | IndoorAnim | HomeAnim | ParadeAnim>, Clip> = {
  idle: loop('idle', 6, (r, t) => idle(r, t)),

  jump: once('jump', 0.7, (r, t) => {
    const up = ease(0, 0.25, t), tuck = ease(0.15, 0.7, t);
    r.root.y = mix(-0.08, 0.02, up);
    r.bend(HIPS, 0.1); torso(r, mix(0.2, 0.05, up)); look(r, -0.12);
    r.fk();
    r.leg(0, -0.11, mix(0.12, 0.42, tuck), mix(0.05, -0.12, tuck), -0.5);
    r.leg(1, 0.11, mix(0.14, 0.24, tuck), mix(0.12, 0.22, tuck), -0.7);
    for (const s of [0, 1]) { r.swing(s, mix(-0.3, s ? 0.5 : 0.9, up), mix(0.2, 0.55, up), mix(0.4, 0.9, up), 0.2); r.grip(s, 0.1); }
    r.fk();
  }, 0.12),

  fall: loop('fall', 0.8, (r, t) => {
    r.bend(HIPS, 0.05); torso(r, -0.05, 0.1 * sin(t)); look(r, 0.1);
    r.fk();
    for (const s of [0, 1]) {
      const k = sin(t, 1, s * 0.5);
      r.leg(s, sx(s) * 0.14, 0.2 + 0.1 * k + (s ? 0 : 0.08), -0.05 - 0.15 * k, -0.6);
      r.swing(s, 0.35 * k, 1.9 + 0.25 * sin(t, 1, s * 0.5 + 0.25), 0.6, -0.8);
      r.grip(s, -0.2);
    }
    r.fk();
  }, 0.25),

  sit: { ...loop('sit', 6, (r, t) => {
    seated(r, SEATS.sit, 0.08, -0.45);
    torso(r, 0.1 + 0.012 * sin(t, 2)); look(r, 0, 0.3 * sin(t, 1, 0.1));
    r.fk();
    for (const s of [0, 1]) {
      const k = r.at[shin(s)], h = r.at[thigh(s)];
      const p = h.clone().lerp(k, 0.62); p.y += 0.1;
      r.arm(s, p, V(sx(s) * 0.6, -0.3, 1), V(0, -1, 0), V(-sx(s) * 0.2, -0.2, -1));
      r.grip(s, 0.2);
    }
    r.fk();
  }, 0.45), seat: [SEATS.sit, 0] },

  sit_ground: loop('sit_ground', 6, (r, t) => {
    r.bend(HIPS, -0.32); torso(r, 0.5 + 0.015 * sin(t, 2), 0.06 * sin(t)); look(r, -0.2, 0.35 * sin(t));
    seatHips(r, FLOOR_HIP, 0.1);
    for (const s of [0, 1]) {
      kneesUp(r, s, sx(s) * 0.16, s ? -0.36 : -0.4, 0.3);
      r.shrug(s, 0, 0.12); r.fk();
      r.arm(s, onKnee(r, s, -sx(s) * 0.1, 0.03, -0.13 - s * 0.03), V(sx(s) * 1, -0.2, 0.5), V(-sx(s) * 0.3, -0.6, 0.7), V(-sx(s), -0.5, -0.3));
      r.grip(s, 0.25);
    }
    r.fk();
  }, 0.8),

  car_enter: { name: 'car_enter', dur: 1.8, loop: false, fade: 0.25, frames: 54, door: [-0.95, 0, 0], pose: (r, t) => board(r, ease(0, 1, t)) },
  car_exit: { name: 'car_exit', dur: 1.6, loop: false, fade: 0.25, frames: 48, door: [-0.95, 0, 0], pose: (r, t) => board(r, ease(1, 0, t)) },

  jump_land: once('jump_land', 0.5, (r, t) => {
    const k = bump(-0.3, 0.2, 0.25, 1, t);
    torso(r, 0.4 * k); look(r, -0.25 * k);
    for (const s of [0, 1]) hang(r, s, 0.02 + 0.4 * k, 0.13 + 0.25 * k, 0.2 + 0.5 * k);
    stand(r, 0.13, 0.012 + 0.22 * k);
  }, 0.1),

  drive: { ...loop('drive', 4, (r, t) => {
    const y = SEATS.drive;
    seated(r, y, 0.3, -0.7, y - 0.2, 0.14);
    look(r, 0.22, 0.12 * sin(t));
    r.fk();
    const a = 0.12 * sin(t, 1, 0.3);
    for (const s of [0, 1]) {
      r.arm(s, V(sx(s) * 0.18 * Math.cos(a), y + 0.42 + sx(s) * 0.18 * Math.sin(a), -0.38), V(sx(s) * 0.7, -1, 0.2), V(-sx(s), -0.3, -0.3), V(0, 0.4, -1));
      r.grip(s, 0.9);
    }
    r.fk();
  }, 0.4), seat: [SEATS.drive, 0] },

  ride: rideClip(STOCK_BIKE),
  ride_stand: rideClip(STOCK_SCOOTER, true),

  punch: punch(1, 'punch'),
  hit: once('hit', 0.5, (r, t) => {
    const k = bump(0, 0.18, 0.25, 1, t);
    r.root.set(0.03 * k, -0.04 * k, 0.1 * k);
    r.bend(HIPS, -0.08 * k, 0.15 * k); torso(r, -0.3 * k, 0.35 * k, 0.1 * k); look(r, -0.35 * k, 0.4 * k, 0.15 * k);
    r.rot(JAW, -0.2 * k);
    for (const s of [0, 1]) { r.swing(s, 0.05 + 0.5 * k, 0.13 + 0.35 * k, 0.2 + 0.8 * k, 0.2); r.grip(s, 0.2); }
    r.root.y -= 0.012; r.fk();
    plant(r, 0, -0.12, -0.08); plant(r, 1, 0.13, 0.05 + 0.15 * k);
  }, 0.06),

  down: once('down', 1.1, (r, t) => {
    const buckle = ease(0, 0.4, t), fallK = ease(0.15, 0.75, t), settle = bump(0.72, 0.8, 0.82, 1, t);
    const a = fallK * Math.PI / 2 * 0.98;
    r.root.set(0, mix(0, 0.13 - hipY(r), ease(0.1, 0.75, t)) - 0.15 * buckle * (1 - fallK) + 0.03 * settle, 0.45 * fallK);
    r.rot(HIPS, a, 0, 0.05 * fallK);
    torso(r, 0.3 * buckle * (1 - fallK) - 0.03 * fallK, 0.1 * fallK);
    look(r, 0.35 * buckle * (1 - fallK) + 0.08 * fallK, 0.6 * ease(0.6, 1, t));
    r.rot(JAW, -0.12 * fallK);
    for (const s of [0, 1]) {
      r.rot(thigh(s), mix(0.1 + 0.6 * buckle, s ? 0.35 : 0.05, fallK), 0, sx(s) * 0.15 * fallK);
      r.rot(shin(s), -mix(0.2 + 0.9 * buckle, s ? 0.6 : 0.08, fallK));
      r.rot(foot(s), -0.5 * fallK);
      r.swing(s, mix(0.9 * buckle + 0.1, -0.05, fallK), mix(0.3, s ? 1.1 : 0.7, fallK), mix(0.4, s ? 0.9 : 0.3, fallK), -1.2 * fallK);
      r.grip(s, 0);
    }
    r.fk();
    r.root.y += Math.max(0, 0.04 - Math.min(...r.at.map((p) => p.y)));
    r.fk();
  }, 0.12),

  wave: loop('wave', 1.2, (r, t) => {
    idle(r, t, 0.3);
    look(r, -0.05, -0.1, -0.05); r.shrug(1, 0.12); r.fk();
    const w = sin(t, 2);
    r.arm(1, chestPt(r, 0.42 + 0.08 * w, 1.62, -0.12), V(1, -1, 0.1), V(0, 0, -1), V(0.3 * w + 0.1, 1, 0));
    r.grip(1, -0.35); r.fk();
  }),

  talk: loop('talk', 4, (r, t) => {
    idle(r, t, 0.6);
    torso(r, 0.04, 0.08 * sin(t)); look(r, 0.05 * sin(t, 5) + 0.02, 0.12 * sin(t, 2), 0.05 * sin(t, 1, 0.3));
    r.rot(JAW, -0.13 * Math.max(0, sin(t, 13) * 0.6 + sin(t, 7) * 0.5) * bump(0, 0.05, 0.8, 0.9, t));
    r.fk();
    for (const s of [0, 1]) {
      const g = s ? 0.75 + 0.25 * sin(t, 2) : 0.3 + 0.5 * bump(0.3, 0.45, 0.6, 0.75, t);
      const lo = chestPt(r, sx(s) * 0.24, 0.92, -0.06), hi = chestPt(r, sx(s) * (0.2 + 0.06 * sin(t, 3, s * 0.4)), 1.12 + 0.05 * sin(t, 4, s * 0.2), -0.33);
      r.arm(s, lo.lerp(hi, g), V(sx(s) * 0.5, -1, 0.6), V(-sx(s) * 0.6, 0.8 * g, -0.2));
      r.grip(s, -0.1);
    }
    r.fk();
  }),

  drink: { ...loop('drink', 4, (r, t) => {
    idle(r, t, 0.4);
    const k = bump(0.2, 0.4, 0.58, 0.78, t), sip = bump(0.34, 0.45, 0.55, 0.65, t);
    look(r, 0.12 - 0.4 * sip); r.fk();
    const lo = chestPt(r, 0.16, 1.08, -0.24), hi = headPt(r, 0.075, 1.455, -0.25);
    r.arm(1, lo.lerp(hi, k), V(0.6, -1, 0.2), V(-1, 0.1, 0.1 * k), V(-0.35 - 0.3 * k, 0.05 + 0.6 * sip, -1 + 0.4 * sip));
    r.grip(1, 0.6); r.fk();
  }), held: { item: 'cup', side: 1 } },

  phone: { held: { item: 'phone', side: 1 }, ...loop('phone', 5, (r, t) => {
    idle(r, t, 0.5);
    look(r, 0.5 + 0.03 * sin(t, 2), 0.05 * sin(t)); r.fk();
    r.arm(1, chestPt(r, 0.07, 1.13, -0.27), V(0.5, -1, 0.4), V(-0.3, 0.8, 0.5), V(-0.4, 0.5, -0.8));
    r.grip(1, 0.35);
    r.arm(0, chestPt(r, -0.1, 1.1 + 0.01 * sin(t, 6), -0.27), V(-0.5, -1, 0.4), V(0.6, -0.5, 0.3), V(0.6, 0.4, -0.7));
    r.grip(0, 0.4); r.fk();
  }) },

  cheer: loop('cheer', 1.2, (r, t) => {
    const b = Math.abs(Math.sin(TAU * t));
    r.root.y = -0.07 + 0.07 * b;
    torso(r, -0.06 * b, 0.1 * sin(t)); look(r, -0.2); r.rot(JAW, -0.25 - 0.1 * b);
    for (const s of [0, 1]) r.shrug(s, 0.2);
    stand(r, 0.15, 0.01);
    for (const s of [0, 1]) {
      const k = 0.5 + 0.5 * sin(t, 2, s * 0.15);
      r.arm(s, chestPt(r, sx(s) * (0.3 + 0.06 * k), 1.68 + 0.16 * k, -0.1), V(sx(s), -0.6, -0.2), V(-sx(s) * 0.3, 0, -1), V(sx(s) * 0.2, 1, 0));
      r.grip(s, 1);
    }
    r.fk();
  }, 0.2),

  cower: loop('cower', 1.6, (r, t) => {
    const sh = 0.006 * sin(t, 9);
    r.root.set(sh, -0.42, 0.12);
    r.bend(HIPS, 0.35); torso(r, 0.55 + 0.02 * sin(t, 2)); look(r, 0.25, 0.3);
    for (const s of [0, 1]) r.shrug(s, 0.15, 0.15);
    r.fk();
    for (const s of [0, 1]) {
      plant(r, s, sx(s) * 0.17, -0.02, -0.25, 0, -sx(s) * 0.2, 0.35);
      r.arm(s, headPt(r, sx(s) * 0.1, 1.66 + sh, -0.17), dirIn(r, CHEST, sx(s) * 0.3, -1, -0.6), dirIn(r, HEAD, -sx(s) * 0.5, 0, 1), dirIn(r, HEAD, -sx(s) * 0.6, 1, 0.2));
      r.grip(s, 0.1);
    }
    r.fk();
  }, 0.2),

  interact: loop('interact', 1.4, (r, t) => {
    idle(r, t, 0.2);
    const k = bump(0, 0.3, 0.65, 1, t), press = bump(0.38, 0.46, 0.5, 0.58, t);
    torso(r, 0.12 * k, 0.2 * k); look(r, 0.2 * k, -0.15 * k); r.shrug(1, 0, 0.15 * k); r.fk();
    const lo = V(0.25, 0.9, -0.06), hi = V(0.12, 1.15, -0.44 - 0.05 * press);
    r.arm(1, lo.lerp(hi, k), V(0.6, -1, 0.4), V(-0.6, -0.8 * k - 0.1, 0), V(-0.1, mix(-1, -0.1, k), -1));
    r.grip(1, 0.2 + 0.3 * press); r.fk();
  }, 0.2),
};

export interface Baked { clip: Clip; start: number; frames: number; feet?: Contacts }
export const ALL_CLIPS: Clip[] = [...Object.values(CLIPS), punch(0, 'punch2'), ...FLOOR_SITS, ...Object.values(ACTION_CLIPS), ...Object.values(REACTIONS), ...FLIGHTS, getUp(CLIPS.down.pose), ...MORE_IDLES, ...GAITS];

export function bakeClips(rig: Rig, clips = ALL_CLIPS, spare = 0) {
  clips = withIndoor(clips, rig);
  const table: Baked[] = [], seen = new Map<Clip['pose'], Baked>();
  let rows = 0;
  const idle = clips.find((c) => c.name === 'idle');
  if (idle && idle !== CLIPS.idle) clips = clips.map((c) => (Object.values(ACTION_CLIPS).includes(c) ? adaptToIdle(c, idle, rig) : c));
  const copies = groundedCopies(clips, rig);
  if (copies.length) clips = [...clips, ...copies];
  const { clips: seated, copies: postures } = withPostures(clips);
  clips = seated;
  for (const clip of clips) {
    const same = seen.get(clip.pose);
    if (same) { table.push({ ...same, clip }); continue; }
    const frames = clip.frames ?? Math.max(2, Math.round(clip.dur * (clip.stride ? 36 : clip.dur > 3 ? 12 : 30)));
    const b = { clip, start: rows, frames };
    table.push(b); seen.set(clip.pose, b);
    rows += frames + 1;
  }
  const modest = spare ? modestRows(table) : 0;
  rows += modest;
  const used = rows;
  rows += spare + 1;
  const data = new Float32Array(rows * NB * 8), write = ({ clip, start, frames }: Baked) => {
    const shift = V(0, 0, 0), to = SEATS[clip.name] ?? (clip.door && clip.seat ? SEATS.drive : undefined), door = clip.name.startsWith('car_enter') ? 1 : 0;
    if (to !== undefined) {
      rig.reset(); clip.pose(rig, clip.door ? door : 0); rig.fk();
      const h = rig.at[thigh(0)], [y, z] = clip.seat ?? [h.y - JOINT_OVER[clip.name], h.z];
      shift.set(0, to - y, -z);
    }
    for (let f = 0; f <= frames; f++) {
      rig.reset();
      clip.pose(rig, clip.loop && f === frames ? 0 : f / frames);
      if (clip.door) { rig.root.addScaledVector(shift, ease(0.25, 0.7, door ? f / frames : 1 - f / frames)); }
      else rig.root.add(shift);
      rig.fk();
      rig.write(data, (start + f) * NB * 8);
    }
  };
  for (const b of seen.values()) write(b);
  if (modest) bakeModest(table, used - modest, write);
  for (const b of table) if (b.clip.stride) b.feet = contacts(rig, data, b);
  let next = used;
  const add = (clip: Clip): Baked | null => {
    const frames = clip.frames ?? 24;
    if (next + frames + 1 > rows - 1) return null;
    const b = { clip, start: next, frames }; next += frames + 1; write(b);
    return b;
  };
  return { table, data, rows, add, set: { clips: hangPostures(table, hangCopies(table, new Map(table.filter((b) => !b.clip.stride).map((b) => [b.clip.name, b])), copies), postures), gaits: table.filter((b) => b.clip.stride).sort((a, b) => a.clip.speed! - b.clip.speed!) } };
}

ALL_CLIPS.push(...TUMBLE_CLIPS);
