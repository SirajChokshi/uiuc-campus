
import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { FINGER, PARENT, type ArmAsset } from '../arms/asset.ts';
import { REST } from '../arms/comfort.ts';
import { POSE, mixFinger, mixPose, shapeIndex, type Hands } from '../arms/hand.ts';
import { Ask, Solved, solve } from '../arms/solve.ts';
import type { Arms } from '../types.ts';
import { clamp, orient } from './hand.ts';
import type { Hull } from './hull.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const UP = V(0, 1, 0);

const CLEAR = 0.003;


class Hand {
  a: ArmAsset;
  seg: THREE.Vector3[] = []; len = new Float32Array(15); thick = new Float32Array(15);
  hinge: THREE.Vector3[] = [];
  splay = new Float32Array(4);
  knuckle = V();
  pick: number[][] = [[], [], [], [], [], []];
  all: number[] = []; some: number[] = [];
  every: number[][] = [[], [], [], [], [], []];
  thumbs: Float32Array[] = [];
  thumbBend = V();
  relaxed: Float32Array;
  private W = Array.from({ length: 19 }, Q); private P = Array.from({ length: 19 }, () => V());

  constructor(a: ArmAsset, H: Hands) {
    this.a = a;
    const R = a.rest;
    for (let j = 0; j < 15; j++) {
      const b = FINGER + j, s = (j % 3 < 2 ? R[b + 1] : a.tips[(j - 2) / 3]).clone().sub(R[b]);
      this.seg.push(s); this.len[j] = s.length();
      this.hinge.push(V().crossVectors(UP, s).normalize());
    }
    for (let d = 0; d < 4; d++) { this.splay[d] = Math.atan2(-this.seg[d * 3].x, -this.seg[d * 3].z); this.knuckle.add(R[FINGER + d * 3]); }
    this.knuckle.multiplyScalar(0.25);

    const n = a.pos.length / 3, own = new Int8Array(n), sum = new Float32Array(15), cnt = new Float32Array(15), v = V();
    for (let i = 0; i < n; i++) {
      let b = 0, w = 0, any = -1, aw = 0.15;
      for (let c = 0; c < 4; c++) {
        const bb = a.bones[i * 4 + c], ww = a.weights[i * 4 + c];
        if (ww > w) { w = ww; b = bb; }
        if (bb >= FINGER && ww > aw) { aw = ww; any = bb; }
      }
      own[i] = any >= 0 ? Math.floor((any - FINGER) / 3) : 5;
      if (own[i] === 4) {
        let outer = 0;
        for (let c = 0; c < 4; c++) if (a.bones[i * 4 + c] > FINGER + 12) outer += a.weights[i * 4 + c];
        if (outer < 0.5) own[i] = 5;
      }
      const j = b - FINGER;
      if (j < 0 || w < 0.7) continue;
      v.fromArray(a.pos, i * 3).sub(R[b]);
      const t = v.dot(this.seg[j]) / (this.len[j] * this.len[j]);
      if (t < 0.2 || t > 0.8) continue;
      sum[j] += v.addScaledVector(this.seg[j], -t).length(); cnt[j]++;
    }
    const gap = Math.abs(R[FINGER + 9].x - R[FINGER].x) / 3;
    for (let j = 0; j < 15; j++) {
      const guess = gap * [0.52, 0.47, 0.4][j % 3] * (j >= 12 ? 1.15 : 1);
      this.thick[j] = cnt[j] > 8 ? clamp(sum[j] / cnt[j], guess * 0.8, guess * 1.35) : guess;
    }
    const cells = new Set<number>();
    for (let i = 0; i < n; i++) {
      const z = a.pos[i * 3 + 2];
      if (z > 0.02) continue;
      this.all.push(i); this.every[own[i]].push(i);
      const g = own[i] === 5 ? 0.008 : 0.0045;
      const key = ((Math.round(a.pos[i * 3] / g) + 128) * 256 + Math.round(a.pos[i * 3 + 1] / g) + 128) * 256 + Math.round(z / g) + 128;
      if (cells.has(key * 8 + own[i])) continue;
      cells.add(key * 8 + own[i]); this.pick[own[i]].push(i);
    }

    this.some = this.pick.flat();
    this.relaxed = H.pose(shapeIndex('relaxed'), 0, new Float32Array(POSE));
    const names: Shape[] = ['relaxed', 'hang', 'flat', 'open', 'ball', 'phone', 'cup', 'grip_wide', 'pinch', 'clasp'];
    for (const s of names) this.thumbs.push(H.poses[shapeIndex(s)].slice(48, 60));
    const q = Q().fromArray(H.poses[shapeIndex('fist')], 14 * 4);
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    this.thumbBend.set(q.x, q.y, q.z);
    if (this.thumbBend.length() < 0.05) this.thumbBend.crossVectors(this.seg[14], V(1, -0.3, 0));
    this.thumbBend.normalize();
  }

  private pose(p: ArrayLike<number>, from: number, to: number) {
    const R = this.a.rest;
    for (let j = FINGER + from; j < FINGER + to; j++) {
      const up = PARENT[j];
      this.P[j].subVectors(R[j], R[up]).applyQuaternion(this.W[up]).add(this.P[up]);
      this.W[j].fromArray(p, (j - FINGER) * 4).premultiply(this.W[up]);
    }
  }
  skin(p: ArrayLike<number>, list: readonly number[], out: Float32Array, d = -1) {
    if (d < 0) this.pose(p, 0, 15); else if (d < 5) this.pose(p, d * 3, d * 3 + 3);
    const { pos, bones, weights, grip } = this.a, gw = grip ? p[61] || 0 : 0;
    for (let n = 0; n < list.length; n++) {
      const i = list[n];
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      if (gw) { x += grip!.pos[i * 3] * gw; y += grip!.pos[i * 3 + 1] * gw; z += grip!.pos[i * 3 + 2] * gw; }
      let sx = 0, sy = 0, sz = 0;
      for (let c = 0; c < 4; c++) {
        const w = weights[i * 4 + c];
        if (w <= 0) continue;
        const b = bones[i * 4 + c];
        if (b < FINGER) { sx += x * w; sy += y * w; sz += z * w; continue; }
        const r = this.a.rest[b], q = this.W[b], o = this.P[b];
        const vx = x - r.x, vy = y - r.y, vz = z - r.z;
        const tx = 2 * (q.y * vz - q.z * vy), ty = 2 * (q.z * vx - q.x * vz), tz = 2 * (q.x * vy - q.y * vx);
        sx += (vx + q.w * tx + (q.y * tz - q.z * ty) + o.x) * w;
        sy += (vy + q.w * ty + (q.z * tx - q.x * tz) + o.y) * w;
        sz += (vz + q.w * tz + (q.x * ty - q.y * tx) + o.z) * w;
      }
      out[n * 3] = sx; out[n * 3 + 1] = sy; out[n * 3 + 2] = sz;
    }
    return list.length;
  }
}

const known = new WeakMap<object, Hand>();
function handOf(arms: Arms) {
  const s = arms.skeleton;
  if (!s) return null;
  let h = known.get(s.asset);
  if (!h) known.set(s.asset, (h = new Hand(s.asset, s.hands)));
  return h;
}


const J = [V(), V(), V(), V()], W = [Q(), Q(), Q()], lq = [Q(), Q(), Q()], q1 = Q(), q2 = Q(), t1 = V(), t2 = V();
let BUF = new Float32Array(3 * 4096);
const buf = (n: number) => (BUF.length < n * 3 ? (BUF = new Float32Array(n * 3)) : BUF);

const TM = new THREE.Matrix4();
function least(S: Seat, b: Float32Array, n: number, stop: number) {
  let w = 1, far = S.far;
  for (let i = 0; i < n * 3; i += 3) {
    const g = S.gap(b[i], b[i + 1], b[i + 2], far);
    if (g < w) { w = g; if (w < stop) break; if (w < far) far = Math.max(w, 0.0005); }
  }
  return w;
}
class Seat {
  h: Hand; hull: Hull; m: number;
  q = Q(); at = V(); far = 0.06;
  e = new Float64Array(9);
  p = new Float32Array(POSE);
  ang = new Float32Array(12); fan = new Float32Array(4);
  constructor(h: Hand, hull: Hull, side: number) { this.h = h; this.hull = hull; this.m = side ? 1 : -1; }
  turn(q: THREE.Quaternion) {
    this.q.copy(q);
    const e = TM.makeRotationFromQuaternion(q).elements;
    this.e.set([e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]);
  }
  to(v: THREE.Vector3, out: THREE.Vector3) { return out.copy(v).applyQuaternion(this.q).add(this.at); }
  gap(x: number, y: number, z: number, far = this.far) {
    const e = this.e, a = this.at;
    return this.hull.gap(this.m * (e[0] * x + e[3] * y + e[6] * z + a.x), e[1] * x + e[4] * y + e[7] * z + a.y, e[2] * x + e[5] * y + e[8] * z + a.z, far);
  }
  skin(d: number, stop = -1, p: ArrayLike<number> = this.p, every = false) {
    const list = d < 0 ? (every ? this.h.all : this.h.some) : every ? this.h.every[d] : this.h.pick[d];
    const b = buf(list.length), n = this.h.skin(p, list, b, d === 5 ? 4 : d);
    return least(this, b, n, stop);
  }
  chain(d: number) {
    J[0].copy(this.h.a.rest[FINGER + d * 3]);
    for (let k = 0; k < 3; k++) {
      if (k) W[k].multiplyQuaternions(W[k - 1], lq[k]); else W[k].copy(lq[0]);
      J[k + 1].copy(this.h.seg[d * 3 + k]).applyQuaternion(W[k]).add(J[k]);
    }
  }
  set(d: number, a0 = this.ang[d * 3], a1 = this.ang[d * 3 + 1], a2 = this.ang[d * 3 + 2]) {
    const g = this.h.hinge;
    lq[0].setFromAxisAngle(g[d * 3], a0).premultiply(q1.setFromAxisAngle(UP, this.fan[d]));
    lq[1].setFromAxisAngle(g[d * 3 + 1], a1); lq[2].setFromAxisAngle(g[d * 3 + 2], a2);
    this.chain(d);
  }
  store(d: number, p = this.p) { for (let k = 0; k < 3; k++) lq[k].toArray(p, (d * 3 + k) * 4); }
  load(d: number, p: ArrayLike<number> = this.p) { for (let k = 0; k < 3; k++) lq[k].fromArray(p, (d * 3 + k) * 4); this.chain(d); }
  room(d: number, k: number, from = k ? 0.25 : 0.45) {
    const r = this.h.thick[d * 3 + k] * 0.95 + CLEAR;
    let w = 1;
    const end = k === 2 ? 0.8 : 1;
    const A = J[k], B = J[k + 1], span = (end - from) / 3, hop = span * this.h.len[d * 3 + k];
    for (let i = 0; i <= 3; i++) {
      const u = from + span * i;
      const g = this.gap(A.x + (B.x - A.x) * u, A.y + (B.y - A.y) * u, A.z + (B.z - A.z) * u);
      if (g - r < w) w = g - r;
      if (g < this.far && g - r - hop * (3 - i) > w) break;
    }
    return w;
  }
  tipRoom(d: number) { t1.lerpVectors(J[2], J[3], 0.7); return this.gap(t1.x, t1.y, t1.z) - this.h.thick[d * 3 + 2] * 0.95 - CLEAR; }
}


interface Lie {
  az: number;
  inward: number; down: number;
  roll: number;
  curl: number;
  thumb: number;
}

interface Shape2 { y0: number; tall: number; wide: number; deep: number; square: boolean; long: boolean }

function measure(hull: Hull, half: THREE.Vector3): Shape2 {
  const H = half.y * 2;
  let most = 0;
  for (let y = 0; y <= Math.min(H, 0.08); y += 0.005) most = Math.max(most, hull.width(hull.y0 + y, hull.y0 + y));
  let y0 = hull.y0;
  for (let y = 0; y <= Math.min(H, 0.08); y += 0.004) if (hull.width(hull.y0 + y, hull.y0 + y) > most * 0.8) { y0 = hull.y0 + y; break; }
  const low = y0 + Math.min(0.03, H), wide = hull.width(y0, low);
  let tall = 0;
  for (let y = 0; y <= hull.y1 - y0; y += 0.005) if (hull.width(y0 + y, y0 + y) > wide * 0.85) tall = y;
  const deep = hull.face(y0, low, 1);
  const square = hull.side(y0, low, wide, deep) / (Math.hypot(wide, deep) || 1) > 0.88;
  return { y0, tall, wide, deep, square, long: !square && wide > deep * 1.4 };
}

const edge = V(), nrm = V(), fwd = V(), F = V(), P = V();
function lay(S: Seat, sh: Shape2, L: Lie) {
  const m = S.m, band = sh.y0 + Math.min(0.035, Math.max(sh.tall, 0.01));
  const side = S.hull.flank(sh.y0, band, m) || sh.wide;
  if (sh.long) {
    const x = side * (0.72 + L.az * 0.1), z = sh.deep * 0.25;
    nrm.set(0.8, 0, 0.6);
    edge.set(m * x, 0, z);
  } else if (sh.square) {
    const z = clamp(L.az * sh.deep * 1.3, -sh.deep * 0.6, sh.deep * 0.75);
    S.hull.edgeAt(sh.y0, band, 0, z, m, 0, edge);
    nrm.set(1, 0, 0);
  } else {
    const c = Math.cos(L.az), s = Math.sin(L.az);
    S.hull.edgeAt(sh.y0, band, 0, 0, m * c, s, edge);
    nrm.set(c, 0, s);
  }
  edge.x *= m;
  if (edge.x < side * 0.3) edge.x = side * 0.8;
  fwd.set(nrm.z, 0, -nrm.x).lerp(t2.set(0, 0, -1), 0.8).normalize();
  const inward = V(fwd.z, 0, -fwd.x);
  F.copy(fwd).multiplyScalar(Math.cos(L.inward)).addScaledVector(inward, Math.sin(L.inward)).multiplyScalar(Math.cos(L.down));
  F.y = -Math.sin(L.down);
  F.normalize();
  const across = V().crossVectors(F, UP).normalize();
  const over = V().crossVectors(across, F).normalize();
  P.copy(across).multiplyScalar(-Math.cos(L.roll)).addScaledVector(over, Math.sin(L.roll));
  S.turn(orient(F, P, Q()));
  let floor = sh.y0;
  if (sh.long) { const low = S.hull.under(m * edge.x, edge.z); if (Number.isFinite(low)) floor = clamp(low, sh.y0, sh.y0 + 0.04); }
  else for (let i = 0; i < 8; i++) {
    const low = S.hull.under(m * (edge.x - nrm.x * 0.015), edge.z - nrm.z * 0.015);
    if (low - sh.y0 < 0.012 || edge.x < side * 0.55) { if (Number.isFinite(low)) floor = clamp(low, sh.y0, sh.y0 + 0.03); break; }
    edge.addScaledVector(nrm, -0.008);
    if (Number.isFinite(low)) floor = clamp(low, sh.y0, sh.y0 + 0.03);
  }
  const k = V(edge.x, floor - 0.005, edge.z);
  S.at.copy(S.h.knuckle).applyQuaternion(S.q).negate().add(k);
  return { nrm: nrm.clone(), edge: V(edge.x, floor, edge.z) };
}

const MOST = [1.3, 1.55, 1.05];
const CASCADE = [-0.08, 0, 0.05, 0.1];
const UNDER = [0.1, 0.8, 1, 1];
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];

function fingerCost(S: Seat, d: number, a0: number, a1: number, floor: number) {
  S.set(d, a0, a1, a1 * 0.62);
  const r0 = S.room(d, 0, 0.4), r1 = S.room(d, 1), r2 = S.room(d, 2);
  const worst = Math.min(r0, r1, r2);
  if (worst < 0) return 60 - worst * 2000;
  const rt = Math.min(0.08, Math.max(0, S.tipRoom(d)));
  let c = (rt * rt * 8000 + rt * 300) * (d === 3 ? 1.6 : 1) + Math.min(r1, 0.08) * 60;
  S.to(t1.lerpVectors(J[2], J[3], 0.7), t2);
  const over = t2.y - floor + 0.004;
  if (over > 0) c += UNDER[d] * Math.min(over, 0.05) * 50;
  if (t2.x < 0.008) c += (0.008 - t2.x) * 250;
  return c;
}

function setAngles(S: Seat, d: number, a0: number, a1: number, p = S.p) {
  S.ang[d * 3] = a0; S.ang[d * 3 + 1] = a1; S.ang[d * 3 + 2] = Math.min(MOST[2], a1 * 0.62);
  S.set(d); S.store(d, p);
}

function closeFinger(S: Seat, d: number, c0: number, c1: number, floor: number) {
  c1 += CASCADE[d];
  let best = Infinity, b0 = c0, b1 = c1;
  const tryAt = (a0: number, a1: number) => {
    a0 = clamp(a0, Math.max(-0.25, c0 - 0.3), Math.min(1.4, c0 + 0.35)); a1 = clamp(a1, Math.max(0.35, c1 - 0.3), Math.min(MOST[1], c1 + 0.3));
    const c = fingerCost(S, d, a0, a1, floor) + ((a0 - c0) ** 2 + (a1 - c1) ** 2) * 8;
    if (c < best - 1e-6) { best = c; b0 = a0; b1 = a1; return true; }
    return false;
  };
  tryAt(c0, c1);
  for (const st of [0.15, 0.3]) for (const [i, j] of STEPS) tryAt(c0 + i * st, c1 + j * st);
  for (let st = 0.07; st > 0.015; st /= 2) for (let it = 0; it < 4; it++) {
    let moved = false;
    for (const [i, j] of STEPS) if (tryAt(b0 + i * st, b1 + j * st)) moved = true;
    if (!moved) break;
  }
  setAngles(S, d, b0, b1);
  return best;
}

function clearFinger(S: Seat, d: number) {
  const free = () => S.skin(d, CLEAR) >= CLEAR && S.skin(d, CLEAR * 0.7, S.p, true) >= CLEAR * 0.7;
  if (free()) return true;
  const a0 = S.ang[d * 3], a1 = S.ang[d * 3 + 1];
  for (let i = 1; i <= 12; i++) {
    const s = i * 0.03;
    for (const [u, v] of [[-s, 0], [0, -s], [-s, -s * 0.5], [s, -s], [-s, s], [0, s], [s, 0]]) {
      setAngles(S, d, clamp(a0 + u, -0.35, MOST[0]), clamp(a1 + v, 0.15, MOST[1]));
      if (free()) return true;
    }
  }
  setAngles(S, d, a0, a1);
  return false;
}

function snug(S: Seat, d: number) {
  let g = S.skin(d);
  for (let i = 0; i < 6 && g > CLEAR + 0.0015; i++) {
    const a0 = S.ang[d * 3], a1 = S.ang[d * 3 + 1];
    let moved = false;
    for (const [u, v] of [[0.04, 0], [0, 0.05], [0.04, -0.04], [-0.02, 0.06]]) {
      if (a0 + u > 1.45 || a1 + v > 1.6 || a1 + v < 0.3) continue;
      setAngles(S, d, a0 + u, a1 + v);
      const k = S.skin(d);
      if (k >= CLEAR && k < g - 0.0003) { g = k; moved = true; break; }
    }
    if (!moved) { setAngles(S, d, a0, a1); break; }
  }
  clearFinger(S, d);
}


const ax1 = V(0, 1, 0), ax2 = V(0, 0, 1);
function setThumb(S: Seat, b: Float32Array, u: number, v: number, bend: number) {
  for (let k = 0; k < 3; k++) lq[k].fromArray(b, k * 4);
  lq[0].premultiply(q1.setFromAxisAngle(ax1, u)).premultiply(q2.setFromAxisAngle(ax2, v));
  lq[1].multiply(q1.setFromAxisAngle(S.h.thumbBend, bend * 0.6));
  lq[2].multiply(q1.setFromAxisAngle(S.h.thumbBend, bend));
  S.chain(4);
}

const t3 = V(), t4 = V();
let floorT = 0;
function thumbCost(S: Seat, aim: THREE.Vector3, u: number, v: number, bend: number) {
  const r0 = S.room(4, 0, 0.8), r1 = S.room(4, 1, 0.3), r2 = S.room(4, 2, 0.2), worst = Math.min(r0, r1, r2);
  if (worst < 0) return 80 - worst * 2000;
  let c = (u * u + v * v) * 0.8 + (bend - 0.35) ** 2 * 2;
  const rt = Math.max(0, S.tipRoom(4));
  t1.copy(J[2]); const rj = Math.max(0, S.gap(t1.x, t1.y, t1.z) - S.h.thick[14] * 1.1 - CLEAR);
  c += rt * rt * 20000 + rt * 300 + rj * rj * 20000 + rj * 350;
  S.to(J[3], t2); S.to(J[1], t3);
  c += t2.distanceToSquared(aim) * 800;
  if (t2.y < floorT + 0.015) c += (floorT + 0.015 - t2.y) * 800;
  t4.subVectors(t2, t3).normalize();
  c += Math.max(0, t4.y - 0.7) * 10 + Math.max(0, t2.y - aim.y - 0.015) * 200;
  const ix = S.h.a.rest[FINGER], near = J[3].distanceTo(ix);
  if (near < 0.03) c += (0.03 - near) * 200;
  if (J[3].x > ix.x) c += (J[3].x - ix.x) * 150;
  return c;
}

export type Steps<T> = Generator<void, T, void>;
export function finish<T>(g: Steps<T>): T { for (;;) { const n = g.next(); if (n.done) return n.value; } }

function* fitThumb(S: Seat, aim: THREE.Vector3, floor: number): Steps<{ off: Float32Array; cost: number }> {
  const list = S.h.thumbs, tried: number[][] = [];
  floorT = floor;
  for (let i = 0; i < list.length; i++) {
    let best = Infinity, bu = 0, bv = 0;
    let bb0 = 0.4;
    for (let u = -0.6; u <= 0.61; u += 0.2) {
      for (let v = -0.6; v <= 0.61; v += 0.2) for (const w of [0.2, 0.5]) {
        setThumb(S, list[i], u, v, w);
        const c = thumbCost(S, aim, u, v, w) + i * 0.04;
        if (c < best) { best = c; bu = u; bv = v; bb0 = w; }
      }
      yield; floorT = floor;
    }
    tried.push([best, i, bu, bv, bb0]);
    yield; floorT = floor;
  }
  tried.sort((a, b) => a[0] - b[0]);
  const free = () => S.skin(4, CLEAR) >= CLEAR && S.skin(4, CLEAR * 0.7, S.p, true) >= CLEAR * 0.7;
  let pick = tried[0], found = false;
  for (const t of tried.slice(0, 4)) {
    yield; floorT = floor;
    const b = list[t[1]], bias = t[1] * 0.04;
    for (let st = 0.08; st > 0.015; st /= 2) for (let it = 0; it < 4; it++) {
      let moved = false;
      for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const u = clamp(t[2] + i * st, -0.75, 0.75), v = clamp(t[3] + j * st, -0.75, 0.75), w = clamp(t[4] + k * st * 1.5, 0, 0.8);
        setThumb(S, b, u, v, w);
        const c = thumbCost(S, aim, u, v, w) + bias;
        if (c < t[0] - 1e-6) { t[0] = c; t[2] = u; t[3] = v; t[4] = w; moved = true; }
      }
      if (!moved) break;
    }
    yield; floorT = floor;
    setThumb(S, b, t[2], t[3], t[4]); S.store(4);
    if (free()) { pick = t; found = true; break; }
    search: for (let i = 1; i <= 8; i++) {
      yield; floorT = floor;
      const s = i * 0.04;
      for (const [du, dv, db] of [[s, 0, 0], [-s, 0, 0], [0, s, 0], [0, -s, 0], [0, 0, -s * 2], [s, s, 0], [-s, s, 0], [s, -s, 0], [-s, -s, 0]]) {
        setThumb(S, b, t[2] + du, t[3] + dv, Math.max(0, t[4] + db)); S.store(4);
        if (free()) { t[2] += du; t[3] += dv; t[4] = Math.max(0, t[4] + db); pick = t; found = true; break search; }
      }
    }
    if (found) break;
  }
  const [, bi, bu, bv, bb] = pick;
  setThumb(S, list[bi], bu, bv, bb); S.store(4);
  const cost = thumbCost(S, aim, bu, bv, bb);
  const off = S.p.slice(48, 60), r0 = S.tipRoom(4);
  let most = -Infinity;
  const keep = S.p.slice();
  for (const [du, dv, db] of [[0.08, 0, 0.08], [-0.08, 0, 0.08], [0, 0.08, 0.08], [0, -0.08, 0.08], [0, 0, -0.2], [0.06, 0.06, 0], [-0.06, 0.06, 0], [0.06, -0.06, 0], [-0.06, -0.06, 0]]) {
    setThumb(S, list[bi], bu + du, bv + dv, Math.max(0, bb + db));
    const r = S.tipRoom(4) - r0;
    if (r < 0.003 || S.room(4, 1) < 0) continue;
    const score = -Math.abs(r - 0.005);
    if (score <= most) continue;
    S.store(4);
    if (free()) { most = score; off.set(S.p.subarray(48, 60)); }
  }
  S.p.set(keep);
  return { off, cost };
}


export interface Hold2 {
  q: THREE.Quaternion;
  at: THREE.Vector3;
  shut: Float32Array; ease: Float32Array; open: Float32Array;
}

export interface Bearing {
  side: number;
  holds: [Hold2, Hold2];
  away: THREE.Vector3;
  lift: number;
  free: number;
  beside: { q: THREE.Quaternion; at: THREE.Vector3 };
}

const ask = new Ask(), solved = new Solved();
ask.rest.copy(REST); ask.shoulder.copy(REST); ask.bend.set(0.4, -1, 0.25).normalize(); ask.held = 1;
ask.grip.set(0, -0.02, -0.05);
const SWAY = [[0, 0, 0, 0, 0], [0.05, 0, 0, 0.12, 0.1], [0.05, 0, 0, -0.12, 0.1], [-0.05, 0, 0, -0.12, -0.1], [-0.05, 0, 0, 0.12, -0.1], [0, -0.05, -0.15, 0, 0]];
const sq = Q(), se = new THREE.Euler(0, 0, 0, 'YXZ');
function giveOf(arms: Arms, q: THREE.Quaternion, at: THREE.Vector3, rest: THREE.Vector3, m: number) {
  if (!(arms.upper > 0)) return 0;
  let most = 0;
  for (const [x, y, z, yaw, roll] of SWAY) {
    sq.setFromEuler(se.set(0, yaw, roll));
    ask.q.multiplyQuaternions(sq, q);
    ask.at.copy(ask.grip).applyQuaternion(q).add(at).applyQuaternion(sq);
    ask.at.x += rest.x * m + x; ask.at.y += rest.y + y; ask.at.z += -rest.z + z;
    solved.reset(); solve(arms, ask, solved, 1);
    most = Math.max(most, solved.hand.angleTo(ask.q));
  }
  return most;
}

const coarse = new WeakMap<Hand, Float32Array>();
function coarseGap(S: Seat, stop: number) {
  let b = coarse.get(S.h);
  if (!b) {
    const list = S.h.pick[5].filter((_, i) => i % 2 === 0);
    b = new Float32Array(list.length * 3); S.h.skin(S.h.relaxed, list, b, 4); coarse.set(S.h, b);
  }
  return least(S, b, b.length / 3, stop);
}

function* settle(S: Seat, n: THREE.Vector3, L: Lie, floor: number, near?: number[]): Steps<number[]> {
  const start = S.at.clone(), p0 = 0.5 + (L.curl - 0.9) * 0.4, p1 = 0.9 + (L.curl - 0.9) * 0.5;
  const score = (x: number[], cap = Infinity) => {
    const [u, v, a0, a1, sl] = x;
    S.at.copy(start).addScaledVector(n, u); S.at.y += v;
    const g = coarseGap(S, CLEAR);
    if (g < CLEAR + 0.002) return 400 - g * 1000;
    let c = (u * u + v * v) * 200 + Math.max(0, g - 0.005) * 900 + ((a0 - p0) ** 2 + (a1 - p1) ** 2) * 4 + Math.max(0, -sl) * 4;
    if (near) c += ((u - near[0]) ** 2 + (v - near[1]) ** 2) * 3000 + ((a0 - near[2]) ** 2 + (a1 - near[3]) ** 2) * 4;
    S.to(S.h.a.rest[FINGER + 12], t3);
    const side = Math.max(0, S.hull.gap(S.m * t3.x, Math.max(t3.y, floor + 0.005), t3.z, 0.15));
    const reachK = Math.hypot(side, Math.max(0, floor + 0.01 - t3.y));
    c += Math.max(0, reachK - S.h.len[12]) * 600;
    for (let d = 3; d >= 0 && c < cap; d--) {
      const b0 = clamp(a0 + sl * (d - 1.5), -0.2, 1.4), b1 = a1 + CASCADE[d];
      let k = fingerCost(S, d, b0, b1, floor);
      if (k > 1.5) k = Math.min(k, fingerCost(S, d, Math.min(1.4, b0 + 0.2), Math.max(0.35, b1 - 0.15), floor) + 0.5, fingerCost(S, d, Math.max(-0.25, b0 - 0.2), b1, floor) + 0.5);
      c += k;
    }
    return c;
  };
  let best = Infinity; let x = [0.02, -0.02, p0, p1, 0.15];
  const y = [0, 0, 0, 0, 0];
  const probe = (u: number, v: number, a0: number, a1: number, sl: number) => {
    y[0] = u; y[1] = v; y[2] = a0; y[3] = a1; y[4] = sl;
    const c = score(y, best); if (c < best) { best = c; x = y.slice(); return true; } return false;
  };
  if (near) for (const u of [-0.01, 0, 0.01]) { for (const v of [-0.01, 0, 0.01]) probe(near[0] + u, near[1] + v, near[2], near[3], near[4]); yield; }
  if (best > 30) for (let u = -0.05; u <= 0.011; u += 0.015) for (let v = -0.06; v <= 0.001; v += 0.015) {
    for (const i of [-0.3, 0, 0.3]) { for (const j of [-0.2, 0.1]) for (const sl of [0.1, 0.25, 0.4]) probe(u, v, p0 + i, p1 + j, sl); yield; }
  }
  if (best > 50) for (let u = -0.04; u <= 0.061; u += 0.02) for (let v = -0.1; v <= 0.031; v += 0.02) {
    for (const i of [-0.5, -0.2, 0.1]) { for (const j of [-0.4, 0]) for (const sl of [0, 0.25]) probe(u, v, p0 + i, p1 + j, sl); yield; }
  }
  const st = [0.007, 0.007, 0.12, 0.12, 0.07], lo = [-0.07, -0.11, -0.2, 0.4, -0.1], hi = [0.07, 0.04, 1.1, 1.4, 0.45];
  for (let r = 0; r < 3; r++) {
    for (let it = 0; it < 6; it++) {
      yield;
      let moved = false;
      for (let k = 0; k < 5; k++) for (const sg of [1, -1]) {
        const z = x.slice(); z[k] = clamp(z[k] + sg * st[k], lo[k], hi[k]);
        if (probe(z[0], z[1], z[2], z[3], z[4])) { moved = true; break; }
      }
      if (!moved) break;
    }
    for (let k = 0; k < 5; k++) st[k] /= 2;
  }
  S.at.copy(start).addScaledVector(n, x[0]); S.at.y += x[1];
  return x;
}

interface Fitted { hold: Hold2; away: THREE.Vector3; cost: number; x: number[] }

function* fitHold(S: Seat, sh: Shape2, L: Lie, near?: number[]): Steps<Fitted> {
  const h = S.h;
  S.far = 0.08;
  S.p.set(h.relaxed); S.p[60] = 0; S.p[61] = 0.25;
  for (let d = 0; d < 4; d++) S.fan[d] = -h.splay[d];
  const { nrm: n, edge: E } = lay(S, sh, L);
  const away = V(n.x * 0.6, -0.8, n.z * 0.6).normalize();
  const x = yield* settle(S, n, L, E.y, near);
  for (let i = 0; i < 30 && S.skin(5, CLEAR, S.p, true) < CLEAR; i++) { S.at.addScaledVector(away, 0.002); yield; }
  let cost = 0;
  for (let d = 0; d < 4; d++) { cost += closeFinger(S, d, clamp(x[2] + x[4] * (d - 1.5), -0.2, 1.4), x[3], E.y); yield; if (!clearFinger(S, d)) cost += 10; else { yield; snug(S, d); } yield; }

  const root = S.to(h.a.rest[FINGER + 12], V()), aim = root.clone();
  const reachT = h.len[12] + h.len[13] + h.len[14], over = sh.tall < L.thumb;
  aim.y = E.y + Math.min(L.thumb, sh.tall + 0.01);
  const dy = aim.y - root.y, run = Math.sqrt(Math.max(0.0004, (reachT * 0.85) ** 2 - dy * dy));
  const yy = clamp(aim.y, sh.y0 + 0.002, sh.y0 + Math.max(0.002, sh.tall - 0.006)), off0 = over ? -0.012 : 0.012;
  if (sh.long) aim.set(root.x - 0.02, sh.y0 + Math.max(L.thumb, 0.05), sh.deep + 0.012);
  else if (sh.square) { aim.z = clamp(root.z - run, -sh.deep * 0.8, sh.deep * 0.8); aim.x = S.hull.edgeAt(yy, yy, 0, aim.z, S.m, 0, V()).x * S.m + off0; }
  else {
    const r = Math.hypot(E.x, E.z) || 0.1, a = Math.atan2(root.z, root.x) - (run * 0.4) / r;
    const hit = S.hull.edgeAt(yy, yy, 0, 0, S.m * Math.cos(a), Math.sin(a), V()), k = Math.hypot(hit.x, hit.z) + off0;
    aim.x = Math.cos(a) * k; aim.z = Math.sin(a) * k;
  }
  const { off, cost: tc } = yield* fitThumb(S, aim, E.y);
  cost += Math.min(tc, 40) * 0.6;
  yield;

  for (let i = 0; i < 40 && S.skin(-1, CLEAR * 0.7, S.p, true) < CLEAR * 0.7; i++) { S.at.addScaledVector(away, 0.002); cost += 2; yield; }

  const shut = S.p.slice(), ease = S.p.slice(), open = S.p.slice(), half = S.p.slice();
  const clearIn = (d: number, p: Float32Array) => S.skin(d, CLEAR, p) >= CLEAR && S.skin(d, CLEAR * 0.7, p, true) >= CLEAR * 0.7;
  for (let d = 0; d < 4; d++) {
    const a0 = S.ang[d * 3], a1 = S.ang[d * 3 + 1];
    let done = false;
    for (const [u, v] of [[-0.1, 0.06], [-0.08, -0.06], [-0.05, 0.1], [0, -0.1], [-0.06, 0], [0.04, -0.1]]) {
      yield;
      S.set(d, a0 + u, a1 + v, (a1 + v) * 0.62); S.store(d, ease);
      if (!clearIn(d, ease)) continue;
      half.set(shut); mixFinger(half, ease, d, 0.5);
      if (clearIn(d, half)) { done = true; break; }
    }
    if (!done) ease.set(shut.subarray(d * 12, d * 12 + 12), d * 12);
    const fan = S.fan[d]; S.fan[d] = fan + (d - 1.5) * 0.05;
    S.set(d, 0.25 + d * 0.03, 0.4 + d * 0.03, 0.22 + d * 0.02); S.store(d, open); S.fan[d] = fan;
    yield;
  }
  ease.set(off, 48);
  half.set(shut); mixFinger(half, ease, 4, 0.5);
  if (!clearIn(4, half)) ease.set(shut.subarray(48, 60), 48);
  open.set(h.thumbs[2], 48); mixFinger(open, h.relaxed, 4, 0.35);

  const q = S.q.clone(), at = S.at.clone();
  if (S.m < 0) { q.set(q.x, -q.y, -q.z, q.w); at.x = -at.x; away.x = -away.x; }
  return { hold: { q, at, shut, ease, open }, away, cost, x };
}

function seatAt(S: Seat, q: THREE.Quaternion, at: THREE.Vector3) {
  if (S.m < 0) { S.turn(q1.set(q.x, -q.y, -q.z, q.w)); S.at.set(-at.x, at.y, at.z); } else { S.turn(q); S.at.copy(at); }
}
function gapAt(S: Seat, q: THREE.Quaternion, at: THREE.Vector3, p: ArrayLike<number>, stop: number) { seatAt(S, q, at); return S.skin(-1, stop, p); }

function lies(sh: Shape2, side: number): Lie {
  const flat = clamp(1 - (sh.tall - 0.03) / 0.05), r = side === 1;
  const narrow = clamp((0.12 - sh.wide) / 0.05);
  return {
    az: (sh.square ? 0.3 : 0.55) * (1 - narrow * 0.5) + (r ? 0.1 : -0.08),
    inward: (sh.square ? 0.75 : 0.92) + (r ? 0.05 : -0.05) + flat * 0.05 - narrow * 0.4,
    down: 0.02 + (r ? 0.03 : -0.03),
    roll: 0.92 + (r ? 0.06 : -0.04) + flat * 0.15,
    curl: 0.9 + (r ? 0.08 : -0.05),
    thumb: 0.032 + (r ? -0.004 : 0.008),
  };
}

export function restFor(half: THREE.Vector3, out: THREE.Vector3) {
  const z = 0.36 + half.z;
  const bottom = -(z - half.z * 0.6) * 0.42;
  out.set(0.012, Math.min(bottom + half.y, -0.105 - half.y), z);
  return out;
}

const SNUGGER = [[-0.05, 0.1, 0], [0.08, -0.05, 0.05]];
const OTHERS = [[-0.1, 0.05, -0.08], [-0.15, 0, 0], [0, 0.12, -0.08], [-0.1, -0.1, 0], [0.1, 0.1, 0], [-0.2, 0.15, -0.1]];

export function* bearing(arms: Arms, hull: Hull, half: THREE.Vector3, rest: THREE.Vector3): Steps<Bearing[] | null> {
  const h = handOf(arms);
  if (!h) return null;
  yield;
  const sh = measure(hull, half), out: Bearing[] = [];
  for (const side of [1, 0]) {
    const S = new Seat(h, hull, side), L = lies(sh, side);
    const give = (l: Lie) => { lay(S, sh, l); return giveOf(arms, S.q, S.at, rest, S.m); };
    let best = L, g0 = give(L);
    if (g0 > 0.04) for (const [di, dr, dd] of OTHERS) {
      const L2 = { ...L, inward: L.inward + di, roll: L.roll + dr, down: L.down + dd }, g = give(L2) + 0.01;
      if (g < g0) { g0 = g; best = L2; }
      if (g0 < 0.03) break;
    }
    yield;
    let A = yield* fitHold(S, sh, best);
    const base = best;
    for (const [di, dr, dd] of SNUGGER) {
      if (A.cost < 16) break;
      const L2 = { ...base, inward: base.inward + di, roll: base.roll + dr, down: base.down + dd };
      if (give(L2) > g0 + 0.03) continue;
      const B = yield* fitHold(S, sh, L2);
      if (B.cost + 2 < A.cost) { A = B; best = L2; }
    }
    const L3 = { ...best, az: best.az + (side ? -0.14 : 0.14), inward: best.inward + 0.05, roll: best.roll + 0.06, curl: best.curl + 0.1, thumb: best.thumb + (side ? 0.012 : -0.01) };
    let B = yield* fitHold(S, sh, L3, A.x);
    seatAt(S, B.hold.q, B.hold.at);
    if (B.cost > A.cost + 12 || giveOf(arms, S.q, S.at, rest, S.m) > g0 + 0.05) B = A;
    const away = A.away.clone().add(B.away).normalize();
    const mq = Q(), mat = V(), mp = new Float32Array(POSE);
    const clearMid = (lift: number) => {
      for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        mq.slerpQuaternions(A.hold.q, B.hold.q, u);
        mat.lerpVectors(A.hold.at, B.hold.at, u).addScaledVector(away, lift * Math.sin(Math.PI * u));
        mixPose(mp, A.hold.ease, B.hold.ease, u);
        if (gapAt(S, mq, mat, mp, CLEAR * 0.6) < CLEAR * 0.6) return false;
      }
      return true;
    };
    let lift = 0.008;
    if (B !== A) {
      while (lift < 0.03 && !clearMid(lift)) { lift += 0.004; yield; }
      if (lift >= 0.03) B = A;
    }
    yield;
    let free = 0.01;
    for (const H of B === A ? [A.hold] : [A.hold, B.hold]) {
      for (; free < 0.1; free += 0.005) {
        let ok = true;
        for (const u of [0.25, 0.5, 0.75, 1]) {
          mat.copy(H.at).addScaledVector(away, free * u);
          mixPose(mp, H.shut, H.open, u);
          if (gapAt(S, H.q, mat, mp, CLEAR) < CLEAR) { ok = false; break; }
        }
        if (ok) break;
        yield;
      }
    }
    const bq = orient(V(-0.3, 0.1, -1), V(-1, 0.8, 0), Q());
    const bat = V(Math.max(sh.wide, hull.flank(sh.y0, sh.y0 + 0.05, S.m)) + 0.045, sh.y0 - 0.045, A.hold.at.z + 0.03);
    if (S.m < 0) { bq.set(bq.x, -bq.y, -bq.z, bq.w); bat.x = -bat.x; }
    for (let i = 0; i < 20 && gapAt(S, bq, bat, A.hold.open, 0.01) < 0.01; i++) bat.x += S.m * 0.01;
    out.push({ side, holds: [A.hold, B.hold], away, lift, free, beside: { q: bq, at: bat } });
    yield;
  }
  return out;
}

export function clearance(arms: Arms, hull: Hull, side: number, q: THREE.Quaternion, at: THREE.Vector3, p: ArrayLike<number>) {
  const h = handOf(arms);
  if (!h) return 1;
  const S = new Seat(h, hull, side);
  seatAt(S, q, at);
  return S.skin(-1, -1, p, true);
}

let spare: Seat | null = null;
export function nearness(arms: Arms, hull: Hull, side: number, q: THREE.Quaternion, at: THREE.Vector3, p: ArrayLike<number>) {
  const h = handOf(arms);
  if (!h) return 1;
  if (!spare || spare.h !== h) spare = new Seat(h, hull, side);
  spare.hull = hull; spare.m = side ? 1 : -1;
  seatAt(spare, q, at);
  return spare.skin(-1, 0, p);
}
