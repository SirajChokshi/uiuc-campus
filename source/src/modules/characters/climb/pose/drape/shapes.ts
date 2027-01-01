

import { BufferAttribute, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { triangles } from '../../../detail/surfaces.ts';
import { NB } from '../../../rig.ts';
import { source } from '../authored.ts';
import type { Binding, Frame, N, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';
import { read } from '../store.ts';
import { MAX_GROUPS, angles, drive, readings, specOf, type Spec } from './data.ts';
import { setMoving } from './moving.ts';

const T: N = TSL;
const { If, floor, normalize, vec3 } = T;

export const SIM = ['aSim0', 'aSimN0'] as const;
export const SLOT = RANGE.face[0] + RANGE.face[1];
export const REACH = 0.08, TILT = 1.2, UNIT = 0.08;

const q8 = (v: number, r: number) => Math.round(Math.min(1, Math.max(-1, v / r)) * 127) + 128;
export const pack = (a: number, b: number, c: number, r: number) => q8(a, r) * 65536 + q8(b, r) * 256 + q8(c, r);
const NONE = pack(0, 0, 0, 1);

function weld(P: Float32Array, n: number) {
  const key = new Map<number, number>(), id = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const h = (Math.round(P[i * 3] * 4000) + 8192) * 268435456 + (Math.round(P[i * 3 + 1] * 4000) + 8192) * 16384 + Math.round(P[i * 3 + 2] * 4000) + 8192;
    let k = key.get(h);
    if (k === undefined) key.set(h, (k = m++));
    id[i] = k;
  }
  return { id, m };
}

function normals(P: Float32Array, D: Float32Array | null, I: ArrayLike<number>, id: Int32Array, m: number) {
  const Q = D ? P.map((v, i) => v + D[i]) : P, N0 = new Float32Array(m * 3);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = Q[b] - Q[a], uy = Q[b + 1] - Q[a + 1], uz = Q[b + 2] - Q[a + 2], vx = Q[c] - Q[a], vy = Q[c + 1] - Q[a + 1], vz = Q[c + 2] - Q[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const o = id[I[t + k]] * 3; N0[o] += x; N0[o + 1] += y; N0[o + 2] += z; }
  }
  for (let o = 0; o < N0.length; o += 3) {
    const l = Math.hypot(N0[o], N0[o + 1], N0[o + 2]) || 1;
    N0[o] /= l; N0[o + 1] /= l; N0[o + 2] /= l;
  }
  return N0;
}

export interface Sim { spec: Spec; count: number; A: Float32Array; w: Float32Array }

export function bindSim(b: Binding): Sim | null {
  let spec: Spec | null = null, count = 0;
  const v = new Vector3();
  for (let m = 0; m < b.parts.length; m++) {
    const p = b.parts[m], skin = b.skins[m], S = specOf(skin?.material);
    if (!S || p.kind !== 'body') continue;
    const L = [0, 1, 2].map((q) => source(skin, `_sim${q}`, p.n)), head = L[0];
    if (!head) continue;
    const I = triangles(p.g), { id, m: wm } = weld(p.P, p.n), base = normals(p.P, null, I, id, wm);
    const A = new Float32Array(p.n * 4), K = new Float32Array(p.n * 4), D = [0, 1, 2].map(() => new Float32Array(p.n * 3)), keep = new Uint8Array(p.n);
    let n = 0;
    for (let i = 0; i < p.n; i++) {
      A[i * 4] = A[i * 4 + 1] = A[i * 4 + 2] = K[i * 4] = K[i * 4 + 1] = K[i * 4 + 2] = NONE;
      const g = Math.round(head.getW(i) * 16) - 1;
      if (g < 0 || g >= S.groups.length || g >= MAX_GROUPS) continue;
      for (let q = 0; q < 3; q++) {
        const s = L[q];
        if (!s) continue;
        v.set(s.getX(i), s.getY(i), s.getZ(i)).multiplyScalar(UNIT);
        if (!(v.lengthSq() > 1e-10)) continue;
        b.D.carry?.(m, i, v);
        v.toArray(D[q], i * 3);
        A[i * 4 + q] = pack(v.x, v.y, v.z, REACH);
        if (v.length() > 0.004) keep[i] = 1;
      }
      A[i * 4 + 3] = g + 1;
      n++;
    }
    if (!n) continue;
    for (let q = 0; q < 3; q++) {
      if (!L[q]) continue;
      const Nn = normals(p.P, D[q], I, id, wm);
      for (let i = 0; i < p.n; i++) {
        if (!A[i * 4 + 3]) continue;
        const o = id[i] * 3;
        K[i * 4 + q] = pack(Nn[o] - base[o], Nn[o + 1] - base[o + 1], Nn[o + 2] - base[o + 2], TILT);
      }
    }
    p.g.setAttribute(SIM[0], new BufferAttribute(A, 4));
    p.g.setAttribute(SIM[1], new BufferAttribute(K, 4));
    setMoving(p.g, keep);
    spec ??= S; count += n;
  }
  return spec ? { spec, count, A: readings(), w: new Float32Array(spec.drivers.length) } : null;
}

export function poseSim(f: Frame, S: Sim) {
  const t = f.table, g = (S.spec.gain ?? 1) * f.w;
  angles(t, f.out, S.A);
  S.spec.drivers.forEach((D, i) => { S.w[i] = drive(D, S.A) * g; });
  S.spec.groups.forEach((G, i) => {
    if (i >= MAX_GROUPS) return;
    const o = f.out + (NB + SLOT + i) * 8;
    for (let q = 0; q < 3; q++) t[o + q] = S.w[G[q]] ?? 0;
  });
}

const un = (x: N, r: number) => {
  const a = floor(x.div(65536)), b = floor(x.div(256)), d = x.sub(b.mul(256));
  return vec3(a, b.sub(a.mul(256)), d).sub(128).mul(r / 127);
};

export function simVertex(v: Vertex) {
  const c = read(SIM[0]).toVar(), k = read(SIM[1]).toVar();
  If(c.w.greaterThan(0.5), () => {
    const w = v.slot(c.w.add(SLOT - 1))[0].toVar();
    v.p.addAssign(un(c.x, REACH).mul(w.x).add(un(c.y, REACH).mul(w.y)).add(un(c.z, REACH).mul(w.z)));
    v.n.assign(normalize(v.n.add(un(k.x, TILT).mul(w.x)).add(un(k.y, TILT).mul(w.y)).add(un(k.z, TILT).mul(w.z))));
  });
}
