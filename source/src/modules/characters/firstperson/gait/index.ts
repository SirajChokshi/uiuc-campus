import * as THREE from 'three/webgpu';
import type { PlayerService } from '../../../player/api.ts';
import type { Baked } from '../../anims.ts';
import { NB, hand, shin, thigh } from '../../rig.ts';
import { POSE, mixPose, shapeIndex } from '../arms/hand.ts';
import { ArmGoal, type Frame, type Kit, type Layer } from '../types.ts';
import { Hung, TAU, blend, bodyHand, clamp, damp, lerp, ramp, side, wrap, type Key } from './kit.ts';
import { forearm } from './forearm.ts';
import { Stage } from './stage.ts';
import { Idle } from './idle.ts';
import { Posed, bend, curlBend, formOf } from './idle-form.ts';
import { EX, EY, EZ, FLEX, ROLL, Stride, X, Y, Z, gait } from './motion.ts';

interface V3 { x: number; y: number; z: number }
interface Crossing { kind: 'vault' | 'mantle'; from: V3; dx: number; dz: number; near: number; far: number; top: number; duration: number; low?: boolean }
interface Bob { up?: number; side?: number; phase?: number }
interface Inner extends PlayerService {
  sprinting?: boolean; sliding?: boolean; wading?: { line?: number };
  climber?: { move: Crossing | null; t: number };
  cam?: { bob?: Bob; indoorCam?: { bob?: Bob } };
}

const SOLID = 2 | 8 | 32;
const WALLS = SOLID | 1;
const REACH: Key = [0.2, -0.2, 0.46, 0.6, -1, -0.5, -0.15, -1, 0.4, -0.15, 0.35, 1];


const V = () => new THREE.Vector3();
const g = new ArmGoal(), own = new ArmGoal(), hung = new Hung(), S = new Stride(), G = gait();
const a = V(), b = V(), c = V(), fwd = V(), across = V(), u2 = V(), inw = V(), dn = V(), hip = V(), held = V(), mid = V();
const other = new ArmGoal(), staged = new Stage(), idle = new Idle();
const left = [V(), V()];
let kit: Kit | null = null, taken = false;
let moving = 0, lower = 0, wasSeat = 0;

const leads = new WeakMap<Baked, number>();
function lead(f: Frame, clip: Baked) {
  let l = leads.get(clip);
  if (l !== undefined) return l;
  const T = f.roster.poses, L = f.rig.rest[hand(0)], R = f.rig.rest[hand(1)], q = new THREE.Quaternion();
  let x = 0, y = 0;
  const n = Math.min(clip.frames, 32);
  for (let i = 0; i < n; i++) {
    const u = i / n, o = (clip.start + Math.floor(u * clip.frames)) * NB * 8, l = o + hand(0) * 8, r = o + hand(1) * 8;
    const ahead = (a.copy(L).applyQuaternion(q.fromArray(T, l)).z + T[l + 6]) - (b.copy(R).applyQuaternion(q.fromArray(T, r)).z + T[r + 6]);
    x += ahead * Math.cos(u * TAU); y += ahead * Math.sin(u * TAU);
  }
  leads.set(clip, (l = Math.hypot(x, y) > 0.01 * n ? Math.atan2(y, x) : 0));
  return l;
}

let seat = 0, clear = 9, probe = 0, cross = 0, crossing: Crossing | null = null, crossT = 0, active = false, yaw = 0;
let landed = 0, jumped = false, kx = 0, kz = 0, kk = 0;

const BOB_LEAD = 0.35;
function phase(f: Frame, bob: Bob | undefined, head: Frame['bob']) {
  const A = f.anim;
  if (G.swim) {
    const c = A.cur?.clip;
    return c && c.loop && c.dur > 0.5 && /swim/.test(c.name) && !/tread/.test(c.name) && A.speed > 0 ? (A.time / c.dur) * TAU : NaN;
  }
  if (A.gaits?.a && f.roster?.poses) return wrap(A.phase * TAU - lead(f, A.gaits.a));
  if (head && head.amount > 0.02) return wrap(head.phase * TAU - BOB_LEAD);
  return bob?.phase !== undefined && (bob.up || bob.side) ? wrap(bob.phase - BOB_LEAD) : NaN;
}

function read(f: Frame, P: Inner) {
  G.vx = f.vel.x; G.vy = f.vel.y; G.vz = f.vel.z;
  G.swim = f.view === 'swim';
  G.grounded = P.grounded !== false || !!P.traversing || f.view === 'seat';
  G.sprint = P.sprinting ?? f.anim.anim === 'sprint'; G.slide = !!P.sliding;
  G.yaw = f.yaw; G.down = -f.pitch; G.upper = f.arms.upper; G.fore = f.arms.fore;
  if (f.view === 'seat' || P.traversing) G.vx = G.vz = 0;
  const head = f.bob, bob = P.cam?.bob ?? P.cam?.indoorCam?.bob, fed = f.feed?.bob;
  G.bobX = head ? head.x : fed ? fed.x : bob?.side ?? 0; G.bobY = head ? head.y : fed ? fed.y : bob?.up ?? 0; G.bobZ = head?.z ?? 0;
  G.phase = phase(f, bob, head);
  G.tired = ramp(50, 5, f.ctx.state?.stamina ?? 100);
  const told = f.feed?.clearance;
  if (told !== undefined) clear = told;
  if ((probe -= f.dt) <= 0 && f.ctx.physics && !G.swim) {
    probe = 0.08;
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw);
    if (told === undefined) clear = f.ctx.physics.raycast(f.eye, fwd.set(fx, -0.35, fz).normalize(), 1.4, SOLID)?.dist ?? 9;
    for (let s = 0; s < 2; s++) {
      const x = side(s), rx = -fz * x, rz = fx * x;
      a.set(f.eye.x + rx * 0.15, f.eye.y - 0.4, f.eye.z + rz * 0.15);
      const fore = f.ctx.physics.raycast(a, fwd.set(fx + rx * 0.35, 0, fz + rz * 0.35).normalize(), 1.3, WALLS)?.dist ?? 9;
      const by = f.ctx.physics.raycast(a, fwd.set(rx, 0, rz), 0.5, WALLS)?.dist ?? 9;
      G.room[s] = Math.min(fore, by * 2 + 0.2);
    }
  }
  G.clear = clear;
}

const inBody = (x: number, y: number, z: number, o: THREE.Vector3) => o.set(0, y, 0).addScaledVector(across, x).addScaledVector(fwd, z);

function steady(f: Frame, fresh: boolean) {
  a.addVectors(f.shoulders[0], f.shoulders[1]).multiplyScalar(0.5).sub(f.eye);
  if (fresh || held.distanceToSquared(a) > 0.25) held.copy(a); else held.lerp(a, damp(10, f.dt));
  mid.addVectors(f.eye, held);
}

const inv = new THREE.Matrix4(), hand0 = V();
function beside(f: Frame, s: number, off: number, o: THREE.Vector3) {
  const x = side(s), w = ramp(0.05, 0.3, -off * x) * (1 - S.walk) * (1 - S.air);
  if (w <= 0) return;
  const H = f.rig.at[thigh(s)], K = f.rig.at[shin(s)], dz = K.z - H.z;
  if (dz > -0.05) return;
  hand0.copy(o).applyMatrix4(inv.copy(f.toWorld).invert());
  const need = 0.16 - (hand0.x - lerp(H.x, K.x, clamp((hand0.z - H.z) / dz, 0, 1))) * x;
  if (need > 0) o.copy(hand0.setX(hand0.x + x * Math.min(need, 0.12) * w).applyMatrix4(f.toWorld));
}

function carry(f: Frame, s: number, o: ArmGoal) {
  const P = S.carry[s], x = side(s), e = f.toWorld.elements;
  const off = wrap(f.yaw - Math.atan2(e[8], e[10]));
  const face = f.yaw - off * lerp(0.7, 1, Math.max(S.walk, S.air)) + S.trail * 0.6;
  fwd.set(-Math.sin(face), 0, -Math.cos(face)); across.set(-fwd.z, 0, fwd.x);
  const sh = f.shoulders[s];
  hip.addVectors(f.shoulders[0], f.shoulders[1]).multiplyScalar(0.5);
  c.subVectors(mid, hip);
  hip.addScaledVector(across, x * f.shoulders[0].distanceTo(f.shoulders[1]) * 0.5);
  b.lerpVectors(sh, hip, 0.5).add(c);
  inBody(x * P[X], P[Y], P[Z], o.at).add(b);
  beside(f, s, off, o.at);
  o.rooted = 1;
  inBody(x * P[EX], P[EY], P[EZ], o.elbow).normalize();

  const roll = P[ROLL], flex = P[FLEX];
  inBody(x * P[X], P[Y], P[Z], u2).normalize();
  const again = S.midway * S.run, passes = again > 0.01 ? 3 : 2;
  for (let i = 0; i < passes; i++) {
    inw.copy(across).multiplyScalar(-x); inw.addScaledVector(u2, -inw.dot(u2)).normalize();
    dn.crossVectors(inw, u2).multiplyScalar(x);
    o.palm.copy(inw).multiplyScalar(Math.cos(roll)).addScaledVector(dn, Math.sin(roll)).normalize();
    o.fingers.copy(u2).addScaledVector(o.palm, flex).normalize();
    if (i === 0) forearm(f, s, o, u2);
    else if (i < passes - 1) u2.lerp(forearm(f, s, o, c), again).normalize();
  }
  return o;
}

function close(o: ArmGoal, v: number) {
  if (v < 0.2) { o.shape = 'relaxed'; o.shape2 = 'flat'; o.mix = v < 0 ? 0.4 - v * 0.5 : 0.4 - v * 2; }
  else { o.shape = 'relaxed'; o.shape2 = 'loose'; o.mix = ((v - 0.2) / 0.8) * 0.9; }
}

const resting = [new Posed().place(), new Posed().place()], curled = bend(), thumbAt = V(), was = new Float32Array(POSE), mixed = new Float32Array(POSE);
let onto = 0, coming = 0;

function restFingers(f: Frame, s: number, o: ArmGoal, t: number, stir: number) {
  const F = formOf(f.arms);
  if (!F) return;
  const P = resting[s].init(F, 1), z = F.size;
  curlBend(curled, (s ? 0.95 : 0.7) + 0.06 * Math.sin(t * 0.8), s ? 0.22 : 0.14, 0.012);
  for (let i = 0; i < 4; i++) {
    const w = stir * Math.max(0, Math.sin(t * 6 - i * 0.8));
    curled[i * 4 + 1] -= w * 0.12; curled[i * 4 + 2] -= w * 0.1;
  }
  P.bendAll(curled);
  P.aim('flat', thumbAt.set(F.mid - F.half - (0.01 + 0.003 * Math.sin(t * 0.7)) * z, F.under - 0.012 * z, -F.knuckle * 1.3), 0.25, 0.6);
  o.digits = P.pose;
}

function lap(f: Frame, k: Kit, s: number, o: ArmGoal) {
  bodyHand(f, k, s, o);
  o.rooted = 1;
  k.bone(thigh(s), a); k.bone(shin(s), b);
  fwd.subVectors(b, a);
  const len = fwd.length();
  if (len < 0.1) return o;
  fwd.divideScalar(len);
  const x = side(s), t = f.time + s * 3.7;
  across.set(-fwd.z, 0, fwd.x).normalize();
  const along = (s ? 0.5 : 0.4) + 0.015 * Math.sin(t * 0.37), inward = (s ? 0.18 : 0.7) + 0.05 * Math.sin(t * 0.29);
  o.at.copy(a).addScaledVector(fwd, len * along).addScaledVector(across, x * (s ? 0.02 : 0.055));
  const top = f.lap?.(along) ?? 0;
  o.at.y += (top > 0 ? top + (s ? 0.055 : 0.05) : s ? 0.145 : 0.14) + Math.sin(t * 1.4) * 0.002;
  o.fingers.copy(fwd).addScaledVector(across, -x * inward); o.fingers.y += 0.06; o.fingers.normalize();
  o.palm.set(0, -1, 0).addScaledVector(across, -x * (s ? 0.3 : 0.35)).normalize();
  if (s) { o.elbow.copy(across).multiplyScalar(x * 0.3).addScaledVector(fwd, -0.8); o.elbow.y -= 0.5; }
  else { o.elbow.copy(across).multiplyScalar(x * 1).addScaledVector(fwd, -0.5); o.elbow.y -= 0.3; }
  const stir = Math.max(0, Math.sin(t * 0.53)) ** 6;
  for (let i = 0; i < 4; i++) o.curl[i] = (s ? -0.2 : -0.32) + i * 0.08 + 0.06 * Math.sin(t * 0.9 + i * 0.7) + stir * 0.25 * Math.sin(t * 7 - i * 0.8);
  o.curl[4] = 0.1 + 0.08 * Math.sin(t * 0.7);
  restFingers(f, s, o, t, stir);
  return o;
}

function fingersOnto(f: Frame, s: number, w: number) {
  if (w <= 0 || taken || f.held || f.reaching) return;
  const F = formOf(f.arms);
  if (!F) return;
  const H = F.hands, i1 = shapeIndex(g.shape), i2 = shapeIndex(g.shape2);
  H.pose(i1, g.radius, was);
  if (g.mix > 0 && i2 !== i1) mixPose(was, was, H.pose(i2, g.radius, mixed), clamp(g.mix, 0, 1));
  H.bend(was, g.curl);
  g.digits = mixPose(resting[s].pose, was, resting[s].pose, w);
}

const rising = new ArmGoal();
function lowered(f: Frame, k: Kit, s: number, o: ArmGoal) {
  const x = side(s), sh = f.shoulders[s];
  const on = coming, u = lerp(onto, clamp((onto - (s ? 0 : 0.12)) / 0.88, 0, 1), on), off = lerp(u * u * (3 - 2 * u), u, on * 0.5);
  if (off > 0) lap(f, k, s, rising);
  fwd.set(0, 0, -1).transformDirection(f.toWorld); fwd.y = 0; fwd.normalize();
  across.set(-fwd.z, 0, fwd.x);
  k.bone(thigh(s), a);
  o.at.copy(sh).addScaledVector(across, x * 0.08).addScaledVector(fwd, 0.06); o.at.y -= (f.arms.upper + f.arms.fore) * 0.88;
  o.at.y = Math.max(o.at.y, a.y + 0.05);
  c.subVectors(o.at, f.eye);
  if (c.lengthSq() < 0.36) { if (c.lengthSq() < 1e-4) c.set(0, -1, 0); o.at.copy(f.eye).addScaledVector(c.normalize(), 0.6); }
  o.fingers.set(0, -1, 0).addScaledVector(fwd, 0.3).normalize();
  o.palm.copy(across).multiplyScalar(-x);
  o.elbow.copy(fwd).negate().addScaledVector(across, x * 0.4);
  o.rooted = 1;
  if (off > 0) {
    if (on > 0) {
      c.copy(rising.at).addScaledVector(across, x * 0.2).addScaledVector(fwd, -0.1); c.y -= 0.06;
      o.at.lerp(c, ramp(0, 0.3, off) * on);
    }
    blend(o, rising, off);
    o.at.y += Math.sin(Math.PI * off) * 0.05 * on;
  }
  return o;
}

function outside(m: Crossing, p: THREE.Vector3, room: number) {
  const into = (p.x - m.from.x) * m.dx + (p.z - m.from.z) * m.dz - m.near + room, under = m.top + 0.06 - p.y;
  if (into <= 0 || under <= 0 || into > m.far - m.near + 2 * room) return;
  if (under < into) p.y += under; else { p.x -= m.dx * into; p.z -= m.dz * into; }
}

function ledge(f: Frame, s: number, m: Crossing, u: number) {
  const x = side(s), vault = m.kind === 'vault';
  fwd.set(m.dx, 0, m.dz); across.set(-m.dz, 0, m.dx);
  outside(m, g.at, 0.2);
  const deep = clamp((m.far - m.near) * 0.5, 0.02, 0.06), off = x * (vault ? 0.16 : 0.21);
  a.set(m.from.x + m.dx * (m.near + deep) + across.x * off, m.top + 0.07, m.from.z + m.dz * (m.near + deep) + across.z * off).addScaledVector(fwd, -0.05);
  let ahead = (a.x - f.eye.x) * m.dx + (a.z - f.eye.z) * m.dz;
  const on = clamp(0.22 - ahead, 0, Math.max(0, Math.min(0.3, m.far - m.near - deep - 0.05)));
  a.addScaledVector(fwd, on); ahead += on;
  if (vault) {

    if (s) {
      const w = ramp(0, 0.1, u) * (1 - ramp(0.7, 1, u)) * cross;
      other.copy(g);
      other.at.copy(f.eye).addScaledVector(across, x * 0.28).addScaledVector(fwd, 0.12); other.at.y -= 0.5;
      outside(m, other.at, 0.22); other.rooted = 0;
      blend(g, other, w);
      outside(m, g.at, 0.2);
      return;
    }
    const w = ramp(0, 0.05, u) * ramp(-0.3, 0, ahead) * (1 - ramp(0.85, 1, u)) * cross;
    if (w <= 0) return;
    under(f, x);
    c.subVectors(a, b);
    const d = c.length(), most = (f.arms.upper + f.arms.fore) * 1.3;
    if (d > most) a.copy(b).addScaledVector(c, most / d);
    own.at.copy(a);
    own.fingers.copy(fwd).addScaledVector(across, -x * 0.35); own.fingers.y = -0.05; own.fingers.normalize();
    own.palm.set(0, -1, 0).addScaledVector(fwd, 0.05).normalize();
    own.elbow.copy(across).multiplyScalar(x).addScaledVector(fwd, -0.6); own.elbow.y = 0;
    own.rooted = 0;
    blend(g, own, w);
    outside(m, g.at, 0.08);
    g.mix *= 1 - w; if (w > 0.5) g.shape = 'flat'; for (let i = 0; i < 5; i++) g.curl[i] = lerp(g.curl[i], i < 4 ? 0.05 : 0, w);
    return;
  }
  const w = ramp(0, 0.1, u) * (1 - ramp(0.8, 1, u)) * cross;
  if (w <= 0) return;
  hung.write(own, s, REACH);
  own.rooted = 0;
  const press = ramp(0.15, 0.85, u);
  hung.at(x * 0.2, lerp(-0.16, -0.27, press), lerp(0.5, 0.42, press), own.at);
  under(f, x);
  c.subVectors(a, b);
  const d = c.length(), most = (f.arms.upper + f.arms.fore) * 1.2;
  if (d > most) a.copy(b).addScaledVector(c, most / d);
  const meet = ramp(0, 0.15, u) * (1 - ramp(most + 0.2, most + 0.9, d)) * ramp(-0.1, 0.1, ahead);
  own.at.lerp(a, meet);
  c.copy(fwd).addScaledVector(across, -x * 0.15); c.y = lerp(-0.15 - 0.3 * press, -0.05, meet);
  own.fingers.lerp(c.normalize(), 0.3 + meet * 0.7).normalize();
  c.set(0, -1, 0).addScaledVector(fwd, 0.3 * (1 - meet) + 0.05).normalize();
  own.palm.lerp(c, 0.3 + meet * 0.7).normalize();
  blend(g, own, w);
  outside(m, g.at, 0.08);
  g.mix *= 1 - w; if (w > 0.5) g.shape = 'flat'; for (let i = 0; i < 5; i++) g.curl[i] = lerp(g.curl[i], i < 4 ? 0.12 : 0, w);
}
function under(f: Frame, x: number) { b.set(f.eye.x + across.x * x * 0.19, f.eye.y - 0.25, f.eye.z + across.z * x * 0.19); }

const layer: Layer = {
  start(ctx) {
    const ev = ctx.events;
    ev.on('player:land', (e) => { if (active) landed = Math.max(landed, e.speed); });
    ev.on('player:jump', () => { if (active) jumped = true; });
    ev.on('player:knocked', (e) => {
      if (!active) return;
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      kx = e.dx * cs - e.dz * sn; kz = -e.dx * sn - e.dz * cs; kk = clamp(e.strength, 0.3, 1.2);
    });
  },
  stop() { active = false; taken = false; },
  after() { if (kit) taken = kit.goal(0).at.distanceToSquared(left[0]) > 1e-4 || kit.goal(1).at.distanceToSquared(left[1]) > 1e-4; },
  pose(f, k) {
    if (f.view !== 'foot' && f.view !== 'seat' && f.view !== 'swim') { active = false; return; }
    const P = f.player as Inner, dt = f.dt;
    const fresh = f.fresh && !active;
    if (fresh) probe = 0;
    read(f, P);
    yaw = f.yaw;
    const wantSeat = f.view === 'seat' ? 1 : 0;
    if (fresh) { S.reset(G); staged.reset(f, S); idle.reset(); taken = false; seat = wasSeat = onto = wantSeat; moving = lower = 0; cross = 0; crossing = null; landed = kk = 0; jumped = false; }
    active = true;
    if (landed) { S.land(landed); landed = 0; }
    if (jumped) { S.jump(); jumped = false; }
    if (kk) { S.knock(kx, kz, kk); kk = 0; }
    S.update(dt, G);
    if (wantSeat !== wasSeat) { wasSeat = wantSeat; moving = wantSeat ? 0.9 : 0.6; }
    const way = f.anim.crossing, sat = !!wantSeat && way < 0 && (onto > 0 || moving <= 0 || f.anim.shown.startsWith('sit'));
    moving = way >= 0 ? Math.max(moving, 0.15) : sat && onto >= 1 ? 0 : Math.max(0, moving - dt);
    lower = clamp(lower + (moving > 0 ? dt / (lower < 0.8 ? 0.07 : 0.25) : -dt / 0.6), 0, 1);
    const goal = wantSeat ? (way >= 0 ? clamp((way - 0.05) / 0.95, 0, 1) : sat ? 1 : 0) : way >= 0 ? 1 - clamp((way - 0.08) / 0.62, 0, 1) : 0;
    onto += clamp(goal - onto, -dt * 3, dt * 0.9);
    coming = wantSeat ? 1 : Math.max(0, coming - dt * 4);
    if (lower >= 1) seat = wantSeat; else seat += (wantSeat - seat) * damp(5, dt);

    const cl = P.climber, m = cl?.move ?? null;
    if (m && !m.low) { crossing = m; crossT = clamp(cl!.t / Math.max(0.1, m.duration), 0, 1); cross = Math.min(1, cross + dt * 20); }
    else if ((cross = Math.max(0, cross - dt * 6)) === 0) crossing = null;

    if (G.swim) hung.set(f, 0.6, 0.9); else if (crossing) hung.set(f, 0.85, 0.9);
    steady(f, fresh);
    if (!G.swim) staged.update(f, G, S, taken || !!f.held || !!f.reaching);
    if (!G.swim) idle.update(f, G, S, taken || !!f.held || !!f.reaching);
    for (let s = 0; s < 2; s++) {
      g.reset(); g.weight = 1; g.ease = 0.05;
      if (G.swim) {
        hung.write(g, s, S.arms[s], 0, 0.7);
        const line = P.wading?.line;
        if (line !== undefined && f.eye.y - line > 0.1 && f.eye.y - line < 0.8) g.at.y = lerp(g.at.y, line + 0.03 + (S.arms[s][1] + 0.23) * 0.8, 0.75);
        g.shape = 'flat'; g.shape2 = 'fist'; g.mix = 0.08;
        k.put(s, g);
        continue;
      }
      carry(f, s, g);
      close(g, S.close[s]);
      g.curl.set(S.curl[s]);
      staged.pose(f, s, S, g, 1 - Math.max(cross, seat, ramp(0, 1, lower)));
      if (crossing) ledge(f, s, crossing, crossT);
      if (seat > 0.001) {
        other.copy(g); lap(f, k, s, other); blend(g, other, seat); g.mix *= 1 - seat;
      }
      if (lower > 0) { other.copy(g); blend(g, lowered(f, k, s, other), ramp(0, 1, lower)); g.mix *= 1 - lower; }
      if (seat > 0.001 || lower > 0) fingersOnto(f, s, ramp(0.2, 0.9, lerp(seat, onto, ramp(0, 1, lower))));
      k.put(s, g);
    }
    if (!G.swim) idle.pose(f, k.goal(0), k.goal(1), 1 - Math.max(cross, seat, ramp(0, 1, lower)));
    kit = k; left[0].copy(k.goal(0).at); left[1].copy(k.goal(1).at);
  },
};
export default layer;
