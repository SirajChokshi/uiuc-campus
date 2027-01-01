import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { swingAgain, type Motion } from '../../characters/animseat/swingover.ts';
import { lastPose, shapeThrown } from '../../characters/animseat/thrown.ts';
import type { Character } from '../../characters/api.ts';
import { addBend, bump, clamp, ease, mix, wrap } from '../../characters/motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, clav, sx, upper } from '../../characters/rig.ts';
import { urgency } from '../entry-struggle/haste.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

const WIND = 0.06, PUSH = 0.14;
const REACH = 0.56;
const PATIENCE = 1.2;
const LEAVE = 0.4;

const UP = new Vector3(0, 1, 0);
const m = new Matrix4(), m2 = new Matrix4(), m3 = new Matrix4(), q = new Quaternion();
const v = new Vector3(), w = new Vector3(), goal = new Vector3(), pole = new Vector3(), dir = new Vector3(), side = new Vector3(), palm = new Vector3();
const kept = [0, 1, 2, 3, 4].map(() => new Quaternion());
const spare = (R: Rig) => new Rig(R.rest.flatMap((p) => p.toArray()));
const flat = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

class Grab {
  ctx: Ctx; v: Car; c: Character;
  sat: Rig; was = new Matrix4();
  origin = new Vector3(); shift = new Vector3();
  way = new Vector3();
  waited = 0; gone = -1;
  claimed = false;
  run: number;
  idle = 0;
  by = new Vector3();
  seen: Vector3[];
  private out: Rig;
  from: V3; to: V3;
  private sound: () => void;

  constructor(ctx: Ctx, v: Car, c: Character, rider: Object3D, from: V3, to: V3, sound: () => void) {
    const p = lastPose(rider)!;
    this.ctx = ctx; this.v = v; this.c = c; this.from = from; this.to = to; this.sound = sound;
    this.sat = spare(p.rig).copy(p.rig).fk(); this.out = spare(p.rig);
    this.was.makeRotationY(p.yaw).premultiply(rider.matrixWorld);
    this.origin.copy(v.position);
    this.way.set(to.x - from.x, 0, to.z - from.z).normalize();
    this.by.copy(ctx.services.player.position);
    const u = ctx.services.player.velocity;
    this.run = u ? Math.hypot(u.x, u.z) : 0;
    this.seen = this.sat.at.map((a) => a.clone().applyMatrix4(this.was));
    ctx.physics?.beforeStep?.add(this.hold);
  }
  private hold = (dt: number) => {
    if (this.waiting && this.claimed && this.ctx.services.player.vehicle === this.v && this.v.alive) holdStill(this.v, dt);
    else if (!this.waiting || !this.v.alive) this.ctx.physics.beforeStep.delete(this.hold);
  };

  get waiting() { return this.gone < 0; }

  release() {
    if (!this.waiting) return;
    this.gone = 0;
    if (pending === this) pending = null;
    this.ctx.physics?.beforeStep?.delete(this.hold);
    if (this.claimed && this.v.alive) this.shift.subVectors(this.v.position, this.origin).setY(0);
    this.from.x += this.shift.x; this.from.z += this.shift.z;
    this.to.x += this.shift.x; this.to.z += this.shift.z;
    this.c.object.position.x = this.from.x; this.c.object.position.z = this.from.z;
    this.sound();
  }

  wait(dt: number) {
    if (!this.waiting) return false;
    this.waited += dt;
    const v = this.v;
    this.idle += dt;
    if (!this.claimed || this.idle > 0.15 || this.waited > PATIENCE || urgency(this.ctx, v, false) > 1 || this.ctx.services.player.vehicle !== v || !v.alive) { this.release(); return false; }
    if (!this.ctx.physics?.beforeStep) holdStill(v, dt);
    this.shift.subVectors(v.position, this.origin).setY(0);
    return true;
  }

  shape(R: Rig, o: Object3D, yaw: number, dt: number) {
    const O = this.out;
    m.makeRotationY(yaw).premultiply(o.matrixWorld);
    m2.makeTranslation(this.shift.x, 0, this.shift.z).multiply(this.was);
    m3.copy(m).invert().multiply(m2);
    q.setFromRotationMatrix(m3);
    O.copy(this.sat);
    O.root.copy(this.sat.at[HIPS]).applyMatrix4(m3).sub(O.rest[HIPS]);
    O.local[HIPS].premultiply(q);
    O.fk();
    dir.copy(this.by).applyMatrix4(m2.copy(m).invert()).sub(O.at[HIPS]);
    v.set(0, 0, -1).applyQuaternion(O.world[CHEST]);
    const look = clamp(wrap(yawTo(dir.x, dir.z) - yawTo(v.x, v.z)), -1.1, 1.1) * ease(0, 0.25, this.waited);
    addBend(O, NECK, -0.05 * ease(0, 0.25, this.waited), look * 0.45); addBend(O, HEAD, 0, look * 0.55);
    if (this.waiting) {
      R.copy(O).fk();
    } else {
      this.gone += Math.max(dt, 0);
      const k = ease(0.02, LEAVE, this.gone);
      w.copy(this.way).transformDirection(m2);
      const gone = Math.hypot(o.position.x - this.from.x, o.position.z - this.from.z);
      O.root.addScaledVector(w, gone);
      R.blend(O, 1 - k).fk();
      const rock = bump(0, 0.12, 0.18, 0.5, this.gone);
      if (rock > 0) {
        w.copy(this.way).transformDirection(m2);
        q.setFromAxisAngle(v.crossVectors(UP, w).normalize(), 0.3 * rock).multiply(R.world[SPINE]);
        R.setWorld(SPINE, q); R.fk();
      }
      if (this.gone > 0.5) held.delete(o);
    }
    for (let i = 0; i < NB; i++) this.seen[i].copy(R.at[i]).applyMatrix4(m);
  }
}

const held = new WeakMap<Object3D, Grab>();
let pending: Grab | null = null;

function holdStill(v: Car, dt: number) {
  const c = v.chassis, b = v.body;
  v.ctl.throttle = v.ctl.steer = 0; v.ctl.boost = false; v.ctl.brake = 1;
  if (!c || !b?.isValid()) return;
  const ask = (c as { ask?: { hop: number; skid: boolean } }).ask;
  if (ask) { ask.hop = 0; ask.skid = false; }
  const u = b.linvel(), s = Math.hypot(u.x, u.z);
  if (s < 1e-3) return;
  const k = Math.max(0, s - Math.max(20, s * 8) * dt) / s;
  b.setLinvel({ x: u.x * k, y: u.y, z: u.z * k }, true);
  c.preVel.set(u.x * k, u.y, u.z * k);
}

export function awaitShove(ctx: Ctx, v: Car, c: Character, from: V3, to: V3, sound: () => void) {
  if (coverTheftOff()) return false;
  pending?.release();
  const rider = v.rider && !v.riderMine ? v.rider.object : undefined;
  if (!rider?.visible || !lastPose(rider) || !v.model?.surface || urgency(ctx, v, true) > 0) return false;
  const g = (pending = new Grab(ctx, v, c, rider, from, to, sound));
  held.set(c.object, g);
  shapeThrown((o, live, dt) => held.get(o)?.shape(live.rig, o, live.yaw, dt));
  return true;
}

export const waits = (c: Character, dt: number) => held.get(c.object)?.wait(dt) ?? false;

export function grabFirst(M: Motion) {
  if (coverTheftOff()) return false;
  const g = pending;
  if (!g || M.off || g.claimed || (g.v as unknown) !== M.ride) return false;
  g.claimed = true;
  const pose = M.pose.bind(M), advance = M.advance.bind(M);
  const chest = new Vector3(), push = new Vector3(), stand = new Vector3(), aim = [new Vector3(), new Vector3()], dir = new Vector3(0, 0, -1);
  const pinned = new Vector3(), slid = new Vector3(), via0 = new Vector3();
  let carry = 0, aimed = false, contact = 0, pulls = false, pace = 1, face = 0;

  M.dip = () => 0;
  M.gripAt = () => 0;

  M.planOn = () => {
    pinned.setFromMatrixPosition(M.frame);
    chest.copy(g.seen[upper(M.near)]).applyMatrix4(M.inv);
    push.copy(g.way).transformDirection(M.inv).setY(0).normalize();
    pulls = push.x * M.out > 0.3;
    const along = Math.abs(push.x) < 0.5 ? -push.z * 0.3 : 0;
    const lean = clamp((M.G.z - chest.z) * 0.15, -0.15, 0.15) + along + (pulls ? 0.3 : 0.05);
    stand.set(M.out * Math.max(0.5, chest.x * M.out + REACH), M.B.y, chest.z + lean);
    M.B.copy(stand);
    M.via.lerpVectors(M.G, M.B, 0.5);
    if (Math.abs(M.G.x) < 0.5 && Math.abs(M.G.z - M.B.z) > 0.6) M.via.x = M.out * Math.max(0.8, Math.abs(M.G.x));
    via0.copy(M.via);
    face = M.faceB = yawTo(chest.x - stand.x, chest.z - stand.z);
    const d = M.route();
    const walk = d < 0.08 ? 0.12 : clamp(0.06 + d * 0.22 + Math.abs(M.turn) * 0.06, 0.16, 0.56);
    carry = 0.7 * ease(2.5, 6, g.run);
    M.w0 = 0; M.w1 = walk + 0.04;
    contact = walk + WIND;
    M.c0 = 1e3; M.c1 = 1e3 + 1; M.T = 1e3 + 1;
    const cs = Math.cos(face), sn = Math.sin(face);
    const spot = (s: number, lead: boolean) => {
      const x = sx(s) * 0.14, z = lead ? -0.14 : 0.16;
      return M.plant(s, stand.x + x * cs + z * sn, stand.z - x * sn + z * cs, face, 0);
    };
    const [L, Rt] = [M.from.ends[2].at, M.from.ends[3].at];
    const first = Math.abs(L.y - Rt.y) > 0.1 ? (L.y > Rt.y ? 0 : 1) : flat(L, stand) < flat(Rt, stand) ? 0 : 1;
    const n = d < 0.6 ? 2 : Math.ceil(d / 0.75) + 1, each = (walk + 0.04) / (n + 0.5);
    for (let i = 0; i < n; i++) {
      const s = (n - 1 - i) % 2 ? first : 1 - first, t1 = walk + 0.04 - (n - 1 - i) * each;
      const k = Math.min(0.85, (i + 1.3) / (n + 0.2)), last = M.moves[s].at(-1), was = (last?.to ?? M.from.ends[s + 2]).at;
      const to = i >= n - 2 ? spot(s, s === first) : M.under(s, M.path(k, w), M.facing(k));
      let t0 = Math.max(0, t1 - Math.max(each * 1.5, flat(was, to.at) / 6));
      const air = !last && was.y - M.ankle - M.floor > 0.06;
      if (air) t0 = 0;
      M.move(s, t0, air ? Math.max(t1, Math.min(walk, Math.hypot(flat(was, to.at), was.y - to.at.y) / 6)) : t1, to);
    }
  };

  M.hips = (o) => {
    const x = clamp(M.t / M.w1), k = mix(M.near01, 1 - (1 - x) * (1 - x), carry), t = M.t;
    M.path(k, o);
    o.y -= 0.03 * Math.sin(Math.PI * k) * ease(0.2, 1, flat(M.G, M.B));
    const drive = (pulls ? -0.1 : 0.08) * ease(contact - 0.08, contact + 0.08, t) - 0.04 * bump(contact - 0.25, contact - 0.1, contact - 0.08, contact, t);
    o.x -= Math.sin(face) * drive; o.z -= Math.cos(face) * drive;
    o.y -= 0.05 * ease(contact - 0.25, contact, t);
    return o;
  };

  M.bend = (W) => {
    const t = M.t, s = ease(contact - 0.2, contact + 0.06, t) * (pulls ? 0.5 : 1);
    addBend(W, SPINE, 0.16 * s); addBend(W, CHEST, 0.1 * s);
    addBend(W, NECK, -0.12 * s); addBend(W, HEAD, -0.1 * s);
  };

  M.advance = (dt, hurry) => {
    g.idle = 0;
    if (dt <= 0 || !M.planned) { advance(dt, hurry); return; }
    M.age += dt;
    pace += ((hurry ? 1.3 : 1) - pace) * Math.min(1, dt * 10);
    M.t += dt * pace;
    if (!g.waiting && M.t < contact) M.t = contact;
    if (M.t >= contact && g.waiting) {
      g.release();
      g.ctx.services.audio?.play('melee_guard', { at: g.from, volume: 0.8 });
      g.ctx.services.player.shake?.(0.12);
    }
    if (M.t >= contact + PUSH) next();
  };

  const next = () => {
    g.release();
    const N = swingAgain(M, v.set(M.B.x, 0, M.B.z));
    if (!N) { M.t = M.T; return; }
    const go = N.advance.bind(N);
    N.advance = (dt, hurry) => go(dt * (hurry ? 1 : 1.25), hurry);
  };

  const pin = () => {
    M.place();
    slid.setFromMatrixPosition(M.frame).sub(pinned).setY(0);
    if (slid.lengthSq() < 1e-8) return;
    pinned.add(slid);
    const d = slid.length();
    slid.transformDirection(M.inv).multiplyScalar(d);
    M.G.sub(slid); M.via.lerpVectors(M.G, M.B, 0.5); M.via.x = via0.x;
    for (let s = 0; s < 2; s++) M.from.ends[s + 2].at.sub(slid);
  };

  M.pose = (R, a, data, yaw) => {
    if (M.planned) pin();
    pose(R, a, data, yaw);
    const t = M.t;
    m.makeScale(a.size, a.size, a.size).setPosition(0, a.pivot * (1 - a.size), 0).premultiply(m2.makeRotationY(yaw)).premultiply(M.body.matrixWorld).invert();
    g.by.copy(R.at[HIPS]).applyMatrix4(m2.copy(m).invert());
    const reach = ease(Math.max(0, contact - 0.3), contact, t);
    if (reach <= 0.001) return;
    chest.copy(g.seen[upper(M.near)]).lerp(g.seen[upper(M.near) + 1], 0.2).applyMatrix4(m);
    if (g.waiting) dir.subVectors(chest, R.at[CHEST]).setY(0).normalize();
    side.set(-dir.z, 0, dir.x);
    const after = ease(contact, contact + PUSH, t);
    for (let s = 0; s < 2; s++) {
      const i = upper(s), c = clav(s);
      if (g.waiting || !aimed) aim[s].copy(chest).addScaledVector(dir, -0.1).addScaledVector(side, sx(s) * 0.1).addScaledVector(UP, -0.06);
      if (pulls) goal.copy(aim[s]).addScaledVector(dir, -0.2 * after);
      else goal.copy(aim[s]).addScaledVector(v.copy(g.way).transformDirection(m), 0.2 * after);
      for (let j = 0; j < 5; j++) kept[j].copy(R.local[c + j]);
      const L = (R.len(i, i + 1) + R.len(i + 1, i + 2)) * 0.97;
      w.subVectors(goal, R.at[i]);
      if (w.length() > L) goal.copy(w.setLength(L)).add(R.at[i]);
      pole.copy(side).multiplyScalar(sx(s) * 0.7).addScaledVector(UP, -0.8).addScaledVector(dir, -0.1).normalize();
      palm.copy(dir);
      if (pulls) palm.addScaledVector(side, -sx(s) * 1.2).normalize();
      w.copy(UP).addScaledVector(dir, 0.8).addScaledVector(side, -sx(s) * 0.2);
      R.arm(s, goal, pole, palm, w);
      R.grip(s, pulls ? 0.8 : 0.1);
      const take = reach;
      for (let j = 0; j < 5; j++) { R.local[c + j].copy(kept[j].slerp(R.local[c + j], take)); R.fk1(c + j); }
    }
    aimed = true;
  };
  return true;
}
