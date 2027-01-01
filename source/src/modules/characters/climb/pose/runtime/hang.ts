
import { Quaternion, Vector3, type Material, type Matrix3 } from 'three/webgpu';
import type { Part } from '../../../detail/bind.ts';
import { CHEST, HIPS, NB, hand, shin, thigh, type Rig } from '../../../rig.ts';
import { COLS, FIRST_SLOT, NODES, ROWS, nodeAt, type Garment } from './garment.ts';

export const HANG = {
  rate: 9, damp: 0.35, follow: 22,
  inertia: 0.013, wind: 0.015,
  twist: 0.07,
  kick: 0.06, trail: 0.04, sway: 0.065,
  open: 0.04, flutter: 0.02,
  out: 0.11, slide: 0.13, rise: 0.03,
  drop: 0.12, tuck: 1.2, seat: 0.018,
  share: 0.35,
  wave: 0.014,
};

export interface Hang {
  gain: number; room: Float32Array;
  flare?: number;
}

export function flareOf(m: Material | Material[] | undefined) {
  const x = (m as Material | undefined)?.userData?.flare;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(1, x) : 0;
}

const TURN = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (x: number, cap: number) => (cap > 1e-5 ? cap * Math.tanh(x / cap) : 0);

export function hangOf(m: Material | Material[] | undefined) {
  const x = (m as Material | undefined)?.userData?.hang;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(1.5, x) : 0;
}

export function layHang(g: Garment, own: Part, parts: Part[], gain: number, flare = 0, within?: Float32Array): Hang {
  const room = new Float32Array(NODES).fill(0.02), c = g.centre;
  const under = new Float32Array(NODES), mine = new Float32Array(NODES), count = new Float32Array(NODES);
  for (const p of parts) {
    if (p.kind !== 'body') continue;
    for (let i = 0; i < p.n; i++) {
      const x = p.P[i * 3] - c.x, y = p.P[i * 3 + 1], z = p.P[i * 3 + 2] - c.z;
      if (y < g.hem - 0.05 || y > g.hem + 0.6) continue;
      const r = Math.hypot(x, z);
      if (r > 0.3 || r < 0.03) continue;
      for (let k = 0; k < NODES; k++) {
        const n = g.nodes[k];
        if (Math.abs(y - n.at.y) > 0.03 || (x * n.out.x + z * n.out.z) / r < 0.985) continue;
        if (p === own && (!within || within[i] > 0.75)) { mine[k] += r; count[k]++; } else if (r > under[k]) under[k] = r;
      }
    }
  }
  for (let k = 0; k < NODES; k++) if (under[k] > 0 && count[k] > 0) room[k] = clamp(mine[k] / count[k] - under[k] - 0.008, 0.002, 0.03);
  return flare ? { gain, room, flare } : { gain, room };
}

export class Swing {
  readonly x = Array.from({ length: COLS }, () => new Vector3());
  readonly v = Array.from({ length: COLS }, () => new Vector3());
  readonly n = Array.from({ length: NODES }, () => new Vector3());
  readonly nv = Array.from({ length: NODES }, () => new Vector3());
  readonly vel = new Vector3(); readonly acc = new Vector3();
  readonly hips = new Vector3(); readonly hv = new Vector3(); readonly ha = new Vector3();
  seen = 0; yaw = 0; spin = 0; time = 0; live = 0; turned = 0;
}

export const ripple = (phase: number, amp: number) => -(1 + Math.round(clamp(amp, 0, 1) * 63) * 8 + (((phase % TURN) + TURN) % TURN));

const q = new Quaternion(), inv = new Quaternion(), t = new Vector3(), a = new Vector3(), b = new Vector3(), goal = new Vector3(), d = new Vector3(), air = new Vector3(), push = new Vector3(), down = new Vector3(), hipQ = new Quaternion();
const swing = [0, 0], hands = [new Vector3(), new Vector3()], knees = [new Vector3(), new Vector3()];
const next = Array.from({ length: COLS }, () => new Vector3());
const EDGE = [1, 0.65, 0.3, 0.1];

function carry(T: Float32Array, at: number, bone: number, p: Vector3, out: Vector3) {
  const i = at + bone * 8;
  return out.copy(p).applyQuaternion(q.fromArray(T, i)).add(t.fromArray(T, i + 4));
}

export interface Stance { x: number; y: number; z: number; yaw: number; size: number; flip: number }

export function poseHang(g: Garment, H: Hang, s: Swing, rig: Rig, T: Float32Array, at: number, st: Stance, vel: Vector3, dt: number, jump: boolean, w: number, back?: Matrix3[]) {
  const R = rig.rest;
  carry(T, at, HIPS, R[HIPS], b);
  hipQ.fromArray(T, at + HIPS * 8); inv.copy(hipQ).invert();
  down.set(0, -1, 0).applyQuaternion(inv);
  for (let i = 0; i < 2; i++) {
    carry(T, at, thigh(i), R[thigh(i)], a);
    carry(T, at, shin(i), R[shin(i)], knees[i]).sub(a).applyQuaternion(inv).normalize();
    swing[i] = Math.atan2(-knees[i].z, -knees[i].y);
    carry(T, at, hand(i), R[hand(i)], hands[i]).sub(b).applyQuaternion(inv).add(R[HIPS]);
  }
  a.set(0, 0, -1).applyQuaternion(q.fromArray(T, at + CHEST * 8));
  a.x *= st.flip;
  const yaw = st.yaw + Math.atan2(-a.x, -a.z);
  const seated = sm(Math.min(swing[0], swing[1]), 0.8, 1.3);
  const fresh = jump || !s.seen;

  if (fresh) {
    for (let c = 0; c < COLS; c++) { s.x[c].set(0, 0, 0); s.v[c].set(0, 0, 0); }
    for (let k = 0; k < NODES; k++) { s.n[k].set(0, 0, 0); s.nv[k].set(0, 0, 0); }
    s.vel.copy(vel); s.acc.set(0, 0, 0); s.hips.copy(b); s.hv.set(0, 0, 0); s.ha.set(0, 0, 0);
    s.yaw = yaw; s.spin = 0; s.seen = 1; s.live = 0; s.turned = 0;
  } else if (dt > 0) {
    s.time += dt;
    const k = 1 - Math.exp(-8 * dt);
    a.subVectors(vel, s.vel).divideScalar(dt).clampLength(0, 12);
    s.acc.lerp(a, k); s.vel.copy(vel);
    d.subVectors(b, s.hips).divideScalar(dt).clampLength(0, 4);
    s.hips.copy(b);
    a.subVectors(d, s.hv).divideScalar(dt).clampLength(0, 15);
    s.hv.lerp(d, k); s.ha.lerp(a, k);
    let turn = yaw - s.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    s.yaw = yaw;
    s.spin += (clamp(turn / dt, -8, 8) * st.flip - s.spin) * k;
  }
  air.copy(s.vel).applyQuaternion(inv);
  push.copy(s.acc).addScaledVector(s.ha, 0.35).applyQuaternion(inv);
  const speed = Math.hypot(air.x, air.z), pace = sm(speed, 0.3, 3.8), moving = sm(speed, 0.1, 1.0);
  s.turned = Math.max(sm(Math.abs(s.spin), 1.5, 4.5), s.turned * Math.exp(-3 * dt));
  const turning = s.turned;
  const stride = clamp(swing[1] - swing[0], -1.2, 1.2);
  const steps = Math.ceil(dt * 90), h = steps ? dt / steps : 0;
  s.live = fresh ? 0 : s.live + (Math.max(pace, 0.6 * turning) - s.live) * (1 - Math.exp(-4 * dt));

  for (let c = 0; c < COLS; c++) {
    const n = g.nodes[nodeAt(c, 0)], side = n.at.x < 0 ? 0 : 1, mine = sm(Math.abs(n.at.x), 0, 0.08);
    const sw = swing[side] * (0.5 + 0.5 * mine) + swing[1 - side] * 0.5 * (1 - mine);
    const front = -n.out.z, edge = g.open ? EDGE[Math.min(c, COLS - 1 - c)] : 0;
    const calm = 1 - 0.6 * turning;
    goal.set(0, 0, 0);
    goal.addScaledVector(push, -HANG.inertia * calm);
    goal.x -= air.x * HANG.wind * calm; goal.z -= air.z * HANG.wind * calm;
    const lean = sm(Math.hypot(down.x, down.z), 0.06, 0.2) * (1 - sm(Math.hypot(down.x, down.z), 0.6, 0.9));
    goal.x += down.x * HANG.drop * lean; goal.z += down.z * HANG.drop * lean;
    goal.y = goal.y * 0.3;
    const cx = n.at.x - g.centre.x, cz = n.at.z - g.centre.z, lag = clamp(-s.spin * HANG.twist, -0.3, 0.3);
    goal.x += cz * lag; goal.z -= cx * lag;
    if (front > 0) goal.addScaledVector(n.out, front * Math.max(0, sw - 0.15) * HANG.kick * moving * calm);
    else {
      goal.addScaledVector(n.out, -front * Math.max(0, -sw) * HANG.trail * 1.5 * moving * calm);
      goal.x += -front * stride * HANG.sway * moving * calm;
    }
    goal.y += Math.max(0, sw - 0.3) * Math.max(0, front) * 0.015 * moving;
    if (edge) {
      const sg = c < COLS / 2 ? 1 : -1;
      goal.x += sg * edge * HANG.open * (0.2 * pace + 1.1 * Math.max(0, sw - 0.2) * moving) * calm;
      if (H.flare) {
        const flap = 0.5 + 0.5 * Math.sin(s.time * 7 + c * 2.1);
        goal.x += sg * edge * H.flare * (0.05 * pace + 0.03 * flap * pace) * calm;
        goal.addScaledVector(n.out, edge * H.flare * 0.045 * pace * (0.4 + flap) * calm);
      }
    }
    const ph = s.time * 8 - c * 1.5;
    goal.addScaledVector(n.out, (0.3 + Math.sin(ph)) * HANG.flutter * pace * calm);
    goal.x += n.out.z * Math.sin(ph * 0.6 + 2) * HANG.flutter * 0.6 * pace;
    goal.y += Math.sin(ph * 0.7 + 1) * HANG.flutter * 0.5 * pace;
    goal.clampLength(0, 0.22).multiplyScalar(1 - seated);
    if (fresh) { s.x[c].copy(goal).multiplyScalar(0.5); continue; }
    const om = HANG.rate * (1 + 0.1 * Math.sin(c * 2.4)), K = om * om, C = 2 * (HANG.damp + 0.15 * (1 - moving) + 0.3 * turning) * om;
    const x = s.x[c], v = s.v[c];
    for (let i = 0; i < steps; i++) {
      v.x += ((goal.x - x.x) * K - C * v.x) * h; v.y += ((goal.y - x.y) * K - C * v.y) * h; v.z += ((goal.z - x.z) * K - C * v.z) * h;
      x.addScaledVector(v, h);
      const into = x.dot(n.out) + H.room[c];
      if (into < 0) { x.addScaledVector(n.out, -into); const vn = v.dot(n.out); if (vn < 0) v.addScaledVector(n.out, -vn); }
    }
  }
  for (let c = 0; c < COLS; c++) {
    const l = c > 0 ? c - 1 : g.open ? c : COLS - 1, r = c < COLS - 1 ? c + 1 : g.open ? c : 0;
    next[c].addVectors(s.x[l], s.x[r]).multiplyScalar(0.5);
  }
  const mixK = fresh ? HANG.share : 1 - Math.exp(-HANG.share * 30 * dt);
  for (let c = 0; c < COLS; c++) s.x[c].lerp(next[c], mixK);

  for (let c = 0; c < COLS; c++) for (let r = ROWS - 1; r >= 0; r--) {
    const k = nodeAt(c, r), lead = r === ROWS - 1 ? s.x[c] : s.n[nodeAt(c, r + 1)], x = s.n[k], v = s.nv[k];
    if (fresh) { x.copy(s.x[c]); continue; }
    const om = HANG.follow * (0.8 + 0.25 * r), K = om * om, C = 2 * 0.55 * om;
    for (let i = 0; i < steps; i++) {
      v.x += ((lead.x - x.x) * K - C * v.x) * h; v.y += ((lead.y - x.y) * K - C * v.y) * h; v.z += ((lead.z - x.z) * K - C * v.z) * h;
      x.addScaledVector(v, h);
    }
  }

  const phase = s.time * 9, flare = H.flare ?? 0;
  for (let k = 0; k < NODES; k++) {
    const c = k % COLS, r = (k / COLS) | 0, n = g.nodes[k], loose = 1 - r / ROWS;
    const fall = loose ** 1.4 * H.gain;
    d.copy(s.n[k]).multiplyScalar(fall);
    const ox = n.out.x, oz = n.out.z, tx = -oz, tz = ox;
    let away = d.x * ox + d.z * oz, along = d.x * tx + d.z * tz;
    const rear = sm(oz, -0.6, 0.2);
    const side = n.at.x < 0 ? 0 : 1, front = sm(-oz, 0.1, 0.7) * sm(Math.abs(n.at.x), 0, 0.08);
    const held = Math.max(0.03 * sm(swing[side], 0.3, 1.0) * front, 0.01 * sm(Math.max(Math.abs(swing[0]), Math.abs(swing[1])), 0.3, 0.8) * (1 - rear)) * loose * (1 - seated);
    const striding = sm(Math.max(Math.abs(swing[0]), Math.abs(swing[1])), 0.15, 0.6);
    const seat = sm(oz, 0.2, 0.8), room = Math.max(H.room[k], HANG.seat * seat);
    away -= room * HANG.tuck * Math.max(striding, turning) * rear * loose;
    away = Math.max(away, held - room * rear);
    for (let i = 0; i < 2; i++) {
      const near = 1 - sm(hands[i].distanceTo(n.at), 0.06, 0.18);
      if (away > 0) away *= 1 - 0.5 * near;
    }
    away = away > 0 ? ease(away, HANG.out * (1 - 0.5 * rear - 0.2 * rear * flare) * (1 + 0.25 * flare * (1 - rear)) * (1 - 0.7 * turning) * loose * H.gain) : -ease(-away, room * loose);
    along = ease(along, HANG.slide * (0.75 - 0.2 * rear + 0.25 * flare * (1 - rear)) * (1 - 0.6 * turning) * loose * H.gain);
    const rad = Math.max(0.1, Math.hypot(n.at.x - g.centre.x, n.at.z - g.centre.z)), turn = along / rad;
    const cs = Math.cos(turn), sn = Math.sin(turn), far = rad + away + 0.01 * Math.abs(sn);
    d.x = (ox * cs + tx * sn) * far - ox * rad; d.z = (oz * cs + tz * sn) * far - oz * rad;
    if (away > 0) d.y += away * away;
    d.y = d.y > 0 ? ease(d.y, HANG.rise * (1 - 0.7 * rear) * loose) : -ease(-d.y, 0.012 * loose);
    if (g.open) {
      const e = Math.min(c, COLS - 1 - c), sg = c < COLS / 2 ? 1 : -1;
      if (e < 2 && d.x * sg < 0) d.x = -sg * ease(-d.x * sg, (e ? 0.04 : 0.015) * loose);
    }
    const on = w * (1 - seated);
    d.multiplyScalar(on);
    if (back) d.lerp(a.copy(d).applyQuaternion(hipQ).applyMatrix3(back[k]), 0.6 * (1 - turning)).clampLength(0, (0.12 + 0.03 * flare * (1 - rear)) * loose * H.gain);
    const i = at + (NB + FIRST_SLOT) * 8 + k * 4;
    T[i] = d.x; T[i + 1] = d.y; T[i + 2] = d.z;
    T[i + 3] = ripple(phase, (0.7 * s.live + 0.3 * flare * s.live + s.nv[nodeAt(c, 0)].length() * 0.6) * loose * on * Math.min(1, H.gain) * (1 - 0.5 * rear) * (1 - 0.6 * turning));
  }
}
