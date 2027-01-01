
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Part } from '../../../detail/bind.ts';
import { HIPS, NB, fore, shin, sx, thigh, upper, type Rig } from '../../../rig.ts';
import { source, type Attr } from '../authored.ts';
import type { N } from '../lane.ts';
import { RANGE } from '../slots.ts';
import { ATTR, ELBOW, HIP, KNEE, clothOf } from './layout.ts';

const T: N = TSL;
const { atan, clamp, exp, int, smoothstep, vec3 } = T;

export const CREASE = '_crease';
export const CREASED = 64;

type Fold = [y: number, slant: number, bow: number, at: number, len: number, w: number, depth: number, from: number];

const KINDS: { drop: number; fwd: number; into: number; gain: number; folds: Fold[] }[] = [
  { drop: 0, fwd: 0.005, into: 1, gain: 1, folds: [
    [0.0, 0.01, 0.004, 0.15, 2.2, 0.024, 1.0, 0.0],
    [0.074, 0.018, 0.008, 0.45, 2.0, 0.022, 0.9, 0.05],
    [-0.062, -0.014, -0.008, 0.1, 1.9, -0.022, 0.8, 0.1],
  ] },
  { drop: 0.01, fwd: 0.01, into: -1, gain: 2.2, folds: [
    [0.0, 0.006, 0.003, 0.3, 2.2, 0.02, 1.0, 0.0],
    [0.062, 0.016, 0.006, 0.6, 1.8, 0.018, 0.9, 0.1],
    [-0.056, -0.012, -0.006, 0.4, 1.9, -0.018, 0.9, 0.15],
  ] },
  { drop: 0.15, fwd: 0.045, into: -1, gain: 1.0, folds: [
    [-0.025, 0.025, 0.0, 0.05, 1.6, -0.023, 0.8, 0.0],
    [0.03, 0.04, -0.004, 0.0, 1.35, 0.018, 0.55, 0.1],
    [-0.085, 0.005, 0.004, -0.4, 1.1, -0.017, 0.5, 0.25],
  ] },
];
const EACH = 3;

const frames = Array.from({ length: 12 }, () => new THREE.Vector4());
const FRAMES: N = T.uniformArray(frames, 'vec4').setGroup(T.renderGroup);
const table = Array.from({ length: 6 * EACH * 2 }, () => new THREE.Vector4());
const FOLDS: N = T.uniformArray(table, 'vec4').setGroup(T.renderGroup);
for (let r = 0; r < 6; r++) KINDS[r >> 1].folds.forEach(([y, slant, bow, at, len, w, depth, from], i) => {
  const o = (r * EACH + i) * 2, v = r & 1 ? (i & 1 ? 1 : -1) : 0;
  table[o].set(y + 0.006 * v, slant + 0.006 * v, bow, at - 0.1 * v);
  table[o + 1].set(len, w, depth, from);
});

export function setCreaseFrames(rig: Rig) {
  for (let r = 0; r < 6; r++) {
    const s = r & 1, k = r >> 1, J = rig.rest[[shin, fore, thigh][k](s)], K = KINDS[k];
    frames[r * 2].set(J.x, J.y - K.drop, J.z - K.fwd, sx(s));
    frames[r * 2 + 1].set(K.into, 0, 0, 0);
  }
}

export const creaseOf = (skin: THREE.SkinnedMesh | undefined, n: number): Attr | null => source(skin, CREASE, n);

export function layCreases(p: Part, C: Attr, gain: number) {
  const A = p.g.attributes[ATTR]?.array as Float32Array | undefined, S = p.g.attributes.aSurf;
  if (!A || !S || p.kind !== 'body' || p.g.userData.surf !== 'body') return 0;
  let n = 0;
  for (let i = 0; i < p.n; i++) {
    const w = [C.getX(i) || 0, C.getZ(i) || 0, C.getY(i) || 0];
    let k = 0;
    for (let j = 1; j < 3; j++) if (w[j] > w[k]) k = j;
    const m = Math.min(1, Math.max(0, w[k])) * clothOf(S.getX(i)) * gain * KINDS[k].gain;
    if (m <= 0.01) continue;
    const s = C.getW(i) > 0.5 ? 1 : 0;
    A[i * 4] = 0.5; A[i * 4 + 1] = 0.5 + CREASED; A[i * 4 + 2] = [KNEE, ELBOW, HIP][k] + s; A[i * 4 + 3] = m;
    n++;
  }
  const I = p.g.index?.array;
  if (n && I) for (let t = 0; t + 2 < I.length; t += 3) {
    let from = -1;
    for (let k = 0; k < 3; k++) if (A[I[t + k] * 4 + 1] > CREASED / 2 && A[I[t + k] * 4 + 3] > 0) { from = I[t + k]; break; }
    if (from < 0) continue;
    for (let k = 0; k < 3; k++) {
      const o = I[t + k] * 4;
      if (A[o + 1] > CREASED / 2) continue;
      A[o] = 0.5; A[o + 1] = 0.5 + CREASED; A[o + 2] = A[from * 4 + 2]; A[o + 3] = 0;
    }
  }
  return n;
}

const seen = new WeakMap<object, boolean>();
export function creased(g: THREE.BufferGeometry) {
  const A = g.attributes[ATTR];
  if (!A) return false;
  let on = seen.get(A);
  if (on === undefined) {
    on = false;
    for (let i = 0; i < A.count && !on; i++) on = A.getY(i) > CREASED / 2;
    seen.set(A, on);
  }
  return on;
}

const sm = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), d = new THREE.Vector3();

export function creaseStrengths(table: Float32Array, at: number, out: Float32Array) {
  const down = (b: number, p: number) => d.set(0, -1, 0).applyQuaternion(qa.fromArray(table, at + p * 8).invert().multiply(qb.fromArray(table, at + b * 8)));
  const bend = (v: THREE.Vector3) => Math.acos(Math.min(1, Math.max(-1, -v.y)));
  for (let s = 0; s < 2; s++) {
    out[KNEE + s] = sm(bend(down(shin(s), thigh(s))), 0.35, 1.1);
    out[ELBOW + s] = sm(bend(down(fore(s), upper(s))), 0.55, 1.3);
    const h = down(thigh(s), HIPS);
    out[HIP + s] = sm(Math.atan2(-h.z, -h.y), 0.3, 1.05);
  }
  return out;
}

export function storeCreases(table: Float32Array, out: number, k: Float32Array, w: number) {
  for (let r = 0; r < 6; r++) table[out + (NB + RANGE.folds[0] + (r >> 1)) * 8 + (r & 1) * 4 + 2] = k[r] * w;
}

const bell = (x: N): N => exp(x.mul(x).negate());

export function creaseAt(r: N, at: N, bend: N, sloped = false): { h: N; slope: N } {
  const c = FRAMES.element(r.mul(int(2))).toVar(), into0 = FRAMES.element(r.mul(int(2)).add(int(1))).x.toVar();
  const p = at.sub(c.xyz).toVar(), side = p.x.mul(c.w).toVar(), into = p.z.mul(into0).toVar(), y = p.y.toVar();
  const a = atan(side, into).toVar();
  let h: N = null, hy: N = null, ha: N = null;
  for (let i = 0; i < EACH; i++) {
    const o = r.mul(int(EACH * 2)).add(int(i * 2));
    const A = FOLDS.element(o).toVar(), B = FOLDS.element(o.add(int(1))).toVar();
    const on = (i ? smoothstep(B.w, B.w.add(0.45), bend).mul(B.z) : B.z).toVar(), len = B.x.mul(bend.mul(0.2).add(0.8)).toVar();
    const u = a.sub(A.w).div(len).toVar(), u2 = u.mul(u).toVar(), e = clamp(u2.mul(u2).oneMinus(), 0, 1).toVar();
    const env = e.mul(e).mul(e.mul(-2).add(3)).mul(on).toVar();
    const w = B.y.mul(clamp(u2, 0, 1).mul(-0.4).add(1)).toVar();
    const t = y.sub(A.x.add(A.y.mul(a)).add(A.z.mul(a).mul(a))).div(w).toVar();
    const t2 = t.sub(1.7).div(1.4).toVar(), v1 = bell(t).toVar(), v2 = bell(t2).mul(0.6).toVar();
    const f = v2.sub(v1).toVar(), fi = f.mul(env);
    h = h ? h.add(fi) : fi;
    if (!sloped) continue;
    const df = v1.mul(t).mul(2).sub(v2.mul(t2).mul(2 / 1.4)).mul(env).div(w).toVar();
    const de = e.mul(e.oneMinus()).mul(-24).mul(u2).mul(u).div(len).mul(on);
    const da = f.mul(de).sub(df.mul(A.y.add(A.z.mul(a).mul(2))));
    hy = hy ? hy.add(df) : df; ha = ha ? ha.add(da) : da;
  }
  if (!sloped) return { h, slope: null };
  const k = ha.div(T.max(side.mul(side).add(into.mul(into)), 1e-4)).toVar();
  return { h, slope: vec3(k.mul(into).mul(c.w), hy, k.mul(side).negate().mul(into0)) };
}
