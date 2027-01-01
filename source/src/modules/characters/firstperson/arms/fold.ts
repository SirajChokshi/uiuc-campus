
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { FINGER, HAND, type ArmAsset } from './asset.ts';
import { B_FINGER, B_HAND, PER } from './bones.ts';

type N = any;
const T: N = TSL;
const { float, max, min, clamp, dot, step, abs, mix, smoothstep } = T;

const RODS = 12;
export const FOLD = RODS * 2;

interface Rod { bone: number; a: THREE.Vector3; end: number; b: THREE.Vector3; r: number }

export interface Form {
  rods: Rod[];
  handScale: number;
}

const v = new THREE.Vector3(), e = new THREE.Vector3(), q = new THREE.Quaternion();

function offAxis(P: Float32Array, i: number, a: THREE.Vector3, b: THREE.Vector3) {
  e.subVectors(b, a); v.fromArray(P, i * 3).sub(a);
  const t = v.dot(e) / Math.max(e.lengthSq(), 1e-9);
  return t < 0.15 || t > 0.85 ? -1 : v.addScaledVector(e, -t).length();
}

export function formOf(a: ArmAsset): Form {
  const n = a.pos.length / 3, lead = new Int8Array(n), far: number[][] = Array.from({ length: 15 }, () => []);
  const joint = (d: number, j: number) => (j < 3 ? a.rest[FINGER + d * 3 + j] : a.tips[d]);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    let best = 0;
    for (let c = 1; c < 4; c++) if (a.weights[i * 4 + c] > a.weights[i * 4 + best]) best = c;
    const b = (lead[i] = a.bones[i * 4 + best]);
    if (b >= FINGER && a.weights[i * 4 + best] > 0.7) {
      const k = b - FINGER, d = Math.floor(k / 3), j = k % 3, r = offAxis(a.pos, i, joint(d, j), joint(d, j + 1));
      if (r > 0) far[k].push(r);
    } else if (b === HAND && a.pos[i * 3 + 2] < a.rest[FINGER + 3].z * 0.5 && Math.abs(a.pos[i * 3] - a.rest[FINGER + 3].x) < 0.02) { lo = Math.min(lo, a.pos[i * 3 + 1]); hi = Math.max(hi, a.pos[i * 3 + 1]); }
  }
  const span = Math.max(a.tips[1].length(), 0.12), usual = span * 0.047;
  const radius = (k: number) => { const l = far[k]; if (l.length < 6) return usual; l.sort((x, y) => x - y); return THREE.MathUtils.clamp(l[l.length >> 1], usual * 0.6, usual * 1.6); };
  const rods: Rod[] = [];
  for (let d = 0; d < 5; d++) {
    const k = d * 3, bone = B_FINGER + k, r0 = radius(k + (d === 4 ? 1 : 0)), r1 = radius(k + 1);
    const from = d === 4 ? joint(d, 0).clone().lerp(joint(d, 1), 0.6) : joint(d, 0).clone().lerp(joint(d, 1), 0.25);
    rods.push({ bone, a: from, end: bone + 1, b: joint(d, 1).clone(), r: r0 });
    rods.push({ bone: bone + 1, a: joint(d, 1).clone(), end: bone + 2, b: joint(d, 2).clone().lerp(joint(d, 3), 0.75), r: r1 });
  }
  const thick = Number.isFinite(lo) && hi > lo ? THREE.MathUtils.clamp((hi - lo) * 0.45, 0.008, 0.016) : 0.013;
  const mid = Number.isFinite(lo) ? (lo + hi) / 2 : 0;
  const L = a.rest[FINGER], R = a.rest[FINGER + 9];
  for (const t of [0.45, 0.8]) {
    const at = (p: THREE.Vector3) => new THREE.Vector3(p.x * (0.55 + 0.4 * t), mid, p.z * t);
    rods.push({ bone: B_HAND, a: at(L), end: B_HAND, b: at(R), r: thick });
  }

  let a3 = 0, a2 = 0;
  const I = a.index, U = a.uv, w = new THREE.Vector3();
  for (let t = 0; t + 2 < I.length; t += 3) {
    const i = I[t], j = I[t + 1], k = I[t + 2];
    if (lead[i] < HAND || a.pos[i * 3 + 2] > 0) continue;
    v.fromArray(a.pos, i * 3); e.fromArray(a.pos, j * 3).sub(v); w.fromArray(a.pos, k * 3).sub(v);
    a3 += e.cross(w).length();
    a2 += Math.abs((U[j * 2] - U[i * 2]) * (U[k * 2 + 1] - U[i * 2 + 1]) - (U[k * 2] - U[i * 2]) * (U[j * 2 + 1] - U[i * 2 + 1]));
  }
  return { rods, handScale: a2 > 1e-9 && a3 > 0 ? THREE.MathUtils.clamp(Math.sqrt(a3 / a2), 0.05, 4) : a.metresPerUv };
}

function place(table: Float32Array, s: number, bone: number, p: THREE.Vector3, o: number) {
  const i = (s * PER + bone) * 8;
  q.fromArray(table, i);
  v.set(s ? p.x : -p.x, p.y, p.z).applyQuaternion(q);
  table[o] = v.x + table[i + 4]; table[o + 1] = v.y + table[i + 5]; table[o + 2] = v.z + table[i + 6];
}

export function poseRods(f: Form, table: Float32Array, at: number) {
  for (let s = 0; s < 2; s++) for (let k = 0; k < RODS; k++) {
    const R = f.rods[k], o = (at + s * FOLD + k * 2) * 4;
    place(table, s, R.bone, R.a, o); table[o + 3] = R.r;
    place(table, s, R.end, R.b, o + 4); table[o + 7] = 0;
  }
}

export function foldOpen(fetch: (i: N) => N, at: number, side: N, p: N, n: N, bi: N, w: N, z: N, L: N): { open: N; sun: N } {
  const open = float(1).toVar(), sun = float(1).toVar();
  T.If(z.lessThan(0.01), () => {
    const own: N[] = [];
    for (let d = 0; d < 5; d++) {
      let sum: N = float(0);
      for (const c of ['x', 'y', 'z', 'w']) sum = sum.add(w[c].mul(step(abs(bi[c].sub(B_FINGER + d * 3 + 1)), 1.5)));
      own.push(sum.toVar());
    }
    const fingers = own.reduce((s, x) => s.add(x)).toVar(), base = side.mul(FOLD).add(at).toVar();
    const hidden = float(0).toVar(), cast = float(0).toVar();
    for (let k = 0; k < RODS; k++) {
      const A = fetch(base.add(k * 2)).toVar(), ab = fetch(base.add(k * 2 + 1)).xyz.sub(A.xyz).toVar();
      const t = clamp(dot(p.sub(A.xyz), ab).div(max(dot(ab, ab), 1e-8)), 0, 1);
      const to = A.xyz.add(ab.mul(t)).sub(p).toVar(), d2 = max(dot(to, to), 1e-8), d = d2.sqrt().toVar();
      const r = A.w, facing = clamp(dot(n, to).div(d).mul(0.85).add(0.25), 0, 1);
      const near = min(r.div(max(d, r)), 1), fall = smoothstep(0.07, 0.025, d);
      const other = k < 10 ? clamp(float(1).sub(own[k >> 1].mul(1.6)), 0, 1) : clamp(fingers.mul(1.4).sub(0.4), 0, 1);
      const root = k < 8 && k % 2 === 0 ? mix(float(0.35), float(1), max(smoothstep(0, 0.6, t), clamp(fingers, 0, 1))) : float(1);
      const share = other.mul(root).toVar();
      hidden.addAssign(near.mul(near).mul(facing).mul(fall).mul(share));
      const w0 = p.sub(A.xyz).toVar(), bb = max(dot(ab, ab), 1e-8), b = dot(L, ab), dd = dot(L, w0), ee = dot(ab, w0);
      const u = clamp(ee.sub(b.mul(dd)).div(max(bb.sub(b.mul(b)), 1e-8)), 0, 1);
      const c = ab.mul(u).sub(w0).toVar(), s = max(dot(c, L), 0).toVar(), gap = T.length(c.sub(L.mul(s)));
      const soft = s.mul(0.25).add(0.003);
      cast.assign(max(cast, smoothstep(r.add(soft), r.sub(soft.mul(0.5)), gap).mul(smoothstep(0, 0.012, s)).mul(smoothstep(0.14, 0.08, s)).mul(share)));
    }
    open.assign(max(float(1).sub(hidden.mul(0.95)), 0.35));
    sun.assign(cast.mul(-0.8).add(1));
  });
  return { open, sun };
}
