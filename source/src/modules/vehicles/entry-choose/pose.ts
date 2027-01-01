import { Vector3, type Object3D } from 'three/webgpu';
import { SEATS } from '../../characters/anims.ts';
import { depth } from '../../characters/cabinfit/fit.ts';
import type { Occupant } from '../../characters/cabinfit/occupant.ts';
import type { CabinHold } from '../../characters/cabinfit/types.ts';
import { Stage, W, arm, bend, clamp, facing, hipsAt, leg, look, mix, place, rigs, spin, swing, torso, turned, wrap } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { HEAD, HIPS, SPINE, CHEST, NECK, clav, foot, fore, hand, shin, sx, thigh, upper, type Rig } from '../../characters/rig.ts';
import { onLeaf } from './cab.ts';
import { bump, ease, STAND, type Foot, type Plant } from './path.ts';
import { truckClimbOf, type TruckClimb } from './truck.ts';

const S = new Stage();
let R: Rig, B: Rig, from: Rig, kept: Rig;
let fromK = 1, keptK = 1, seen: TruckClimb | null = null, shown: TruckClimb | null = null, had = false, blending = false, since = 0, took = false;

const V = () => new Vector3();
const p = V(), q = V(), pole = V(), palm = V(), feet = [V(), V()];
const F: Foot = { out: 0, y: 0, z: 0, face: 0, air: 0 };
const sw = { out: 0, z: 0 };

let c: TruckClimb, side = -1;
const at = (o: Vector3, out: number, y: number, z: number) => S.v(o, out * side, y, z);
const yawOf = (face: number) => side * face;
const limb = (f: number) => (side < 0 ? f : 1 - f);

function rescale(r: Rig, k: number) {
  if (Math.abs(k - S.s) < 1e-4) return r;
  r.root.add(r.rest[0]).multiplyScalar(k / S.s).sub(r.rest[0]);
  return r.fk();
}

function hold(r: Rig, s: number, w: number, to: Vector3, yaw: number, grip = 0.8) {
  if (w <= 0.002) return;
  const sh = r.at[upper(s)], L = (r.len(upper(s), fore(s)) + r.len(fore(s), hand(s)));
  const far = to.distanceTo(sh) / L;
  arm(r, s, w * (1 - ease(1.1, 1.5, far)), to, turned(pole, sx(s) * 0.5, -1, 0.2, yaw), grip, turned(palm, -sx(s), -0.2, -0.4, yaw));
}

function pose(r: Rig, a: Animator, poses: Float32Array, roof: number) {
  const C = c.course, cab = c.cab, u = c.u, b = c.now, up = c.entering;
  const yaw = yawOf(b.face), ankle = r.rest[foot(0)].y;
  r.read(poses, a.standing().start);
  const tall = r.at[HIPS].y;
  for (const i of [HIPS, SPINE, CHEST, NECK, HEAD, clav(0), clav(1)]) r.local[i].identity();
  at(p, b.out, b.y, b.z);
  p.y += tall - S.u(STAND);
  hipsAt(r, p.x, p.y, p.z);
  spin(r, yaw);
  bend(r, HIPS, b.lean * 0.5, 0, b.tilt * 0.5);
  torso(r, b.lean * 0.5, side * b.twist, b.tilt * 0.5);
  look(r, b.look - b.lean * 0.5, side * b.gaze);
  r.fk();

  const H = r.at[HEAD], inside = 1 - ease(cab.skin - 0.05, cab.skin + 0.3, H.x * S.s * side);
  const over = (H.y + 0.17 - S.u(roof)) * inside;
  if (over > 0) {
    torso(r, clamp(over * 2, 0, 0.35)); r.fk();
    const left = (H.y + 0.17 - S.u(roof)) * inside;
    if (left > 0) { r.root.y -= Math.min(left, 0.25); r.fk(); }
  }

  const yaws = [0, 0], air = [0, 0], L = (r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0))) * 0.97;
  let drop = 0;
  for (let f = 0; f < 2; f++) {
    const s = limb(f);
    C.foot(f, u, F);
    at(feet[s], F.out, F.y, F.z); feet[s].y += ankle;
    yaws[s] = yawOf(F.face) - sx(s) * 0.08; air[s] = F.air;
    const h = r.at[thigh(s)], dx = feet[s].x - h.x, dz = feet[s].z - h.z;
    const need = h.y - feet[s].y - Math.sqrt(Math.max(0.05, L * L - dx * dx - dz * dz));
    drop = Math.max(drop, Math.min(need, 0.18) * (1 - ease(0, 1, F.air)));
  }
  if (drop > 0) { r.root.y -= drop; r.fk(); }
  for (let s = 0; s < 2; s++) {
    const h = r.at[thigh(s)], high = clamp(1 - (h.y - feet[s].y) / L);
    turned(pole, sx(s) * (0.12 + 0.15 * high), 0.3, -1, yaw + wrap(yaws[s] - yaw) * 0.5);
    leg(r, s, feet[s], yaws[s], -0.3 * air[s], pole);
    const k = r.at[shin(s)], deep = cab.skin + 0.02 - k.x * S.s * side, low = 1 - ease(cab.sill - 0.12, cab.sill + 0.04, k.y * S.s);
    const push = ease(-0.06, 0.14, deep) * low * ease(cab.skin, cab.skin + 0.15, h.x * S.s * side);
    if (push > 0) {
      pole.x += side * push * 0.9; pole.z -= push * 0.8;
      leg(r, s, feet[s], yaws[s], -0.3 * air[s], pole);
    }
  }

  const front = limb(0), rear = limb(1), g = bump(C.grip[0], C.grip[1], C.grip[2], C.grip[3], u);
  const busy = bump(0.05, C.open ? 0.4 : 0.25, 0.8, 1, u);
  for (let s = 0; s < 2; s++) swing(r, s, busy, 0.2 + 0.15 * busy, 0.14, 0.4 + 0.3 * busy);
  const shY = (r.at[upper(0)].y) * S.s;
  const grabY = clamp(shY - 0.1, cab.sill + 0.35, Math.min(roof - 0.3, cab.seat.y + 0.7));
  if (up) {
    const pull = C.open ? 0 : bump(0, 0.09, 0.17, 0.3, u), who = cab.slides ? front : rear;
    if (pull > 0) { onLeaf(cab, cab.handle.out + 0.06, cab.handle.z, sw); hold(r, who, pull, at(q, sw.out, cab.handle.y, sw.z), yaw); }
    hold(r, rear, g, at(q, cab.skin - 0.04, grabY, Math.min(cab.z1 - 0.02, b.z + 0.24)), yaw);
    const wheel = ease(0.4, 0.58, u);
    at(q, cab.skin - 0.08, grabY - 0.05, Math.max(cab.z0 + 0.12, b.z - 0.32));
    q.lerp(at(p, cab.seat.out + 0.17, cab.seat.y + 0.3, cab.seat.z - 0.4), wheel);
    hold(r, front, g, q, yaw);
  } else {
    const push = bump(0.0, 0.06, 0.14, 0.26, u);
    onLeaf(cab, cab.skin - 0.12, mix(cab.z0, cab.z1, 0.7), sw);
    hold(r, front, push, at(q, sw.out, cab.seat.y + 0.35, sw.z), yaw, 0.5);
    hold(r, front, g, at(q, cab.skin - 0.02, grabY, cab.z1 - 0.02), yaw);
    hold(r, rear, g * (1 - ease(0.36, 0.48, u)), at(q, cab.seat.out + 0.17, cab.seat.y + 0.3, cab.seat.z - 0.4), yaw);
    const hop = bump(0.52, 0.64, 0.8, 1, u);
    for (let s = 0; s < 2; s++) swing(r, s, hop, 0.4, 0.3, 0.5);
  }
  r.fk();
}

export function truckPose(fitted: boolean, body: Object3D, a: Animator, joints: ArrayLike<number>, poses: Float32Array, out: Float32Array, row: number, turn: number, cabin: Occupant | null) {
  const now = truckClimbOf(body);
  if (!now) return fitted;
  if (!R) [R, B, from, kept] = rigs(joints, 4);
  c = now; side = c.cab.side;
  const size = a.size > 0 ? a.size : 1;
  S.set(c.v.object, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
  if (seen !== c) {
    seen = c; blending = c.turned && !!shown && shown.v === c.v; since = c.u; had = blending; took = false;
    if (blending) { from.copy(kept); fromK = keptK; }
  }
  if (c.phase === 'walk') {
    S.take(from.read(out, row)); fromK = S.s; had = true;
    return fitted;
  }
  S.take(B.read(out, row));
  const C = c.course, u = c.u;
  if (c.theft && !took) {
    had = false;
    if (c.freed) {
      took = true;
      if (shown === c && c.drawn) { from.copy(kept); fromK = keptK; had = blending = true; }
    }
  }
  if (!c.entering && c.phase !== 'clip') {
    if (shown !== c) return fitted;
    B.blend(rescale(R.copy(kept), keptK), 1 - ease(0, 1, c.settleShare));
    S.put(B).write(out, row * W);
    return true;
  }
  const space = (cabin as unknown as { hold?: CabinHold | null } | null)?.hold?.space;
  const top = space && !space.open ? depth(space.top, 0, 0.1) + c.cab.seat.y : Infinity;
  const sat = C.seated(u);
  if (fitted) {
    if (c.across) { B.root.x += S.u(-c.across * (1 - ease(0, 1, c.over))); B.fk(); }
  } else {
    const d = a.clip('drive');
    if (d) place(B.read(poses, d.start), S.u(c.cab.seat.out * side + (c.across ? c.across * ease(0, 1, c.over) : 0)), S.u(c.cab.seat.y - SEATS.drive), S.u(c.cab.seat.z));
  }
  if (c.across && sat >= 1) {
    const lift = Math.sin(Math.PI * c.over);
    B.root.y += 0.08 * lift; torso(B, 0.25 * lift); B.fk();
  }
  if (sat >= 1 && !blending) R.copy(B).fk();
  else {
    pose(R, a, poses, Number.isFinite(top) ? Math.min(c.cab.roof, Math.max(top, c.cab.roof - 0.1)) : c.cab.roof);
    if (sat > 0) R.blend(B, sat);
    const k = !had ? 0 : blending ? 1 - ease(0, c.easing, c.ran) : 1 - ease(since, since + 0.16, u);
    if (k > 0) R.blend(rescale(B.copy(from), fromK), k);
    R.fk();
  }
  if (!c.held || !c.drawn) { kept.copy(R); keptK = S.s; shown = c; }
  S.put(R).write(out, row * W);
  return true;
}

export function drawnClimb(fitted: boolean, body: Object3D, a: Animator, out: Float32Array, row: number) {
  const now = truckClimbOf(body);
  if (!fitted || !now?.held || now !== seen || now.phase !== 'clip') return fitted;
  const size = a.size > 0 ? a.size : 1, sd = now.cab.side, g = now.course.stand.y;
  S.set(now.v.object, body, size, a.pivot * (1 - size), 0);
  S.take(kept.read(out, row)); keptK = S.s; shown = now;
  const H = kept.at[HIPS], tall = (kept.rest[HIPS].y) * size;
  const d = (now.drawn ??= { out: 0, y: 0, z: 0, face: 0, feet: [{ out: 0, y: 0, z: 0, face: 0 }, { out: 0, y: 0, z: 0, face: 0 }] });
  d.out = H.x * size * sd; d.y = H.y * size - (tall - STAND); d.z = H.z * size; d.face = facing(kept) * sd;
  for (let f = 0; f < 2; f++) {
    const s = sd < 0 ? f : 1 - f, A = kept.at[foot(s)], o: Plant = d.feet![f];
    o.out = A.x * size * sd; o.y = Math.max(g, (A.y - kept.rest[foot(s)].y) * size); o.z = A.z * size;
    o.face = facing(kept, foot(s)) * sd;
  }
  return fitted;
}
