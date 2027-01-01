import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { Vehicle } from '../../vehicles/api.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, foot, shin, sx, thigh, upper } from '../rig.ts';

interface Fall { t: number; total: number; speed: number; hard: boolean; done: boolean }

export type Landing = 'run' | 'roll' | 'sprawl';

interface Dive {
  landing: Landing;
  car: Vehicle;
  fall: Fall;
  seat: Vector3;
  side: number;
  after: number;
  live: () => boolean;
  off: Vector3 | null;
}

const W = NB * 8;
const DIVE = 0.32;
const OUT = 0.45;
const LEAP = 0.55;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const dives = new WeakMap<object, Dive>();
let base: Rig | null = null, mine: Rig | null = null;
const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
const q = new Quaternion(), q2 = new Quaternion(), seat = new Vector3(), hip = new Vector3();

export function diveOut(body: Object3D, car: Vehicle, fall: Fall, door: number, side: number, landing: Landing, live: () => boolean) {
  dives.delete(body);
  const s = car.cabin?.seats[0]?.at ?? car.seat;
  if (!s || !car.object || car.kind === 'bike' || car.kind === 'scooter') return false;
  const x = (door || -1) * Math.abs(s.x);
  dives.set(body, { landing, car, fall, seat: new Vector3(x, s.y, s.z), side: side || -1, after: 0, live, off: null });
  return true;
}

export const endDive = (body: Object3D) => { dives.delete(body); };

export const turnsAt = (speed: number, landing: Landing) => (landing === 'run' ? 0 : landing === 'roll' ? 1 : speed < 22 ? 2 : 3);

export function drawDive(joints: ArrayLike<number>, body: Object3D, poses: Float32Array, row: number, size: number, turn: number, lift: number, dt: number) {
  const d = dives.get(body);
  if (!d) return;
  if (!body.visible) { dives.delete(body); return; }
  const f = d.fall;
  if (!d.live()) d.after += Math.max(dt, 1e-3);
  const run = d.landing === 'run', sprawl = d.landing === 'sprawl';
  if (d.after >= OUT || (run && f.t >= LEAP)) { dives.delete(body); return; }

  const A = (base ??= new Rig(joints)).read(poses, row), R = (mine ??= new Rig(joints)).reset();
  const t = Math.min(f.t, f.total), k = size || 1;
  const e = body.matrixWorld.elements, facing = Math.atan2(e[8], e[10]) + turn;

  const out = ease(0, DIVE, t);
  if (!d.off) {
    d.car.object.updateWorldMatrix(true, false);
    d.off = d.seat.clone().applyMatrix4(d.car.object.matrixWorld).sub(seat.set(e[12], e[13], e[14]));
    if (d.off.length() > 4) { dives.delete(body); return; }
  }
  seat.copy(d.off); seat.y -= lift;
  seat.applyAxisAngle(UP, -facing).divideScalar(k);
  seat.y += 0.1;

  const turns = turnsAt(f.speed, d.landing), from = DIVE * 0.7, span = Math.max(0.3, f.total - from);
  const u = clamp((t - from) / span);
  const r0 = sprawl ? u : clamp(u / 0.8), rolled = 1 - (1 - r0) ** 1.6;
  const seated = 1 - ease(0.02, DIVE, t);
  const down = run ? 0 : ease(DIVE * 0.5, DIVE + 0.15, t);
  const up = sprawl || run ? 0 : ease(0, 1, clamp((t - f.total + 0.35 + d.after) / (OUT + 0.35)));
  const loose = down * (1 - up);
  const ph = t * (6 + f.speed * 0.2);

  const yaw = wrap(d.car.yaw - facing) * (1 - ease(0.03, DIVE + 0.1, t));
  const fall = ease(0.02, DIVE * 0.9, t) * (1 - up);
  const lie = (run ? 0.35 * (1 - ease(DIVE, LEAP, t)) : 1.45) * fall;
  const spin = turns * Math.PI * 2 * rolled;
  q.setFromAxisAngle(UP, yaw + d.side * 0.25 * fall);
  q.multiply(q2.setFromAxisAngle(Z, -d.side * lie));
  q.multiply(q2.setFromAxisAngle(X, -0.35 * fall));
  q.multiply(q2.setFromAxisAngle(UP, d.side * spin));
  R.local[HIPS].copy(q);

  const curl = (turns ? 0.45 : 0.3) * loose;
  R.bend(SPINE, curl * 0.5, 0.12 * Math.sin(ph * 0.7) * loose, 0);
  R.bend(CHEST, curl * 0.5, -0.18 * Math.sin(ph * 0.9) * loose, 0.12 * Math.sin(ph) * loose);
  R.bend(NECK, 0.25 * loose, 0.2 * Math.sin(ph * 0.6) * loose, 0);
  R.bend(HEAD, 0.3 * loose, -d.side * 0.5 * seated + 0.25 * Math.sin(ph * 0.5) * loose, 0);

  for (const s of [0, 1]) {
    const w = Math.sin(ph + s * 2.4), v = Math.cos(ph * 1.3 + s * 1.7);
    const tuck = turns ? 1.0 : 0.6;
    const crouch = Math.sin(Math.PI * up);
    const knee = mix(mix(0.1 + 1.1 * crouch, tuck + 0.35 * w, loose), 1.45, seated);
    const fold = mix(mix(0.2 + 1.4 * crouch, (turns ? 1.2 : 0.8) + 0.35 * v, loose), 1.3, seated);
    R.rot(thigh(s), knee, 0, sx(s) * (0.08 + 0.2 * loose * (0.5 + 0.5 * v)));
    R.rot(shin(s), -fold);
    R.rot(foot(s), -0.35 * loose);
    const reach = turns ? 1.0 + 0.4 * v : 1.6 + 0.3 * v;
    R.swing(s, mix(mix(0.1, reach, loose), 0.9, seated), 0.15 + 0.45 * loose * (0.6 + 0.4 * w) + 0.3 * (1 - seated) * (1 - down), mix(mix(0.2, 1.1 + 0.4 * w, loose), 0.6, seated), 0.3);
    R.grip(s, -0.1);
  }
  R.root.set(0, 0, 0);
  R.fk();

  let trunk = Infinity;
  for (let i = 0; i <= HEAD; i++) trunk = Math.min(trunk, R.at[i].y - (i === HEAD ? 0.14 : 0.13));
  const ground = R.at[HIPS].y - trunk;
  const stand = mix(A.at[HIPS].y, R.rest[HIPS].y * 0.85, down);
  hip.set(0, mix(stand, ground, down * (1 - up)), 0);
  hip.lerp(seat, 1 - out);
  hip.y += 0.15 * Math.sin(Math.PI * out);
  R.root.add(hip.sub(R.at[HIPS]));
  R.fk();
  if (down > 0) keepUp(R, down);

  const w = run ? 1 - ease(DIVE * 0.6, LEAP, t) : 1 - ease(sprawl ? 0 : OUT * 0.5, OUT, d.after);
  A.blend(R, w).fk();
  let lo = 0;
  for (let i = 0; i < NB; i++) lo = Math.min(lo, A.at[i].y - 0.03);
  if (lo < 0 && out >= 1 && !run) { A.root.y -= lo; A.fk(); }
  A.write(poses, row * W);
}

const end = new Vector3();
function keepUp(R: Rig, k: number) {
  for (const s of [0, 1]) for (const a of [thigh(s), upper(s)]) {
    const tip = R.at[a + 2], mid = R.at[a + 1];
    if (tip.y >= 0.06 && mid.y >= 0.06) continue;
    end.copy(tip); end.y = Math.max(end.y, mix(tip.y, 0.08, k));
    if (mid.y < 0.06) end.y += (0.06 - mid.y) * k;
    R.reach(a, end);
    R.fk1(a + 3);
  }
}
