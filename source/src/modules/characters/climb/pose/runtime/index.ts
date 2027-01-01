import * as TSL from 'three/tsl';
import { Matrix3, Quaternion, Vector3 } from 'three/webgpu';
import { JUMP } from '../../../detail/sway.ts';
import { CHEST, HIPS, NB, fore, hand, shin, thigh, upper } from '../../../rig.ts';
import { CLOTH, animated, deformOf, marksOf, source } from '../authored.ts';
import { CLOTH_CALM } from '../deform/calm.ts';
import { markSwung, read } from '../store.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../lane.ts';
import { ATTR, COLS, FIRST_SLOT, LIMB, NODES, ROWS, findGarment, limbBone, limbEnd, nodeAt, type Garment, type Node } from './garment.ts';
import { SwingState, laySwing, poseSwing, swingOf } from './free-swing.ts';
import { swingVertex } from './free-swing-draw.ts';
import { HANG, flareOf, hangOf, layHang, poseHang, Swing } from './hang.ts';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = () => new Vector3();
const many = (n: number) => Array.from({ length: n }, V);

const TUNE = { step: 1 / 60, damp: 2.0, hold: 0.011, wind: 1.3, grav: 3, inertia: 5, open: 0.06, leg: 0.06, reach: 0.16, out: 0.045, slide: 0.14, fold: 2, limb: 0.05, sag: 0.018, twist: 1.5, marked: 0.6 };
const FULL = { move: 1, out: 1, slide: 1, fold: 1, open: 1, wind: 1 };
const LIMB_SLOT = FIRST_SLOT + NODES / 2;

export class Cloth {
  readonly o = many(NODES);
  readonly p = many(NODES);
  readonly was = many(NODES);
  readonly nv = many(NODES);
  readonly kick = many(NODES);
  readonly fold = new Float32Array(NODES);
  readonly lo = many(4); readonly lv = many(4); readonly lw = many(4); readonly ln = many(4); readonly ls = many(4);
  readonly last = V(); readonly vel = V(); readonly acc = V();
  seen = 0; open = 0; owed = 0; yaw = 0; spin = 0; lag = 0; lagV = 0;
  readonly swing = new Swing();
  free: SwingState | null = null;
  of: Garment | null = null;
  reset() {
    this.seen = 0; this.open = 0; this.owed = 0; this.spin = 0; this.lag = 0; this.lagV = 0; this.vel.set(0, 0, 0); this.acc.set(0, 0, 0);
    for (let k = 0; k < NODES; k++) { this.o[k].set(0, 0, 0); this.p[k].set(0, 0, 0); this.nv[k].set(0, 0, 0); this.kick[k].set(0, 0, 0); }
    this.fold.fill(0);
    for (let l = 0; l < 4; l++) { this.lo[l].set(0, 0, 0); this.lv[l].set(0, 0, 0); this.ln[l].set(0, 0, 0); this.ls[l].set(0, 0, 0); }
  }
}

const S = many(NODES), PIN = many(COLS), GOAL = many(NODES), OUT = many(NODES), PUSH = many(NODES), CUFF = many(4);
const M = Array.from({ length: NODES }, () => new Matrix3());
const hipQ = new Quaternion(), hipT = V(), hipInv = new Quaternion(), q = new Quaternion(), t = V(), tmp = V(), tmp2 = V(), dir = V(), push = V(), world = V(), dv = V(), pt = V();
const legs = [0, 1].map(() => ({ h: V(), k: V(), front: V(), on: 1 }));
const hands = many(2), arm = [0, 0], swing = [0, 0];
const UP = new Vector3(0, 1, 0), UPB = V();
const GIVE = Array.from({ length: COLS }, (_, c) => 1 + 0.15 * Math.sin(c * 2.4 + 1.3));
let limit = 0.05;

function carry(T: Float32Array, at: number, b: number, p: Vector3, out: Vector3) {
  const i = at + b * 8;
  return out.copy(p).applyQuaternion(q.fromArray(T, i)).add(t.fromArray(T, i + 4));
}

function skinNode(T: Float32Array, at: number, n: Node, s: Vector3, m?: Matrix3) {
  s.set(0, 0, 0);
  const e = m?.elements;
  e?.fill(0);
  for (let j = 0; j < n.skin.b.length; j++) {
    const w = n.skin.w[j];
    s.addScaledVector(carry(T, at, n.skin.b[j], n.at, tmp), w);
    if (!e) continue;
    const { x, y, z, w: qw } = q;
    e[0] += w * (1 - 2 * (y * y + z * z)); e[1] += w * 2 * (x * y + z * qw); e[2] += w * 2 * (x * z - y * qw);
    e[3] += w * 2 * (x * y - z * qw); e[4] += w * (1 - 2 * (x * x + z * z)); e[5] += w * 2 * (y * z + x * qw);
    e[6] += w * 2 * (x * z + y * qw); e[7] += w * 2 * (y * z - x * qw); e[8] += w * (1 - 2 * (x * x + y * y));
  }
  m?.invert();
}

const edgeOf = (c: number) => { const d = Math.min(c, COLS - 1 - c); return d === 0 ? 1 : d === 1 ? 0.5 : d === 2 ? 0.15 : 0; };
const ease = (x: number, cap: number) => (cap > 1e-5 ? cap * Math.tanh(x / cap) : 0);

function collide(g: Garment, k: number, o: Vector3) {
  const n = g.nodes[k], r = (k / COLS) | 0, c = k % COLS, e = g.open ? edgeOf(c) : 0;
  const out = OUT[k], loose = 1 - r / ROWS, reach = TUNE.reach * loose * (1 + 0.2 * e);
  const d = o.dot(out), cap = TUNE.out * loose;
  if (d < -n.room) o.addScaledVector(out, -n.room - d);
  else if (d > cap * 2) o.addScaledVector(out, cap * 2 - d);
  o.clampLength(0, reach);
  const rise = o.dot(UPB), most = 0.003 * loose;
  if (rise > most) o.addScaledVector(UPB, most - rise);
  pt.copy(S[k]).add(o);
  for (let s = 0; s < 2; s++) {
    const L = legs[s], rad = n.near[s] * L.on;
    tmp2.subVectors(L.k, L.h);
    const u = clamp(tmp.subVectors(pt, L.h).dot(tmp2) / tmp2.lengthSq(), 0, 1);
    tmp2.multiplyScalar(u).add(L.h);
    push.subVectors(pt, tmp2);
    const dist = push.length();
    if (dist >= rad) continue;
    const deep = rad - dist, bend = sm(deep, 0, 0.05);
    push.normalize().addScaledVector(L.front, -n.out.z * 0.6 * bend).normalize();
    push.addScaledVector(UPB, -Math.max(0, push.dot(UPB)));
    pt.addScaledVector(push, Math.min(deep, limit));
  }
  o.subVectors(pt, S[k]).clampLength(0, reach * 1.1);
  const lift = o.dot(UPB);
  if (lift > most * 2) o.addScaledVector(UPB, most * 2 - lift);
  if (e > 0) {
    const sg = c < COLS / 2 ? 1 : -1, least = -0.02 * (1 - e);
    tmp.copy(o).applyQuaternion(hipInv);
    if (tmp.x * sg < least) { tmp.x = least * sg; o.copy(tmp.applyQuaternion(hipQ)); }
  }
}

function link(c: Cloth, a: number, b: number, pull: number, press: number) {
  const rest = S[a].distanceTo(S[b]);
  tmp.subVectors(S[b], S[a]).add(c.o[b]).sub(c.o[a]);
  const len = tmp.length();
  if (len < 1e-6) return;
  tmp.multiplyScalar(((len - rest) / len) * 0.5 * (len > rest ? pull : press));
  c.o[a].add(tmp); c.o[b].sub(tmp);
}

function pinLink(c: Cloth, a: number, col: number, stiff: number) {
  const rest = S[a].distanceTo(PIN[col]);
  tmp.subVectors(S[a], PIN[col]).add(c.o[a]);
  const len = tmp.length();
  if (len < 1e-6) return;
  c.o[a].addScaledVector(tmp, ((rest - len) / len) * stiff);
}

const nextOf = (g: Garment, c: number) => (c + 1 < COLS ? c + 1 : g.open ? -1 : 0);

function solve(g: Garment, c: Cloth) {
  for (let col = 0; col < COLS; col++) {
    pinLink(c, nodeAt(col, ROWS - 1), col, 0.8);
    for (let r = ROWS - 1; r > 0; r--) link(c, nodeAt(col, r), nodeAt(col, r - 1), 0.85, 0.3);
    const next = nextOf(g, col);
    if (next < 0) continue;
    for (let r = 0; r < ROWS; r++) {
      link(c, nodeAt(col, r), nodeAt(next, r), 0.6, 0.15);
      if (r + 1 < ROWS) link(c, nodeAt(col, r), nodeAt(next, r + 1), 0.15, 0.05);
    }
  }
  for (let k = 0; k < NODES; k++) collide(g, k, c.o[k]);
}

const SITS = /^sit/;
const SEATED = /^(sit_ground|sit_floor|drive|ride|kneel|work_kneel|car_|down|get_up|lie|sleep|tumble|roll|vault|mantle|stand_up|pick_up|duck|cower|catch_breath)/;

function pose(f: Frame, g: Garment, c: Cloth) {
  if (g.swing) {
    const name = f.anim?.cur?.clip?.name ?? '';
    poseSwing(g.swing, (c.free ??= new SwingState()), f.rig, f.table, f.out, f.P.stance, f.dt, f.jumped || f.dt > 0.5, f.w, SEATED.test(name), SITS.test(name));
    return;
  }
  const T = f.table, at = f.out, st = f.P.stance, R = f.rig.rest;
  hipQ.fromArray(T, at + HIPS * 8); hipT.fromArray(T, at + HIPS * 8 + 4); hipInv.copy(hipQ).invert(); UPB.copy(UP).applyQuaternion(hipQ);
  for (let s = 0; s < 2; s++) {
    const L = legs[s];
    carry(T, at, thigh(s), R[thigh(s)], L.h);
    L.front.set(0, 0, -1).applyQuaternion(q);
    carry(T, at, shin(s), R[shin(s)], L.k);
    tmp.subVectors(L.k, L.h).applyQuaternion(hipInv).normalize();
    L.on = 0.8 + 0.2 * sm(Math.acos(clamp(-tmp.y, -1, 1)), 0.1, 0.5);
    swing[s] = Math.atan2(-tmp.z, -tmp.y);
    carry(T, at, upper(s), R[upper(s)], tmp2);
    carry(T, at, fore(s), R[fore(s)], tmp);
    arm[s] = clamp(-tmp.sub(tmp2).applyQuaternion(hipInv).normalize().z, -0.8, 0.8);
    carry(T, at, hand(s), R[hand(s)], hands[s]);
  }
  const grid = g.hang ? 0 : NODES;
  for (let k = 0; k < NODES; k++) { skinNode(T, at, g.nodes[k], S[k], M[k]); if (grid) OUT[k].copy(g.nodes[k].out).applyQuaternion(hipQ); }
  if (grid) for (let k = 0; k < COLS; k++) skinNode(T, at, g.pins[k], PIN[k]);
  for (let l = 0; l < 4; l++) carry(T, at, limbBone(l), R[limbEnd(l)], CUFF[l]);

  world.copy(R[HIPS]).applyQuaternion(hipQ).add(hipT).multiplyScalar(st.size);
  world.x *= st.flip;
  world.applyAxisAngle(UP, st.yaw);
  world.x += st.x; world.y += st.y; world.z += st.z;

  const dt = f.dt > 0 ? Math.min(f.dt, 0.25) : 0;
  tmp.set(0, 0, -1).applyQuaternion(hipQ);
  tmp.x *= st.flip;
  const heading = st.yaw + Math.atan2(-tmp.x, -tmp.z);
  let jump = f.jumped || !c.seen || c.of !== g || f.dt > 0.5 || world.distanceTo(c.last) > JUMP;
  if (!jump && !dt) for (let k = 0; k < NODES; k++) if (S[k].distanceToSquared(c.was[k]) > 1e-6) { jump = true; break; }
  if (jump) {
    c.reset(); c.of = g; c.last.copy(world); c.seen = 1; c.yaw = heading;
    for (let k = 0; k < NODES; k++) c.was[k].copy(S[k]);
    for (let l = 0; l < 4; l++) c.lw[l].copy(CUFF[l]);
  }

  const seated = sm(Math.min(swing[0], swing[1]), 0.7, 1.3);
  limit = 0.025 - 0.02 * seated;

  if (dt && !jump) {
    dv.subVectors(world, c.last).divideScalar(dt);
    c.last.copy(world);
    dv.applyAxisAngle(UP, -st.yaw); dv.x *= st.flip; dv.divideScalar(st.size || 1);
    if (c.seen === 1) { c.vel.copy(dv); c.seen = 2; }
    tmp.copy(c.vel);
    c.vel.lerp(dv, 1 - Math.exp(-10 * dt));
    c.acc.subVectors(c.vel, tmp).clampLength(0, 15 * dt);
    let turn = heading - c.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    c.yaw = heading;
    const was = c.spin;
    c.spin += (clamp(turn / dt, -8, 8) - c.spin) * (1 - Math.exp(-10 * dt));
    c.lagV -= (c.spin - was) * st.flip * TUNE.twist;
    const n = Math.ceil(dt / TUNE.step), h = dt / n;
    for (let i = 0; i < n; i++) {
      c.lagV = (c.lagV - 60 * c.lag * h) * Math.exp(-6 * h);
      c.lag = clamp(c.lag + c.lagV * h, -0.4, 0.4);
    }
  }
  const speed = c.vel.length();
  const calm = g.calm ?? FULL;
  const openGoal = g.open ? clamp(speed * 0.22 + Math.max(0, swing[0], swing[1]) * 0.25, 0, 1) * (1 - seated) * calm.open : 0;
  c.open = jump ? openGoal : c.open + (openGoal - c.open) * (1 - Math.exp(-4 * dt));

  if (g.hang) {
    poseHang(g, g.hang, c.swing, f.rig, T, at, st, c.vel, dt, jump, f.w, M);
    if (dt && !jump) for (let k = 0; k < NODES; k++) c.was[k].copy(S[k]);
  }
  dir.set(0, 0, -1).applyQuaternion(hipQ);
  for (let k = 0; k < grid; k++) {
    const n = g.nodes[k], col = k % COLS, r = (k / COLS) | 0, loose = (1 - r / ROWS) * GIVE[col], goal = GOAL[k].set(0, 0, 0);
    const side = n.at.x < 0 ? 0 : 1, share = sm(Math.abs(n.at.x), 0, 0.08), sw = swing[side] * share + swing[1 - side] * (1 - share) * 0.5, front = -n.out.z;
    if (front > 0 && sw > 0) goal.addScaledVector(dir, front * Math.min(sw, 1.2) * TUNE.leg * loose);
    if (front < 0 && sw < 0) goal.addScaledVector(dir, front * Math.min(-sw, 0.6) * TUNE.leg * 0.5 * loose);
    goal.addScaledVector(dir, Math.abs(n.out.x) * arm[side] * 0.015 * (r / (ROWS - 1)));
    if (g.open) {
      const e = edgeOf(col) * (col < COLS / 2 ? 1 : -1);
      if (e) goal.addScaledVector(tmp.set(e * TUNE.open, 0, 0).applyQuaternion(hipQ), c.open * loose);
    }
    goal.multiplyScalar(1 - 0.8 * seated);
    if (seated > 0 && front > 0) goal.addScaledVector(tmp.set(0, -0.4, -1).normalize().applyQuaternion(hipQ), seated * front * 0.012 * loose);
  }

  if (jump) {
    if (grid) for (let k = 0; k < NODES; k++) { c.o[k].copy(GOAL[k]); collide(g, k, c.o[k]); }
    if (grid) {
      solve(g, c);
      for (let k = 0; k < NODES; k++) c.p[k].copy(c.o[k]);
    }
  } else if (dt) {
    const h = TUNE.step;
    c.owed += dt;
    const steps = Math.floor(c.owed / h + 1e-3);
    c.owed -= steps * h;
    for (let k = 0; k < grid; k++) {
      dv.subVectors(S[k], c.was[k]).divideScalar(dt);
      tmp.copy(c.nv[k]);
      c.nv[k].lerp(dv, 1 - Math.exp(-12 * dt));
      PUSH[k].subVectors(c.nv[k], tmp).clampLength(0, 6 * dt).multiplyScalar(0.6).add(c.acc).multiplyScalar(-TUNE.inertia);
      PUSH[k].y *= 0.2;
      c.kick[k].add(PUSH[k]);
      c.was[k].copy(S[k]);
    }
    dir.set(0, -1, 0).applyQuaternion(hipQ);
    const gx = -dir.x * TUNE.grav, gy = (-1 - dir.y) * TUNE.grav, gz = -dir.z * TUNE.grav;
    const keep = Math.exp(-TUNE.damp * h), wind = TUNE.wind * calm.wind;
    for (let i = 0; grid && i < steps; i++) {
      for (let k = 0; k < NODES; k++) {
        const o = c.o[k], p = c.p[k], r = (k / COLS) | 0, loose = 1 - r / ROWS, give = GIVE[k % COLS];
        tmp.subVectors(o, p).multiplyScalar(keep);
        p.copy(o);
        o.add(tmp);
        const a = h * h * loose * give;
        o.x += (gx - c.vel.x * wind) * a;
        o.y += (gy - c.vel.y * wind) * a;
        o.z += (gz - c.vel.z * wind) * a;
        o.addScaledVector(c.kick[k], (h / steps) * loose * give);
        o.lerp(GOAL[k], 1 - Math.exp(-TUNE.hold * 60 * (1 + (1 - loose) * 2) * h / give));
      }
      solve(g, c); solve(g, c);
    }
    if (steps) for (let k = 0; k < grid; k++) c.kick[k].set(0, 0, 0);
    for (let l = 0; l < 4; l++) {
      dv.subVectors(CUFF[l], c.lw[l]).divideScalar(dt);
      c.lw[l].copy(CUFF[l]);
      tmp.copy(c.ln[l]);
      c.ln[l].lerp(dv, 1 - Math.exp(-10 * dt));
      tmp.sub(c.ln[l]).clampLength(0, 8 * dt);
      c.lv[l].addScaledVector(tmp, 0.5);
      for (let i = 0; i < steps; i++) {
        c.lv[l].addScaledVector(c.lo[l], -120 * h).multiplyScalar(Math.exp(-8 * h));
        c.lo[l].addScaledVector(c.lv[l], h).clampLength(0, TUNE.limb * 1.5);
        c.ls[l].lerp(c.lo[l], 1 - Math.exp(-7 * h));
      }
    }
  }

  for (let k = 0; k < grid; k++) {
    const col = k % COLS, r = (k / COLS) | 0, next = nextOf(g, col);
    let bunch = 0;
    if (next >= 0) {
      const b = nodeAt(next, r), rest = S[k].distanceTo(S[b]);
      bunch += Math.max(0, rest - tmp.subVectors(S[b], S[k]).add(c.o[b]).sub(c.o[k]).length()) / rest;
    }
    if (r + 1 < ROWS) {
      const b = nodeAt(col, r + 1), rest = S[k].distanceTo(S[b]);
      bunch += Math.max(0, rest - tmp.subVectors(S[b], S[k]).add(c.o[b]).sub(c.o[k]).length()) / rest;
    }
    const want = clamp(bunch * 8 + c.o[k].length() * 6, 0, 1) * TUNE.fold;
    c.fold[k] = jump ? want : c.fold[k] + (want - c.fold[k]) * (1 - Math.exp(-8 * dt));
  }

  const scale = f.w * (g.marked ? TUNE.marked : g.fused ? 0.45 : 1), blend = jump ? 1 : clamp(c.owed / TUNE.step, 0, 1);
  for (let k = 0; k < grid; k++) {
    const o = GOAL[k].lerpVectors(c.p[k], c.o[k], blend);
    for (let s = 0; s < 2; s++) {
      const near = 1 - sm(hands[s].distanceTo(S[k]), 0.08, 0.2), outw = o.dot(OUT[k]);
      if (near > 0 && outw > 0) o.addScaledVector(OUT[k], -0.7 * near * outw);
    }
    const n = g.nodes[k], col = k % COLS, loose = 1 - ((k / COLS) | 0) / ROWS, e = g.open ? edgeOf(col) : 0;
    const d = tmp.copy(o).applyMatrix3(M[k]).multiplyScalar(calm.move);
    const cx = n.at.x - g.centre.x, cz = n.at.z - g.centre.z, ang = c.lag * loose * calm.move, cs = Math.cos(ang), sn = Math.sin(ang);
    d.x += cx * cs + cz * sn - cx; d.z += cz * cs - cx * sn - cz;
    const ox = n.out.x, oz = n.out.z, tx = -oz, tz = ox;
    let away = d.x * ox + d.z * oz, along = d.x * tx + d.z * tz;
    const front = sm(-oz, 0.2, 0.8), back = sm(oz, 0.2, 0.8);
    const cap = TUNE.out * loose * (1 - 0.3 * front - 0.4 * back) * calm.out;
    away = away > 0 ? ease(away, cap) : -ease(-away, Math.min(n.room, 0.006) * loose);
    along = ease(along, TUNE.slide * loose * calm.slide);
    d.x = ox * away + tx * along; d.z = oz * away + tz * along;
    d.y = d.y > 0 ? ease(d.y, 0.003 * loose) : -ease(-d.y, 0.012 * loose);
    if (e > 0) {
      const sg = col < COLS / 2 ? 1 : -1, x = d.x * sg;
      const most = (0.06 + 0.03 * (1 - e)) * loose * calm.open, least = (0.008 + 0.03 * (1 - e)) * loose * calm.slide;
      d.x = (x > 0 ? ease(x, most) : -ease(-x, least)) * sg;
      d.z = ease(d.z, (0.05 + 0.03 * (1 - e)) * loose * calm.slide);
    }
    if (seated > 0) {
      d.y = Math.min(d.y, 0.1 * (1 - seated));
      d.x *= 1 - 0.8 * seated;
      d.z = clamp(d.z, -0.012 - 0.15 * (1 - seated), 0.003 + 0.15 * (1 - seated));
    }
    d.multiplyScalar(scale);
    const i = at + (NB + FIRST_SLOT) * 8 + k * 4;
    T[i] = d.x; T[i + 1] = d.y; T[i + 2] = d.z; T[i + 3] = Math.min(1, c.fold[k]) * scale * (1 - seated) * calm.fold;
  }
  for (let l = 0; l < 4; l++) {
    const i = at + (NB + LIMB_SLOT) * 8 + l * 4, k = g.limbs[l] ? f.w * (1 - 0.7 * seated) : 0;
    q.fromArray(T, at + limbBone(l) * 8).invert();
    tmp2.set(0, -1, 0).applyQuaternion(q).multiplyScalar(TUNE.sag * (l < 2 ? 0.6 : 1));
    tmp.copy(c.lo[l]).applyQuaternion(q).add(tmp2);
    dv.copy(c.ls[l]).applyQuaternion(q).add(tmp2);
    const cap = TUNE.limb;
    T[i] = ease(tmp.x, cap) * k; T[i + 1] = ease(tmp.z, cap) * k;
    T[i + 2] = ease(dv.x, cap) * k; T[i + 3] = ease(dv.z, cap) * k;
  }
}

const TS: N = TSL;
const { If, cos, dot, float, floor, max, min, mix, normalize, select, sin, vec3 } = TS;
const clamp01 = (x: N) => min(max(x, 0), 1);

function fetch(v: Vertex, k: N) {
  const s = floor(k.mul(0.5).add(0.25)).toVar();
  const [a, b] = v.slot(s.add(FIRST_SLOT));
  return select(k.sub(s.mul(2)).greaterThan(0.5), b, a).toVar();
}

function vertex(v: Vertex) {
  if (v.swing) { swingVertex(v); return; }
  const a = read(ATTR).toVar();
  If(a.z.greaterThan(0), () => {
    const limb = a.w.greaterThan(LIMB - 4);
    const ang = select(limb, a.w.sub(LIMB), a.w).toVar();
    const out = vec3(sin(ang), 0, cos(ang).negate()).toVar();
    const side = vec3(cos(ang), 0, sin(ang)).toVar();
    const d = vec3(0).toVar(), bend = vec3(0).toVar();
    If(limb, () => {
      const m = fetch(v, floor(a.x.add(0.5)).add(NODES));
      const o = mix(vec3(m.z, 0, m.w), vec3(m.x, 0, m.y), clamp01(a.y)).toVar();
      const lift = max(dot(o, out), 0).toVar();
      d.assign(out.mul(lift).add(o.sub(out.mul(dot(o, out))).mul(0.25)).mul(a.z));
      bend.assign(vec3(0, lift.mul(a.z).mul(6), 0));
    }).Else(() => {
      const c0 = min(floor(a.x), COLS - 1).toVar(), r0 = min(floor(a.y), ROWS - 1).toVar();
      const c1 = select(c0.greaterThan(COLS - 1.5), float(0), c0.add(1)).toVar();
      const r1 = min(r0.add(1), ROWS - 1).toVar(), top = select(r0.greaterThan(ROWS - 1.5), float(0), float(1));
      const u = a.x.sub(c0).toVar(), w = a.y.sub(r0).toVar();
      const p00 = fetch(v, r0.mul(COLS).add(c0)), p10 = fetch(v, r0.mul(COLS).add(c1));
      const p01 = fetch(v, r1.mul(COLS).add(c0)).mul(top).toVar(), p11 = fetch(v, r1.mul(COLS).add(c1)).mul(top).toVar();
      const lo = mix(p00, p10, u).toVar(), hi = mix(p01, p11, u).toVar();
      const m = mix(lo, hi, w).mul(a.z).toVar();
      const up = dot(hi.xyz.sub(lo.xyz), out).mul(a.z).div(0.09);
      const across = dot(mix(p10, p11, w).xyz.sub(mix(p00, p01, w).xyz), out).mul(a.z).div(0.12);
      bend.assign(vec3(0, up.negate(), 0).sub(side.mul(across)));
      If(p00.w.lessThan(-0.5), () => {
        const amp = (x: N) => floor(max(x.w.negate().sub(1), 0).div(8)).div(63);
        const k = mix(mix(amp(p00), amp(p10), u), mix(amp(p01), amp(p11), u), w).mul(a.z).toVar();
        const code = p00.w.negate().sub(1), time = code.sub(floor(code.div(8)).mul(8)).toVar();
        const ph = time.add(a.y.mul(2.2)).add(a.x.mul(2.6)).add(sin(a.x.mul(1.7)).mul(1.2)).toVar();
        const ph2 = time.mul(2).sub(a.x.mul(4.1)).add(a.y.mul(1.3)).toVar();
        const wave = sin(ph).mul(0.7).add(sin(ph2).mul(0.3)).mul(0.5).add(0.5);
        d.assign(m.xyz.add(out.mul(wave.mul(k).mul(HANG.wave))));
        bend.addAssign(vec3(0, cos(ph).mul(k).mul(0.18), 0).sub(side.mul(cos(ph).mul(0.2).add(cos(ph2).mul(-0.12)).mul(k))));
      }).Else(() => {
        const ph = a.x.mul(3.1).add(a.y.mul(0.8)).add(sin(a.x.mul(1.3).add(a.y.mul(0.5))).mul(1.4)).toVar();
        const wave = sin(ph).mul(0.5).add(0.5);
        const fold = wave.mul(m.w).mul(0.009);
        d.assign(m.xyz.add(out.mul(fold)));
        bend.subAssign(side.mul(cos(ph).mul(m.w).mul(0.3)));
      });
    });
    v.p.addAssign(d);
    v.n.assign(normalize(v.n.add(bend)));
  });
}

export const runtime: Lane<Garment, Cloth> = {
  own: true, name: 'runtime',
  attrs: [ATTR],
  bind(b: Binding) {
    if (!animated(b)) return null;
    const m = b.skins.findIndex((s) => hangOf(s?.material) > 0), own = m >= 0 ? b.parts[m] : undefined;
    const flare = own ? flareOf(b.skins[m].material) : 0, within = flare ? marksOf(b.parts, b.skins)?.get(own!) : undefined;
    const g = findGarment(b.rig, b.parts, own ? undefined : marksOf(b.parts, b.skins), own, within);
    if (g && own) g.hang = layHang(g, own, b.parts, hangOf(b.skins[m].material), flare, within);
    if (g) b.parts.forEach((p, m) => {
      const C = source(b.skins[m], CLOTH, p.n), A = p.g.attributes[ATTR]?.array as Float32Array | undefined;
      if (C && A) for (let i = 0; i < p.n; i++) A[i * 4 + 2] *= clamp(C.getX(i) || 0, 0, 1);
    });
    const heavy = g && own ? swingOf(b.skins[m].material) : 0;
    if (g && own && heavy) {
      const C = source(b.skins[m], CLOTH, own.n), d = laySwing(b.rig, own, b.parts, heavy, C ? (i) => C.getX(i) || 0 : undefined, within);
      if (d) { g.swing = d; d.cuffs = [g.limbs[2], g.limbs[3]]; markSwung(own.g); }
    }
    for (const c of b.D.chains) if (c.on <= CHEST) { c.inward = c.most * 0.5; c.stiff = 0.8; }
    if (g) b.set(FIRST_SLOT, g.nodes[0].at);
    if (g && !g.marked && !g.hang && deformOf(b) > 0) g.calm = CLOTH_CALM;
    return g;
  },
  state: () => new Cloth(),
  pose,
  vertex,
};
