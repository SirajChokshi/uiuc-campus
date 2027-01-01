
import { BALL, Bodies, HINGE, compose, joint, qaxis, qmul, qnorm, qrel, qrot, split, type Joint } from './rigid.ts';

export const HIP = 0, SHOULDER = 2, BELLY = 4, STERNUM = 5, HEAD = 6, ELBOW = 7, HAND = 9, KNEE = 11, ANKLE = 13;
export const N = 15;

export const PELVIS = 0, CHEST = 1, SKULL = 2, UPPER = 3, FORE = 5, THIGH = 7, SHIN = 9;
export const PARTS = 11;

export interface Measures {
  hip: number; shoulder: number; torso: number; neck: number;
  upper: number; fore: number; thigh: number; shin: number;
  depth: number;
  waist?: [number, number]; chest?: [number, number]; throat?: [number, number]; skull?: [number, number];
}

export const GRAVITY = 13;
export const DIVE_GRAVITY = 11.05;
export const SUBSTEP = 1 / 480, MOST_SUBSTEPS = 16;

export interface Wall {
  x: number; y: number; z: number; nx: number; ny: number; nz: number;
  wide: number; top: number;
}

export interface Hull {
  x: number; y: number; z: number;
  fx: number; fz: number;
  hw: number; ahead: number; behind: number; y0: number; y1: number;
  vx: number; vz: number;
}

export interface Surround {
  gx: Float64Array; gy: Float64Array; gz: Float64Array; sx: Float64Array; sz: Float64Array;
  walls: Wall[]; hulls: Hull[];
  friction: number;
  vaulting?: boolean;
}

export const surround = (): Surround => ({
  gx: new Float64Array(N), gy: new Float64Array(N).fill(-1e9), gz: new Float64Array(N), sx: new Float64Array(N), sz: new Float64Array(N),
  walls: [], hulls: [], friction: 0.62,
});


export type Lean = Partial<Record<'elbow' | 'hand' | 'knee' | 'ankle' | 'head', readonly [number, number, number]>> & { spread?: number };

export interface Contact {
  hit: number; against: 'floor' | 'wall' | 'hull'; at: number;
  trunk: boolean; any: boolean;
}

const MASS = [13, 21, 5, 2.6, 2.6, 2, 2, 8, 8, 4.5, 4.5];
export const OWNER = [PELVIS, PELVIS, CHEST, CHEST, PELVIS, CHEST, SKULL, UPPER, UPPER + 1, FORE, FORE + 1, THIGH, THIGH + 1, SHIN, SHIN + 1];
const RADIUS = [0.11, 0.11, 0.1, 0.1, 0.04, 0.04, 0.11, 0.05, 0.05, 0.045, 0.045, 0.065, 0.065, 0.06, 0.06];
const MARK = [HIP, SHOULDER, HEAD, ELBOW, ELBOW + 1, HAND, HAND + 1, KNEE, KNEE + 1, ANKLE, ANKLE + 1];
const CORE = [0, 1, 2, 3, 4, 5];
export const J_WAIST = 0, J_NECK = 1, J_SHOULDER = 2, J_ELBOW = 4, J_HIP = 6, J_KNEE = 8;

const FLIP = qaxis(1, 0, 0, Math.PI);

function arc(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const q = Float64Array.of(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, 1 + ax * bx + ay * by + az * bz);
  if (q[3] < 1e-6) return qaxis(1, 0, 0, Math.PI);
  qnorm(q, 0);
  return q;
}
const times = (a: ArrayLike<number>, b: ArrayLike<number>) => { const o = new Float64Array(4); qmul(o, 0, a, 0, b, 0); return o; };
const unit3 = (x: number, y: number, z: number) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

const PAIRS: [number, number][] = [];
for (let s = 0; s < 2; s++) {
  const f = FORE + s, u = UPPER + s;
  PAIRS.push([f, CHEST], [f, PELVIS], [f, SKULL], [f, THIGH], [f, THIGH + 1], [f, SHIN], [f, SHIN + 1], [u, PELVIS], [u, SKULL], [u, THIGH + s]);
  PAIRS.push([SHIN + s, THIGH + 1 - s], [SHIN + s, CHEST]);
}
PAIRS.push([THIGH, THIGH + 1], [SHIN, SHIN + 1], [FORE, FORE + 1], [FORE, UPPER + 1], [FORE + 1, UPPER]);

export class Doll {
  readonly x = new Float64Array(N * 3);
  readonly v = new Float64Array(N * 3);
  readonly body = new Bodies(PARTS);
  readonly m: Measures;
  readonly scale: number;
  readonly low = new Float64Array(9);
  readonly high = new Float64Array(9);
  readonly c = new Float64Array(3); readonly vel = new Float64Array(3); readonly spin = new Float64Array(3);
  readonly g = new Float64Array(3);
  readonly total: number;
  readonly touch: Contact = { hit: 0, against: 'floor', at: 0, trunk: false, any: false };
  vaulting = false;
  damp = 2.5; rub = 0; grip = 1; air = 0.05; gravity = GRAVITY;
  calm = 0;
  slip = 1;
  bite = 1e9;
  tether = 150;
  stir = 0;
  substeps = 0;

  private at = new Float64Array(N * 3);
  private seen = new Float64Array(N * 3); private seenV = new Float64Array(N * 3);
  private live = false;
  private balls: number[] = [];
  private ball = new Float64Array(0);
  private nb = 0;
  private cap = new Float64Array(PARTS * 7);
  private near = new Int32Array(PAIRS.length); private nNear = 0;
  private give = new Float64Array(PAIRS.length).fill(1);
  private rollTo = new Float64Array(3); private rollK = 0;
  private carryTo = new Float64Array(3); private carryK = 0;
  private t = new Float64Array(16);
  private on = new Uint8Array(PARTS);
  private leaning = false;
  private shoved = false;
  private shock = 0;

  constructor(m: Measures, scale = 1) {
    this.m = m; this.scale = scale;
    const s = scale, B = this.body, H = new Float64Array(PARTS * 3);
    const waist = m.waist ?? [m.torso * 0.35, 0.02 * s], chest = m.chest ?? [m.torso, -0.015 * s];
    const throat = m.throat ?? [chest[0] + 0.15 * s, chest[1]], skull = m.skull ?? [chest[0] + m.neck, chest[1] - 0.025 * s];
    const put = (i: number, x: number, y: number, z: number) => H.set([x, y, z], i * 3);
    const off = (i: number, x: number, y: number, z: number) => [x - H[i * 3], y - H[i * 3 + 1], z - H[i * 3 + 2]];
    const mark = (p: number, x: number, y: number, z: number) => this.at.set(off(OWNER[p], x, y, z), p * 3);
    const ball = (i: number, x: number, y: number, z: number, r: number) => this.balls.push(i, ...off(i, x, y, z), r * s);
    const cap = (i: number, a: number[], b: number[], r: number) => this.cap.set([...off(i, a[0], a[1], a[2]), ...off(i, b[0], b[1], b[2]), r * s], i * 7);
    const box = (i: number, hx: number, hy: number, hz: number) => { const k = MASS[i] / 3; B.weigh(i, MASS[i], k * (hy * hy + hz * hz), k * (hx * hx + hz * hz), k * (hx * hx + hy * hy)); };
    const rod = (i: number, len: number, r: number) => { const I = MASS[i] * (len * len / 12 + r * r / 3) * 1.3; B.weigh(i, MASS[i], I, I * 0.45, I); };

    put(PELVIS, 0, 0.04 * s, 0);
    put(CHEST, 0, chest[0] - 0.12 * s, chest[1] * 0.5);
    put(SKULL, 0, skull[0], skull[1]);
    box(PELVIS, 0.17 * s, 0.13 * s, 0.12 * s);
    box(CHEST, 0.18 * s, 0.2 * s, 0.12 * s);
    box(SKULL, 0.1 * s, 0.11 * s, 0.11 * s);
    mark(BELLY, 0, 0, -m.depth); mark(STERNUM, 0, chest[0], chest[1] - m.depth); mark(HEAD, 0, skull[0], skull[1]);
    for (const k of [-1, 1]) {
      ball(PELVIS, k * 0.075 * s, 0.03 * s, 0.005 * s, 0.115);
      ball(CHEST, k * 0.085 * s, chest[0] - 0.06 * s, chest[1] * 0.5, 0.115);
      ball(CHEST, k * 0.06 * s, chest[0] - 0.2 * s, 0, 0.105);
      ball(CHEST, k * (m.shoulder - 0.01 * s), chest[0], chest[1], 0.065);
    }
    ball(SKULL, 0, skull[0] + 0.01 * s, skull[1], 0.12);
    cap(SKULL, [0, skull[0] - 0.02 * s, skull[1]], [0, skull[0] + 0.03 * s, skull[1]], 0.1);
    cap(PELVIS, [-0.06 * s, 0.03 * s, 0], [0.06 * s, 0.03 * s, 0], 0.1);
    cap(CHEST, [-0.07 * s, chest[0] - 0.12 * s, 0], [0.07 * s, chest[0] - 0.12 * s, 0], 0.11);

    const W = joint(PELVIS, CHEST, BALL, off(PELVIS, 0, waist[0], waist[1]), off(CHEST, 0, waist[0], waist[1]));
    W.fa = qaxis(1, 0, 0, -0.3); W.cx = 0.62; W.cz = 0.42; W.lo = -0.6; W.hi = 0.6; W.damp = 10; W.band = 0.4; W.yieldK = 150;
    compose(0.2, 0, 0, W.rest); W.ease = 40;
    const K = joint(CHEST, SKULL, BALL, off(CHEST, 0, throat[0], throat[1]), off(SKULL, 0, throat[0], throat[1]));
    K.fa = qaxis(1, 0, 0, -0.12); K.cx = 0.72; K.cz = 0.55; K.lo = -1.05; K.hi = 1.05; K.damp = 7; K.band = 0.3; K.yieldK = 120;
    compose(0.12, 0, 0, K.rest); K.ease = 25;
    B.joints.push(W, K);
    const sh: Joint[] = [], el: Joint[] = [], hp: Joint[] = [], kn: Joint[] = [];
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1, u = UPPER + i, f = FORE + i, t = THIGH + i, n = SHIN + i;
      const ax = k * m.shoulder, ay = chest[0], az = chest[1], ey = ay - m.upper, hy = ey - m.fore;
      const lx = k * m.hip, ky = -m.thigh, fy = ky - m.shin;
      put(u, ax, ay - m.upper * 0.45, az); put(f, ax, ey - m.fore * 0.55, az);
      put(t, lx, ky * 0.45, 0); put(n, lx, ky - m.shin * 0.5, -0.01 * s);
      rod(u, m.upper, 0.05 * s); rod(f, m.fore + 0.1 * s, 0.04 * s); rod(t, m.thigh, 0.08 * s); rod(n, m.shin + 0.05 * s, 0.06 * s);
      mark(HIP + i, lx, 0, 0); mark(SHOULDER + i, ax, ay, az); mark(ELBOW + i, ax, ey, az); mark(HAND + i, ax, hy, az);
      mark(KNEE + i, lx, ky, 0); mark(ANKLE + i, lx, fy, 0);
      ball(u, ax, ey + 0.02 * s, az, 0.05);
      ball(f, ax, hy + 0.04 * s, az, 0.045); ball(f, ax, hy - 0.09 * s, az, 0.035);
      ball(t, lx, ky * 0.6, 0, 0.075); ball(t, lx, ky + 0.01 * s, 0, 0.062);
      ball(n, lx, ky - m.shin * 0.4, 0, 0.055); ball(n, lx, fy - 0.01 * s, -0.02 * s, 0.06);
      cap(u, [ax, ay - m.upper * 0.5, az], [ax, ey, az], 0.04);
      cap(f, [ax, ey, az], [ax, hy - 0.08 * s, az], 0.038);
      cap(t, [lx, ky * 0.3, 0], [lx, ky, 0], 0.065);
      cap(n, [lx, ky, 0], [lx, fy, 0], 0.05);

      const S = joint(CHEST, u, BALL, off(CHEST, ax, ay, az), off(u, ax, ay, az));
      const [cx, cy, cz] = unit3(k * 0.75, -0.4, -0.55);
      S.fb = times(qaxis(0, 1, 0, k * 0.35), FLIP);
      S.fa = times(arc(0, -1, 0, cx, cy, cz), S.fb);
      S.cx = 1.6; S.cz = 1.7; S.lo = -1.2; S.hi = 1.2; S.damp = 4; S.band = 0.35; S.yieldK = 120;
      sh.push(S);
      const E = joint(u, f, HINGE, off(u, ax, ey, az), off(f, ax, ey, az));
      E.lo = 0.04; E.hi = 2.4; E.damp = 3; E.band = 0.3; E.yieldK = 60;
      el.push(E);
      const P = joint(PELVIS, t, BALL, off(PELVIS, lx, 0, 0), off(t, lx, 0, 0));
      P.fb = times(qaxis(0, 1, 0, -k * 0.15), FLIP);
      P.fa = times(times(qaxis(0, 0, 1, k * 0.14), qaxis(1, 0, 0, 0.75)), P.fb);
      P.cx = 1.0; P.cz = 0.38; P.lo = -0.6; P.hi = 0.6; P.damp = 6; P.band = 0.5; P.yieldK = 200;
      hp.push(P);
      const Q = joint(t, n, HINGE, off(t, lx, ky, 0), off(n, lx, ky, 0));
      Q.lo = -2.3; Q.hi = -0.05; Q.damp = 5; Q.band = 0.35; Q.yieldK = 90;
      kn.push(Q);
    }
    B.joints.push(...sh, ...el, ...hp, ...kn);
    this.ball = Float64Array.from(this.balls); this.nb = this.ball.length / 5; this.balls = [];
    this.total = MASS.reduce((a, b) => a + b, 0);
  }
  radius(i: number) { return RADIUS[i] * this.scale; }
  get joints() { return this.body.joints; }

  shift(dx: number, dy: number, dz: number) {
    const P = this.body.p;
    for (let i = 0; i < PARTS * 3; i += 3) { P[i] += dx; P[i + 1] += dy; P[i + 2] += dz; }
    for (let i = 0; i < N * 3; i += 3) { this.x[i] += dx; this.x[i + 1] += dy; this.x[i + 2] += dz; this.seen[i] += dx; this.seen[i + 1] += dy; this.seen[i + 2] += dz; }
    this.c[0] += dx; this.c[1] += dy; this.c[2] += dz; this.g[0] += dx; this.g[1] += dy; this.g[2] += dz;
  }

  place(p: number, q: ArrayLike<number>, x: number, y: number, z: number) {
    const i = OWNER[p], B = this.body, A = this.at, j = p * 3;
    B.q.set([q[0], q[1], q[2], q[3]], i * 4); qnorm(B.q, i * 4); B.axes(i);
    B.turn(i, A[j], A[j + 1], A[j + 2], this.t);
    B.p[i * 3] = x - this.t[0]; B.p[i * 3 + 1] = y - this.t[1]; B.p[i * 3 + 2] = z - this.t[2];
  }

  assemble() {
    const B = this.body, T = this.t;
    B.allAxes();
    for (const J of B.joints) {
      if (J.kind === HINGE) {
        const r = new Float64Array(4); qrel(r, 0, B.q, J.a * 4, B.q, J.b * 4);
        const a = 2 * Math.atan2(r[3] < 0 ? -r[0] : r[0], Math.abs(r[3]));
        qmul(B.q, J.b * 4, B.q, J.a * 4, qaxis(1, 0, 0, a), 0); B.axes(J.b);
      }
      B.turn(J.a, J.ra[0], J.ra[1], J.ra[2], T, 0); B.turn(J.b, J.rb[0], J.rb[1], J.rb[2], T, 3);
      for (let k = 0; k < 3; k++) B.p[J.b * 3 + k] = B.p[J.a * 3 + k] + T[k] - T[3 + k];
      B.loosen(J);
    }
    for (let n = 0; n < PAIRS.length; n++) { this.give[n] = 1; const d = this.apart(n); this.give[n] = Math.min(1, Math.max(0, d)); }
    this.room();
    B.v.fill(0); B.w.fill(0);
    this.live = true;
    this.publish(); this.measure();
  }

  private publish() {
    const B = this.body, A = this.at, X = this.x, V = this.v, T = this.t;
    B.allAxes();
    for (let i = 0; i < N; i++) {
      const o = OWNER[i], j = i * 3, k = o * 3;
      B.turn(o, A[j], A[j + 1], A[j + 2], T);
      X[j] = B.p[k] + T[0]; X[j + 1] = B.p[k + 1] + T[1]; X[j + 2] = B.p[k + 2] + T[2];
      const wx = B.w[k], wy = B.w[k + 1], wz = B.w[k + 2];
      V[j] = B.v[k] + wy * T[2] - wz * T[1]; V[j + 1] = B.v[k + 1] + wz * T[0] - wx * T[2]; V[j + 2] = B.v[k + 2] + wx * T[1] - wy * T[0];
    }
    this.seen.set(X); this.seenV.set(V);
    for (let k = 0; k < 9; k++) { this.low[k] = B.R[k]; this.high[k] = B.R[9 + k]; }
  }

  frames() {
    if (!this.live) return;
    const B = this.body, X = this.x, V = this.v;
    const m = BELLY * 3;
    if (Math.hypot(X[m] - this.seen[m], X[m + 1] - this.seen[m + 1], X[m + 2] - this.seen[m + 2]) > 1e-6) this.relaid();
    let moved = false, lift = 0;
    for (let i = 0; i < N; i++) {
      const j = i * 3, o = OWNER[i], k = o * 3;
      const dx = X[j] - this.seen[j], dy = X[j + 1] - this.seen[j + 1], dz = X[j + 2] - this.seen[j + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 1e-9) {
        B.axes(o);
        B.shove(o, this.seen[j] - B.p[k], this.seen[j + 1] - B.p[k + 1], this.seen[j + 2] - B.p[k + 2], -1, 0, 0, 0, dx / d, dy / d, dz / d, d);
        moved = true;
        if (o >= THIGH) lift = Math.max(lift, dy);
      }
      const ex = V[j] - this.seenV[j], ey = V[j + 1] - this.seenV[j + 1], ez = V[j + 2] - this.seenV[j + 2];
      if (ex || ey || ez) { const f = o <= CHEST ? 0.5 : 1; B.v[k] += ex * f; B.v[k + 1] += ey * f; B.v[k + 2] += ez * f; moved = true; }
    }
    if (moved) {
      if (this.leaning && lift > 0) { B.p[PELVIS * 3 + 1] += lift * 0.5; B.p[CHEST * 3 + 1] += lift * 0.3; }
      for (let n = 0; n < 2; n++) for (const J of B.joints) B.hold(J);
      this.publish();
    }
  }

  private relaid() {
    const B = this.body, X = this.x, O = this.seen, T = new Float64Array(3);
    const sub = (A: Float64Array, i: number, j: number) => unit3(A[i * 3] - A[j * 3], A[i * 3 + 1] - A[j * 3 + 1], A[i * 3 + 2] - A[j * 3 + 2]);
    const a0 = sub(O, HIP + 1, HIP), a1 = sub(X, HIP + 1, HIP), b0 = sub(O, BELLY, HIP), b1 = sub(X, BELLY, HIP);
    const q1 = arc(a0[0], a0[1], a0[2], a1[0], a1[1], a1[2]);
    qrot(T, 0, q1, 0, b0[0], b0[1], b0[2]);
    const cx = T[1] * b1[2] - T[2] * b1[1], cy = T[2] * b1[0] - T[0] * b1[2], cz = T[0] * b1[1] - T[1] * b1[0];
    const q = times(qaxis(a1[0], a1[1], a1[2], Math.atan2(cx * a1[0] + cy * a1[1] + cz * a1[2], T[0] * b1[0] + T[1] * b1[1] + T[2] * b1[2])), q1);
    const carry = (A: Float64Array, i: number) => {
      qrot(T, 0, q, 0, A[i] - O[0], A[i + 1] - O[1], A[i + 2] - O[2]);
      A[i] = T[0] + X[0]; A[i + 1] = T[1] + X[1]; A[i + 2] = T[2] + X[2];
    };
    for (let i = 0; i < PARTS; i++) { carry(B.p, i * 3); qmul(B.q, i * 4, q, 0, B.q, i * 4); }
    for (let i = 0; i < N; i++) carry(O, i * 3);
    for (let i = 0; i < N * 3; i++) if (Math.abs(X[i] - O[i]) < 1e-6) X[i] = O[i];
    const keep = X.slice();
    this.publish();
    X.set(keep);
  }

  fling(vx: number, vy: number, vz: number, wx: number, wy: number, wz: number) {
    this.measure();
    const B = this.body, c = this.g;
    for (let i = 0; i < PARTS * 3; i += 3) {
      const a = B.p[i] - c[0], b = B.p[i + 1] - c[1], e = B.p[i + 2] - c[2];
      B.v[i] = vx + wy * e - wz * b; B.v[i + 1] = vy + wz * a - wx * e; B.v[i + 2] = vz + wx * b - wy * a;
      B.w[i] = wx; B.w[i + 1] = wy; B.w[i + 2] = wz;
    }
    this.publish(); this.measure();
  }
  push(dvx: number, dvy: number, dvz: number) {
    const V = this.body.v;
    for (let i = 0; i < PARTS * 3; i += 3) { V[i] += dvx; V[i + 1] += dvy; V[i + 2] += dvz; }
    for (let i = 0; i < N * 3; i += 3) { this.v[i] += dvx; this.v[i + 1] += dvy; this.v[i + 2] += dvz; }
    this.seenV.set(this.v);
    this.vel[0] += dvx; this.vel[1] += dvy; this.vel[2] += dvz;
  }
  drag(dvx: number, dvz: number, share: number) {
    const B = this.body;
    let m = 0;
    for (let i = 0; i < PARTS; i++) if (this.on[i]) m += MASS[i];
    if (m <= 0 || share <= 0) { this.push(dvx, 0, dvz); return; }
    const k = (share * this.total) / m, cap = Math.min(k, 4), even = 1 - (cap * m) / this.total;
    for (let i = 0; i < PARTS; i++) { const f = even + (this.on[i] ? cap : 0); B.v[i * 3] += dvx * f; B.v[i * 3 + 2] += dvz * f; }
    this.refresh();
  }
  twist(wx: number, wy: number, wz: number) {
    const B = this.body, c = this.g;
    for (let i = 0; i < PARTS * 3; i += 3) {
      const a = B.p[i] - c[0], b = B.p[i + 1] - c[1], e = B.p[i + 2] - c[2];
      B.v[i] += wy * e - wz * b; B.v[i + 1] += wz * a - wx * e; B.v[i + 2] += wx * b - wy * a;
      B.w[i] += wx; B.w[i + 1] += wy; B.w[i + 2] += wz;
    }
    this.publish();
    this.spin[0] += wx; this.spin[1] += wy; this.spin[2] += wz;
  }

  kick(i: number, x: number, y: number, z: number) { const V = this.body.v; V[i * 3] += x; V[i * 3 + 1] += y; V[i * 3 + 2] += z; }
  balance(x: number, y: number, z: number) {
    this.publish(); this.measure();
    this.push(x - this.vel[0], y - this.vel[1], z - this.vel[2]);
    this.publish(); this.measure();
  }
  refresh() { this.publish(); this.measure(); }

  strike(px: number, py: number, pz: number, dx: number, dy: number, dz: number) {
    const P = this.body.p, reach = 0.3 * this.scale;
    let least = Infinity;
    for (let i = 0; i < PARTS; i++) least = Math.min(least, Math.hypot(P[i * 3] - px, P[i * 3 + 1] - py, P[i * 3 + 2] - pz));
    for (let i = 0; i < PARTS; i++) {
      const d = (Math.hypot(P[i * 3] - px, P[i * 3 + 1] - py, P[i * 3 + 2] - pz) - least) / reach, k = Math.exp(-d * d);
      this.kick(i, dx * k, dy * k, dz * k);
    }
    this.refresh();
  }

  measure() {
    const X = this.x, B = this.body, P = B.p, V = B.v, c = this.c, g = this.g, u = this.vel, w = this.spin;
    c[0] = c[1] = c[2] = 0;
    for (const i of CORE) for (let k = 0; k < 3; k++) c[k] += X[i * 3 + k] / 6;
    g[0] = g[1] = g[2] = u[0] = u[1] = u[2] = w[0] = w[1] = w[2] = 0;
    for (let i = 0; i < PARTS; i++) {
      const m = MASS[i] / this.total, j = i * 3;
      for (let k = 0; k < 3; k++) { g[k] += P[j + k] * m; u[k] += V[j + k] * m; }
    }
    let lx = 0, ly = 0, lz = 0, xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0;
    for (let i = 0; i < PARTS; i++) {
      const j = i * 3, a = P[j] - g[0], b = P[j + 1] - g[1], e = P[j + 2] - g[2], p = V[j] - u[0], q = V[j + 1] - u[1], r = V[j + 2] - u[2], m = MASS[i], I = 1 / B.ia[i];
      lx += (b * r - e * q) * m + B.w[j] * I; ly += (e * p - a * r) * m + B.w[j + 1] * I; lz += (a * q - b * p) * m + B.w[j + 2] * I;
      xx += (b * b + e * e) * m + I; yy += (a * a + e * e) * m + I; zz += (a * a + b * b) * m + I;
      xy -= a * b * m; xz -= a * e * m; yz -= b * e * m;
    }
    const A = yy * zz - yz * yz, Bc = xz * yz - xy * zz, C = xy * yz - xz * yy, det = xx * A + xy * Bc + xz * C;
    if (det < 1e-9) return;
    const E = xx * zz - xz * xz, F = xy * xz - xx * yz, I = xx * yy - xy * xy;
    w[0] = (A * lx + Bc * ly + C * lz) / det; w[1] = (Bc * lx + E * ly + F * lz) / det; w[2] = (C * lx + F * ly + I * lz) / det;
  }

  aim(n: number, x: number, y: number, z: number, rate: number) {
    const J = this.body.joints[n], [dx, dy, dz] = unit3(x, y, z), r = new Float64Array(4), s = new Float64Array(3), l = new Float64Array(3);
    this.body.relative(J, r); split(r[0], r[1], r[2], r[3], s);
    qrot(l, 0, [-J.fa[0], -J.fa[1], -J.fa[2], J.fa[3]], 0, dx, dy, dz);
    const h = Math.hypot(l[0], l[2]), a = Math.atan2(h, l[1]);
    let bx = h > 1e-6 ? (l[2] / h) * a : 0, bz = h > 1e-6 ? (-l[0] / h) * a : 0;
    const e = Math.hypot(bx / J.cx, bz / J.cz);
    if (e > 0.95) { bx *= 0.95 / e; bz *= 0.95 / e; }
    compose(bx, bz, Math.min(J.hi, Math.max(J.lo, s[2])), J.goal);
    J.drive = rate;
  }
  bend(n: number, a: number, rate: number) {
    const J = this.body.joints[n], g = Math.min(J.hi, Math.max(J.lo, n >= J_KNEE ? -a : a));
    J.goal[0] = Math.sin(g / 2); J.goal[1] = J.goal[2] = 0; J.goal[3] = Math.cos(g / 2); J.drive = rate;
  }
  private rq = new Float64Array(4);
  bent(n: number) {
    const r = this.rq; this.body.relative(this.body.joints[n], r);
    const a = 2 * Math.atan2(r[3] < 0 ? -r[0] : r[0], Math.abs(r[3]));
    return n >= J_KNEE ? -a : a;
  }
  slacken() {
    const B = this.body;
    for (const J of B.joints) { J.drive = 0; if (this.leaning) B.loosen(J); }
    if (this.leaning) {
      B.allAxes();
      for (let n = 0; n < PAIRS.length; n++) this.give[n] = Math.min(1, this.apart(n));
      this.room();
    }
    this.leaning = false;
  }
  private room() { for (let s = 0; s < 2; s++) { const a = (UPPER + s) * 9 + 3, R = this.body.R; this.reach[s] = Math.max(0, -(R[a] * R[15] + R[a + 1] * R[16] + R[a + 2] * R[17]) - 0.6); } }

  lean(p: Lean, firm: number) {
    this.leaning = true; this.firm = firm;
    const put = (i: number, g: readonly [number, number, number] | undefined, k: number) => { if (g) this.goal.set([g[0] * k * this.scale, g[1] * this.scale, g[2] * this.scale], (i - HEAD) * 3); };
    put(HEAD, p.head, 1);
    for (let i = 0; i < 2; i++) { const k = i ? 1 : -1; put(ELBOW + i, p.elbow, k); put(HAND + i, p.hand, k); put(KNEE + i, p.knee, k); put(ANKLE + i, p.ankle, k); }
  }
  private goal = new Float64Array(27); private firm = 0;
  private squeeze(dt: number) {
    const B = this.body, G = this.goal, X = this.x, k = Math.min(1, this.firm * dt), pull = Math.min(this.firm, 20);
    for (let i = ELBOW; i < N; i++) {
      const leg = i >= KNEE, side = (i - ELBOW) & 1, A = leg ? this.low : this.high, o = (leg ? HIP : SHOULDER) * 3 + side * 3, g = (i - HEAD) * 3, j = i * 3;
      const seg = OWNER[i] * 3, root = (leg ? PELVIS : CHEST) * 3;
      for (let c = 0; c < 3; c++) {
        const want = X[o + c] + A[c] * G[g] + A[3 + c] * G[g + 1] + A[6 + c] * G[g + 2];
        B.v[seg + c] += (B.v[root + c] + (want - X[j + c]) * pull - B.v[seg + c]) * k;
      }
    }
  }
  roll(wx: number, wy: number, wz: number, k: number) { this.rollTo[0] = wx; this.rollTo[1] = wy; this.rollTo[2] = wz; this.rollK = k; }
  carry(vx: number, vz: number, k: number) { this.carryTo[0] = vx; this.carryTo[2] = vz; this.carryK = k; }

  private pair(h: number) {
    const B = this.body, R = B.R, a = THIGH * 9 + 3, b = a + 9;
    const c = R[a] * R[b] + R[a + 1] * R[b + 1] + R[a + 2] * R[b + 2];
    if (c > 0.6) return;
    const x = R[b + 1] * R[a + 2] - R[b + 2] * R[a + 1], y = R[b + 2] * R[a] - R[b] * R[a + 2], z = R[b] * R[a + 1] - R[b + 1] * R[a];
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-5) return;
    const ang = Math.acos(Math.max(-1, c)), k = ((ang - 0.927) * this.tether * h * h + Math.max(0, ang - 1.5)) / l;
    B.wrench(THIGH, THIGH + 1, x * k, y * k, z * k);
  }

  private behind(s: number) {
    const B = this.body, i = UPPER + s, R = B.R, a = i * 9 + 3;
    B.axes(i); B.axes(CHEST);
    const dx = -R[a], dy = -R[a + 1], dz = -R[a + 2], bx = R[15], by = R[16], bz = R[17];
    const c = dx * bx + dy * by + dz * bz, most = 0.6 + this.reach[s];
    if (c <= most) return;
    const x = dy * bz - dz * by, y = dz * bx - dx * bz, z = dx * by - dy * bx, l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-5) return;
    const k = (-Math.min(0.2, Math.acos(most) - Math.acos(Math.min(1, c)))) / l;
    B.wrench(CHEST, i, x * k, y * k, z * k);
  }
  private reach = [0, 0];

  private seg = new Float64Array(12);
  private apart(n: number) {
    const [a, b] = PAIRS[n], B = this.body, C = this.cap, S = this.seg, P = B.p;
    for (let e = 0; e < 2; e++) {
      const i = e ? b : a, o = i * 7;
      for (let f = 0; f < 2; f++) {
        const k = e * 6 + f * 3;
        B.turn(i, C[o + f * 3], C[o + f * 3 + 1], C[o + f * 3 + 2], S, k);
        S[k] += P[i * 3]; S[k + 1] += P[i * 3 + 1]; S[k + 2] += P[i * 3 + 2];
      }
    }
    const ux = S[3] - S[0], uy = S[4] - S[1], uz = S[5] - S[2], vx = S[9] - S[6], vy = S[10] - S[7], vz = S[11] - S[8];
    const rx = S[0] - S[6], ry = S[1] - S[7], rz = S[2] - S[8];
    const A = ux * ux + uy * uy + uz * uz, E = vx * vx + vy * vy + vz * vz, F = vx * rx + vy * ry + vz * rz, Cc = ux * rx + uy * ry + uz * rz, D = ux * vx + uy * vy + uz * vz;
    const den = A * E - D * D;
    let s = den > 1e-9 ? Math.min(1, Math.max(0, (D * F - Cc * E) / den)) : 0;
    let t = (D * s + F) / E;
    if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -Cc / A)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (D - Cc) / A)); }
    S[0] += ux * s; S[1] += uy * s; S[2] += uz * s; S[6] += vx * t; S[7] += vy * t; S[8] += vz * t;
    return Math.sqrt((S[0] - S[6]) ** 2 + (S[1] - S[7]) ** 2 + (S[2] - S[8]) ** 2) / (C[a * 7 + 6] + C[b * 7 + 6]);
  }
  overlap() {
    this.body.allAxes();
    let worst = 0;
    for (let n = 0; n < PAIRS.length; n++) worst = Math.max(worst, this.give[n] - this.apart(n));
    return worst;
  }
  private separate() {
    const B = this.body, S = this.seg, P = B.p;
    for (let m = 0; m < this.nNear; m++) {
      const n = this.near[m], [a, b] = PAIRS[n];
      B.axes(a); B.axes(b);
      const d = this.apart(n), want = this.give[n];
      if (d >= want || d < 1e-4) continue;
      const R = this.cap[a * 7 + 6] + this.cap[b * 7 + 6], L = d * R;
      B.shove(a, S[0] - P[a * 3], S[1] - P[a * 3 + 1], S[2] - P[a * 3 + 2], b, S[6] - P[b * 3], S[7] - P[b * 3 + 1], S[8] - P[b * 3 + 2],
        (S[0] - S[6]) / L, (S[1] - S[7]) / L, (S[2] - S[8]) / L, Math.min((want - d) * R, 0.01), 0, 0.6);
    }
  }

  private ct = new Float64Array(9);
  private press(n: number, nx: number, ny: number, nz: number, pen: number, old: number, mu: number, bvx: number, bvz: number, kind: Contact['against'], h: number) {
    const K = this.ball, o = n * 5, i = K[o], j = i * 3, B = this.body, T = this.ct, t = this.touch;
    B.turn(i, K[o + 1], K[o + 2], K[o + 3], T, 0);
    const rx = T[0], ry = T[1], rz = T[2];
    const W = B.w, V = B.v;
    const into = -((V[j] + W[j + 1] * rz - W[j + 2] * ry - bvx) * nx + (V[j + 1] + W[j + 2] * rx - W[j] * rz) * ny + (V[j + 2] + W[j] * ry - W[j + 1] * rx - bvz) * nz);
    const weight = i <= SKULL ? into : into * 0.5;
    if (into > 1.5) this.shock = Math.max(this.shock, Math.min(1, (weight - 1) / 4));
    if (weight > t.hit) { t.hit = weight; t.against = kind; t.at = MARK[i]; }
    t.any = true; this.on[i] = 1;
    if (bvx * bvx + bvz * bvz > 1) this.shoved = true;
    if (i <= SKULL) t.trunk = true;
    const fresh = Math.max(0, pen - Math.max(0, old));
    if (fresh > 0) B.shove(i, rx, ry, rz, -1, 0, 0, 0, nx, ny, nz, fresh);
    const rest = pen - fresh;
    if (rest > 1e-6) B.shove(i, rx, ry, rz, -1, 0, 0, 0, nx, ny, nz, Math.min(rest, 4 * h + 0.002), 0, 0);
    if (mu <= 0) return;
    qrot(T, 3, B.q0, i * 4, K[o + 1], K[o + 2], K[o + 3]);
    B.axes(i); B.turn(i, K[o + 1], K[o + 2], K[o + 3], T, 6);
    let mx = B.p[j] + T[6] - B.p0[j] - T[3] - bvx * h, my = B.p[j + 1] + T[7] - B.p0[j + 1] - T[4], mz = B.p[j + 2] + T[8] - B.p0[j + 2] - T[5] - bvz * h;
    const mn = mx * nx + my * ny + mz * nz;
    mx -= nx * mn; my -= ny * mn; mz -= nz * mn;
    const tl = Math.sqrt(mx * mx + my * my + mz * mz);
    if (tl < 1e-10) return;
    const load = Math.min(Math.max(fresh, Math.min(rest, this.gravity * h * h)), this.bite * h);
    B.shove(i, T[6], T[7], T[8], -1, 0, 0, 0, -mx / tl, -my / tl, -mz / tl, Math.min(tl, mu * load));
  }

  private collide(S: Surround, h: number, lead: number) {
    const B = this.body, K = this.ball, T = this.t, mu = S.friction * this.grip;
    for (let n = 0; n < this.nb; n++) {
      const o = n * 5, i = K[o], j = i * 3, r = K[o + 4], p = MARK[i];
      B.axes(i); B.turn(i, K[o + 1], K[o + 2], K[o + 3], T, 0);
      let x = B.p[j] + T[0], y = B.p[j + 1] + T[1], z = B.p[j + 2] + T[2];
      const sx = S.sx[p], sz = S.sz[p], g = S.gy[p] + sx * (x - S.gx[p]) + sz * (z - S.gz[p]) + r;
      if (y < g) {
        qrot(T, 3, B.q0, i * 4, K[o + 1], K[o + 2], K[o + 3]);
        const ox = B.p0[j] + T[3], oy = B.p0[j + 1] + T[4], oz = B.p0[j + 2] + T[5];
        const old = S.gy[p] + sx * (ox - S.gx[p]) + sz * (oz - S.gz[p]) + r - oy, l = Math.sqrt(sx * sx + 1 + sz * sz);
        this.press(n, -sx / l, 1 / l, -sz / l, (g - y) / l, old / l, i > SKULL ? mu * this.slip : mu, 0, 0, 'floor', h);
        if (S.walls.length || S.hulls.length) { B.axes(i); B.turn(i, K[o + 1], K[o + 2], K[o + 3], T, 0); x = B.p[j] + T[0]; y = B.p[j + 1] + T[1]; z = B.p[j + 2] + T[2]; }
      }
      for (let w = 0; w < S.walls.length; w++) {
        const Wl = S.walls[w], px = x - Wl.x, py = y - Wl.y, pz = z - Wl.z, d = px * Wl.nx + py * Wl.ny + pz * Wl.nz;
        if (d >= r || d < -0.8 || y > Wl.top || Math.abs(-px * Wl.nz + pz * Wl.nx) > Wl.wide) continue;
        qrot(T, 3, B.q0, i * 4, K[o + 1], K[o + 2], K[o + 3]);
        const od = (B.p0[j] + T[3] - Wl.x) * Wl.nx + (B.p0[j + 1] + T[4] - Wl.y) * Wl.ny + (B.p0[j + 2] + T[5] - Wl.z) * Wl.nz;
        this.press(n, Wl.nx, Wl.ny, Wl.nz, r - d, r - od, 0.4, 0, 0, Wl.ny > 0.7 ? 'floor' : 'wall', h);
        B.axes(i); B.turn(i, K[o + 1], K[o + 2], K[o + 3], T, 0); x = B.p[j] + T[0]; y = B.p[j + 1] + T[1]; z = B.p[j + 2] + T[2];
      }
      for (let w = 0; w < S.hulls.length; w++) {
        if (this.hull(S.hulls[w], n, x, y, z, lead, h)) { B.axes(i); B.turn(i, K[o + 1], K[o + 2], K[o + 3], T, 0); x = B.p[j] + T[0]; y = B.p[j + 1] + T[1]; z = B.p[j + 2] + T[2]; }
      }
    }
  }

  private hull(H: Hull, n: number, x: number, y: number, z: number, lead: number, h: number) {
    const K = this.ball, o = n * 5, i = K[o], j = i * 3, r = K[o + 4], B = this.body, T = this.t;
    const cx = H.x + H.vx * lead, cz = H.z + H.vz * lead, px = x - cx, py = y - H.y, pz = z - cz;
    const f = px * H.fx + pz * H.fz, s = -px * H.fz + pz * H.fx;
    const ds = H.hw + r - Math.abs(s), df = Math.min(H.ahead + r - f, f + H.behind + r), du = H.y1 + r - py, dd = py - (H.y0 - r);
    if (ds <= 0 || df <= 0 || du <= 0 || dd <= 0) return false;
    if (this.vaulting && H.y1 < 2.4 && H.vx * H.vx + H.vz * H.vz > 16 && this.c[1] - H.y > 1) {
      const lift = Math.min(du * 0.25, 5 * h);
      B.p[j + 1] += lift; B.p0[j + 1] += lift;
      return true;
    }
    qrot(T, 3, B.q0, i * 4, K[o + 1], K[o + 2], K[o + 3]);
    const qx = B.p0[j] + T[3] - cx + H.vx * h, qz = B.p0[j + 2] + T[5] - cz + H.vz * h, qy = B.p0[j + 1] + T[4] - H.y;
    const qf = qx * H.fx + qz * H.fz, qs = -qx * H.fz + qz * H.fx;
    let nx = 0, ny = 0, nz = 0, p = 0, old = 0;
    const os = H.hw + r - Math.abs(qs), of = Math.min(H.ahead + r - qf, qf + H.behind + r), ou = H.y1 + r - qy - 0.12;
    if (ou <= os && ou <= of && (du < 0.6 || ou <= 0)) { ny = 1; p = du; old = H.y1 + r - qy; }
    else if (os <= of || ds < df * 0.5) { const k = (qs || s) >= 0 ? 1 : -1; nx = -H.fz * k; nz = H.fx * k; p = H.hw + r - s * k; old = H.hw + r - qs * k; }
    else { const k = qf > (H.ahead - H.behind) / 2 ? 1 : -1; nx = H.fx * k; nz = H.fz * k; p = k > 0 ? H.ahead + r - f : f + H.behind + r; old = k > 0 ? H.ahead + r - qf : qf + H.behind + r; }
    this.press(n, nx, ny, nz, Math.min(p, Math.max(0, old) + (Math.hypot(H.vx, H.vz) + 20) * h * 1.5), old, 0.45, H.vx, H.vz, 'hull', h);
    return true;
  }

  clear(S: Surround) {
    const B = this.body, K = this.ball, T = this.t;
    B.allAxes();
    let deep = 0;
    for (let n = 0; n < this.nb; n++) {
      const o = n * 5, i = K[o], j = i * 3, p = MARK[i];
      B.turn(i, K[o + 1], K[o + 2], K[o + 3], T, 0);
      const g = S.gy[p] + S.sx[p] * (B.p[j] + T[0] - S.gx[p]) + S.sz[p] * (B.p[j + 2] + T[2] - S.gz[p]);
      deep = Math.max(deep, g + K[o + 4] - B.p[j + 1] - T[1]);
    }
    if (deep > 0 && deep < 0.5) this.shift(0, deep, 0);
  }

  step(dt: number, S: Surround) {
    const B = this.body, t = this.touch, J = B.joints;
    const grounded = t.any;
    t.hit = 0; t.trunk = t.any = false;
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1 / 20);
    this.frames(); this.measure();
    const sp = this.spin, vy0 = this.vel[1];
    if (this.rollK > 0) {
      const k = 1 - Math.exp(-this.rollK * dt), R = this.rollTo;
      this.twist((R[0] - sp[0]) * k, (R[1] - sp[1]) * k, (R[2] - sp[2]) * k);
    }
    if (this.carryK > 0) { const k = 1 - Math.exp(-this.carryK * dt); this.push((this.carryTo[0] - this.vel[0]) * k, 0, (this.carryTo[2] - this.vel[2]) * k); }
    if (this.leaning) { this.squeeze(dt); this.balance(this.vel[0], this.vel[1], this.vel[2]); }
    const air = Math.exp(-this.air * dt);
    for (let i = 0; i < PARTS * 3; i += 3) { B.v[i] *= air; B.v[i + 2] *= air; }
    if (this.leaning) for (const q of J) B.loosen(q);
    else for (const q of J) { if (q.slack > 0) q.slack = Math.max(0, q.slack - dt * 1.5); if (q.slackTwist > 0) q.slackTwist = Math.max(0, q.slackTwist - dt * 3); }
    for (let s = 0; s < 2; s++) this.reach[s] = Math.max(0, this.reach[s] - dt * 2);
    B.allAxes();
    this.nNear = 0;
    if (!this.leaning) for (let n = 0; n < PAIRS.length; n++) {
      if (this.give[n] < 1) this.give[n] = Math.min(1, this.give[n] + dt * 2);
      if (this.apart(n) < 2.4) this.near[this.nNear++] = n;
    }
    this.on.fill(0); this.shoved = false;
    const n = (this.substeps = Math.min(MOST_SUBSTEPS, Math.max(2, Math.ceil(dt / SUBSTEP - 1e-6)))), h = dt / n;
    let low = Infinity, top = -Infinity;
    for (let i = 0; i < N; i++) { low = Math.min(low, this.x[i * 3 + 1]); top = Math.max(top, S.gy[i]); }
    const clear = !S.walls.length && !S.hulls.length && low - top > 0.6 + Math.abs(this.vel[1]) * dt * 2;
    const calm = this.calm > 0 ? Math.exp(-this.calm * h) : 1;
    for (let s = 0; s < n; s++) {
      B.integrate(h, this.gravity);
      const odd = (s & 1) === 1, hs = odd ? 0 : h * Math.SQRT2;
      for (let q = 0; q < J.length; q++) B.limit(J[q], 1, hs);
      if (this.tether > 0 && !this.leaning) this.pair(hs);
      if (!this.leaning) { this.behind(0); this.behind(1); }
      this.separate();
      for (let q = 0; q < J.length; q++) B.hold(J[q]);
      if (grounded || t.any) for (let q = J.length - 1; q >= 0; q--) B.hold(J[q]);
      if (!clear) this.collide(S, h, (s + 1) * h);
      if (t.any && this.shock > 0.05) {
        for (let q = J.length - 1; q >= 0; q--) { B.limit(J[q], 1, 0); B.hold(J[q]); }
        this.collide(S, h, (s + 1) * h);
      }
      B.derive(h, 40);
      const soak = this.damp + this.shock * 25;
      for (let q = 0; q < J.length; q++) B.soak(J[q], J[q].damp + J[q].hold + soak, this.rub, h);
      if (this.shock > 0) {
        const k = Math.exp(-this.shock * 6 * h);
        for (let i = 0; i < PARTS * 3; i += 3) { if (B.v[i + 1] > 0) B.v[i + 1] *= k; B.w[i] *= k; B.w[i + 1] *= k; B.w[i + 2] *= k; }
        this.shock = Math.max(0, this.shock - h * 8);
      }
      if (calm < 1) for (let i = 0; i < PARTS * 3; i++) { B.v[i] *= calm; B.w[i] *= calm; }
    }
    this.publish(); this.measure();
    let stir = 0;
    for (let i = 0; i < PARTS * 3; i += 3) stir = Math.max(stir, Math.hypot(B.v[i], B.v[i + 1], B.v[i + 2]) + 0.2 * Math.hypot(B.w[i], B.w[i + 1], B.w[i + 2]));
    this.stir = stir;
    const u = this.vel, rise = this.shoved ? Math.max(vy0, 0) + 1.5 : Math.max(vy0, 0.8);
    if (t.any && u[1] > rise) this.push(0, rise - u[1], 0);
    const now = Math.hypot(sp[0], sp[1], sp[2]);
    if (now > 14) { const k = 14 / now - 1; this.twist(sp[0] * k, sp[1] * k, sp[2] * k); }
  }
}
