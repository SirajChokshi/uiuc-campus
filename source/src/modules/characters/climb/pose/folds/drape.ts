
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Part } from '../../../detail/bind.ts';
import { fore, shin, sx, thigh, type Rig } from '../../../rig.ts';
import type { Attr } from '../authored.ts';
import type { N } from '../lane.ts';
import { ATTR, ELBOW, HIP, KNEE, clothOf } from './layout.ts';

const T: N = TSL;
const { abs, atan, cos, exp, float, max, sin, smoothstep, vec3 } = T;

export const DRAPED = 128;
export const DRAPE = { relief: 0.015, dark: 0.3, lift: 0.2 };

const KINDS = [
  { drop: 0.01, fwd: 0.005, into: 1, gap: 0.075, fan: 0.25, below: 0.2, above: 0.18, gain: 1.1 },
  { drop: 0.015, fwd: 0.01, into: -1, gap: 0.058, fan: 0.22, below: 0.17, above: 0.14, gain: 1.2 },
  { drop: 0.14, fwd: 0.03, into: -1, gap: 0.075, fan: 0.1, below: 0.22, above: 0.16, gain: 1 },
];

const frames = Array.from({ length: 18 }, () => new THREE.Vector4());
const FRAMES: N = T.uniformArray(frames, 'vec4').setGroup(T.renderGroup);

export function setDrapeFrames(rig: Rig) {
  for (let r = 0; r < 6; r++) {
    const s = r & 1, k = r >> 1, J = rig.rest[[shin, fore, thigh][k](s)], K = KINDS[k];
    frames[r * 3].set(J.x, J.y - K.drop, J.z - K.fwd, sx(s));
    frames[r * 3 + 1].set(K.into, (2 * Math.PI) / K.gap, K.fan, 1.7 * s + 0.6 * k);
    frames[r * 3 + 2].set(K.below, K.above, k === 2 ? 0.6 : 0.28, 0);
  }
}

export function drapeOf(m: THREE.Material | THREE.Material[] | undefined) {
  const x = (m as THREE.Material | undefined)?.userData?.drape;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(1.5, x) : 0;
}

export function layDrape(p: Part, C: Attr, gain: number) {
  const A = p.g.attributes[ATTR]?.array as Float32Array | undefined, S = p.g.attributes.aSurf;
  if (!A || !S || p.kind !== 'body' || p.g.userData.surf !== 'body') return 0;
  let n = 0;
  for (let i = 0; i < p.n; i++) {
    const w = [C.getX(i) || 0, C.getZ(i) || 0, C.getY(i) || 0];
    let k = 0;
    for (let j = 1; j < 3; j++) if (w[j] > w[k]) k = j;
    const m = Math.min(1, Math.max(0, w[k])) * clothOf(S.getX(i)) * gain * KINDS[k].gain;
    if (m <= 0.01) continue;
    A[i * 4] = 0.5; A[i * 4 + 1] = 0.5 + DRAPED; A[i * 4 + 2] = [KNEE, ELBOW, HIP][k] + (C.getW(i) > 0.5 ? 1 : 0); A[i * 4 + 3] = m;
    n++;
  }
  const I = p.g.index?.array;
  if (n && I) for (let t = 0; t + 2 < I.length; t += 3) {
    let from = -1;
    for (let k = 0; k < 3; k++) if (A[I[t + k] * 4 + 1] > DRAPED - 32 && A[I[t + k] * 4 + 3] > 0) { from = I[t + k]; break; }
    if (from < 0) continue;
    for (let k = 0; k < 3; k++) {
      const o = I[t + k] * 4;
      if (A[o + 1] > DRAPED - 32) continue;
      A[o] = 0.5; A[o + 1] = 0.5 + DRAPED; A[o + 2] = A[from * 4 + 2]; A[o + 3] = 0;
    }
  }
  return n;
}

const seen = new WeakMap<object, boolean>();
export function draped(g: THREE.BufferGeometry) {
  const A = g.attributes[ATTR];
  if (!A) return false;
  let on = seen.get(A);
  if (on === undefined) {
    on = false;
    for (let i = 0; i < A.count && !on; i++) on = A.getY(i) > DRAPED - 32;
    seen.set(A, on);
  }
  return on;
}

export function drapeAt(r: N, at: N, bend: N): { h: N; slope: N } {
  const o = r.mul(3), c = FRAMES.element(o).toVar(), f = FRAMES.element(o.add(1)).toVar(), e = FRAMES.element(o.add(2)).toVar();
  const p = at.sub(c.xyz).toVar(), side = p.x.mul(c.w).toVar(), into = p.z.mul(f.x).toVar(), y = p.y.toVar();
  const a = atan(side, into).toVar(), aa = abs(a).toVar();
  const spread = aa.mul(aa).mul(f.z).add(1).toVar();
  const freq = f.y.div(spread).toVar();
  const wander = sin(a.mul(2).add(f.w).add(y.mul(9))).mul(1.1).add(sin(a.mul(3).sub(f.w).sub(y.mul(14))).mul(0.6)).add(sin(y.mul(31).add(f.w)).mul(0.7));
  const ph = y.mul(freq).add(a.mul(e.z).mul(f.y).mul(0.08)).add(wander).add(f.w).toVar();
  const along = smoothstep(-0.7, 0.7, sin(a.mul(1.8).add(ph.mul(0.41)).add(f.w.mul(2.1)))).mul(0.7).add(0.3);
  const reach = T.select(y.lessThan(0), e.x, e.y).mul(bend.mul(0.35).add(0.65));
  const q = y.div(reach);
  const env = exp(q.mul(q).mul(-1.5)).mul(smoothstep(1.5, 2.9, aa).mul(-0.7).add(1)).mul(along).toVar();
  const s1 = sin(ph).toVar(), c1 = cos(ph).toVar(), s2 = sin(ph.mul(2).add(1.2)).toVar(), c2 = cos(ph.mul(2).add(1.2)).toVar();
  const h = s1.mul(0.8).add(s2.mul(0.25)).mul(env);
  const dh = c1.mul(0.8).add(c2.mul(0.5)).mul(env).mul(freq).toVar();
  const da = dh.div(freq).mul(y.mul(f.y).mul(f.z).mul(-2).mul(a).div(spread.mul(spread)).add(e.z.mul(f.y).mul(0.08)));
  const k = da.div(max(side.mul(side).add(into.mul(into)), float(1e-4))).toVar();
  return { h, slope: vec3(k.mul(into).mul(c.w), dh, k.mul(side).negate().mul(f.x)) };
}
