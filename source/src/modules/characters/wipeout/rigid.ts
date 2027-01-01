

export const BALL = 0, HINGE = 1;

export interface Joint {
  a: number; b: number; kind: number;
  ra: Float64Array; rb: Float64Array;
  fa: Float64Array; fb: Float64Array;
  cx: number; cz: number; lo: number; hi: number;
  slack: number; slackTwist: number;
  damp: number;
  hold: number;
  band: number; yieldK: number;
  ease: number; rest: Float64Array;
  drive: number; goal: Float64Array;
}

const scratch = new Float64Array(16);

export function qmul(o: Float64Array, oi: number, A: ArrayLike<number>, ai: number, B: ArrayLike<number>, bi: number) {
  const ax = A[ai], ay = A[ai + 1], az = A[ai + 2], aw = A[ai + 3], bx = B[bi], by = B[bi + 1], bz = B[bi + 2], bw = B[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by;
  o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qrel(o: Float64Array, oi: number, A: ArrayLike<number>, ai: number, B: ArrayLike<number>, bi: number) {
  const ax = -A[ai], ay = -A[ai + 1], az = -A[ai + 2], aw = A[ai + 3], bx = B[bi], by = B[bi + 1], bz = B[bi + 2], bw = B[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by;
  o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qrot(o: Float64Array, oi: number, Q: ArrayLike<number>, qi: number, x: number, y: number, z: number) {
  const qx = Q[qi], qy = Q[qi + 1], qz = Q[qi + 2], qw = Q[qi + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[oi] = x + qw * tx + qy * tz - qz * ty; o[oi + 1] = y + qw * ty + qz * tx - qx * tz; o[oi + 2] = z + qw * tz + qx * ty - qy * tx;
}
export function qaxis(x: number, y: number, z: number, a: number) {
  const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l;
  return Float64Array.of(x * s, y * s, z * s, Math.cos(a / 2));
}
export function qnorm(Q: Float64Array, i: number) {
  const l = 1 / Math.sqrt(Q[i] * Q[i] + Q[i + 1] * Q[i + 1] + Q[i + 2] * Q[i + 2] + Q[i + 3] * Q[i + 3]);
  Q[i] *= l; Q[i + 1] *= l; Q[i + 2] *= l; Q[i + 3] *= l;
}

export function joint(a: number, b: number, kind: number, ra: ArrayLike<number>, rb: ArrayLike<number>): Joint {
  return {
    a, b, kind, ra: Float64Array.from(ra), rb: Float64Array.from(rb), fa: Float64Array.of(0, 0, 0, 1), fb: Float64Array.of(0, 0, 0, 1),
    cx: 1, cz: 1, lo: -0.5, hi: 0.5, slack: 0, slackTwist: 0, damp: 4, hold: 0, band: 0, yieldK: 0, ease: 0, rest: Float64Array.of(0, 0, 0, 1), drive: 0, goal: Float64Array.of(0, 0, 0, 1),
  };
}

export function split(x: number, y: number, z: number, w: number, out: Float64Array) {
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const tl = Math.sqrt(y * y + w * w);
  const s = tl > 1e-6 ? y / tl : 0, c = tl > 1e-6 ? w / tl : 1;
  const sx = x * c + z * s, sz = z * c - x * s, sl = Math.sqrt(sx * sx + sz * sz);
  const k = sl > 1e-9 ? (2 * Math.atan2(sl, tl)) / sl : 0;
  out[0] = sx * k; out[1] = sz * k; out[2] = 2 * Math.atan2(s, c);
}
export function compose(bx: number, bz: number, tw: number, out: Float64Array, o = 0) {
  const a = Math.sqrt(bx * bx + bz * bz), k = a > 1e-9 ? Math.sin(a / 2) / a : 0;
  const x = bx * k, z = bz * k, w = Math.cos(a / 2), s = Math.sin(tw / 2), c = Math.cos(tw / 2);
  out[o] = x * c - z * s; out[o + 1] = w * s; out[o + 2] = x * s + z * c; out[o + 3] = w * c;
}

export function rim(s: Float64Array, cx: number, cz: number) {
  const x = s[0], z = s[1], ix = 1 / (cx * cx), iz = 1 / (cz * cz), e = x * x * ix + z * z * iz;
  if (e <= 1) return false;
  const gx = x * ix, gz = z * iz, gl = Math.sqrt(gx * gx + gz * gz);
  const nx = gx / gl, nz = gz / gl;
  const A = nx * nx * ix + nz * nz * iz, Bq = gl, C = e - 1;
  const t = (Bq - Math.sqrt(Math.max(0, Bq * Bq - A * C))) / A;
  s[0] = x - nx * t; s[1] = z - nz * t;
  return true;
}

export class Bodies {
  readonly n: number;
  readonly p: Float64Array; readonly q: Float64Array; readonly v: Float64Array; readonly w: Float64Array;
  readonly p0: Float64Array; readonly q0: Float64Array;
  readonly mass: Float64Array; readonly im: Float64Array;
  readonly ii: Float64Array; readonly R: Float64Array;
  readonly ia: Float64Array;
  readonly joints: Joint[] = [];
  private t = new Float64Array(24);

  constructor(n: number) {
    this.n = n;
    const f = (k: number) => new Float64Array(n * k);
    this.p = f(3); this.q = f(4); this.v = f(3); this.w = f(3); this.p0 = f(3); this.q0 = f(4);
    this.mass = f(1); this.im = f(1); this.ii = f(3); this.R = f(9); this.ia = f(1);
    for (let i = 0; i < n; i++) this.q[i * 4 + 3] = 1;
  }

  weigh(i: number, m: number, ix: number, iy: number, iz: number) {
    this.mass[i] = m; this.im[i] = 1 / m;
    this.ii[i * 3] = 1 / ix; this.ii[i * 3 + 1] = 1 / iy; this.ii[i * 3 + 2] = 1 / iz;
    this.ia[i] = 3 / (ix + iy + iz);
  }

  axes(i: number) {
    const Q = this.q, R = this.R, k = i * 4, o = i * 9, x = Q[k], y = Q[k + 1], z = Q[k + 2], w = Q[k + 3];
    R[o] = 1 - 2 * (y * y + z * z); R[o + 1] = 2 * (x * y + w * z); R[o + 2] = 2 * (x * z - w * y);
    R[o + 3] = 2 * (x * y - w * z); R[o + 4] = 1 - 2 * (x * x + z * z); R[o + 5] = 2 * (y * z + w * x);
    R[o + 6] = 2 * (x * z + w * y); R[o + 7] = 2 * (y * z - w * x); R[o + 8] = 1 - 2 * (x * x + y * y);
  }
  allAxes() { for (let i = 0; i < this.n; i++) this.axes(i); }

  turn(i: number, x: number, y: number, z: number, o: Float64Array, k = 0) {
    const R = this.R, a = i * 9;
    o[k] = R[a] * x + R[a + 3] * y + R[a + 6] * z; o[k + 1] = R[a + 1] * x + R[a + 4] * y + R[a + 7] * z; o[k + 2] = R[a + 2] * x + R[a + 5] * y + R[a + 8] * z;
  }

  give(i: number, x: number, y: number, z: number, o: Float64Array, k: number) {
    const R = this.R, I = this.ii, a = i * 9, j = i * 3;
    const u = (R[a] * x + R[a + 1] * y + R[a + 2] * z) * I[j], v = (R[a + 3] * x + R[a + 4] * y + R[a + 5] * z) * I[j + 1], s = (R[a + 6] * x + R[a + 7] * y + R[a + 8] * z) * I[j + 2];
    o[k] = R[a] * u + R[a + 3] * v + R[a + 6] * s; o[k + 1] = R[a + 1] * u + R[a + 4] * v + R[a + 7] * s; o[k + 2] = R[a + 2] * u + R[a + 5] * v + R[a + 8] * s;
  }

  static spinQ(Q: Float64Array, k: number, x: number, y: number, z: number) {
    const qx = Q[k], qy = Q[k + 1], qz = Q[k + 2], qw = Q[k + 3];
    const nx = qx + 0.5 * (x * qw + y * qz - z * qy), ny = qy + 0.5 * (y * qw + z * qx - x * qz), nz = qz + 0.5 * (z * qw + x * qy - y * qx), nw = qw - 0.5 * (x * qx + y * qy + z * qz);
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
    Q[k] = nx * l; Q[k + 1] = ny * l; Q[k + 2] = nz * l; Q[k + 3] = nw * l;
  }

  shove(a: number, ax: number, ay: number, az: number, b: number, bx: number, by: number, bz: number, nx: number, ny: number, nz: number, d: number, soft = 0, keep = 1) {
    const T = scratch, cax = ay * nz - az * ny, cay = az * nx - ax * nz, caz = ax * ny - ay * nx;
    this.give(a, cax, cay, caz, T, 0);
    let sum = this.im[a] + cax * T[0] + cay * T[1] + caz * T[2] + soft;
    if (b >= 0) {
      const cbx = by * nz - bz * ny, cby = bz * nx - bx * nz, cbz = bx * ny - by * nx;
      this.give(b, cbx, cby, cbz, T, 3);
      sum += this.im[b] + cbx * T[3] + cby * T[4] + cbz * T[5];
    }
    const l = d / sum;
    this.nudge(a, nx * l * this.im[a], ny * l * this.im[a], nz * l * this.im[a], T[0] * l, T[1] * l, T[2] * l, keep);
    if (b >= 0) this.nudge(b, -nx * l * this.im[b], -ny * l * this.im[b], -nz * l * this.im[b], -T[3] * l, -T[4] * l, -T[5] * l, keep);
  }
  private nudge(i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, keep: number) {
    const P = this.p, j = i * 3;
    P[j] += x; P[j + 1] += y; P[j + 2] += z;
    Bodies.spinQ(this.q, i * 4, rx, ry, rz);
    if (keep < 1) {
      const O = this.p0, f = 1 - keep;
      O[j] += x * f; O[j + 1] += y * f; O[j + 2] += z * f;
      Bodies.spinQ(this.q0, i * 4, rx * f, ry * f, rz * f);
    }
  }

  wrench(a: number, b: number, x: number, y: number, z: number, keep = 1) {
    const ang = Math.sqrt(x * x + y * y + z * z);
    if (ang < 1e-9) return;
    const T = scratch, nx = x / ang, ny = y / ang, nz = z / ang;
    this.give(a, nx, ny, nz, T, 0); this.give(b, nx, ny, nz, T, 3);
    const l = ang / (nx * (T[0] + T[3]) + ny * (T[1] + T[4]) + nz * (T[2] + T[5]));
    this.nudge(a, 0, 0, 0, -T[0] * l, -T[1] * l, -T[2] * l, keep);
    this.nudge(b, 0, 0, 0, T[3] * l, T[4] * l, T[5] * l, keep);
  }

  relative(J: Joint, out: Float64Array) {
    const T = this.t;
    qmul(T, 0, this.q, J.a * 4, J.fa, 0); qmul(T, 4, this.q, J.b * 4, J.fb, 0);
    qrel(out, 0, T, 0, T, 4);
  }

  loosen(J: Joint) {
    const r = this.rel, s = this.sp;
    this.relative(J, r);
    J.slack = J.slackTwist = 0;
    if (J.kind === HINGE) {
      const g = 2 * Math.atan2(r[3] < 0 ? -r[0] : r[0], Math.abs(r[3]));
      J.slackTwist = Math.max(0, J.lo - g, g - J.hi);
      return;
    }
    split(r[0], r[1], r[2], r[3], s);
    const e = Math.sqrt((s[0] / J.cx) ** 2 + (s[1] / J.cz) ** 2);
    if (e > 1) J.slack = e - 1;
    J.slackTwist = Math.max(0, J.lo - s[2], s[2] - J.hi);
  }

  excess(J: Joint) {
    const r = this.rel, s = this.sp;
    this.relative(J, r);
    if (J.kind === HINGE) {
      const g = 2 * Math.atan2(r[3] < 0 ? -r[0] : r[0], Math.abs(r[3]));
      return Math.max(0, J.lo - g, g - J.hi, 2 * Math.asin(Math.min(1, Math.hypot(r[1], r[2]))));
    }
    split(r[0], r[1], r[2], r[3], s);
    const e = Math.sqrt((s[0] / J.cx) ** 2 + (s[1] / J.cz) ** 2), a = Math.hypot(s[0], s[1]);
    return Math.max(0, e > 1 ? a - a / e : 0, J.lo - s[2], s[2] - J.hi);
  }

  private rel = new Float64Array(4); private sp = new Float64Array(3); private tg = new Float64Array(4);

  limit(J: Joint, firm: number, h: number) {
    const r = this.rel, s = this.sp, g = this.tg;
    this.relative(J, r);
    if (r[3] < 0) { r[0] = -r[0]; r[1] = -r[1]; r[2] = -r[2]; r[3] = -r[3]; }
    if (h > 0 && (J.drive > 0 || J.ease > 0)) {
      if (J.drive > 0) this.toward(J, J.goal, Math.min(0.5, J.drive * h * h));
      else this.toward(J, J.rest, J.ease * h * h);
      this.fresh(J);
    }
    const lo = J.lo - J.slackTwist, hi = J.hi + J.slackTwist;
    if (h > 0 && J.band > 0 && J.drive <= 0) {
      const m = (hi - lo) * 0.5 * J.band, k = Math.min(0.5, J.yieldK * h * h);
      if (J.kind === HINGE) {
        const a = 2 * Math.atan2(r[0], r[3]), b = a < lo + m ? lo + m : a > hi - m ? hi - m : a;
        if (b !== a) { g[0] = Math.sin(b / 2); g[1] = 0; g[2] = 0; g[3] = Math.cos(b / 2); this.toward(J, g, k); this.fresh(J); }
      } else {
        split(r[0], r[1], r[2], r[3], s);
        const room = (1 + J.slack) * (1 - J.band), out = rim(s, J.cx * room, J.cz * room);
        const tw = s[2] < lo + m ? lo + m : s[2] > hi - m ? hi - m : s[2];
        if (out || tw !== s[2]) { compose(s[0], s[1], tw, g); this.toward(J, g, k); this.fresh(J); }
      }
    }
    if (J.kind === HINGE) {
      let a = 2 * Math.atan2(r[0], r[3]);
      if (a >= lo && a <= hi && r[1] * r[1] + r[2] * r[2] < 1e-10) return;
      a = a < lo ? lo : a > hi ? hi : a;
      g[0] = Math.sin(a / 2); g[1] = 0; g[2] = 0; g[3] = Math.cos(a / 2);
    } else {
      split(r[0], r[1], r[2], r[3], s);
      const room = 1 + J.slack, out = rim(s, J.cx * room, J.cz * room);
      const tw = s[2] < lo ? lo : s[2] > hi ? hi : s[2];
      if (!out && tw === s[2]) return;
      compose(s[0], s[1], tw, g);
    }
    this.toward(J, g, firm);
  }
  private fresh(J: Joint) { const r = this.rel; this.relative(J, r); if (r[3] < 0) { r[0] = -r[0]; r[1] = -r[1]; r[2] = -r[2]; r[3] = -r[3]; } }

  private toward(J: Joint, g: Float64Array, k: number) {
    const T = this.t, r = this.rel;
    const rx = -r[0], ry = -r[1], rz = -r[2], rw = r[3], gx = g[0], gy = g[1], gz = g[2], gw = g[3];
    let x = gw * rx + gx * rw + gy * rz - gz * ry, y = gw * ry - gx * rz + gy * rw + gz * rx, z = gw * rz + gx * ry - gy * rx + gz * rw;
    const w = gw * rw - gx * rx - gy * ry - gz * rz;
    if (w < 0) { x = -x; y = -y; z = -z; }
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-7) return;
    const f = (2 * Math.atan2(l, Math.abs(w)) * k) / l;
    qrot(T, 20, T, 0, x * f, y * f, z * f);
    this.wrench(J.a, J.b, T[20], T[21], T[22]);
  }

  hold(J: Joint) {
    const T = this.t, P = this.p, a = J.a * 3, b = J.b * 3;
    this.axes(J.a); this.axes(J.b);
    this.turn(J.a, J.ra[0], J.ra[1], J.ra[2], T, 12); this.turn(J.b, J.rb[0], J.rb[1], J.rb[2], T, 16);
    const dx = P[b] + T[16] - P[a] - T[12], dy = P[b + 1] + T[17] - P[a + 1] - T[13], dz = P[b + 2] + T[18] - P[a + 2] - T[14];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-7) return;
    this.shove(J.a, T[12], T[13], T[14], J.b, T[16], T[17], T[18], dx / d, dy / d, dz / d, d);
  }

  gap(J: Joint) {
    const T = this.t, P = this.p, a = J.a * 3, b = J.b * 3;
    this.axes(J.a); this.axes(J.b);
    this.turn(J.a, J.ra[0], J.ra[1], J.ra[2], T, 12); this.turn(J.b, J.rb[0], J.rb[1], J.rb[2], T, 16);
    return Math.hypot(P[b] + T[16] - P[a] - T[12], P[b + 1] + T[17] - P[a + 1] - T[13], P[b + 2] + T[18] - P[a + 2] - T[14]);
  }

  integrate(h: number, g: number) {
    const P = this.p, V = this.v, W = this.w, Q = this.q;
    this.p0.set(P); this.q0.set(Q);
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      V[j + 1] -= g * h;
      P[j] += V[j] * h; P[j + 1] += V[j + 1] * h; P[j + 2] += V[j + 2] * h;
      Bodies.spinQ(Q, i * 4, W[j] * h, W[j + 1] * h, W[j + 2] * h);
      this.axes(i);
    }
  }

  derive(h: number, fastest: number) {
    const P = this.p, O = this.p0, V = this.v, W = this.w, Q = this.q, Q0 = this.q0, inv = 1 / h;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3, k = i * 4;
      V[j] = (P[j] - O[j]) * inv; V[j + 1] = (P[j + 1] - O[j + 1]) * inv; V[j + 2] = (P[j + 2] - O[j + 2]) * inv;
      const ax = Q[k], ay = Q[k + 1], az = Q[k + 2], aw = Q[k + 3], bx = -Q0[k], by = -Q0[k + 1], bz = -Q0[k + 2], bw = Q0[k + 3];
      const f = (aw * bw - ax * bx - ay * by - az * bz < 0 ? -2 : 2) * inv;
      let x = (aw * bx + ax * bw + ay * bz - az * by) * f, y = (aw * by - ax * bz + ay * bw + az * bx) * f, z = (aw * bz + ax * by - ay * bx + az * bw) * f;
      const s = x * x + y * y + z * z;
      if (s > fastest * fastest) { const c = fastest / Math.sqrt(s); x *= c; y *= c; z *= c; }
      W[j] = x; W[j + 1] = y; W[j + 2] = z;
    }
  }

  soak(J: Joint, rate: number, rub: number, h: number) {
    const W = this.w, a = J.a * 3, b = J.b * 3;
    const x = W[b] - W[a], y = W[b + 1] - W[a + 1], z = W[b + 2] - W[a + 2];
    let k = 1 - Math.exp(-rate * h);
    if (rub > 0) { const s = Math.sqrt(x * x + y * y + z * z); if (s > 1e-6) k = Math.min(1, k + (rub * h) / s); }
    const ia = this.ia[J.a], ib = this.ia[J.b], ka = (k * ia) / (ia + ib), kb = (k * ib) / (ia + ib);
    W[a] += x * ka; W[a + 1] += y * ka; W[a + 2] += z * ka;
    W[b] -= x * kb; W[b + 1] -= y * kb; W[b + 2] -= z * kb;
  }
}
