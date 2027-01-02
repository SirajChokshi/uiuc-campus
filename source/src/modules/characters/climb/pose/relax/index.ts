import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { coverHolds } from '../../../animcrowd/rainpose.ts';
import type { Hand } from '../../../detail/bind.ts';
import { REST_CURL, TWIST, TWIST_SHARE, digit } from '../../../detail/joints.ts';
import { cuesOf, type Moving } from '../../../express/driver.ts';
import type { Animator } from '../../../motion.ts';
import { CHEST, HIPS, NB, SPINE, clav, fing, fore, hand, shin, sx, thigh, upper } from '../../../rig.ts';
import { isRecorded } from '../../idle/recorded.ts';
import type { Binding, Frame, Lane } from '../lane.ts';
import { depthOf, CURL, LAP, LOOSE, THUMB_LAP, THUMB_LOOSE, layHand, looseShare, restShare, type Shape } from './hand.ts';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const BAND = 0.04, BANDS = 40;
const GAP = 0.018;

export interface Arm {
  body: Float32Array;
  elbow: number; wrist: number;
  palm: number;
  lap: number;
  along: Vector3; palmN: Vector3;
  girth: number;
  curl: number;
  rest: Shape | null; seated: Shape | null; loose: Shape | null;
}
export interface Bound { arms: Arm[] }
interface State { hang: number[]; sit: number[]; free: number[]; lag: number[]; run: number; taped: number; of: Animator | null }

const pct = (a: number[], p: number, d: number) => { if (a.length < 8) return d; a.sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))]; };

function measure(b: Binding): Bound {
  const R = b.rig.rest, arms: Arm[] = [];
  for (const s of [0, 1]) {
    const k = sx(s), H = b.D.hands[s];
    const bins: number[][] = Array.from({ length: BANDS }, () => []);
    const el: number[] = [], wr: number[] = [], la: number[] = [];
    const E = R[fore(s)], W = R[hand(s)], T = R[thigh(s)], K = R[shin(s)];
    const along = H ? H.along.clone() : new Vector3(0, -1, 0);
    const palmN = H ? H.palm.clone() : new Vector3(-k, 0, 0);
    const lapY = T.y + (K.y - T.y) * 0.55;
    for (const p of b.parts) {
      if (p.kind !== 'body') continue;
      const step = p.n > 80000 ? 2 : 1;
      for (let i = 0; i < p.n; i += step) {
        let bone = p.B[i * 4], best = p.W[i * 4];
        for (let c = 1; c < 4; c++) if (p.W[i * 4 + c] > best) { best = p.W[i * 4 + c]; bone = p.B[i * 4 + c]; }
        const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
        if (bone === HIPS || bone === SPINE || bone === CHEST || bone === thigh(s) || bone === shin(s)) {
          const o = x * k;
          if (o > 0 && Math.abs(z - W.z) < 0.1) { const n = Math.floor(y / BAND); if (n >= 0 && n < BANDS) bins[n].push(o); }
          if (bone === thigh(s) && Math.abs(y - lapY) < 0.05 && Math.abs(x - T.x) < 0.04) la.push(T.z - z);
        } else if (bone === upper(s) || bone === fore(s)) {
          if (Math.abs(y - E.y) < 0.05) el.push((E.x - x) * k);
          if (y < W.y + 0.06 && y > W.y - 0.01) wr.push((W.x - x) * k);
        }
      }
    }
    const body = new Float32Array(BANDS);
    for (let n = 0; n < BANDS; n++) body[n] = pct(bins[n], 0.96, 0);
    for (let n = 1; n < BANDS; n++) if (!body[n]) body[n] = body[n - 1];
    const rest = H ? layHand(H, CURL) : null;
    arms.push({
      curl: H ? clamp(depthOf(H, rest!, W), 0.02, 0.07) : 0.03,
      body, elbow: clamp(pct(el, 0.9, 0.04), 0.02, 0.09), wrist: clamp(pct(wr, 0.9, 0.025), 0.015, 0.07),
      palm: (H ? H.size : W.distanceTo(R[fing(s)])) * 0.22, lap: clamp(pct(la, 0.95, 0.08), 0.04, 0.14),
      girth: clamp(body[clamp(Math.floor(lapY / BAND), 0, BANDS - 1)] - T.x * k, 0.04, 0.14),
      along, palmN, rest, seated: H ? layHand(H, LAP, THUMB_LAP) : null, loose: H ? layHand(H, LOOSE, THUMB_LOOSE) : null,
    });
  }
  return { arms };
}

export const reach = (A: Arm, y: number) => {
  const n = clamp(Math.floor(y / BAND), 0, BANDS - 1);
  return Math.max(A.body[n], A.body[Math.max(0, n - 1)], A.body[Math.min(BANDS - 1, n + 1)]);
};

export const clearance = (A: Arm, y: number) => Math.max(reach(A, y) + Math.max(A.wrist * 0.8, A.palm), reach(A, y - 0.1) + A.curl * 0.8) + GAP;

const Q = Array.from({ length: 5 }, () => new Quaternion()), P = Array.from({ length: 5 }, () => new Vector3());
const L0 = Array.from({ length: 5 }, () => new Quaternion()), L1 = Array.from({ length: 5 }, () => new Quaternion());
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), chestQ = new Quaternion(), hipQ = new Quaternion(), inv = new Quaternion(), legQ = new Quaternion();
const va = new Vector3(), vb = new Vector3(), vc = new Vector3(), chestP = new Vector3(), hipP = new Vector3(), legP = new Vector3(), kneeP = new Vector3();
const sh = new Vector3(), wr = new Vector3(), tgt = new Vector3(), pole = new Vector3(), dir = new Vector3(), side = new Vector3(), hinge = new Vector3();
const u = new Vector3(), l = new Vector3(), hu = new Vector3(), palm = new Vector3(), point = new Vector3(), up = new Vector3(), inward = new Vector3(), leg = new Vector3();
const m0 = new Matrix4(), m1 = new Matrix4();
const AY = new Vector3(0, 1, 0), AZ = new Vector3(0, 0, 1), DOWN = new Vector3(0, -1, 0);
const hq = new Quaternion(), ht = new Vector3(), hl = new Quaternion(), hp = new Quaternion(), hpt = new Vector3(), hv = new Vector3(), base = new Vector3();
const el = new Vector3();
const locs = [new Quaternion(), new Quaternion(), new Quaternion()];

function frameOf(d: Vector3, h: Vector3, m: Matrix4) {
  const y = va.copy(d).normalize(), z = vb.copy(h).addScaledVector(y, -h.dot(y)).normalize(), x = vc.crossVectors(y, z);
  return m.makeBasis(x, y, z);
}
function basis(out: Quaternion, d0: Vector3, h0: Vector3, d1: Vector3, h1: Vector3) {
  frameOf(d0, h0, m0); frameOf(d1, h1, m1);
  return out.setFromRotationMatrix(m1.multiply(m0.transpose()));
}

const CALM = new Set(['idle', 'idle2', 'idle3', 'idle4', 'look_around', 'nod', 'shake_head', 'look_up']);
const IDLE = /^idle(_|$)/;
const STEP = /^(start|stop|cut|pivot)_walk/;
const CARRY = /carry|text|call|coffee|behind|phone|cup|swim/;

interface Style { kept?: boolean; absorbed?: boolean; rest?: unknown }

export function calmOf(a: Animator) {
  const c = a.cur.clip, style = (a as Animator & { manner?: Style | null }).manner;
  if (style?.kept || style?.absorbed || style?.rest) return 0;
  if (c.held || c.door || c.seat) return 0;
  if (c.stride) {
    if (a.anim === 'run' || a.anim === 'sprint' || CARRY.test(c.name)) return 0;
    return 1 - sm(1.95, 2.4, Math.max(c.speed ?? 0, a.speed));
  }
  return CALM.has(c.name) || STEP.test(c.name) || (IDLE.test(c.name) && c.name !== 'idle_loosen' && !CARRY.test(c.name)) ? 1 : 0;
}

function busy(f: Frame, s: number) {
  const a = f.anim as unknown as Moving, ctl = a.ctl;
  if (f.P.grip?.side === s || f.anim.held?.side === s || coverHolds(f.anim, s)) return true;
  if (ctl?.grip) { const h = ctl.hands ?? 'right'; if (h === 'both' || (h === 'right') === (s === 1)) return true; }
  return false;
}

function readBone(f: Frame, b: number, q: Quaternion, p: Vector3) {
  const o = f.out + b * 8, T = f.table;
  q.fromArray(T, o);
  p.copy(f.rig.rest[b]).applyQuaternion(q);
  p.x += T[o + 4]; p.y += T[o + 5]; p.z += T[o + 6];
}
function writeBone(f: Frame, b: number, q: Quaternion, p: Vector3) {
  const o = f.out + b * 8;
  va.copy(f.rig.rest[b]).applyQuaternion(q).negate().add(p);
  q.toArray(f.table, o); va.toArray(f.table, o + 4);
}
function put(f: Frame, k: number, q: Quaternion, t: Vector3) {
  const o = f.out + (NB + k) * 8;
  q.toArray(f.table, o); t.toArray(f.table, o + 4);
}

function solve(R: Vector3[], A: Arm, s: number, follow: number) {
  const c0 = clav(s), l1 = R[c0 + 1].distanceTo(R[c0 + 2]), l2 = R[c0 + 2].distanceTo(R[c0 + 3]);
  dir.subVectors(tgt, P[1]);
  const d = clamp(dir.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.999);
  dir.normalize();
  side.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const al = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - al * al));
  P[2].copy(P[1]).addScaledVector(dir, al).addScaledVector(side, hh);
  P[3].copy(P[1]).addScaledVector(dir, d);
  u.subVectors(P[2], P[1]).normalize(); l.subVectors(P[3], P[2]).normalize();
  hinge.crossVectors(dir, side);
  basis(Q[1], DOWN, AZ, u, hu.crossVectors(hinge, u));
  basis(Q[2], DOWN, AZ, l, hu.crossVectors(hinge, l));
  const cur = hu.set(-sx(s), 0, 0).applyQuaternion(Q[2]);
  const want = side.copy(palm).addScaledVector(l, -palm.dot(l)).normalize();
  const ang = Math.atan2(va.crossVectors(cur, want).dot(l), cur.dot(want));
  Q[2].premultiply(qa.setFromAxisAngle(l, ang * 0.7));
  point.lerp(l, follow).normalize();
  basis(Q[3], A.along, A.palmN, point, palm);
}

function poseArm(f: Frame, A: Arm, s: number, wgt: number, seated: boolean, lag: number, taped = 0) {
  const R = f.rig.rest, c0 = clav(s), k = sx(s);
  readBone(f, CHEST, chestQ, chestP);
  for (let i = 0; i < 5; i++) readBone(f, c0 + i, Q[i], P[i]);
  for (let i = 0; i < 5; i++) L0[i].copy(i ? Q[i - 1] : chestQ).invert().multiply(Q[i]);
  if (!seated) {
    readBone(f, HIPS, hipQ, hipP);
    inv.copy(hipQ).invert();
    const loose = ((f.anim.whim * 7.31) % 1 < 0.5 ? 0 : 1) === s ? 1 : 0;
    Q[0].premultiply(qa.setFromAxisAngle(va.copy(AZ).applyQuaternion(chestQ), -k * (0.05 + 0.02 * loose)));
    P[1].subVectors(R[c0 + 1], R[c0]).applyQuaternion(Q[0]).add(P[0]);
    sh.subVectors(P[1], hipP).applyQuaternion(inv).add(R[HIPS]);
    wr.subVectors(P[3], hipP).applyQuaternion(inv).add(R[HIPS]);
    const l1 = R[c0 + 1].distanceTo(R[c0 + 2]), l2 = R[c0 + 2].distanceTo(R[c0 + 3]);
    const walk = f.anim.cur.clip.stride ? sm(0.2, 1, f.anim.speed) : 0;
    const swing = (wr.z - sh.z + 0.05 * walk) * (1 + 0.35 * walk);
    readBone(f, SPINE, legQ, legP);
    va.subVectors(P[1], legP).applyQuaternion(qb.copy(legQ).invert()).add(R[SPINE]);
    const ribs = Math.min(reach(A, va.y - l1), reach(A, va.y - l1 * 0.6)) + A.elbow * (1.0 - 0.35 * taped) + 0.008 * loose + 0.01 * walk;
    const ex = clamp(ribs - va.x * k, -0.2 * l1, 0.3 * l1), ez = swing * (0.45 + 0.15 * walk) + 0.015;
    el.set(k * ex, -Math.sqrt(Math.max(0.01, l1 * l1 - ex * ex - ez * ez)), ez).normalize().multiplyScalar(l1).add(sh);
    const clear = clearance(A, el.y - l2) + 0.008 * loose - 0.015 * taped;
    const fz = swing * (0.3 + 0.15 * walk) + clamp(lag * 1.2, -0.05, 0.05) * walk - 0.045 + 0.02 * walk - 0.02 * loose, fx = clamp(clear - el.x * k, -0.2 * l2, 0.25 * l2);
    tgt.set(k * fx, -Math.sqrt(Math.max(0.01, l2 * l2 - fx * fx - fz * fz)), fz).normalize().multiplyScalar(l2).add(el);
    if (taped > 0) {
      const dy = clamp(wr.y - el.y, -l2, -0.45 * l2), dz = clamp(wr.z - el.z, -0.6 * l2, 0.5 * l2);
      const front = sm(0.04, 0.14, -dz);
      const dx = clamp(clear - 0.05 * front - el.x * k, -0.5 * l2, 0.25 * l2);
      vb.set(k * dx, dy, dz).normalize().multiplyScalar(l2).add(el);
      tgt.lerp(vb, taped);
    }
    readBone(f, thigh(s), legQ, legP); readBone(f, shin(s), qb, kneeP);
    legP.sub(hipP).applyQuaternion(inv).add(R[HIPS]); kneeP.sub(hipP).applyQuaternion(inv).add(R[HIPS]);
    const t = clamp((legP.y - (tgt.y - 0.06)) / Math.max(0.05, legP.y - kneeP.y), 0, 1);
    leg.lerpVectors(legP, kneeP, t);
    const dz = Math.abs(tgt.z - leg.z), rr = A.girth + A.curl * 0.8 + GAP - 0.012 * taped;
    if (dz < rr) {
      const need = leg.x * k + Math.sqrt(rr * rr - dz * dz);
      if (tgt.x * k < need) tgt.x = k * Math.min(need, tgt.x * k + 0.08);
    }
    pole.subVectors(el, sh).addScaledVector(va.subVectors(tgt, sh), -0.5);
    tgt.sub(R[HIPS]).applyQuaternion(hipQ).add(hipP);
    pole.applyQuaternion(hipQ);
    palm.set(-k, 0, (0.4 + 0.2 * loose) * (1 - 0.6 * walk)).normalize().applyQuaternion(hipQ);
    point.set(k * 0.12, -1, -0.1 - swing * 0.8 * walk + clamp(lag * 5, -0.35, 0.35)).normalize().applyQuaternion(hipQ);
    solve(R, A, s, 0.45);
  } else {
    readBone(f, thigh(s), legQ, legP); readBone(f, shin(s), qb, kneeP);
    leg.subVectors(kneeP, legP).normalize();
    up.set(0, 0, -1).applyQuaternion(legQ);
    up.addScaledVector(leg, -up.dot(leg)).normalize();
    inward.set(-k, 0, 0).applyQuaternion(legQ);
    point.copy(leg).addScaledVector(inward, 0.3).addScaledVector(up, -0.02).normalize();
    palm.copy(up).negate().addScaledVector(inward, 0.1).normalize();
    tgt.lerpVectors(legP, kneeP, s ? 0.56 : 0.52).addScaledVector(up, A.lap + A.palm + 0.008).addScaledVector(point, -0.04);
    const arm = (R[c0 + 1].distanceTo(R[c0 + 2]) + R[c0 + 2].distanceTo(R[c0 + 3])) * 0.97;
    for (let n = 0; n < 12 && tgt.distanceTo(P[1]) > arm; n++) tgt.addScaledVector(leg, -0.015);
    pole.set(k * 0.45, -0.6, 1).applyQuaternion(chestQ);
    solve(R, A, s, 0);
  }
  for (let i = 0; i < 4; i++) L1[i].copy(i ? Q[i - 1] : chestQ).invert().multiply(Q[i]);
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

function poseHand(f: Frame, H: Hand, A: Arm, s: number, share: number, lap: number, run: number) {
  const T = f.table;
  for (let g = 0; g < 5; g++) {
    const d = H.digits[g], k0 = digit(s, g, 0), o0 = f.out + (NB + k0) * 8;
    locs[0].fromArray(T, o0);
    for (let j = 1; j < 3; j++) locs[j].fromArray(T, o0 + (j - 1) * 8).invert().multiply(qa.fromArray(T, o0 + j * 8));
    base.copy(d.at[0]).applyQuaternion(locs[0]).add(hv.fromArray(T, o0 + 4));
    const drift = g < 4 ? clamp((f.state.hands[s].curl[g] || 0) - REST_CURL[g], -0.04, 0.04) * 1.5 : 0;
    for (let j = 0; j < 3; j++) {
      const i = g * 3 + j;
      qb.slerpQuaternions(A.rest![i], A.seated![i], lap);
      if (run > 0) qb.slerp(A.loose![i], run);
      if (drift) qb.multiply(qc.setFromAxisAngle(d.axis[j], drift));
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
  state: () => ({ hang: [0, 0], sit: [0, 0], free: [1, 1], lag: [0, 0], run: 0, taped: 0, of: null }),
  pose(f, B, S) {
    if (f.w <= 0) return;
    const a = f.anim, C = cuesOf(a), m = a as unknown as Moving;
    const over = Math.max(m.layer?.w ?? 0, m.poise?.w ?? 0);
    const free = C.fighting || C.loose || a.flight?.on ? 0 : 1 - sm(0, 0.3, over);
    const calm = free * calmOf(a), seat = a.cur.clip.name === 'sit' ? free : 0;
    const now = f.jumped || S.of !== a;
    const rate = 1 - Math.exp(-6 * f.dt);
    S.of = a;
    const running = free > 0 && a.cur.clip.stride && !a.held && !CARRY.test(a.cur.clip.name) ? 1 : 0;
    S.run = now ? running : S.run + (running - S.run) * rate;
    const taped = f.hero && isRecorded(a.cur) ? 1 : 0;
    S.taped = now ? taped : S.taped + (taped - S.taped) * rate;
    for (let s = 0; s < 2; s++) {
      const A = B.arms[s], held = busy(f, s);
      readBone(f, upper(s), qa, sh); readBone(f, hand(s), qb, wr);
      const len = f.rig.len(upper(s), fore(s)) + f.rig.len(fore(s), hand(s));
      const drop = (sh.y - wr.y) / len, hangs = a.cur.clip.stride || STEP.test(a.cur.clip.name) ? sm(0.3, 0.45, drop) : sm(0.74 - 0.2 * S.taped, 0.86 - 0.2 * S.taped, drop);
      const gh = held ? 0 : calm * hangs, gs = held ? 0 : seat;
      const gf = held ? 0 : 1;
      S.hang[s] = now || (held && coverHolds(a, s)) ? gh : S.hang[s] + (gh - S.hang[s]) * rate;
      S.sit[s] = now ? gs : S.sit[s] + (gs - S.sit[s]) * rate;
      S.free[s] = now ? gf : S.free[s] + (gf - S.free[s]) * rate;
      const h = S.hang[s] * f.w, st = S.sit[s] * f.w;
      const sw = wr.z - sh.z;
      S.lag[s] = now ? sw : S.lag[s] + (sw - S.lag[s]) * (1 - Math.exp(-10 * f.dt));
      if (h > 0.002 && h >= st) poseArm(f, A, s, h, false, S.lag[s] - sw, S.taped);
      else if (st > 0.002) poseArm(f, A, s, st, true, 0);
      const H = f.D.hands[s];
      if (H && S.free[s] > 0.002) {
        const st0 = f.state.hands[s], run = S.run * looseShare(st0);
        const share = Math.max(restShare(st0), run) * S.free[s] * f.w;
        if (share > 0.002) poseHand(f, H, A, s, share, S.sit[s], run);
      }
    }
  },
};
