import { Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { addBend, arm, bump, clamp, ease, inHead, mix, sin, V } from '../../motionfx/pose.ts';
import { CHEST, HEAD, NECK, SPINE, hand, sx, thigh, type Rig } from '../../rig.ts';
import { isIndoor, isSeatActivity, type IndoorAnim, type IndoorPose } from './names.ts';

const SEAT = 0.45, TABLE = 0.75, COUNTER = 0.9;
const REST = TABLE + 0.035;

type Refined = Exclude<IndoorAnim, IndoorPose>;
const SHAPE: Record<Refined, [number, number]> = {
  sit_eat: [6, 54], sit_drink: [6, 54], sit_type: [4.8, 60], sit_read: [6, 48], sit_talk: [6, 54], work_scoop: [2.4, 32], work_stir: [2.4, 32],
};
const POSED: Record<IndoorPose, number> = { sit_table: 12, sit_work: 20, sit_low: 20 };

export function withIndoor(clips: Clip[], rig: Rig): Clip[] {
  if (!clips.some((c) => isIndoor(c.name))) return clips;
  return clips.map((c) => (!isIndoor(c.name) ? c : c.name in POSED ? posed(c, c.name as IndoorPose, rig) : refine(c, c.name as Refined, rig)));
}

function posed(c: Clip, name: IndoorPose, rig: Rig): Clip {
  rig.reset(); c.pose(rig, 0); rig.fk();
  const [y, z] = c.seat ?? [rig.at[thigh(0)].y - 0.09, rig.at[thigh(0)].z];
  const dy = SEAT - y, dz = -z;
  return { ...c, frames: POSED[name], loop: true, fade: 0.45, held: undefined, planted: false, seat: [SEAT, 0], pose(r, t) {
    c.pose(r, t); r.root.y += dy; r.root.z += dz; r.fk();
  } };
}

const mouthOf = (r: Rig, x = 0, y = 0, z = 0) => r.carry(HEAD, x, r.rest[HEAD].y - 0.04 + y, r.rest[HEAD].z - 0.1 + z);
const elbow = (s: number) => V(sx(s) * 0.8, -0.7, 0.3);

function flat(r: Rig, s: number, at: Vector3, grip = 0.25, k = 1) {
  arm(r, s, k, at, elbow(s), V(-sx(s) * 0.15, -1, 0), V(-sx(s) * 0.35, -0.12, -1), grip);
}

function refine(c: Clip, name: Refined, rig: Rig): Clip {
  const seated = isSeatActivity(name);
  rig.reset(); c.pose(rig, 0); rig.fk();
  const [y, z] = c.seat ?? [rig.at[thigh(0)].y - 0.09, rig.at[thigh(0)].z];
  const dy = seated ? SEAT - y : 0, dz = seated ? -z : 0;
  const src = (r: Rig, u: number) => { c.pose(r, u); r.root.y += dy; r.root.z += dz; r.fk(); };
  let lo = Infinity, hi = -Infinity;
  const base = [V(0, 0, 0), V(0, 0, 0)];
  for (let i = 0; i < 30; i++) {
    rig.reset(); src(rig, i / 30);
    lo = Math.min(lo, rig.at[hand(1)].y); hi = Math.max(hi, rig.at[hand(1)].y);
    for (const s of [0, 1]) base[s].addScaledVector(rig.at[hand(s)], 1 / 30);
  }
  rig.reset(); src(rig, 0);
  const start = [rig.at[hand(0)].clone(), rig.at[hand(1)].clone()];
  const [dur, frames] = SHAPE[name];
  const pose = (r: Rig, t: number) => {
    if (!seated) { src(r, t); work(r, name, t); r.fk(); return; }
    const pass = t < 0.5 ? 0 : 1, u = (t * 2) % 1;
    src(r, u);
    const L = r.at[hand(0)].clone(), R = r.at[hand(1)].clone();
    const lift = clamp((R.y - lo) / Math.max(0.05, hi - lo));
    const drift = sin(t, 1);
    switch (name) {
      case 'sit_eat': eat(r, t, u, pass, lift); break;
      case 'sit_drink': drink(r, t, u, pass, lift); break;
      case 'sit_type': type(r, t, L, R, base); break;
      case 'sit_read': read(r, t, u, pass); break;
      case 'sit_talk': talk(r, t, u, pass, L, R, start, drift); break;
      default: { const never: never = name; throw new Error(`unknown ${never}`); }
    }
    r.fk();
  };
  return { ...c, dur, frames, loop: true, fade: 0.45, held: undefined, planted: !seated, seat: seated ? [SEAT, 0] : undefined, pose };
}

function lean(r: Rig, fwd: number, turn = 0, tilt = 0) {
  addBend(r, SPINE, fwd * 0.5, turn * 0.5, tilt * 0.5); addBend(r, CHEST, fwd * 0.5, turn * 0.5, tilt * 0.5);
}
function head(r: Rig, down: number, turn = 0, tilt = 0) {
  addBend(r, NECK, down * 0.4, turn * 0.4, tilt * 0.4); addBend(r, HEAD, down * 0.6, turn * 0.6, tilt * 0.6);
}

function eat(r: Rig, t: number, u: number, pass: number, lift: number) {
  const bite = pass ? ease(0.35, 0.9, lift) : ease(0.15, 0.85, lift);
  const chew = bump(0.55, 0.65, 0.85, 0.95, u);
  lean(r, 0.06 * bite + 0.03 * (1 - bite), pass ? 0.08 * chew : 0);
  head(r, 0.12 * (1 - bite) - 0.05 * bite + 0.02 * chew * sin(u, 8), (pass ? 0.3 : -0.1) * chew);
  r.fk();
  flat(r, 0, V(-0.14 + 0.015 * sin(t, 1), REST, -0.4 + 0.01 * sin(t, 2)));
  const plate = V(0.08 + 0.02 * sin(u, 3), REST + 0.03, -0.43);
  const mouth = mouthOf(r, 0.06, -0.07, -0.08);
  const at = plate.lerp(mouth, bite);
  at.z -= 0.03 * Math.sin(Math.PI * bite);
  const palm = V(-0.3, -1, 0).lerp(inHead(r, -0.5, 0.5, 0.7), bite);
  const point = V(-0.4, -0.3, -1).lerp(inHead(r, -0.5, 0.6, 0.5), bite);
  arm(r, 1, 1, at, V(0.6, -1, 0.1), palm, point, 0.6);
}

function drink(r: Rig, t: number, u: number, pass: number, lift: number) {
  const sip = pass ? 0.3 * ease(0.2, 1, lift) : ease(0.2, 0.9, lift);
  const tip = ease(0.7, 1, sip);
  lean(r, -0.04 * sip);
  head(r, -0.16 * tip, pass ? 0.3 * bump(0.1, 0.4, 0.6, 0.9, u) : 0);
  r.fk();
  flat(r, 0, V(-0.15, REST, -0.38 + 0.01 * sin(t, 1)));
  const cup = V(0.17, REST + 0.04, -0.4);
  const mouth = mouthOf(r, 0.07, -0.09, -0.07);
  const at = cup.lerp(mouth, sip);
  const palm = V(-1, 0, 0.1).lerp(inHead(r, -1, 0.1, 0.3), sip);
  const point = V(-0.3, 0.05, -1).lerp(inHead(r, -0.6, 0.35 + 0.3 * tip, -0.7 + 0.3 * tip), sip);
  arm(r, 1, 1, at, V(0.6, -1, 0.2), palm, point, 0.8);
}

function type(r: Rig, t: number, L: Vector3, R: Vector3, base: Vector3[]) {
  const busy = bump(0.02, 0.08, 0.5, 0.56, t) + bump(0.8, 0.85, 0.95, 1, t);
  const think = bump(0.54, 0.62, 0.72, 0.8, t);
  lean(r, 0.05 + 0.02 * busy - 0.05 * think, 0.05 * think);
  head(r, 0.18 - 0.1 * think, 0.08 * sin(t, 1) + 0.1 * think);
  r.fk();
  for (const s of [0, 1]) {
    const src = s ? R : L, d = src.clone().sub(base[s]).multiplyScalar(0.8);
    const beat = sin(t, 15, s * 0.5);
    const tap = Math.max(0, beat) * 0.02 * busy;
    const at = V(sx(s) * 0.1 + d.x + 0.015 * sin(t, 6, s * 0.3) * busy, REST + 0.02 + tap, -0.4 + d.z);
    if (s && think > 0) {
      const chin = mouthOf(r, 0.05, -0.13, -0.04);
      arm(r, 1, 1, at.lerp(chin, think), elbow(1).lerp(V(0.3, -1, -0.2), think),
        V(-0.15, -1, 0).lerp(inHead(r, -0.3, 0.3, 1), think), V(-0.35, -0.12, -1).lerp(inHead(r, -0.4, 1, 0.2), think), mix(0.2, 0.6, think));
    } else flat(r, s, at, 0.2 + 0.2 * Math.max(0, sin(t, 15, s * 0.5 + 0.25)) * busy);
  }
}

function read(r: Rig, t: number, u: number, pass: number) {
  const turn = pass ? 0 : bump(0.55, 0.68, 0.8, 0.92, u);
  const prop = pass ? bump(0.08, 0.3, 0.7, 0.92, u) : 0;
  const scan = sin(u, 2) * 0.06;
  lean(r, 0.08 + 0.03 * prop, 0, -0.04 * prop);
  head(r, 0.26 + 0.04 * sin(u, 1), scan, -0.08 * prop);
  r.fk();
  const left = V(-0.15, REST, -0.4 + 0.01 * sin(t, 2));
  if (prop > 0) {
    const cheek = mouthOf(r, -0.08, -0.08, -0.02);
    arm(r, 0, 1, left.lerp(cheek, prop), elbow(0).lerp(V(-0.3, -1, -0.3), prop),
      V(0.15, -1, 0).lerp(inHead(r, 1, 0.2, 0.3), prop), V(0.35, -0.12, -1).lerp(inHead(r, 0.1, 1, 0.2), prop), mix(0.2, 0.4, prop));
  } else flat(r, 0, left, 0.2);
  const k = ease(0.6, 0.85, u);
  const at = V(mix(0.15, 0.02, pass ? 0 : k * (1 - ease(0.85, 0.95, u))), REST + 0.07 * turn, -0.4 - 0.03 * turn);
  arm(r, 1, 1, at, elbow(1), V(-0.15, -1, 0).lerp(V(-1, -0.2, 0), turn), V(-0.35, -0.12, -1), mix(0.2, 0.5, turn));
}

function talk(r: Rig, t: number, u: number, pass: number, L: Vector3, R: Vector3, start: Vector3[], drift: number) {
  const speak = pass ? 0.45 : 1;
  const nod = pass ? bump(0.2, 0.3, 0.5, 0.6, u) * sin(u, 6) : 0;
  lean(r, 0.04 + 0.03 * drift, 0.1 * sin(t, 1));
  head(r, -0.06 + 0.1 * nod, 0.15 * sin(t, 1, 0.2));
  r.fk();
  for (const s of [0, 1]) {
    const d = (s ? R : L).clone().sub(start[s]).multiplyScalar(speak);
    const up = clamp(d.y / 0.1);
    const at = V(sx(s) * 0.15 + d.x, REST + Math.min(0.2, Math.max(0, d.y) * 1.3), -0.38 + d.z);
    arm(r, s, 1, at, elbow(s), V(-sx(s) * 0.15, -1, 0).lerp(V(-sx(s) * 0.8, 0.4, -0.2), up), V(-sx(s) * 0.35, -0.12, -1).lerp(V(-sx(s) * 0.2, 0.5, -1), up), mix(0.25, 0.15, up));
  }
}

function work(r: Rig, name: IndoorAnim, t: number) {
  head(r, 0.15);
  r.fk();
  flat(r, 0, V(-0.18, COUNTER + 0.04, -0.36), 0.3);
  if (name === 'work_stir') {
    const a = t * Math.PI * 6;
    arm(r, 1, 1, V(0.08 + 0.06 * Math.cos(a), COUNTER + 0.2, -0.4 + 0.06 * Math.sin(a)), elbow(1), V(-1, 0, 0), V(-0.2, -0.3, -1), 0.8);
  } else {
    const R = r.at[hand(1)];
    const over = bump(0.15, 0.45, 0.6, 0.9, t), dip = bump(0, 0.08, 0.12, 0.25, t), tip = bump(0.4, 0.5, 0.58, 0.7, t);
    const at = V(mix(0.2, -0.02, over), COUNTER + 0.16 - 0.06 * dip + 0.05 * Math.sin(Math.PI * over), -0.42 + (R.z + 0.3) * 0.2);
    arm(r, 1, 1, at, elbow(1), V(-0.8, -0.6, 0).lerp(V(0.2, -1, 0), tip), V(-0.3, -0.5, -1), 0.8);
  }
}
