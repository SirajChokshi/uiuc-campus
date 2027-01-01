
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Digit, Hand, Part } from '../../detail/bind.ts';
import { THUMB, closure, digit } from '../../detail/joints.ts';
import { NB } from '../../rig.ts';
import { ATTR } from '../pose/folds/layout.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../pose/lane.ts';
import { RANGE } from '../pose/slots.ts';
import type { Laid } from '../pose/eased/hand.ts';
import { layShape } from '../pose/eased/natural.ts';
import { CODE, fistOf, fistVertex, layFist } from './fist.ts';
import { lifeOf } from './life.ts';
import { markOf } from './mark.ts';

const T: N = TSL;
const { If, attribute, clamp, exp, float, floor, max, normalize, select } = T;
const FIRST = RANGE.hands[0];

export const SHAPE = [[0.24, 0.42], [0.22, 0.42], [0.15, 0.45]] as const;
export const CREASE = 0.25, PAD = 0.08;
const FROM = 0.3, FULL = 1.4;

export const GATHER = 0.6, CURL = [0.2, 0.15, 0.2];

const clampN = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (x: number, a: number, b: number) => { const t = clampN((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bell = (x: number, w: number) => Math.exp(-0.5 * (x / w) ** 2);

export function offset(u: number, s: number, k: ArrayLike<number>, r: number) {
  let o = 0;
  for (let j = 0; j < 3; j++) {
    const [amp, wd] = SHAPE[j], t = u - j;
    o += amp * k[j] * bell(t, wd) * (s > 0 ? s : CREASE * s);
    o += PAD * k[j] * bell(t - 0.5, 0.22) * Math.max(0, -s);
  }
  return o * r;
}

interface Finger { k: number; d: Digit; seg: THREE.Vector3[]; axis: THREE.Vector3; r: number; gather: number }
interface Bound { fingers: (Finger | null)[]; gain: number; fists: (Laid | null)[] | null; sculpted: boolean }

function radius(H: Hand, p: Part, s: number, f: number) {
  const d = H.digits[f], k = digit(s, f, 1), a = d.at[1], dir = d.at[2].clone().sub(a).normalize(), v = new THREE.Vector3(), out: number[] = [];
  for (let i = 0; i < p.n; i++) for (let c = i * 4; c < i * 4 + 4; c++) {
    if (p.d.j[c] !== k || p.d.w[c] < 0.6) continue;
    v.fromArray(p.P, i * 3).sub(a);
    out.push(v.addScaledVector(dir, -v.dot(dir)).length());
  }
  out.sort((x, y) => x - y);
  return clampN(out.length ? out[out.length >> 1] : H.size * 0.1, H.size * 0.06, H.size * 0.16);
}

export function lay(H: Hand, p: Part, s: number, A: Float32Array, R: number[]) {
  const k0 = digit(s, 0, 0), v = new THREE.Vector3(), q = new THREE.Vector3();
  const F = [0, 1, 2, 3].map((f) => {
    const d = H.digits[f], axis = d.axis[0];
    return [0, 1, 2].map((j) => {
      const dir = d.at[j + 1].clone().sub(d.at[j]), len = dir.length();
      dir.normalize();
      const back = new THREE.Vector3().crossVectors(axis, dir).normalize();
      if (back.dot(H.palm) > 0) back.negate();
      return { o: d.at[j], dir, len, back };
    });
  });
  const own = [0, 0, 0, 0];
  let n = 0;
  for (let i = 0; i < p.n; i++) {
    if (A[i * 4 + 3] !== 0) continue;
    own.fill(0);
    for (let c = i * 4; c < i * 4 + 4; c++) {
      const j = p.d.j[c] - k0;
      if (j >= 0 && j < THUMB * 3) own[Math.floor(j / 3)] += p.d.w[c];
    }
    let f = 0, all = 0;
    for (let g = 0; g < 4; g++) { all += own[g]; if (own[g] > own[f]) f = g; }
    if (all < 0.02) continue;
    v.fromArray(p.P, i * 3);
    let U = 0, B = 0;
    for (let g = 0; g < 4; g++) {
      if (own[g] <= 0) continue;
      let best = Infinity, u = 0, b = 0;
      for (let j = 0; j < 3; j++) {
        const S = F[g][j];
        q.subVectors(v, S.o);
        const t = q.dot(S.dir), dist = q.addScaledVector(S.dir, -clampN(t, 0, S.len)).length();
        if (dist >= best) continue;
        best = dist;
        u = j + clampN(t, j ? 0 : -Infinity, j < 2 ? S.len : Infinity) / S.len;
        b = q.subVectors(v, S.o).dot(S.back);
      }
      U += u * own[g];
      B += clampN(b / R[g], -1, 1) * own[g];
    }
    A[i * 4] = U / all;
    A[i * 4 + 1] = B / all;
    A[i * 4 + 3] = -(1 + s * 4 + f + 0.5 * Math.min(1, all * 2));
    n++;
  }
  return n;
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), dir = new THREE.Vector3(), cr = new THREE.Vector3();

export function bend(table: Float32Array, out: number, F: Finger, j: number) {
  const i = out + (NB + F.k + j) * 8;
  qb.fromArray(table, i);
  if (j) qa.fromArray(table, i - 8).invert().multiply(qb); else qa.copy(qb);
  const s = F.seg[j];
  dir.copy(s).applyQuaternion(qa);
  return Math.atan2(cr.crossVectors(s, dir).dot(F.axis), s.dot(dir));
}

const L = [0, 1, 2].map(() => new THREE.Quaternion()), hq = new THREE.Quaternion(), hp = new THREE.Quaternion(), qc = new THREE.Quaternion();
const base = new THREE.Vector3(), ht = new THREE.Vector3(), hpt = new THREE.Vector3(), ax = new THREE.Vector3();
const was = new THREE.Vector3(), now = new THREE.Vector3(), tip = new THREE.Vector3(), goal = new THREE.Vector3();

function read(f: Frame, k: number, d: Digit) {
  const t = f.table, o = f.out + (NB + k) * 8;
  L[0].fromArray(t, o);
  for (let j = 1; j < 3; j++) L[j].fromArray(t, o + (j - 1) * 8).invert().multiply(qc.fromArray(t, o + j * 8));
  base.copy(d.at[0]).applyQuaternion(L[0]).add(ht.fromArray(t, o + 4));
}

function write(f: Frame, k: number, d: Digit) {
  const t = f.table;
  for (let j = 0; j < 3; j++) {
    if (!j) { hq.copy(L[0]); ht.copy(d.at[0]).applyQuaternion(hq).negate().add(base); }
    else {
      hp.copy(hq); hpt.copy(ht);
      hq.multiplyQuaternions(hp, L[j]);
      ht.copy(d.at[j]).applyQuaternion(L[j]).negate().add(d.at[j]).applyQuaternion(hp).add(hpt);
    }
    const o = f.out + (NB + k + j) * 8;
    hq.toArray(t, o); ht.toArray(t, o + 4);
  }
}

const place = (f: Frame, k: number, p: THREE.Vector3, out: THREE.Vector3) => {
  const o = f.out + (NB + k) * 8;
  out.copy(p).applyQuaternion(qc.fromArray(f.table, o));
  out.x += f.table[o + 4]; out.y += f.table[o + 5]; out.z += f.table[o + 6];
  return out;
};

interface Held { held?: { side?: number }; ctl?: { grip?: unknown; hands?: string } }
function busy(f: Frame, s: number) {
  const a = f.anim as unknown as Held;
  if (f.P.grip?.side === s || a.held?.side === s) return true;
  if (a.ctl?.grip) { const h = a.ctl.hands ?? 'right'; if (h === 'both' || (h === 'right') === (s === 1)) return true; }
  return false;
}

function layPalm(H: Hand, p: Part, s: number, A: Float32Array) {
  const v = new THREE.Vector3(), k0 = digit(s, 0, 0), mid = H.digits[1].at[0];
  for (let i = 0; i < p.n; i++) {
    if (A[i * 4 + 3] !== 0) continue;
    v.fromArray(p.P, i * 3);
    if ((v.x > 0) !== (s === 1)) continue;
    let th = 0;
    for (let c = i * 4; c < i * 4 + 4; c++) { const j = p.d.j[c] - k0; if (j >= THUMB * 3 && j < 15) th += p.d.w[c]; }
    v.sub(mid);
    const u = v.dot(H.along) / (H.size * 0.45);
    if (u < -1.6) continue;
    let f = 0, best = Infinity;
    for (let g = 0; g < 4; g++) { const d = Math.abs(cr.fromArray(p.P, i * 3).sub(H.digits[g].at[0]).dot(H.across)); if (d < best) { best = d; f = g; } }
    const share = sm(u, -1.6, -0.9) * (1 - sm(th, 0.2, 0.6));
    if (share < 0.02) continue;
    A[i * 4] = u;
    A[i * 4 + 1] = clampN(-v.dot(H.palm) / (H.size * 0.12), -1, 1);
    A[i * 4 + 3] = -(1 + s * 4 + f + 0.5 * share);
  }
}

function clench(f: Frame, s: number, H: Hand, F: Laid) {
  const st = f.state.hands[s];
  if (!st || f.w <= 0 || busy(f, s)) return 0;
  let all = 0;
  for (let g = 0; g <= THUMB; g++) {
    const c = g < THUMB ? sm(closure(g, clampN(st.curl[g] || 0, 0, 1)), 0.55, 1) * f.w : all * sm(clampN(st.thumb || 0, 0, 1), 0.6, 1);
    if (g < THUMB) all += c / 4;
    if (c < 1e-3) continue;
    const d = H.digits[g], k = digit(s, g, 0);
    read(f, k, d);
    for (let j = 0; j < 3; j++) L[j].slerp(F.q[g * 3 + j], c);
    write(f, k, d);
  }
  return all;
}

function shape(f: Frame, B: Bound, s: number, H: Hand) {
  const st = f.state.hands[s];
  if (!st || f.w <= 0 || busy(f, s)) return;
  const I = H.digits[0], ki = digit(s, 0, 1);
  place(f, ki, I.at[1], was);
  let closed = 0;
  for (let g = 0; g < 4; g++) {
    const F = B.fingers[s * 4 + g]!;
    const c = sm(closure(g, clampN(st.curl[g] || 0, 0, 1)), 0.45, 1) * f.w;
    if (c < 1e-3) continue;
    closed += c / 4;
    read(f, F.k, F.d);
    for (let j = 0; j < 3; j++) L[j].multiply(qc.setFromAxisAngle(F.axis, CURL[j] * c));
    if (F.gather) L[0].premultiply(qc.setFromAxisAngle(ax.copy(H.fan).applyQuaternion(L[0]), F.gather * c));
    write(f, F.k, F.d);
  }
  if (closed < 1e-3) return;
  const d = H.digits[THUMB], k = digit(s, THUMB, 0);
  read(f, k, d);
  place(f, ki, I.at[1], now).sub(was);
  place(f, k + 2, d.at[3], tip).sub(base);
  goal.copy(tip).add(now).normalize();
  L[0].premultiply(qc.setFromUnitVectors(tip.normalize(), goal));
  write(f, k, d);
}

function vertex(v: Vertex) {
  const a = attribute(ATTR, 'vec4');
  If(a.w.lessThan(-CODE / 2), () => fistVertex(v, a)).ElseIf(a.w.lessThan(0), () => {
    const m = a.w.negate().sub(1).toVar(), f = floor(m).toVar(), share = m.sub(f).mul(2);
    const [q] = v.slot(f.add(FIRST));
    const k = q.toVar(), s = a.y;
    let o: N = float(0);
    for (let j = 0; j < 3; j++) {
      const [amp, wd] = SHAPE[j], t = a.x.sub(j).toVar(), kj = k[['x', 'y', 'z'][j]];
      const g = (x: N, w: number) => { const z = x.div(w); return exp(z.mul(z).mul(-0.5)); };
      o = o.add(g(t, wd).mul(select(s.greaterThan(0), s, s.mul(CREASE))).mul(amp).mul(kj));
      o = o.add(g(t.sub(0.5), 0.22).mul(max(s.negate(), 0)).mul(PAD).mul(kj));
    }
    v.p.addAssign(normalize(v.n).mul(o.mul(clamp(k.w, 0, 0.02)).mul(share)));
  });
}

export const hands: Lane<Bound> = {
  name: 'hands',
  bind(b: Binding) {
    const fingers: (Finger | null)[] = Array(8).fill(null);
    let gain = 0, n = 0, fists: (Laid | null)[] | null = null, sculpted = false;
    b.parts.forEach((p, m) => {
      const life = p.kind === 'body' ? lifeOf(b.skins[m].material) : 0, x = markOf(b, m) || life;
      if (!x) return;
      if (life) fists ??= [null, null];
      const A = p.g.attributes[ATTR] as THREE.BufferAttribute | undefined;
      if (!A?.isBufferAttribute) return;
      gain = x;
      for (const s of [0, 1]) {
        const H = b.D.hands[s];
        if (!H) continue;
        const R = [0, 1, 2, 3].map((f) => radius(H, p, s, f));
        const got = lay(H, p, s, A.array as Float32Array, R);
        if (!got) continue;
        n += got;
        if (life) { layPalm(H, p, s, A.array as Float32Array); fists![s] = layShape(H, R, 'fist'); }
        for (let f = 0; f < 4; f++) {
          const d = H.digits[f], y = d.at[0].clone().sub(H.digits[1].at[0]).dot(H.across);
          fingers[s * 4 + f] = { k: digit(s, f, 0), d, seg: [0, 1, 2].map((j) => d.at[j + 1].clone().sub(d.at[j]).normalize()), axis: d.axis[0], r: R[f],
            gather: clampN(-GATHER * y / H.size, -0.5, 0.5) };
        }
      }
      const F = life ? fistOf(b, m) : null;
      if (F && fists) { layFist(b, m, p, F, fists, A.array as Float32Array); sculpted = true; }
    });
    return n ? { fingers, gain, fists, sculpted } : null;
  },
  pose(f: Frame, B: Bound) {
    const t = f.table, closed = [0, 0];
    for (const s of [0, 1]) { const H = f.D.hands[s]; if (H && B.fingers[s * 4]) { const F = B.fists?.[s]; if (F) closed[s] = clench(f, s, H, F); else shape(f, B, s, H); } }
    for (let i = 0; i < 8; i++) {
      const F = B.fingers[i], o = f.out + (NB + FIRST + i) * 8;
      if (!F) { t[o + 3] = 0; continue; }
      if (B.sculpted) {
        const sum = bend(t, f.out, F, 0) + bend(t, f.out, F, 1) + bend(t, f.out, F, 2) + 0.6;
        t[o] = Math.max(closed[i >> 2], 0.6 * sm(sum, 2.4, 4.2) * f.w);
        t[o + 1] = sm(sum, 1.6, 4) * f.w;
        t[o + 2] = sm(sum, 1.2, 3.8) * f.w;
        t[o + 3] = 0;
        continue;
      }
      for (let j = 0; j < 3; j++) t[o + j] = clampN((bend(t, f.out, F, j) - FROM) / (FULL - FROM), 0, 1) * f.w * B.gain;
      t[o + 3] = F.r;
    }
  },
  vertex,
};
