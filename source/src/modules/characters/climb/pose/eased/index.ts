import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { coverHolds } from '../../../animcrowd/rainpose.ts';
import type { Hand } from '../../../detail/bind.ts';
import { REST_CURL, TWIST, TWIST_SHARE, digit } from '../../../detail/joints.ts';
import { cuesOf, type Moving } from '../../../express/driver.ts';
import type { Animator } from '../../../motion.ts';
import { CHEST, HIPS, NB, Rig, clav, fing, fore, hand, shin, sx, thigh, upper } from '../../../rig.ts';
import { lifeIn, marked } from '../../hands/mark.ts';
import type { Binding, Frame, Lane } from '../lane.ts';
import { Placed, dominant, radius, shells, type Shell } from './body.ts';
import { layHand, looseShare, restShare, type Laid } from './hand.ts';
import { repertoire, type Repertoire } from './natural.ts';
import { CAPTURED_ARM, CAPTURED_SEAT, CAPTURED_WALK, TUNE } from './tune.ts';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export interface Arm {
  along: Vector3; palm: Vector3; across: Vector3;
  rest: Laid | null; lap: Laid | null; run: Laid | null; walk: Laid | null;
  probes: Vector3[]; lapProbes: Vector3[]; thick: number[];
  elbow: number; wrist: number;
  lapPitch: number;
  fit: number;
  own?: Repertoire;
}
export interface Bound { arms: Arm[]; body: Shell[] }
interface State { hang: number[]; sit: number[]; free: number[]; run: number; of: Animator | null; clock: number }

const pct = (a: number[], p: number, d: number) => { if (a.length < 6) return d; a.sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))]; };

function measure(b: Binding): Bound {
  const R = b.rig.rest, arms: Arm[] = [], own = marked(b), life = lifeIn(b) > 0;
  for (const s of [0, 1]) {
    const k = sx(s), H = b.D.hands[s];
    const along = H ? H.along.clone() : new Vector3(0, -1, 0), palm = H ? H.palm.clone() : new Vector3(-k, 0, 0);
    const across = H ? H.across.clone() : new Vector3(0, 0, -1);
    const E = R[fore(s)], W = R[hand(s)];
    const el: number[] = [], wr: number[] = [], pa: number[] = [], fw: number[][] = [[], [], [], []];
    const k0 = digit(s, 0, 0);
    for (const p of b.parts) {
      if (p.kind !== 'body') continue;
      for (let i = 0; i < p.n; i++) {
        const bone = dominant(p, i);
        const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
        if (bone === upper(s) || bone === fore(s)) {
          if (Math.abs(y - E.y) < 0.04) el.push((E.x - x) * k);
          if (y < W.y + 0.05 && y > W.y) wr.push((W.x - x) * k);
        } else if (bone === hand(s) || bone === fing(s)) {
          const dx = x - W.x, dy = y - W.y, dz = z - W.z;
          const a = dx * along.x + dy * along.y + dz * along.z;
          if (a > 0.02 && a < 0.08) pa.push(dx * palm.x + dy * palm.y + dz * palm.z);
          if (H) for (let c = i * 4; c < i * 4 + 4; c++) {
            const j = p.d.j[c] - k0;
            if (j < 0 || j >= 12 || p.d.w[c] < 0.7 || j % 3 !== 1) continue;
            const f = (j - 1) / 3, d = H.digits[f], o = d.at[1];
            fw[f].push(Math.abs((x - o.x) * across.x + (y - o.y) * across.y + (z - o.z) * across.z));
          }
        }
      }
    }
    const size = H ? H.size : W.distanceTo(R[fing(s)]);
    const width = fw.map((a, f) => clamp(pct(a, 0.85, size * 0.09), size * 0.06, size * (f === 3 ? 0.1 : 0.12)));
    const depth = clamp(pct(pa, 0.95, size * 0.18), size * 0.1, size * 0.3);
    const rep = H && life ? repertoire(H, width, s) : undefined;
    const rest = rep ? rep.rest : H ? layHand(H, width, false, false, false, own) : null, lap = rep ? rep.lap : H ? layHand(H, width, true) : null;
    const probesOf = (L: Laid | null) => {
      const out = [W.clone(), W.clone().addScaledVector(along, size * 0.5).addScaledVector(palm, depth)];
      if (L) {
        for (let f = 0; f < 4; f++) out.push(L.at[f][0].clone().addScaledVector(palm, depth * 0.7), L.at[f][2].clone(), L.at[f][3].clone());
        out.push(L.at[4][2].clone(), L.at[4][3].clone());
      } else out.push(W.clone().addScaledVector(along, size * 1.6));
      return out;
    };
    const probes = probesOf(rest), lapProbes = probesOf(lap);
    const thick = probes.map((_, i) => (i === 0 ? clamp(pct(wr, 0.85, 0.025), 0.015, 0.05) : i === 1 ? 0 : (i - 2) % 3 === 0 && i < 14 ? 0 : size * 0.07));
    let lapPitch = 0;
    if (lap) {
      const o = lapProbes[1];
      let a = 0, d = 0;
      for (let f = 0; f < 4; f++) { const t = lap.at[f][3].clone().sub(o); a += t.dot(along) / 4; d += t.dot(palm) / 4; }
      lapPitch = Math.atan2(d + size * 0.07, Math.max(0.03, a));
    }
    arms.push({ along, palm, across, rest, lap, own: rep, run: rep ? rep.run : H ? layHand(H, width, false, true) : null, walk: rep ? rep.walk : H ? layHand(H, width, false, false, true, own) : null, probes, lapProbes, thick, lapPitch, fit: 0,
      elbow: clamp(pct(el, 0.85, 0.04), 0.02, 0.045), wrist: clamp(pct(wr, 0.85, 0.025), 0.015, 0.06) });
  }
  const body = shells(b.parts, R);
  for (const s of [0, 1]) {
    const A = arms[s], k = sx(s), sh = R[upper(s)], wr = R[hand(s)];
    let wide = 0;
    for (const S of [body[0], body[3 + s]]) for (let y = wr.y - 0.1; y <= wr.y + 0.1; y += 0.03) {
      const r = radius(S, y, k, 0);
      if (r) wide = Math.max(wide, S.x * k + r);
    }
    const len = sh.distanceTo(wr);
    A.fit = wide ? clamp((wide + 0.05 - sh.x * k) / len - 0.12, -0.08, 0.08) : 0;
  }
  return { arms, body };
}

const CALM = new Set(['idle', 'idle2', 'idle3', 'idle4', 'look_around', 'nod', 'shake_head', 'look_up']);
const IDLE = /^(idle|turn)(_|$)/;
const STEP = /^(start|stop|cut|pivot)_walk/;
const CARRY = /carry|text|call|coffee|behind|phone|cup|swim|bag|book|umbrella/;
const RUSH = /^(start|stop)_(run|sprint)|^land_run|^(pivot|cut)_(left|right)/;
interface Style { kept?: boolean; absorbed?: boolean; rest?: unknown }

export function calmOf(a: Animator) {
  const c = a.cur.clip, style = (a as Animator & { manner?: Style | null }).manner;
  if (style?.kept || style?.absorbed || style?.rest) return 0;
  if (c.held || c.door || c.seat) return 0;
  if (c.stride) {
    if (a.anim === 'run' || a.anim === 'sprint' || CARRY.test(c.name)) return 0;
    return 1 - sm(2.0, 2.5, Math.max(c.speed ?? 0, a.speed / (a.scale || 1)));
  }
  return CALM.has(c.name) || STEP.test(c.name) || (IDLE.test(c.name) && c.name !== 'idle_loosen' && !CARRY.test(c.name)) ? 1 : 0;
}

function busy(f: Frame, s: number) {
  const ctl = (f.anim as unknown as Moving).ctl;
  if (f.P.grip?.side === s || f.anim.held?.side === s || coverHolds(f.anim, s)) return true;
  if (ctl?.grip) { const h = ctl.hands ?? 'right'; if (h === 'both' || (h === 'right') === (s === 1)) return true; }
  return false;
}

const Q = Array.from({ length: 5 }, () => new Quaternion()), P = Array.from({ length: 5 }, () => new Vector3());
const L0 = Array.from({ length: 5 }, () => new Quaternion()), L1 = Array.from({ length: 5 }, () => new Quaternion());
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), chestQ = new Quaternion(), hipQ = new Quaternion(), legQ = new Quaternion();
const va = new Vector3(), vb = new Vector3(), vc = new Vector3(), chestP = new Vector3(), hipP = new Vector3(), legP = new Vector3(), kneeP = new Vector3();
const fwd = new Vector3(), outw = new Vector3(), upv = new Vector3(), u = new Vector3(), l = new Vector3(), axis = new Vector3();
const tgt = new Vector3(), pole = new Vector3(), dir = new Vector3(), side = new Vector3(), hinge = new Vector3(), hu = new Vector3();
const palmN = new Vector3(), point = new Vector3(), leg = new Vector3(), top = new Vector3(), inward = new Vector3();
const AY = new Vector3(0, 1, 0), AZ = new Vector3(0, 0, 1), DOWN = new Vector3(0, -1, 0);
const m0 = new Matrix4(), m1 = new Matrix4();
const placed = new Placed();

function readBone(f: Frame, b: number, q: Quaternion, p: Vector3) {
  const o = f.out + b * 8, T = f.table;
  q.fromArray(T, o);
  p.copy(f.rig.rest[b]).applyQuaternion(q);
  p.x += T[o + 4]; p.y += T[o + 5]; p.z += T[o + 6];
}
function writeBone(f: Frame, b: number, q: Quaternion, p: Vector3) {
  const o = f.out + b * 8;
  va.copy(f.rig.rest[b]).applyQuaternion(q).negate().add(p);
  const T = f.table;
  T[o] = q.x; T[o + 1] = q.y; T[o + 2] = q.z; T[o + 3] = q.w; T[o + 4] = va.x; T[o + 5] = va.y; T[o + 6] = va.z;
}
function put(f: Frame, k: number, q: Quaternion, t: Vector3) {
  const o = f.out + (NB + k) * 8;
  const T = f.table;
  T[o] = q.x; T[o + 1] = q.y; T[o + 2] = q.z; T[o + 3] = q.w; T[o + 4] = t.x; T[o + 5] = t.y; T[o + 6] = t.z;
}
function frameOf(d: Vector3, h: Vector3, m: Matrix4) {
  const y = va.copy(d).normalize(), z = vb.copy(h).addScaledVector(y, -h.dot(y)).normalize(), x = vc.crossVectors(y, z);
  return m.makeBasis(x, y, z);
}
function basis(out: Quaternion, d0: Vector3, h0: Vector3, d1: Vector3, h1: Vector3) {
  frameOf(d0, h0, m0); frameOf(d1, h1, m1);
  return out.setFromRotationMatrix(m1.multiply(m0.transpose()));
}

function swingFrom(i: number, r: Quaternion) {
  for (let j = i; j < 4; j++) {
    Q[j].premultiply(r);
    if (j > i) P[j].sub(P[i]).applyQuaternion(r).add(P[i]);
  }
}

const pv = new Vector3();
const FEW = [0, 1, 2, 4, 7, 10, 11, 13, 15];
function handGap(A: Arm, list: Vector3[], s: number) {
  let g = 1;
  const n = list.length > 5 ? FEW.length : list.length;
  for (let j = 0; j < n; j++) {
    const i = list.length > 5 ? FEW[j] : j;
    pv.copy(list[i]).sub(restHand).applyQuaternion(Q[3]).add(P[3]);
    g = Math.min(g, placed.gap(pv, -1, s) - A.thick[i]);
  }
  return g;
}
let restHand = new Vector3();

interface Swing { at: Float32Array[]; mean: number[]; peak: number[]; amp: number[] }
const swings = new WeakMap<object, Swing>();
let probe: Rig | null = null;
const SAMPLES = 32;
function swingOf(f: Frame): Swing {
  const c = f.anim.cur.clip;
  let S = swings.get(c);
  if (S) return S;
  probe ??= new Rig(f.rig.rest.flatMap((p) => p.toArray()));
  S = { at: [new Float32Array(SAMPLES), new Float32Array(SAMPLES)], mean: [0, 0], peak: [0, 0], amp: [0, 0] };
  for (let i = 0; i < SAMPLES; i++) {
    c.pose(probe.reset(), i / SAMPLES); probe.fk();
    for (let s = 0; s < 2; s++) {
      const a = probe.at[upper(s)], w = probe.at[hand(s)];
      S.at[s][i] = Math.atan2(a.z - w.z, a.y - w.y);
      S.mean[s] += S.at[s][i] / SAMPLES;
    }
  }
  for (let s = 0; s < 2; s++) {
    let hi = -9, lo = 9, cx = 0, cy = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const v = S.at[s][i], r = (i / SAMPLES) * 2 * Math.PI;
      cx += (v - S.mean[s]) * Math.cos(r); cy += (v - S.mean[s]) * Math.sin(r);
      hi = Math.max(hi, v); lo = Math.min(lo, v);
    }
    S.peak[s] = Math.atan2(cy, cx) / (2 * Math.PI);
    S.amp[s] = (hi - lo) / 2;
  }
  swings.set(c, S);
  return S;
}
const cycle = (A: ArrayLike<number>, ph: number) => {
  const n = A.length, x = (((ph % 1) + 1) % 1) * n, i = Math.floor(x) % n;
  return mix(A[i], A[(i + 1) % n], x - Math.floor(x));
};

const leanOut = (d: Vector3) => Math.atan2(d.dot(outw), -d.y);
const leanFwd = (d: Vector3) => Math.atan2(d.dot(fwd), -d.y);

function hang(f: Frame, A: Arm, s: number, walk: number) {
  const k = sx(s);
  outw.set(k, 0, 0).applyQuaternion(chestQ); outw.y = 0; outw.normalize();
  fwd.crossVectors(AY, outw).multiplyScalar(k).normalize();
  const loose = ((f.anim.whim * 7.31) % 1 < 0.5 ? 0 : 1) === s ? 1 : 0;
  axis.copy(fwd);
  swingFrom(0, qa.setFromAxisAngle(axis, k * (0.03 + 0.015 * loose)));
  u.subVectors(P[2], P[1]).normalize();
  const want = CAPTURED_ARM.out + TUNE.hang + 0.01 * loose + 0.02 * walk;
  swingFrom(1, qa.setFromAxisAngle(fwd, -k * clamp((want - leanOut(u)) * mix(0.8, 0.45, walk), -0.25, 0.2)));
  u.subVectors(P[2], P[1]).normalize();
  swingFrom(1, qa.setFromAxisAngle(outw, k * clamp((CAPTURED_ARM.fwd + 0.06 * loose - leanFwd(u)) * 0.4, -0.1, 0.1) * (1 - walk)));

  u.subVectors(P[2], P[1]).normalize(); l.subVectors(P[3], P[2]).normalize();
  const eb = clamp((CAPTURED_ARM.elbow + TUNE.elbow + 0.04 * loose - u.angleTo(l)) * 0.6, -0.2, 0.2) * (1 - walk);
  hinge.crossVectors(u, l);
  if (hinge.lengthSq() < 1e-4) hinge.copy(outw).multiplyScalar(k);
  hinge.normalize();
  swingFrom(2, qa.setFromAxisAngle(hinge, eb));
  l.subVectors(P[3], P[2]).normalize();
  swingFrom(2, qa.setFromAxisAngle(fwd, -k * clamp((CAPTURED_ARM.foreOut * 0.6 - leanOut(l)) * 0.5, -0.12, 0.12) * (1 - walk * 0.7)));

  l.subVectors(P[3], P[2]).normalize();
  const pb = CAPTURED_ARM.palmBack + TUNE.palmBack + 0.06 * loose;
  palmN.copy(outw).multiplyScalar(-Math.cos(pb)).addScaledVector(fwd, -Math.sin(pb));
  palmN.addScaledVector(l, -palmN.dot(l)).normalize();
  hu.copy(A.palm).applyQuaternion(Q[3]); hu.addScaledVector(l, -hu.dot(l)).normalize();
  const roll = clamp(Math.atan2(va.crossVectors(hu, palmN).dot(l), hu.dot(palmN)), -1.0, 1.0);
  swingFrom(2, qa.setFromAxisAngle(l, roll * 0.6));
  swingFrom(3, qa.setFromAxisAngle(l, roll * 0.4));
  point.copy(A.along).applyQuaternion(Q[3]);
  hu.copy(A.palm).applyQuaternion(Q[3]);
  axis.crossVectors(point, hu).normalize();
  swingFrom(3, qa.setFromAxisAngle(axis, TUNE.wristFlex));

  const reach = P[1].distanceTo(P[3]) + 0.08, fore2 = P[2].distanceTo(P[3]) + 0.08;
  for (let it = 0; it < 5; it++) {
    const need = TUNE.clear - handGap(A, A.probes, s);
    if (need <= 0.001) break;
    if (it < 1) swingFrom(2, qa.setFromAxisAngle(fwd, -k * Math.min(0.04, need / fore2)));
    else swingFrom(1, qa.setFromAxisAngle(fwd, -k * Math.min(0.12, need / reach)));
  }
  const tight = TUNE.armClear - (placed.gap(P[2], -1, s) - A.elbow);
  if (tight > 0.001) swingFrom(1, qa.setFromAxisAngle(fwd, -k * Math.min(0.08, tight / P[1].distanceTo(P[2]))));
}

function lean(v: Vector3, out: number, ahead: number) {
  return v.copy(DOWN).addScaledVector(outw, Math.tan(out)).addScaledVector(fwd, Math.tan(ahead)).normalize();
}

function stride(f: Frame, A: Arm, s: number) {
  const R = f.rig.rest, c0 = clav(s), k = sx(s), W = CAPTURED_WALK;
  outw.set(k, 0, 0).applyQuaternion(hipQ); outw.y = 0; outw.normalize();
  fwd.crossVectors(AY, outw).multiplyScalar(k).normalize();
  const loose = ((f.anim.whim * 7.31) % 1 < 0.5 ? 0 : 1) === s ? 1 : 0;
  swingFrom(0, qa.setFromAxisAngle(fwd, k * (0.04 + 0.015 * loose)));
  const S = swingOf(f), ph = f.anim.phase - S.peak[s];
  const pace = mix(0.75, 1, sm(0.8, 1.4, f.anim.speed / (f.anim.scale || 1)));
  const gain = clamp(S.amp[s] / 0.4, 0.5, 1.1) * TUNE.walkSwing * pace;
  const ahead = cycle(W.swing, ph) * gain;
  const bend = cycle(W.elbow, ph) * TUNE.walkElbow + 0.03 * loose;
  const back = f.anim.reverse ? 0.08 : -0.08;
  const lag = clamp((cycle(W.swing, ph + back) - cycle(W.swing, ph)) * 2, -0.5, 0.5) * TUNE.follow;
  const l1 = R[c0 + 1].distanceTo(R[c0 + 2]), l2 = R[c0 + 2].distanceTo(R[c0 + 3]);
  let uo = cycle(W.out, ph) + TUNE.walkOut + A.fit + 0.01 * loose;
  let lo = cycle(W.foreOut, ph) * 0.5 + TUNE.walkFore;
  const pb = cycle(W.palmBack, ph) + TUNE.walkPalm + 0.05 * loose;
  for (let it = 0; it < 4; it++) {
    lean(u, uo, ahead);
    lean(l, lo, ahead + bend);
    P[2].copy(P[1]).addScaledVector(u, l1);
    P[3].copy(P[2]).addScaledVector(l, l2);
    hinge.copy(outw).multiplyScalar(k).addScaledVector(hu.crossVectors(u, l).normalize(), 0.5).normalize();
    basis(Q[1], DOWN, AZ, u, hu.crossVectors(u, hinge));
    basis(Q[2], DOWN, AZ, l, hu.crossVectors(l, hinge));
    lean(point, lo + cycle(W.wristOut, ph), (ahead + bend) * (1 - TUNE.walkHang) + cycle(W.wristFwd, ph) + lag);
    palmN.copy(outw).multiplyScalar(-Math.cos(pb)).addScaledVector(fwd, -Math.sin(pb));
    const cur = hu.set(-k, 0, 0).applyQuaternion(Q[2]);
    const wnt = side.copy(palmN).addScaledVector(l, -palmN.dot(l)).normalize();
    const ang = Math.atan2(va.crossVectors(cur, wnt).dot(l), cur.dot(wnt));
    Q[2].premultiply(qa.setFromAxisAngle(l, ang * 0.7));
    basis(Q[3], A.along, A.palm, point, palmN);
    const need = TUNE.clear - handGap(A, A.probes, s);
    const tight = TUNE.armClear - (placed.gap(P[2], -1, s) - A.elbow);
    if (need <= 0.001 && tight <= 0.001) break;
    if (tight > 0.001) uo += Math.min(0.1, tight / l1);
    if (need > 0.001) { uo += Math.min(0.1, need / (l1 + l2) * 0.6); lo += Math.min(0.15, need / l2 * 0.6); }
  }
}

function seat(f: Frame, A: Arm, s: number, B: Bound) {
  const R = f.rig.rest, c0 = clav(s), k = sx(s);
  readBone(f, thigh(s), legQ, legP); readBone(f, shin(s), qb, kneeP);
  leg.subVectors(kneeP, legP).normalize();
  top.set(0, 0, -1).applyQuaternion(legQ); top.addScaledVector(leg, -top.dot(leg)).normalize();
  inward.set(-k, 0, 0).applyQuaternion(legQ); inward.addScaledVector(leg, -inward.dot(leg)).normalize();
  const S = B.body[3 + s];
  const len = R[thigh(s)].distanceTo(R[shin(s)]);
  const was = va.subVectors(P[3], legP).dot(leg) / len;
  const size = f.D.hands[s]?.size ?? 0.1;
  const along = clamp(mix(was + (size * 0.6) / len, TUNE.seatAlong, 0.5), 0.35, 0.8);
  const tilt = TUNE.seatTilt;
  const r = radius(S, R[thigh(s)].y - len * along, k * Math.sin(tilt), -Math.cos(tilt)) || 0.08;
  upv.copy(top).multiplyScalar(Math.cos(tilt)).addScaledVector(inward, -Math.sin(tilt)).normalize();
  const turn = TUNE.seatTurn * (CAPTURED_SEAT.turn / 0.4);
  point.copy(leg).multiplyScalar(Math.cos(turn)).addScaledVector(inward, Math.sin(turn));
  point.addScaledVector(upv, -point.dot(upv)).normalize();
  const flat = fwd.copy(point);
  palmN.copy(upv).negate();
  tgt.lerpVectors(legP, kneeP, along).addScaledVector(upv, r + 0.03).addScaledVector(inward, -TUNE.seatOut).addScaledVector(point, -size * 0.6);
  pole.subVectors(P[2], P[1]);
  const l1 = R[c0 + 1].distanceTo(R[c0 + 2]), l2 = R[c0 + 2].distanceTo(R[c0 + 3]);
  let pitch = A.lapPitch, roll = 0;
  for (let it = 0; it < 10; it++) {
    point.copy(flat).addScaledVector(upv, pitch + TUNE.seatPitch).normalize();
    dir.subVectors(tgt, P[1]);
    const d = clamp(dir.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995);
    dir.normalize();
    side.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const al = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - al * al));
    P[2].copy(P[1]).addScaledVector(dir, al).addScaledVector(side, hh);
    P[3].copy(P[1]).addScaledVector(dir, d);
    u.subVectors(P[2], P[1]).normalize(); l.subVectors(P[3], P[2]).normalize();
    hinge.crossVectors(dir, side);
    basis(Q[1], DOWN, AZ, u, hu.crossVectors(hinge, u));
    basis(Q[2], DOWN, AZ, l, hu.crossVectors(hinge, l));
    const cur = hu.set(-k, 0, 0).applyQuaternion(Q[2]);
    const wnt = side.copy(palmN).addScaledVector(l, -palmN.dot(l)).normalize();
    const ang = Math.atan2(va.crossVectors(cur, wnt).dot(l), cur.dot(wnt));
    Q[2].premultiply(qa.setFromAxisAngle(l, ang * 0.7));
    basis(Q[3], A.along, A.palm, point, palmN);
    if (roll) Q[3].premultiply(qa.setFromAxisAngle(point, roll));
    const palmG = probeGap(A, 1, s);
    let tipG = 1;
    for (let i = 4; i < A.lapProbes.length - 2; i += 3) tipG = Math.min(tipG, probeGap(A, i, s));
    if (A.lapProbes.length < 5) tipG = probeGap(A, 2, s);
    if (palmG > 0.5 || tipG > 0.5) break;
    const low = Math.min(palmG, tipG);
    let tiltG = 0;
    if (A.lapProbes.length > 13) {
      const gi = probeGap(A, 4, s), gp = probeGap(A, 13, s);
      if (gi < 0.5 && gp < 0.5) {
        tiltG = gi - gp;
        const edge = va.copy(A.across).applyQuaternion(Q[3]).cross(upv).dot(point) > 0 ? 1 : -1;
        roll = clamp(roll - edge * tiltG / (size * 0.6) * 0.6, -0.4, 0.4);
      }
    }
    if (Math.abs(low) < 0.002 && Math.abs(palmG - tipG) < 0.004 && Math.abs(tiltG) < 0.006) break;
    pitch = clamp(pitch - (tipG - palmG) / size * 0.7, -0.4, 0.7);
    tgt.addScaledVector(upv, -clamp(low, -0.06, 0.06));
  }
}
function probeGap(A: Arm, i: number, s: number) {
  pv.copy(A.lapProbes[i]).sub(restHand).applyQuaternion(Q[3]).add(P[3]);
  const g = placed.gap(pv, thigh(s));
  return g >= 1 ? 1 : g - A.thick[i];
}

const hq = new Quaternion(), ht = new Vector3(), hl = new Quaternion(), hp = new Quaternion(), hpt = new Vector3(), hv = new Vector3(), base = new Vector3();
const locs = [new Quaternion(), new Quaternion(), new Quaternion()];

function poseArm(f: Frame, B: Bound, s: number, wgt: number, seated: boolean, walk: number) {
  const A = B.arms[s], R = f.rig.rest, c0 = clav(s);
  restHand = R[c0 + 3];
  readBone(f, CHEST, chestQ, chestP);
  readBone(f, HIPS, hipQ, hipP);
  for (let i = 0; i < 5; i++) readBone(f, c0 + i, Q[i], P[i]);
  for (let i = 0; i < 5; i++) L0[i].copy(i ? Q[i - 1] : chestQ).invert().multiply(Q[i]);
  const gait = !seated && walk > 0 && !!f.anim.cur.clip.stride;
  if (seated) seat(f, A, s, B); else if (gait && walk >= 1) stride(f, A, s); else hang(f, A, s, walk);
  for (let i = 0; i < 4; i++) L1[i].copy(i ? Q[i - 1] : chestQ).invert().multiply(Q[i]);
  if (gait && walk < 1) {
    for (let i = 0; i < 4; i++) readBone(f, c0 + i, Q[i], P[i]);
    stride(f, A, s);
    for (let i = 0; i < 4; i++) L1[i].slerp(qc.copy(i ? Q[i - 1] : chestQ).invert().multiply(Q[i]), walk);
  }
  const freed = f.D.freed.includes(c0 + 4);
  for (let i = 0; i < 5; i++) {
    if (i === 4 && freed) { f.table.copyWithin(f.out + (c0 + 4) * 8, f.out + (c0 + 3) * 8, f.out + (c0 + 3) * 8 + 7); break; }
    const pq = i ? Q[i - 1] : chestQ, pp = i ? P[i - 1] : chestP, pb = i ? c0 + i - 1 : CHEST;
    if (i < 4) qc.slerpQuaternions(L0[i], L1[i], wgt); else qc.copy(L0[i]);
    Q[i].multiplyQuaternions(pq, qc);
    P[i].subVectors(R[c0 + i], R[pb]).applyQuaternion(pq).add(pp);
    writeBone(f, c0 + i, Q[i], P[i]);
  }
  if (f.D.has[TWIST + s]) {
    qb.copy(Q[2]).invert().multiply(Q[3]);
    const sg = qb.w < 0 ? -1 : 1, r = 2 * Math.atan2(sg * qb.y, sg * qb.w), keep = 1 - clamp((Math.abs(r) - 2) / 0.8, 0, 1);
    hl.setFromAxisAngle(AY, clamp(r, -1.8, 1.8) * keep * TWIST_SHARE * f.w);
    hv.fromArray(f.D.pivot, (TWIST + s) * 3);
    ht.copy(hv).applyQuaternion(hl).negate().add(hv);
    put(f, TWIST + s, hl, ht);
  }
}

const settle = [0, 0, 0, 0, 0];
function settleFingers(f: Frame, H: Hand, A: Arm, s: number) {
  readBone(f, hand(s), Q[3], P[3]);
  restHand = f.rig.rest[hand(s)];
  for (let g = 0; g < 4; g++) {
    const i = 4 + g * 3, gap = probeGap(A, i, s);
    const len = H.digits[g].at[0].distanceTo(A.lap!.at[g][3]);
    settle[g] = gap > 0.5 ? 0 : clamp(gap / Math.max(0.03, len), -0.25, 0.3);
  }
  const tg = probeGap(A, 15, s), tl = H.digits[4].at[0].distanceTo(A.lap!.at[4][3]);
  settle[4] = tg > 0.5 ? 0 : clamp(tg / Math.max(0.03, tl), -0.2, 0.2);
}

function poseHand(f: Frame, H: Hand, A: Arm, s: number, share: number, lap: number, flutter: number, run: number, walk: number, clock = 0) {
  const T = f.table, own = A.own;
  const idle = own ? sm(0.35, 0.95, 0.5 - 0.5 * Math.cos(clock * (0.45 + 0.13 * s) + s * 1.7 * sm(0, 4, clock))) * (1 - lap) : 0;
  const pump = own && run > 0 && f.anim.cur.clip.stride ? 0.05 * Math.sin((f.anim.phase + s * 0.5) * Math.PI * 2) * run : 0;
  if (lap > 0.01) settleFingers(f, H, A, s);
  for (let g = 0; g < 5; g++) {
    const d = H.digits[g], k0 = digit(s, g, 0), o0 = f.out + (NB + k0) * 8;
    locs[0].fromArray(T, o0);
    for (let j = 1; j < 3; j++) locs[j].fromArray(T, o0 + (j - 1) * 8).invert().multiply(qa.fromArray(T, o0 + j * 8));
    base.copy(d.at[0]).applyQuaternion(locs[0]).add(hv.fromArray(T, o0 + 4));
    const t0 = f.anim.time + f.anim.whim * 9;
    const life = g < 4 ? TUNE.life * (Math.sin(t0 * 1.1 + g * 1.3 + s * 2.3) + 0.5 * Math.sin(t0 * 0.47 + g * 2.1 + s)) * (1 - 0.8 * lap) : 0;
    const drift = g < 4 ? clamp((f.state.hands[s].curl[g] || 0) - REST_CURL[g], -0.04, 0.04) * 1.5 * (1 - run) + flutter * (0.7 + 0.2 * g) * (own ? 1.4 * (1 - run) : 1) + life + pump * (1.3 - 0.2 * g) : 0;
    for (let j = 0; j < 3; j++) {
      const i = g * 3 + j;
      qb.slerpQuaternions(A.rest!.q[i], A.lap!.q[i], lap);
      if (own && idle > 0.01) qb.slerp(own.idle.q[i], idle);
      if (walk > 0.01) qb.slerp(A.walk!.q[i], walk);
      if (run > 0.01) qb.slerp(A.run!.q[i], run);
      const more = drift + (g < 4 && lap > 0.01 && j < 2 ? settle[g] * lap * (j ? 0.4 : 0.7) : 0);
      if (more) qb.multiply(qc.setFromAxisAngle(d.axis[j], more));
      if (g < 4 && !j) qb.premultiply(qc.setFromAxisAngle(H.fan, (1.5 - g) * 0.3 * life));
      if (g === 4 && !j && lap > 0.01 && settle[4]) qb.premultiply(qc.setFromAxisAngle(va.crossVectors(H.along, H.palm).normalize(), settle[4] * lap));
      hl.slerpQuaternions(locs[j], qb, share);
      if (j === 0) {
        hq.copy(hl); ht.copy(d.at[0]).applyQuaternion(hq).negate().add(base);
      } else {
        hp.copy(hq); hpt.copy(ht);
        hq.multiplyQuaternions(hp, hl);
        ht.copy(d.at[j]).applyQuaternion(hl).negate().add(d.at[j]).applyQuaternion(hp).add(hpt);
      }
      put(f, k0 + j, hq, ht);
    }
  }
}

export const relax: Lane<Bound, State> = {
  name: 'relax',
  bind: measure,
  state: () => ({ hang: [0, 0], sit: [0, 0], free: [1, 1], run: 0, of: null, clock: 0 }),
  pose(f, B, S) {
    if (f.w <= 0) return;
    const a = f.anim, C = cuesOf(a), m = a as unknown as Moving, name = a.cur.clip.name;
    const over = Math.max(m.layer?.w ?? 0, m.poise?.w ?? 0);
    const free = C.fighting || C.loose || a.flight?.on ? 0 : 1 - sm(0, 0.3, over);
    const calm = free * calmOf(a);
    const c = a.cur.clip, u0 = clamp(a.time / (c.dur || 1), 0, 1);
    const seatW = name === 'sit' || name === 'indoor_stool' ? free : name === 'sit_down' ? free * sm(0.5, 0.95, u0) : name === 'stand_up' ? free * (1 - sm(0.05, 0.5, u0)) : 0;
    const walk = a.cur.clip.stride ? sm(0.2, 0.8, a.speed / (a.scale || 1)) : STEP.test(name) ? 0.6 : 0;
    const now = f.jumped || S.of !== a;
    const rate = 1 - Math.exp(-7 * f.dt);
    S.of = a;
    S.clock = f.jumped ? 0 : S.clock + f.dt;
    const own = !!B.arms[0].own;
    const gr = c.stride && !CARRY.test(name) ? free * sm(2.2, 3.0, Math.max(c.speed ?? 0, a.speed / (a.scale || 1))) : own && RUSH.test(name) ? free : 0;
    S.run = now ? gr : S.run + (gr - S.run) * rate;
    placed.set(B.body, f.table, f.out);
    const len = f.rig.len(upper(0), fore(0)) + f.rig.len(fore(0), hand(0));
    for (let s = 0; s < 2; s++) {
      const A = B.arms[s], held = busy(f, s);
      readBone(f, upper(s), qa, u); readBone(f, hand(s), qb, l);
      const drop = (u.y - l.y) / len;
      const hangs = walk > 0 ? sm(0.3, 0.45, drop) : sm(0.72, 0.84, drop);
      const gh = held ? 0 : calm * hangs, gs = held ? 0 : seatW, gf = held ? 0 : 1;
      S.hang[s] = now || (held && coverHolds(a, s)) ? gh : S.hang[s] + (gh - S.hang[s]) * rate;
      S.sit[s] = now ? gs : S.sit[s] + (gs - S.sit[s]) * rate;
      S.free[s] = now ? gf : S.free[s] + (gf - S.free[s]) * rate;
      const h = S.hang[s] * f.w, st = S.sit[s] * f.w;
      if (h > 0.002 && h >= st) poseArm(f, B, s, h, false, walk);
      else if (st > 0.002) poseArm(f, B, s, st, true, 0);
      const H = f.D.hands[s];
      if (H && A.rest && S.free[s] > 0.002) {
        const st0 = f.state.hands[s];
        const ease = own && !C.fighting && !C.loose && !C.cover?.[s] ? looseShare(st0) * (1 - restShare(st0)) : 0;
        const share = Math.max(restShare(st0), S.run > 0 ? looseShare(st0) * S.run : 0, ease) * S.free[s] * f.w;
        if (share > 0.002) {
          let flutter = 0, wk = 0;
          if (walk > 0 && a.cur.clip.stride && S.hang[s] > 0) {
            const ph = a.phase - swingOf(f).peak[s], sg = a.reverse ? 1 : -1;
            wk = walk * S.hang[s];
            flutter = clamp((cycle(CAPTURED_WALK.swing, ph + sg * 0.1) - cycle(CAPTURED_WALK.swing, ph)) * 0.6, -0.06, 0.06) - TUNE.walkCurl * cycle(CAPTURED_WALK.swing, ph) * 2;
            flutter *= wk;
          }
          poseHand(f, H, A, s, share, S.sit[s], flutter, Math.max(S.run, ease > 0 ? clamp(((st0.curl[1] || 0) - REST_CURL[1]) / 0.36, 0, 1) : 0), wk, S.clock);
        }
      }
    }
  },
};
