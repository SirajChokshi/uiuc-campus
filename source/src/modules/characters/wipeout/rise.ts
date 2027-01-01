import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { AgileMove } from '../agility/api.ts';
import { AgileClips } from '../agility/clips.ts';
import type { Baked } from '../anims.ts';
import type { Anim } from '../api.ts';
import type { Animator } from '../motion.ts';
import type { Rig } from '../rig.ts';
import type { Pose } from '../tumble/track.ts';
import type { RagdollRise } from './api.ts';
import type { Around } from './around.ts';
import { ANKLE, ELBOW, HAND, HEAD, HIP, KNEE, SHOULDER } from './doll.ts';
import type { Frame } from './fit.ts';
import { Floor, Recovery } from './rise-body.ts';
import { UP, WEIGHT, carryBody, clamp, lyingBy, trunkOf, type Lying } from './rise-limb.ts';
import { SHUT, STRAIGHT, TWISTS, crowd, facesFrom, roomFor, shutIn, type Near, type Room } from './rise-room.ts';
import { standIns } from './rise-standin.ts';
import { makeTake, scramble, type Entry, type Take } from './rise-take.ts';

const DOLL = [HIP, HIP + 1, SHOULDER, SHOULDER + 1, HEAD, ELBOW, ELBOW + 1, HAND, HAND + 1, KNEE, KNEE + 1, ANKLE, ANKLE + 1];
const WAYS: Lying[] = ['back', 'front', 'left', 'right'];
const RUN = 3.4;
const LEAD = 0.12;
const OFF = 0.3;
const ownPace = (t: Take) => t.recorded && t.speed > 0;
const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };

let takes: Take[] = [], seen: unknown[] = [], warming = 0;
const made = new Map<string, { of: unknown; takes: Take[] }>();
export function forgetRises() { takes = []; seen = []; made.clear(); warming++; }

const recorded = (m: AgileMove) => { const c = AgileClips.now.get(m); return c?.recorded ? c : undefined; };
const rows = (poses: Float32Array, b: Baked): Pose => (r, t) => { r.read(poses, b.start + clamp(t) * b.frames); };

function offer(t: Take) {
  const m = t.name as AgileMove;
  if (AgileClips.now.get(m)?.recorded) return;
  AgileClips.now.set(m, { clip: { name: m, dur: t.dur, loop: false, pose: t.frames.pose }, recorded: false, speedOut: t.speed || undefined });
}

function keyOf(poses: Float32Array, a: Animator) {
  return [poses, AgileClips.now, a.clip('get_up')?.clip, ...WAYS.map((w) => recorded(`rise_${w}`)), recorded('rise_back_run'), recorded('rise_front_run')];
}

function jobs(poses: Float32Array, a: Animator, rig: Rig) {
  const out: (() => Take[])[] = [];
  const once = (id: string, of: unknown, make: () => Take[]) => {
    let got: Take[] | undefined;
    const job = () => {
      if (got) return got;
      const had = made.get(id);
      if (had && had.of === of) return (got = had.takes);
      got = make(); made.set(id, { of, takes: got });
      return got;
    };
    out.push(job);
    return job;
  };
  const gait = a.gaitNear(RUN);
  const base: Partial<Record<Lying, () => Take[]>> = {};
  for (const w of WAYS) {
    const m: AgileMove = `rise_${w}`, rec = recorded(m), both = w === 'back' || w === 'front';
    base[w] = once(m, rec ?? poses, () => {
      const pose = rec ? rec.clip.pose : standIns()[w], dur = rec ? rec.clip.dur : 1.3;
      const t = makeTake(rig, m, pose, dur, { recorded: !!rec, bias: rec ? 0 : 0.15, meta: rec?.meta });
      return both ? [t, makeTake(rig, m, pose, dur, { recorded: !!rec, flip: true, bias: t.bias + 0.05, meta: rec?.meta })] : [t];
    });
  }
  const old = a.clip('get_up');
  if (old && recorded('rise_back')) once('get_up', old.clip, () => [false, true].map((flip) => makeTake(rig, 'get_up', rows(poses, old), old.clip.dur, { recorded: true, flip, bias: 0.2 })));
  for (const w of ['back', 'front'] as const) {
    const m: AgileMove = `rise_${w}_run`, rec = recorded(m), from = base[w]!;
    once(m, rec ?? recorded(`rise_${w}`) ?? poses, () => {
      if (rec) {
        const speed = clamp(rec.speedOut || RUN, 1.5, 7), ph = rec.meta?.phase_out, said = rec.meta?.speed_out;
        const k = rec.speedOut && typeof said === 'number' && said > 0 ? rec.speedOut / said : 1, g = a.gaitNear(speed);
        return [makeTake(rig, m, rec.clip.pose, rec.clip.dur, { recorded: true, speed, phase: typeof ph === 'number' ? ph : 0.25, meta: rec.meta, k, gait: g && rows(poses, g) })];
      }
      if (!gait) return [];
      return from().map((t) => scramble(rig, m, t, rows(poses, gait), gait.clip.dur, RUN));
    });
  }
  return out;
}

function settle(list: Take[], key: unknown[]) {
  takes = list; seen = key;
  const told = new Set<string>();
  for (const t of list) if (!t.recorded && !told.has(t.name)) { told.add(t.name); offer(t); }
  return takes;
}
const fresh = (key: unknown[]) => takes.length > 0 && key.every((k, i) => k === seen[i]);

export function gatherRises(poses: Float32Array, a: Animator, rig: Rig) {
  const key = keyOf(poses, a);
  return fresh(key) ? takes : settle(jobs(poses, a, rig).flatMap((j) => j()), key);
}

export function warmRises(poses: Float32Array, a: Animator, rig: Rig) {
  const id = ++warming;
  const next = () => {
    if (id !== warming) return;
    const key = keyOf(poses, a);
    if (fresh(key)) return;
    const list = jobs(poses, a, rig);
    let i = 0;
    const all: Take[] = [];
    const one = () => {
      if (id !== warming || fresh(key)) return;
      if (!keyOf(poses, a).every((k, j) => k === key[j])) { next(); return; }
      all.push(...list[i++]());
      if (i < list.length) setTimeout(one, 30); else settle(all, key);
    };
    one();
  };
  for (const s of [0.5, 4, 10, 25]) (setTimeout(next, s * 1000) as { unref?: () => void }).unref?.();
}

interface Plan { take: Take; entry: Entry; x: number; z: number; yaw: number; around: Pick<Around, 'floor'> & Near; ground: number; room: Room; cost: number; sx: number; sz: number }
const plans = new WeakMap<Animator, Plan>();
const held = new WeakMap<Rig, { plan: Plan; a: Animator; seconds: number; run: Recovery | null; at: V3 }>();

const va = new THREE.Vector3(), vb = new THREE.Vector3(), m4 = new THREE.Matrix4(), tq = new THREE.Quaternion(), inv = new THREE.Quaternion();

function trunkTurn(P: Float64Array, out: THREE.Quaternion) {
  const p = (i: number, o: THREE.Vector3) => o.fromArray(P, i * 3);
  const x = p(1, new THREE.Vector3()).sub(p(0, va)).add(p(3, vb)).sub(p(2, va)).normalize();
  const y = p(2, new THREE.Vector3()).add(p(3, va)).sub(p(0, va)).sub(p(1, va)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  y.crossVectors(z, x);
  return out.setFromRotationMatrix(m4.makeBasis(x, y, z));
}

export function chooseRise(poses: Float32Array, a: Animator, src: Rig, X: ArrayLike<number>, A: Pick<Around, 'floor'> & Near, at?: V3, hurry?: boolean): RagdollRise | null {
  const s = a.scale || 1, P = new Float64Array(DOLL.length * 3);
  DOLL.forEach((d, i) => { for (let k = 0; k < 3; k++) P[i * 3 + k] = X[d * 3 + k]; });
  const C = trunkOf(P, new THREE.Vector3());
  let g = A.floor(C.x, C.y + 0.3, C.z, 6);
  if (!(C.y - g < 1.2)) g = C.y - 0.18;
  const turn = trunkTurn(P, new THREE.Quaternion());
  const lying = lyingBy(va.set(0, 0, -1).applyQuaternion(turn).y, vb.set(1, 0, 0).applyQuaternion(turn).y);
  const top0 = new THREE.Vector3(0, 1, 0).applyQuaternion(inv.copy(turn).invert());
  const room = roomFor(A, C, g, at), tight = room.faces.length > 0;
  if (room.off) g = at!.y;
  const lies = room.off ? C.y - 0.15 * s : g, high = (C.y - lies) / s;
  const all = gatherRises(poses, a, src), runs = !!hurry && !room.off && all.some((t) => t.speed > 0);
  let best: Plan | null = null, low = Infinity;
  const order = runs && tight ? [...all.filter((t) => t.speed > 0), ...all.filter((t) => !t.speed)] : all;
  for (const take of order) {
    if (runs !== (take.speed > 0)) {
      if (order === all || (best && best.cost < SHUT)) continue;
      if (best) { best = null; low = Infinity; }
    }
    for (const E of take.entries) {
      if (E.at > 0 && high < 0.32) break;
      const S = E.pts;
      let dot = 0, crs = 0;
      for (let n = 0; n < 5; n++) {
        const i = n * 3, px = S[i] - E.c.x, pz = S[i + 2] - E.c.z, qx = P[i] - C.x, qz = P[i + 2] - C.z;
        dot += px * qx + pz * qz; crs += pz * qx - px * qz;
      }
      const fit = Math.atan2(crs, dot);
      for (const twist of tight ? TWISTS : STRAIGHT) {
        const yaw = fit + twist, c = Math.cos(yaw), n = Math.sin(yaw);
        tq.setFromAxisAngle(UP, yaw).multiply(E.turn);
        const angle = turn.angleTo(tq);
        let rx = 0, rz = 0;
        if (angle > 0.5) {
          const top = va.copy(top0).applyQuaternion(tq);
          const l = Math.hypot(top.x, top.z), d = Math.min(0.3, 0.16 * angle) * s * clamp((angle - 0.5) / 0.6);
          if (l > 1e-3) { rx = (top.x / l) * d; rz = (top.z / l) * d; }
        }
        let ox = C.x + rx - (c * E.c.x + n * E.c.z) * s, oz = C.z + rz - (c * E.c.z - n * E.c.x) * s;
        if (room.off) { ox = at!.x; oz = at!.z; }
        let cost = take.bias + E.at * 1.5 + angle * angle * 0.6;
        for (let k = 0; k < WEIGHT.length; k++) {
          const i = k * 3, px = (S[i] - E.c.x) * s, pz = (S[i + 2] - E.c.z) * s;
          const ex = c * px + n * pz - (P[i] - C.x), ey = S[i + 1] * s - (P[i + 1] - lies), ez = c * pz - n * px - (P[i + 2] - C.z);
          cost += WEIGHT[k] * (ex * ex + ey * ey * 1.5 + ez * ez);
        }
        if (at) cost += 1.5 * ((at.x - ox) ** 2 + (at.z - oz) ** 2);
        cost += 0.3 * Math.max(0, Math.hypot(ox - C.x, oz - C.z) - 1.2);
        if (cost >= low) continue;
        let spotX = ox, spotZ = oz;
        if (tight) {
          const o = { x: ox, z: oz };
          cost += crowd(room, take, src, o, g, yaw, s, twist, at);
          spotX = o.x; spotZ = o.z;
          if (take.speed > 0 && shutIn(room, at?.x ?? spotX, g, at?.z ?? spotZ, yaw)) cost += SHUT;
          if (cost >= low) continue;
        }
        low = cost;
        best = { take, entry: E, x: ox, z: oz, yaw, around: A, ground: g, room, cost, sx: spotX, sz: spotZ };
      }
    }
  }
  if (!best) return null;
  plans.set(a, best);
  const r: RagdollRise = { x: at?.x ?? best.sx, y: at?.y ?? g, z: at?.z ?? best.sz, yaw: best.yaw, clip: best.take.name as Anim, seconds: best.take.dur + (ownPace(best.take) ? LEAD : 0), lying };
  if (best.take.speed) r.speed = best.take.speed * s;
  return r;

}

export function playRise(a: Animator, r: RagdollRise, seconds: number, _o: THREE.Object3D, mine?: Rig) {
  const plan = plans.get(a);
  a.oneShot(null);
  if (!plan || !mine || plan.take.name !== r.clip) {
    const len = a.oneShot(a.clip(r.clip) ? r.clip : 'get_up', { seconds, upper: false });
    a.play('idle'); a.update(0);
    if (mine) held.delete(mine);
    return len;
  }
  if (a.anim === 'down' || a.cur.clip.name === 'down') { a.oneShot('get_up', { seconds: 0.05, upper: false }); a.play('idle'); a.oneShot(null); }
  a.play('idle'); a.update(0);
  const moved = Math.hypot(r.x - plan.x, r.z - plan.z);
  const room = !plan.room.off && moved + Math.abs(r.y - plan.ground) > 0.2 ? roomFor(plan.around, plan.room.c, plan.ground, r, moved) : plan.room;
  const len = (ownPace(plan.take) ? plan.take.dur + LEAD : seconds > 0 && Number.isFinite(seconds) ? clamp(seconds, 0.5, 10) : plan.take.dur) + (room.off && !ownPace(plan.take) ? OFF : 0);
  held.set(mine, { plan: { ...plan, yaw: r.yaw, room, ...(room.off ? { x: r.x, z: r.z, ground: r.y } : {}) }, a, seconds: len, run: null, at: { x: r.x, y: r.y, z: r.z } });
  return len;
}

export const riseBlend = (seconds: number) => Math.min(0.45, seconds * 0.45);

export function blendRise(from: Rig, to: Rig, u: number, _rising: boolean) { from.blend(to, smooth(u)); }

export const ownsRise = (mine: Rig) => held.has(mine);
export function quitRise(mine: Rig, seconds: number) {
  const h = held.get(mine);
  if (!h) return;
  if (h.run) h.run.quit(seconds); else held.delete(mine);
}

const back = new THREE.Quaternion();
export function holdRise(mine: Rig, L: { rig: Rig; yaw: number }, dt: number, f: Frame, fallen: () => void) {
  const h = held.get(mine);
  if (!h) return false;
  const { plan, at } = h, far = Math.hypot(f.x - at.x, f.z - at.z);
  if (far > 4) { held.delete(mine); return false; }
  if (!h.run) {
    fallen();
    const c = Math.cos(plan.yaw), n = Math.sin(plan.yaw), s = f.s;
    const local = (x: number, z: number): [number, number] => { const dx = (x - at.x) / s, dz = (z - at.z) / s; return [c * dx - n * dz, n * dx + c * dz]; };
    const [x, z] = local(plan.x, plan.z);
    back.setFromAxisAngle(UP, -plan.yaw).multiply(f.turn);
    const [fx, fz] = local(f.x, f.z);
    carryBody(mine, back, fx, (f.y - at.y) / s, fz);
    const E = plan.entry.c;
    const floor = new Floor((x + E.x) * 0.6, (z + E.z) * 0.6, (lx, lz) => {
      const wx = at.x + (c * lx + n * lz) * s, wz = at.z + (c * lz - n * lx) * s;
      return (plan.around.floor(wx, Math.max(at.y, plan.ground) + 0.6, wz, 2) - at.y) / s;
    });
    h.run = new Recovery(mine, { take: plan.take, entry: plan.entry, x, z, faces: facesFrom(plan.room.faces, at, plan.yaw, s), off: plan.room.off }, floor, h.seconds, ownPace(plan.take) ? LEAD : undefined);
  }
  const R = h.run;
  if (plan.take.speed && R.left < 0.3 && h.a.anim === 'idle' && !R.leaving) {
    h.a.play('run', plan.take.speed * f.s);
    const gait = h.a.gaitNear(plan.take.speed);
    h.a.phase = (((plan.take.phase - R.left / gait.clip.dur) % 1) + 1) % 1;
    h.a.update(0);
  }
  if (far > 0.04 && R.left > 0.05) R.quit(0.3);
  const lag = L.yaw;
  L.yaw = 0;
  R.step(dt, L.rig, lag);
  if (R.done) { L.yaw = lag; held.delete(mine); return false; }
  return true;
}
