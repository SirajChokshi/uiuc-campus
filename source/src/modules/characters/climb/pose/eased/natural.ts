
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Digit, Hand } from '../../../detail/bind.ts';
import { THUMB } from '../../../detail/joints.ts';
import type { Laid } from './hand.ts';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const NONE = new Quaternion();

export interface Shape {
  curl: number[][];
  gap: number[];
  lean: number;
  roll: number[];
  thumb: number[][];
  turn: number;
  widths?: number[];
  pads?: number[][];
}

const S = (curl: number[][], gap: number[], lean: number, roll: number[], thumb: number[][], turn = 0): Shape => ({ curl, gap, lean, roll, thumb, turn });
const ROLL = [0.04, 0, -0.04, -0.1];

export const SHAPES: Record<string, Shape> = {
  rest: S([[0.22, 0.2, 0.1], [0.31, 0.29, 0.14], [0.38, 0.37, 0.18], [0.43, 0.42, 0.2]], [0.2, 0.02, 0.14], -0.02, ROLL,
    [[0.86, 0.42, 0.36], [0.92, 0.18, 0.4], [0.88, 0.06, 0.48]], 0.1),
  rest2: S([[0.18, 0.17, 0.09], [0.29, 0.27, 0.13], [0.38, 0.39, 0.18], [0.46, 0.48, 0.22]], [0.22, 0.02, 0.04], 0.02, ROLL,
    [[0.85, 0.45, 0.33], [0.92, 0.22, 0.37], [0.9, 0.1, 0.44]], 0.1),
  rest3: S([[0.26, 0.38, 0.16], [0.34, 0.48, 0.2], [0.4, 0.55, 0.23], [0.45, 0.6, 0.25]], [0.06, -0.06, 0.02], -0.03, ROLL,
    [[0.88, 0.35, 0.42], [0.9, 0.08, 0.47], [0.85, -0.02, 0.55]], 0.2),
  walk: S([[0.22, 0.32, 0.14], [0.31, 0.41, 0.18], [0.37, 0.49, 0.21], [0.42, 0.54, 0.23]], [0.1, -0.04, 0.06], -0.02, ROLL,
    [[0.88, 0.37, 0.4], [0.9, 0.12, 0.44], [0.86, 0.02, 0.52]], 0.15),
  walk2: S([[0.18, 0.27, 0.12], [0.29, 0.39, 0.17], [0.37, 0.5, 0.21], [0.45, 0.58, 0.25]], [0.16, 0, 0.02], 0, ROLL,
    [[0.87, 0.4, 0.37], [0.91, 0.16, 0.41], [0.88, 0.06, 0.49]], 0.15),
  run: S([[1.0, 1.4, 0.7], [1.1, 1.55, 0.8], [1.15, 1.6, 0.8], [1.2, 1.6, 0.8]], [0, -0.03, -0.03], 0, ROLL,
    [[0, 1.2, 1.2, 1.7], [0, 1.5, -0.6, 1.8]], 0.6),
  run2: S([[0.94, 1.34, 0.66], [1.08, 1.52, 0.78], [1.15, 1.6, 0.8], [1.22, 1.6, 0.82]], [0.03, -0.02, -0.03], 0, ROLL,
    [[0, 1.15, 1.3, 1.6], [0, 1.5, -0.4, 1.8]], 0.6),
  lap: S([[0.12, 0.36, 0.16], [0.16, 0.42, 0.19], [0.21, 0.46, 0.21], [0.27, 0.5, 0.23]], [0.12, 0.02, 0.1], 0, ROLL,
    [[0.78, 0.6, 0.14], [0.9, 0.4, 0.07], [0.94, 0.28, 0.1]], 0),
  lap2: S([[0.14, 0.4, 0.18], [0.18, 0.44, 0.2], [0.23, 0.5, 0.23], [0.31, 0.56, 0.25]], [0.06, 0.12, 0.06], -0.02, ROLL,
    [[0.8, 0.57, 0.15], [0.92, 0.35, 0.08], [0.95, 0.23, 0.12]], 0),
  fist: { ...S([[1.5, 1.8, 1.15], [1.55, 1.82, 1.18], [1.6, 1.82, 1.18], [1.65, 1.78, 1.15]], [-0.12, -0.12, -0.12], 0, [0.08, 0, -0.08, -0.16],
    [[0.813, 0.381, 0.441], [0.534, -0.292, 0.794], [0.193, -0.981, 0.022]], 0), widths: [0.115, 0.115, 0.11, 0.097], pads: [[0.119, -0.967, -0.226], [0.221, -0.449, -0.866], [0.247, -0.003, -0.969]] },
};

const m0 = new Matrix4(), m1 = new Matrix4();
function basis(d: Vector3, h: Vector3, m: Matrix4) {
  const y = d.clone().normalize(), z = h.clone().addScaledVector(y, -h.dot(y)).normalize();
  return m.makeBasis(new Vector3().crossVectors(y, z), y, z);
}
const carry = (d0: Vector3, h0: Vector3, d1: Vector3, h1: Vector3) => new Quaternion().setFromRotationMatrix(basis(d1, h1, m1).multiply(basis(d0, h0, m0).transpose()));

function chain(d: Digit, f: number, world: (j: number, from: Vector3, now: Quaternion) => Quaternion, q: Quaternion[], at: Vector3[], most?: number[]) {
  const w = new Quaternion();
  at[0] = d.at[0].clone();
  for (let j = 0; j < 3; j++) {
    const local = w.clone().invert().multiply(world(j, at[j], w));
    if (most) { const a = 2 * Math.acos(Math.min(1, Math.abs(local.w))); if (a > most[j]) local.slerp(NONE, 1 - most[j] / a); }
    q[f * 3 + j] = local;
    w.multiply(local);
    at[j + 1] = d.at[j + 1].clone().sub(d.at[j]).applyQuaternion(w).add(at[j]);
  }
}

function finger(H: Hand, f: number, curl: number[], lean: number, roll: number, q: Quaternion[], at: Vector3[], folded = false) {
  const d = H.digits[f], hinge = d.axis[0];
  const swing = folded ? new Vector3().crossVectors(H.palm, H.across).normalize() : H.fan;
  const want = new Vector3().crossVectors(H.along, H.palm).normalize().applyAxisAngle(swing, lean);
  const sg = H.palm.clone().applyAxisAngle(H.along, 0.5).dot(H.across) < 0 ? 1 : -1;
  const start = H.along.clone().applyAxisAngle(swing, lean);
  let total = 0;
  const turns: Quaternion[] = [];
  for (let j = 0; j < 3; j++) {
    total += curl[j];
    const dir = start.clone().applyAxisAngle(want, total);
    const from = d.at[j + 1].clone().sub(d.at[j]).normalize();
    const t = carry(from, hinge, dir, want);
    turns.push(t.premultiply(new Quaternion().setFromAxisAngle(dir, roll * sg * (j ? 1 : 0.8))));
  }
  chain(d, f, (j) => turns[j], q, at);
}

function spot(H: Hand, at: Vector3[][], [f, u, out, off]: number[], r: number) {
  const F = at[f], j = clamp(Math.floor(u), 0, 2);
  const p = F[j].clone().lerp(F[j + 1], u - j);
  const seg = F[j + 1].clone().sub(F[j]).normalize(), core = F[0].clone().lerp(F[3], 0.5);
  const o = p.clone().sub(core);
  o.addScaledVector(H.across, -o.dot(H.across)).addScaledVector(seg, -o.dot(seg)).normalize();
  return p.addScaledVector(H.across, out * r).addScaledVector(o, off * r);
}

const THUMB_CAP = [1.1, 1.0, 1.2];

function thumb(H: Hand, sh: Shape, r: number, q: Quaternion[], all: Vector3[][]) {
  const t = H.digits[THUMB], L = [0, 1, 2].map((j) => t.at[j].distanceTo(t.at[j + 1]));
  if (sh.pads) {
    const of = ([a, c, p]: number[]) => new Vector3().addScaledVector(H.along, a).addScaledVector(H.across, c).addScaledVector(H.palm, p).normalize();
    const pad0 = H.across.clone().negate().lerp(H.palm, 0.4).normalize(), pads = sh.pads;
    chain(t, THUMB, (j) => carry(t.at[j + 1].clone().sub(t.at[j]), pad0, of(sh.thumb[j]), of(pads[j])), q, all[THUMB]);
    return;
  }
  const closed = sh.thumb.length === 2;
  let aim: (j: number, from: Vector3) => Vector3;
  if (closed) {
    const end = spot(H, all, sh.thumb[0], r), tip = spot(H, all, sh.thumb[1], r);
    const root = t.at[0], to = end.clone().sub(root), far = to.length();
    to.divideScalar(far);
    const d = clamp(far, Math.abs(L[0] - L[1]) + 0.005, (L[0] + L[1]) * 0.97);
    const x = (L[0] * L[0] - L[1] * L[1] + d * d) / (2 * d), y = Math.sqrt(Math.max(0, L[0] * L[0] - x * x));
    const pole = H.across.clone().multiplyScalar(0.8).addScaledVector(H.palm, 0.6).addScaledVector(H.along, -0.3);
    pole.addScaledVector(to, -pole.dot(to)).normalize();
    const goals = [root.clone().addScaledVector(to, x).addScaledVector(pole, y), root.clone().addScaledVector(to, d), tip];
    aim = (j, from) => goals[j].clone().sub(from).normalize();
  } else {
    aim = (j) => { const [a, c, p] = sh.thumb[j]; return new Vector3().addScaledVector(H.along, a).addScaledVector(H.across, c).addScaledVector(H.palm, p).normalize(); };
  }
  const pad = H.across.clone().negate().lerp(H.palm, 0.45).normalize();
  const face = H.palm.clone().negate().lerp(H.across, -0.3).normalize();
  chain(t, THUMB, (j, from, now) => {
    const cur = t.at[j + 1].clone().sub(t.at[j]).normalize().applyQuaternion(now), goal = aim(j, from);
    const w = new Quaternion().setFromUnitVectors(cur, goal).multiply(now);
    if (j < 2 && sh.turn) {
      const p0 = pad.clone().applyQuaternion(w), p1 = face.clone();
      p0.addScaledVector(goal, -p0.dot(goal)).normalize(); p1.addScaledVector(goal, -p1.dot(goal)).normalize();
      const a = Math.atan2(p0.clone().cross(p1).dot(goal), p0.dot(p1)) * sh.turn * (j ? 0.5 : 0.6);
      w.premultiply(new Quaternion().setFromAxisAngle(goal, clamp(a, -0.7, 0.7)));
    }
    return w;
  }, q, all[THUMB], THUMB_CAP);
}

export function layShape(H: Hand, width: number[], name: string): Laid {
  const sh = SHAPES[name], q: Quaternion[] = [], at: Vector3[][] = [0, 1, 2, 3, 4].map(() => []);
  if (sh.widths) { const m = H.digits[1].at, l = m[0].distanceTo(m[1]) + m[1].distanceTo(m[2]); width = sh.widths.map((w) => w * l); }
  const curl = sh.curl.map((c) => c.slice());
  const len = [0, 1, 2, 3].map((f) => { const d = H.digits[f]; return d.at[0].distanceTo(d.at[1]) + d.at[1].distanceTo(d.at[2]); });
  const x0 = [0, 1, 2, 3].map((f) => H.digits[f].at[0].dot(H.across)), x1 = [0, 0, 0, 0];
  for (let f = 1; f < 4; f++) x1[f] = x1[f - 1] - (sh.widths ? width[f] + width[f - 1] : Math.max(x0[f - 1] - x0[f], width[f] + width[f - 1])) * (1 + sh.gap[f - 1]);
  const shift = (x0[0] + x0[3] - x1[3]) / 2;
  const spread = x1.map((x, f) => clamp(Math.asin(clamp((x + shift - x0[f]) / len[f], -0.25, 0.25)) + sh.lean, -0.3, 0.3));
  for (let f = 0; f < 4; f++) finger(H, f, curl[f], spread[f], sh.roll[f], q, at[f], !!sh.pads || sh.thumb.length === 2);
  thumb(H, sh, width[0], q, at);
  return { q, at, curl, spread };
}

export interface Repertoire { rest: Laid; idle: Laid; walk: Laid; run: Laid; lap: Laid; width: number[]; side: number }
export function repertoire(H: Hand, width: number[], side: number): Repertoire {
  const k = side ? '2' : '';
  return { rest: layShape(H, width, `rest${k}`), idle: layShape(H, width, side ? 'rest' : 'rest3'), walk: layShape(H, width, `walk${k}`),
    run: layShape(H, width, `run${k}`), lap: layShape(H, width, `lap${k}`), width, side };
}
