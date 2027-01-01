
import { Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Hand, Part } from '../../detail/bind.ts';
import { digit } from '../../detail/joints.ts';
import { triangles } from '../../detail/surfaces.ts';
import { source, type Attr } from '../pose/authored.ts';
import type { Laid } from '../pose/eased/hand.ts';
import type { Binding, N, Vertex } from '../pose/lane.ts';
import { RANGE } from '../pose/slots.ts';

const T: N = TSL;
const { If, floor, vec2, vec3, normalize } = T;

export const FIST = '_fist';
export const CODE = 64;
const OFF = 0.03, TILT = 1;

const q8 = (v: number, r: number) => Math.round(Math.max(-1, Math.min(1, v / r)) * 127) + 128;
const pack = (x: number, y: number, z: number, r: number) => q8(x, r) * 65536 + q8(y, r) * 256 + q8(z, r);
const q6 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 63);
const bell = (x: number, w: number) => Math.exp(-0.5 * (x / w) ** 2);

export const fistOf = (b: Binding, m: number) => source(b.skins[m], FIST, b.parts[m].n);

function normals(P: Float32Array, I: ArrayLike<number>, id: Int32Array, n: number) {
  const S = new Float32Array(n * 3);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vx, y = uz * vy - uy * vx, z = ux * vz - uy * vy;
    for (let k = 0; k < 3; k++) { const o = id[I[t + k]] * 3; S[o] += x; S[o + 1] += y; S[o + 2] += z; }
  }
  const out = new Float32Array(id.length * 3);
  for (let i = 0; i < id.length; i++) {
    const o = id[i] * 3, l = Math.hypot(S[o], S[o + 1], S[o + 2]) || 1;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = S[o + k] / l;
  }
  return out;
}

export function layFist(b: Binding, m: number, p: Part, F: Attr, fists: (Laid | null)[], A: Float32Array) {
  const Q: Quaternion[] = [], Tr: Vector3[] = [];
  fists.forEach((L, s) => {
    const H = b.D.hands[s] as Hand | null;
    if (!L || !H) return;
    for (let g = 0; g < 5; g++) {
      const d = H.digits[g], w = new Quaternion();
      let t = new Vector3();
      for (let j = 0; j < 3; j++) {
        const l = L.q[g * 3 + j], k = digit(s, g, j);
        t = d.at[j].clone().applyQuaternion(l).negate().add(d.at[j]).applyQuaternion(w).add(t);
        w.multiply(l);
        Q[k] = w.clone(); Tr[k] = t;
      }
    }
  });
  const n = p.n, X = new Float32Array(n * 3), Y = new Float32Array(n * 3), v = new Vector3(), o = new Vector3(), acc = new Vector3(), e = new Vector3();
  const id = new Int32Array(n), seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    v.fromArray(p.P, i * 3);
    acc.set(0, 0, 0);
    let left = 1;
    for (let c = i * 4; c < i * 4 + 4; c++) {
      const k = p.d.j[c];
      if (k < 0 || !Q[k]) continue;
      acc.addScaledVector(o.copy(v).applyQuaternion(Q[k]).add(Tr[k]), p.d.w[c]);
      left -= p.d.w[c];
    }
    acc.addScaledVector(v, left).toArray(X, i * 3);
    e.set(F.getX(i) || 0, F.getY(i) || 0, F.getZ(i) || 0);
    b.D.carry?.(m, i, e);
    e.clampLength(0, OFF);
    acc.add(e).toArray(Y, i * 3);
    const key = `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`;
    let k = seen.get(key);
    if (k === undefined) seen.set(key, (k = seen.size));
    id[i] = k;
  }
  const I = triangles(p.g), N0 = normals(X, I, id, seen.size), N1 = normals(Y, I, id, seen.size);
  for (let i = 0; i < n; i++) {
    const c = i * 4, a = i * 3, dx = Y[a] - X[a], dy = Y[a + 1] - X[a + 1], dz = Y[a + 2] - X[a + 2];
    const s = p.P[a] > 0 ? 1 : 0;
    let slot = s * 4 + 1, taut = 0, shut = 0;
    if (A[c + 3] < 0) {
      const code = -A[c + 3] - 1, f = Math.floor(code), share = Math.min(1, (code - f) * 2), u = A[c], y = A[c + 1];
      slot = f;
      taut = Math.min(1, bell(u, 0.45) + bell(u - 1, 0.4) + bell(u - 2, 0.35)) * Math.max(0, y) * share;
      const flank = (1 - Math.abs(y)) * Math.max(0, Math.min(1, u * 1.5 + 0.3));
      shut = Math.min(1, Math.max(Math.max(0, -y) * Math.max(0, Math.min(1, u + 1.2)), flank * 0.6)) * share;
    } else if (Math.hypot(dx, dy, dz) < 1e-4) continue;
    if (A[c + 3] > 0 || !fists[s]) continue;
    A[c] = pack(dx, dy, dz, OFF);
    A[c + 1] = pack(N1[a] - N0[a], N1[a + 1] - N0[a + 1], N1[a + 2] - N0[a + 2], TILT);
    A[c + 2] = 0;
    A[c + 3] = -(CODE + slot * 4096 + q6(taut) * 64 + q6(shut));
  }
}

const un = (x: N, r: number): N => {
  const a = floor(x.div(65536)), b = floor(x.div(256));
  return vec3(a, b.sub(a.mul(256)), x.sub(b.mul(256))).sub(128).mul(r / 127);
};

export function fistVertex(v: Vertex, a: N) {
  const code = a.w.negate().sub(CODE).toVar(), slot = floor(code.div(4096)).toVar();
  const k = v.slot(slot.add(RANGE.hands[0]))[0].toVar();
  If(k.x.greaterThan(0), () => {
    v.p.addAssign(un(a.x, OFF).mul(k.x));
    v.n.assign(normalize(normalize(v.n).add(un(a.y, TILT).mul(k.x))));
  });
  if (v.spare) {
    const r = code.sub(slot.mul(4096)).toVar(), taut = floor(r.div(64)).toVar();
    v.spare.assign(vec2(taut.div(63).mul(k.y), r.sub(taut.mul(64)).div(63).mul(k.z)));
  }
}
