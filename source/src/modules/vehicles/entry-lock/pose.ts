import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { Stage, W, bend, bump, clamp, ease, facing, hipsAt, look, mix, spin, step, torso, turned, wrap } from '../../characters/climb/jack/stage.ts';
import { cuesOf } from '../../characters/express/driver.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, clav, foot, fore, hand, sx, upper } from '../../characters/rig.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import type { Thief } from './plan.ts';
import { forcing, forget, pull, type Forced } from './show.ts';

const TAKE = 0.16, DROP = 0.28, MELT = 0.34;

const S = new Stage();
let R: Rig, A: Rig, K: Rig;
const V = () => new Vector3();
const held = [0, 1, 2, 3, 4].map(() => new Quaternion());
const at = V(), pole = V(), palm = V(), aim = V(), tmp = V(), feet = [V(), V()], f0 = V(), f1 = V();

interface Taken { f: Forced; x: number; z: number; yaw: number; high: number; seen: number; feet: { x: number; z: number; yaw: number }[] }
let took: Taken | null = null;

const sw = { x: 0, z: 0 };
function swung(p: DoorPlan, open: number, x: number, z: number) {
  const a = p.side * Math.abs(p.angle) * open, c = Math.cos(a), n = Math.sin(a), dx = x - p.hx, dz = z - p.hz;
  sw.x = p.hx + c * dx + n * dz; sw.z = p.hz - n * dx + c * dz;
  return sw;
}

function onDoor(o: Vector3, f: Forced, out: number, up = 0, back = 0) {
  const H = f.leaf.handle, q = swung(f.leaf.plan, f.leaf.open, H.x + f.side * out, H.z + back);
  return S.v(o, q.x, H.y + up, q.z);
}

function reach(r: Rig, s: number, w: number, grip: number) {
  if (w <= 0.002) return;
  const sh = r.at[upper(s)], L = (r.len(upper(s), fore(s)) + r.len(fore(s), hand(s))) * 0.97;
  tmp.subVectors(at, sh).clampLength(0.12, L).add(sh);
  const c = clav(s);
  for (let i = 1; i < 5; i++) held[i].copy(r.local[c + i]);
  r.arm(s, tmp.clone(), pole, palm, aim);
  r.grip(s, grip);
  if (w < 0.998) for (let i = 1; i < 5; i++) r.local[c + i].copy(held[i].slerp(r.local[c + i], w));
  for (let i = 1; i < 5; i++) r.fk1(c + i);
}

export function forcePose(fitted: boolean, body: Object3D, a: Animator, joints: ArrayLike<number>, out: Float32Array, row: number, turn: number): boolean {
  const f = forcing();
  if (!f) return fitted;
  const P = f.ctx.services.player as Thief | undefined;
  if (!P || body !== P.character?.object) return fitted;
  if (!f.v.alive || P.dead) { forget(f); return fitted; }
  if (!R) { R = new Rig(joints); A = new Rig(joints); K = new Rig(joints); }
  const now = f.ctx.time, size = a.size > 0 ? a.size : 1;
  if (took?.f !== f) {
    if (f.how !== 'on') { forget(f); return fitted; }
    S.set(f.v.object, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
    S.take(R.read(out, row));
    const h = R.at[HIPS], g = S.u(f.ground);
    took = {
      f, x: h.x * size, z: h.z * size, yaw: f.yaw + wrap(facing(R) - f.yaw), seen: now,
      high: clamp(h.y - g, R.rest[HIPS].y - 0.1, R.rest[HIPS].y),
      feet: [0, 1].map((s) => ({ x: R.at[foot(s)].x, z: R.at[foot(s)].z, yaw: facing(R, foot(s)) })),
    };
    K.copy(R).fk();
  } else {
    S.set(f.v.object, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
    S.take(R.read(out, row));
  }

  if (f.how === 'on') {
    took.seen = now;
    act(f, took, f.t);
    const w = ease(0, TAKE, f.t);
    if (w < 1) R.blend(A, w).fk(); else R.copy(A).fk();
    K.copy(R).fk();
    if (f.t > f.beats.set && f.wear !== 'bare') { const c = cuesOf(a); c.pose = 'jack_pull'; c.posed = 0.2; }
  } else {
    const since = now - f.left, into = f.how === 'in';
    if (f.left - took.seen > 0.3 || since > (into ? MELT + 0.3 : DROP) || (into && (P.vehicle !== f.v || (P.climbSide ?? f.side) !== f.side))) { forget(f); took = null; return fitted; }
    if (into) {
      act(f, took, f.t + since);
      const u = P.climbAt ?? 1, w = Math.max(ease(0.04, MELT, since), ease(0.2, 0.36, u));
      if (w >= 1) { forget(f); took = null; return fitted; }
      R.blend(A, 1 - w).fk();
    } else R.blend(K, 1 - ease(0, DROP, since)).fk();
  }
  S.put(R).write(out, row * W);
  return true;
}

function act(f: Forced, k: Taken, t: number) {
  const b = f.beats, sd = f.side, r = A, g = S.u(f.ground), bare = f.wear === 'bare';
  const rear = sd < 0 ? 1 : 0, front = 1 - rear;
  let tug = 0;
  for (const s of b.tugs) tug = Math.max(tug, pull(t, s));
  const set = ease(b.set - 0.04, b.set + 0.16, t);
  const heave = f.wear === 'whole' ? pull(t, b.heave, 0.1, 0.16) : 0;
  const wind = bare ? 0 : bump(b.gives - 0.24, b.gives - 0.1, b.gives - 0.07, b.gives + 0.02, t);
  const rip = bare ? 0.35 * pull(t, b.gives, 0.06, 0.2) : pull(t, b.gives + 0.03, 0.09, 0.2);
  const go = ease(b.gives - 0.08, b.end - 0.04, t);
  const inside = bare ? bump(b.set, b.heave - 0.04, b.gives - 0.12, b.gives + 0.04, t) : 0;
  const strain = bare ? 0 : set * (1 - go);

  const low = clamp((1.05 - (f.leaf.handle.y - f.ground)) / 0.3);
  const arrive = ease(0, 0.2, t);
  let o = mix(Math.abs(k.x), Math.abs(f.work.x), arrive), z = mix(k.z, f.work.z, arrive);
  o += 0.04 * tug + 0.02 * strain + 0.08 * heave - 0.06 * wind + 0.08 * rip * (1 - go) - 0.1 * inside;
  z += -0.06 * strain - 0.1 * inside;
  o = mix(o, Math.abs(f.end.x), go); z = mix(z, f.end.z, go);
  const drop = 0.02 + 0.07 * low + (0.03 + 0.04 * low) * strain + 0.06 * heave + 0.03 * rip + 0.05 * go * (1 - strain) + 0.1 * low * inside;

  const end = sd * 0.25;
  let yaw = mix(k.yaw, f.yaw, arrive) + sd * 0.3 * set;
  yaw = mix(yaw, end, go);

  const lean = 0.12 + 0.25 * low - 0.12 * tug + 0.08 * strain - (0.4 + 0.15 * low) * heave + 0.25 * wind - 0.45 * rip * (1 - 0.6 * go) + (0.12 + 0.2 * low) * inside;
  const twist = -sd * (0.25 * tug + 0.3 * heave - 0.2 * wind + 0.45 * rip * (1 - go)) + sd * 0.3 * inside;

  r.copy(R);
  r.local[HIPS].identity(); r.local[SPINE].identity(); r.local[CHEST].identity(); r.local[NECK].identity(); r.local[HEAD].identity();
  for (let s = 0; s < 2; s++) { r.local[clav(s)].identity(); r.swing(s, 0.08, 0.14, 0.25, 0.15, 0.2); r.grip(s, 0.2); }
  hipsAt(r, S.u(sd * o), g + k.high - drop, S.u(z));
  spin(r, yaw);
  bend(r, HIPS, lean * 0.45);
  torso(r, lean * 0.55, twist);
  const glance = f.wear === 'whole' ? bump(b.set - 0.08, b.set + 0.02, b.set + 0.08, b.set + 0.18, t) : 0;
  look(r, -lean * 0.6 + (0.12 + 0.2 * low) * (1 - glance) + 0.2 * inside, -twist * 0.6 + sd * 0.35 * (1 - go) - sd * 1.1 * glance);
  r.fk();

  const ank = g + r.rest[foot(0)].y;
  const wo = Math.abs(f.work.x), wz = f.work.z;
  for (let s = 0; s < 2; s++) {
    const lead = s === front, from = k.feet[s];
    const spotAt = (q: Vector3, co: number, cz: number, y: number, wide: number, deep: number) => { turned(q, sx(s) * wide, 0, deep, y); q.x += S.u(sd * co); q.z += S.u(cz); q.y = ank; return q; };
    const y1 = f.yaw, y2 = f.yaw + sd * 0.3;
    const a1 = lead ? 0 : 0.06, a2 = b.set + (lead ? 0.08 : -0.02), a3 = b.gives + (lead ? 0.1 : 0);
    f0.set(from.x, ank, from.z);
    let fy = from.yaw;
    const move = (t0: number, span: number, y: number) => {
      const u = ease(t0, t0 + span, t);
      if (u <= 0) return;
      const far = Math.hypot(f1.x - f0.x, f1.z - f0.z);
      f0.lerp(f1, u); f0.y = ank + Math.sin(Math.PI * u) * Math.min(0.08, far * 0.5);
      fy += wrap(y - fy) * u;
    };
    spotAt(f1, wo, wz, y1, 0.13, lead ? -0.05 : 0.06);
    move(a1, 0.16, y1);
    spotAt(f1, wo + (bare ? -0.08 : 0.03), wz - (bare ? 0.1 : 0.06), y2, bare ? 0.14 : 0.17, lead ? -0.14 : 0.16);
    move(a2, 0.16, y2);
    spotAt(f1, Math.abs(f.end.x), f.end.z, end, 0.13, lead ? 0.04 : -0.04);
    move(a3, 0.2, end);
    feet[s].copy(f0);
    step(r, s, 1, feet[s], fy - sx(s) * 0.12);
  }

  const kr = sx(rear), kf = sx(front);
  const held1 = 1 - ease(b.gives + 0.1, b.gives + 0.26, t);
  onDoor(at, f, 0.09 + 0.05 * tug + 0.03 * heave, 0.02 + 0.02 * tug, 0.05);
  if (inside > 0) {
    onDoor(tmp, f, -0.2, f.sill + 0.1 + 0.03 * Math.sin(t * 30) * ease(b.heave - 0.05, b.heave, t), -0.15);
    at.lerp(tmp, inside); at.y += Math.sin(Math.PI * inside) * 0.15;
  }
  turned(pole, kr * 0.7, mix(-1, 0.6, inside), 0.4, yaw);
  palm.set(-sd * 0.3, -1, 0); aim.set(-sd, -0.3 - inside, -0.2);
  reach(r, rear, held1, 0.85);

  const two = bare ? inside : set * (1 - ease(b.gives + 0.04, b.gives + 0.18, t));
  if (bare) onDoor(at, f, 0.06, 0.02, -0.4); else onDoor(at, f, 0.09 + 0.03 * heave, 0.03, -0.07);
  turned(pole, kf * 0.7, -1, 0.4, yaw);
  if (bare) { palm.set(-sd, 0, 0); aim.set(0, 1, -0.2); } else { palm.set(-sd * 0.3, -1, 0); aim.set(-sd, -0.3, 0.2); }
  reach(r, front, two, bare ? 0 : 0.85);
  r.fk();
}
