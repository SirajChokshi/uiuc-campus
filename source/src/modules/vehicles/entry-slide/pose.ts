import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { Baked } from '../../characters/anims.ts';
import { depth, reflect } from '../../characters/cabinfit/fit.ts';
import type { Occupant } from '../../characters/cabinfit/occupant.ts';
import type { CabinHold, CabinSpace } from '../../characters/cabinfit/types.ts';
import { Stage, W, arm, bend, bump, clamp, ease, look, mix, rigs, spin, torso } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, foot, fore, hand, shin, sx, thigh, toe, upper, type Rig } from '../../characters/rig.ts';
import { tornOff } from '../entry-cover/torn.ts';
import { slideOf, travelled, type Slide } from './slide.ts';

export const TAKE = 'car_slide_across';
const LIFT = 0.12;
const CROWN = 0.17;

const S = new Stage();
let R: Rig, A: Rig, B: Rig, E: Rig;
const V = () => new Vector3();
const p0 = V(), p1 = V(), pole = V(), palm = V(), crown = V();
const feet = [V(), V()], grips = [V(), V()];
const soles = [new Quaternion(), new Quaternion()], wrists = [new Quaternion(), new Quaternion()];

function handTo(r: Rig, s: number, to: Vector3, w: number) {
  if (w <= 0.002) return;
  const h = hand(s), sh = r.at[upper(s)], L = (r.len(upper(s), fore(s)) + r.len(fore(s), h)) * 0.96;
  p1.subVectors(to, sh);
  if (p1.length() > L) p1.setLength(L);
  p1.add(sh).lerp(r.at[h], 1 - w);
  r.reach(upper(s), p1, -0.05);
  r.turnTo(h, wrists[s]);
}

function legTo(r: Rig, s: number, to: Vector3) {
  r.reach(thigh(s), to, 0.03);
  r.turnTo(foot(s), soles[s]);
  r.fk1(toe(s));
}

function roofOf(c: CabinSpace | null, sl: Slide) {
  if (!c || c.open) return Infinity;
  const top = depth(c.top, 0, 0.1);
  return Number.isFinite(top) ? S.u(sl.home.y + top) : Infinity;
}
const crownOf = (r: Rig) => r.carry(HEAD, 0, r.rest[HEAD].y + CROWN, r.rest[HEAD].z - 0.02, crown).y;

function duck(r: Rig, roof: number, w: number, most: number) {
  let over = (crownOf(r) - roof) * w;
  if (over <= 0) return;
  torso(r, clamp(over * 2.2, 0, 0.35));
  r.fk();
  over = (crownOf(r) - roof) * w;
  if (over > 0) { r.root.y -= Math.min(over, most); r.fk(); }
}

function climbOver(r: Rig, sl: Slide, roof: number, sat: number) {
  const u = sl.u, k = sl.k, dir = -Math.sign(sl.by), left = -dir, span = S.u(Math.abs(sl.by));
  const lead = dir < 0 ? 0 : 1, trail = 1 - lead;
  const toHome = dir * span * (1 - k), toFar = -dir * span * k, seatY = S.u(sl.home.y), homeX = S.u(sl.home.x);
  for (let s = 0; s < 2; s++) {
    feet[s].copy(r.at[foot(s)]); soles[s].copy(r.world[foot(s)]);
    grips[s].copy(r.at[hand(s)]); wrists[s].copy(r.world[hand(s)]);
  }
  const lift = S.u(LIFT);
  const up = bump(0.08, 0.36, 0.62, 0.9, u), over = bump(0.06, 0.34, 0.64, 0.94, u), tug = sl.leaf && tornOff(sl.v, sl.leaf.id) ? 0 : bump(0, 0.1, 0.16, 0.34, u);

  r.root.y += lift * up - 0.015 * bump(0.84, 0.92, 0.92, 1, u);
  r.root.z -= 0.07 * over;
  spin(r, left * 0.3 * over);
  bend(r, HIPS, 0.1 * over, 0, dir * 0.08 * over);
  torso(r, 0.3 * over + 0.06 * sat * (1 - over), left * 0.3 * over - left * 0.22 * tug, dir * 0.14 * over - dir * 0.1 * tug);
  look(r, 0.12 * over, left * 0.55 * bump(0.02, 0.16, 0.4, 0.7, u) - left * 0.4 * tug);
  r.fk();
  duck(r, roof, over, lift);

  for (let s = 0; s < 2; s++) {
    const first = s === lead, a = first ? 0.04 : 0.16, b = first ? 0.78 : 0.94;
    const t = mix(k, ease(a, b, u), 0.4), arc = Math.sin(Math.PI * clamp((u - a) / (b - a)));
    const f = p0.copy(feet[s]);
    f.x += toFar + dir * span * t + dir * 0.06 * arc;
    f.y += clamp(seatY - 0.08 - f.y, 0.14, 0.24) * arc;
    f.z += 0.06 * arc;
    legTo(r, s, f);
  }

  const rest = (s: number) => p0.lerpVectors(r.at[thigh(s)], r.at[shin(s)], 0.62).add(p1.set(sx(s) * 0.02, 0.1, 0.04));
  const reachW = ease(0.12, 0.42, u);
  rest(lead).lerp(p1.copy(grips[lead]).setX(grips[lead].x + toHome), reachW);
  handTo(r, lead, p0, sat * (1 - ease(0.86, 0.98, u)));

  const done = ease(0.62, 0.92, u), w = sat * (1 - ease(0.9, 1, u));
  handTo(r, trail, rest(trail).lerp(grips[trail], done), w);
  const leaf = sl.leaf;
  if (leaf && tug > 0) {
    const p = leaf.plan, ang = p.side * Math.abs(p.angle) * leaf.open, c = Math.cos(ang), n = Math.sin(ang);
    const dx = p.side * (p.x - 0.14) - p.hx, dz = p.z0 + (p.z1 - p.z0) * 0.55 - p.hz;
    S.v(p0, p.hx + c * dx + n * dz, sl.home.y + 0.36, p.hz - n * dx + c * dz);
    arm(r, trail, tug, p0, pole.set(sx(trail) * 0.6, -1, 0.3), 0.7);
  }
  const push = bump(0.14, 0.3, 0.5, 0.7, u);
  if (push > 0) {
    p0.set(homeX + S.u(sl.by) + dir * 0.12, seatY + 0.1, r.at[HIPS].z - 0.02);
    arm(r, trail, push, p0, pole.set(sx(trail) * 0.5, 0.2, 1), 0.1, palm.set(0, -1, 0));
  }
  r.fk();
}

const sample = (r: Rig, c: Baked, u: number, poses: Float32Array, flip: boolean) => {
  const row = c.start + clamp(u) * c.frames;
  return flip ? reflect(B.read(poses, row), r) : r.read(poses, row);
};
const TRUNK = [HIPS, SPINE, CHEST, NECK, HEAD];
const fix = new Quaternion(), first = V(), shift = V();
const KEEP = 0.45, STRAY = 0.2;

function gather(s: number, hipX: number, rest: number) {
  const f = feet[s], off = f.x - hipX - rest;
  const kept = STRAY * Math.tanh((off * KEEP) / STRAY);
  f.y += Math.min(0.08, Math.abs(off - kept) * 0.3);
  f.x = hipX + rest + kept;
}

function playTake(r: Rig, sl: Slide, c: Baked, poses: Float32Array, roof: number, w: number) {
  const u = sl.u, dir = -Math.sign(sl.by), span = S.u(Math.abs(sl.by));
  first.copy(sample(E, c, 0, poses, false).at[HIPS]);
  const dx = sample(E, c, 1, poses, false).at[HIPS].x - first.x, moves = Math.abs(dx) > 0.25;
  const flip = (moves ? Math.sign(dx) : -1) !== dir;
  if (flip) { first.x = -first.x; sample(E, c, 1, poses, true); }
  sample(A, c, u, poses, flip);
  const H = r.at[HIPS], end = E.at[HIPS], homeX = H.x + dir * span * (1 - travelled(u));
  const stretch = moves ? span / Math.abs(dx) : 0;
  const hipX = A.at[HIPS].x, nowX = moves ? homeX + (hipX - end.x) * stretch : H.x;
  const across = (x: number) => nowX + x - hipX;
  for (let s = 0; s < 2; s++) {
    feet[s].copy(A.at[foot(s)]); grips[s].copy(A.at[hand(s)]);
    soles[s].copy(A.world[foot(s)]); wrists[s].copy(A.world[hand(s)]);
  }
  shift.subVectors(H, end);
  for (const b of TRUNK) A.local[b].multiply(fix.copy(E.local[b]).invert().multiply(r.local[b]));
  A.root.x += nowX - hipX;
  A.root.y += shift.y; A.root.z += shift.z;
  A.fk();
  duck(A, roof, 1, S.u(0.2));
  for (let s = 0; s < 2; s++) gather(s, hipX, E.at[foot(s)].x - end.x);
  for (let s = 0; s < 2; s++) {
    const f = feet[s], e = E.at[foot(s)];
    f.set(across(f.x) + r.at[foot(s)].x - H.x - (e.x - end.x), f.y + r.at[foot(s)].y - e.y, f.z + r.at[foot(s)].z - e.z);
    soles[s].slerp(r.world[foot(s)], 0.5);
    legTo(A, s, f);
    const g = grips[s], q = E.at[hand(s)], near = 1 - ease(0.1, 0.45, g.distanceTo(q));
    g.set(mix(across(g.x), moves ? homeX + g.x - end.x : across(g.x), near) + (r.at[hand(s)].x - H.x - (q.x - end.x)) * near, g.y + mix(shift.y, r.at[hand(s)].y - q.y, near), g.z + mix(shift.z, r.at[hand(s)].z - q.z, near));
    wrists[s].slerp(r.world[hand(s)], near);
    handTo(A, s, g, 1);
  }
  A.fk();
  r.blend(A, w * (1 - ease(0.88, 1, u))).fk();
}

export function slidePose(fitted: boolean, body: object, out: Float32Array, row: number, size: number, turn: number,
  a: Animator, joints: ArrayLike<number>, poses: Float32Array, cabin: Occupant | null) {
  const sl = slideOf(body);
  if (!sl || sl.led || a.cur.clip.name !== 'car_enter' || sl.u >= 1) return fitted;
  const sat = sl.going ? 1 : ease(0.56, 0.74, sl.seated);
  if (sat <= 0.002) return fitted;
  if (!R) [R, A, B, E] = rigs(joints, 4);
  const k = size > 0 ? size : 1, space = (cabin as unknown as { hold?: CabinHold | null } | null)?.hold?.space ?? null;
  S.set(sl.v.object, body as Object3D, k, a.pivot * (1 - k), fitted ? 0 : turn);
  S.take(R.read(out, row));
  const roof = Math.max(roofOf(space, sl), crownOf(R));
  const take = a.clip(TAKE);
  if (take) playTake(R, sl, take, poses, roof, sat);
  else climbOver(R, sl, roof, sat);
  S.put(R).write(out, row * W);
  return true;
}
