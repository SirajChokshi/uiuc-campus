import { Quaternion, Vector3 } from 'three/webgpu';
import { TWIST, TWIST_SHARE } from '../../detail/joints.ts';
import { clamp } from '../../motionfx/pose.ts';
import { CHEST, NB, clav } from '../../rig.ts';
import type { Frame, Lane } from '../pose/lane.ts';
import { drifting, drift, linkOf, share, via, type ArmAsk } from './link.ts';

const Q = Array.from({ length: 5 }, () => new Quaternion()), P = Array.from({ length: 5 }, () => new Vector3());
const L = Array.from({ length: 5 }, () => new Quaternion()), chestQ = new Quaternion(), chestP = new Vector3();
const qa = new Quaternion(), ht = new Vector3(), v = new Vector3(), AY = new Vector3(0, 1, 0);

function read(f: Frame, b: number, q: Quaternion, p: Vector3) {
  const o = f.out + b * 8, T = f.table;
  q.fromArray(T, o);
  p.copy(f.rig.rest[b]).applyQuaternion(q);
  p.x += T[o + 4]; p.y += T[o + 5]; p.z += T[o + 6];
}
function put(f: Frame, i: number, q: Quaternion, t: Vector3) {
  const o = f.out + i * 8;
  q.toArray(f.table, o); t.toArray(f.table, o + 4);
}
function chain(f: Frame, s: number) {
  const c0 = clav(s);
  read(f, CHEST, chestQ, chestP);
  for (let i = 0; i < 5; i++) {
    read(f, c0 + i, Q[i], P[i]);
    L[i].copy(i ? Q[i - 1] : chestQ).invert().multiply(Q[i]);
  }
}
function lay(f: Frame, s: number) {
  const R = f.rig.rest, c0 = clav(s), freed = f.D.freed.includes(c0 + 4);
  for (let i = 0; i < 5; i++) {
    if (i === 4 && freed) { f.table.copyWithin(f.out + (c0 + 4) * 8, f.out + (c0 + 3) * 8, f.out + (c0 + 3) * 8 + 7); break; }
    const pq = i ? Q[i - 1] : chestQ, pp = i ? P[i - 1] : chestP;
    Q[i].multiplyQuaternions(pq, L[i]);
    P[i].subVectors(R[c0 + i], R[i ? c0 + i - 1 : CHEST]).applyQuaternion(pq).add(pp);
    put(f, c0 + i, Q[i], v.copy(R[c0 + i]).applyQuaternion(Q[i]).negate().add(P[i]));
  }
}

function rest(f: Frame, s: number, A: ArmAsk) {
  chain(f, s);
  for (let i = 0; i < 5; i++) via(A, s, i, L[i].slerp(A.q[i], share(A, i)));
  lay(f, s);
  if (f.D.has[TWIST + s]) {
    qa.copy(L[3]);
    const sg = qa.w < 0 ? -1 : 1, r = 2 * Math.atan2(sg * qa.y, sg * qa.w), keep = 1 - clamp((Math.abs(r) - 2) / 0.8);
    qa.setFromAxisAngle(AY, clamp(r, -1.8, 1.8) * keep * TWIST_SHARE * f.w);
    v.fromArray(f.D.pivot, (TWIST + s) * 3);
    put(f, NB + TWIST + s, qa, ht.copy(v).applyQuaternion(qa).negate().add(v));
  }
}

const wrapped = new WeakSet<object>();

export function withIdle<B, S>(lane: Lane<B, S>): Lane<B, S> {
  if (wrapped.has(lane)) return lane;
  wrapped.add(lane);
  const inner = lane.pose.bind(lane);
  lane.pose = (f, B, S) => {
    const idle = f.hero && f.w > 0 ? linkOf(f.anim) : undefined;
    if (!idle) return inner(f, B, S);
    for (let s = 0; s < 2; s++) {
      const A = idle.arms[s];
      if (A.k <= 0.001) {
        if (drifting(A) && f.P.grip?.side !== s) { chain(f, s); drift(A, s, 2, L[2], -1); drift(A, s, 1, L[1], -1); lay(f, s); }
        continue;
      }
      chain(f, s);
      for (let i = 0; i < 5; i++) L[i].copy(A.under[i]);
      lay(f, s);
    }
    inner(f, B, S);
    for (let s = 0; s < 2; s++) {
      const A = idle.arms[s];
      if (f.P.grip?.side === s) continue;
      if (drifting(A)) { chain(f, s); drift(A, s, 1, L[1]); drift(A, s, 2, L[2]); lay(f, s); }
      if (A.k > 0.001) rest(f, s, A);
    }
  };
  return lane;
}
