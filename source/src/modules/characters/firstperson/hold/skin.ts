import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { Shape } from '../api.ts';
import { DIGITS, FINGER, PARENT, type ArmAsset } from '../arms/asset.ts';
import { POSE, SHAPES, mixPose, shapeIndex, type Hands } from '../arms/hand.ts';
import { loadedArms } from '../arms/index.ts';

const MOST = 700;

export interface Skin { pts: Float32Array; n: number; tips: Record<string, THREE.Vector3>;   digit: Int8Array }

export class Skins {
  private a: ArmAsset;
  private hands: Hands;
  private pick: number[] = [];
  private digitOf: Int8Array;
  private base = new Float32Array(POSE); private other = new Float32Array(POSE); private bent = new Float32Array(POSE);
  private one = [0, 0, 0, 0, 0];
  private fq = new THREE.Quaternion(); private lq = new THREE.Quaternion(); private seg = new THREE.Vector3();
  private made = new Map<string, Skin>();

  constructor(a: ArmAsset, hands: Hands) {
    this.a = a; this.hands = hands;
    const P = a.pos, cells = new Set<number>();
    for (let i = 0; i < P.length / 3; i++) {
      if (P[i * 3 + 2] > 0.03) continue;
      const key = (Math.round(P[i * 3] / 0.007) + 64) * 16384 + (Math.round(P[i * 3 + 1] / 0.007) + 64) * 128 + Math.round(P[i * 3 + 2] / 0.007) + 64;
      if (cells.has(key)) continue;
      cells.add(key); this.pick.push(i);
    }
    if (this.pick.length > MOST) { const s = this.pick.length / MOST; this.pick = Array.from({ length: MOST }, (_, i) => this.pick[Math.floor(i * s)]); }
    this.digitOf = Int8Array.from(this.pick, (i) => {
      let b = 0, w = 0;
      for (let c = 0; c < 4; c++) if (a.weights[i * 4 + c] > w) { w = a.weights[i * 4 + c]; b = a.bones[i * 4 + c]; }
      return b >= FINGER ? Math.floor((b - FINGER) / 3) : -1;
    });
  }

  try(a: string, b = a, k = 0, r = 0) {
    this.hands.pose(shapeIndex(a as Shape), r, this.base);
    if (k > 0 && a !== b) mixPose(this.base, this.base, this.hands.pose(shapeIndex(b as Shape), r, this.other), k);
  }
  finger(d: number, c: number, out: THREE.Vector3[]) {
    this.bent.set(this.base);
    this.one.fill(0); this.one[d] = c;
    this.hands.bend(this.bent, this.one);
    const R = this.a.rest;
    this.fq.identity(); out[0].copy(R[FINGER + d * 3]);
    for (let k = 0; k < 3; k++) {
      const j = d * 3 + k;
      this.fq.multiply(this.lq.fromArray(this.bent, j * 4));
      this.seg.subVectors(k < 2 ? R[FINGER + j + 1] : this.a.tips[d], R[FINGER + j]).applyQuaternion(this.fq);
      out[k + 1].addVectors(out[k], this.seg);
    }
    return out;
  }

  get palm() { return -this.a.rest[FINGER + 3].z; }
  get thick() { return (Math.abs(this.a.rest[FINGER + 9].x - this.a.rest[FINGER].x) / 3) * 0.45; }

  has(shape: string) { return SHAPES.includes(shape as Shape); }

  digit(d: number, c: number, out: Float32Array) {
    this.bent.set(this.base);
    this.one.fill(0); this.one[d] = c;
    this.hands.bend(this.bent, this.one);
    const { rest, pos, bones, weights, grip } = this.a, b0 = FINGER + d * 3;
    for (let k = 0; k < 3; k++) {
      const j = b0 + k;
      this.dq[k].fromArray(this.bent, (d * 3 + k) * 4);
      if (k) { this.dq[k].premultiply(this.dq[k - 1]); this.dp[k].subVectors(rest[j], rest[j - 1]).applyQuaternion(this.dq[k - 1]).add(this.dp[k - 1]); }
      else this.dp[k].copy(rest[j]);
    }
    let n = 0;
    for (let m = 0; m < this.pick.length; m++) {
      if (this.digitOf[m] !== d) continue;
      const i = this.pick[m];
      this.dv.fromArray(pos, i * 3);
      if (grip && this.bent[61]) this.dv.addScaledVector(this.dw.fromArray(grip.pos, i * 3), this.bent[61]);
      this.ds.set(0, 0, 0);
      for (let c4 = 0; c4 < 4; c4++) {
        const f = weights[i * 4 + c4]; if (f <= 0) continue;
        const b = bones[i * 4 + c4] - b0;
        this.dw.copy(this.dv);
        if (b >= 0 && b < 3) this.dw.sub(rest[b0 + b]).applyQuaternion(this.dq[b]).add(this.dp[b]);
        this.ds.addScaledVector(this.dw, f);
      }
      this.ds.toArray(out, n * 3); n++;
    }
    return n;
  }
  private dq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  private dp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private dv = new THREE.Vector3(); private dw = new THREE.Vector3(); private ds = new THREE.Vector3();

  of(a: string, b = a, k = 0, r = 0, curl?: readonly number[]): Skin {
    k = Math.round(k * 10) / 10; r = Math.round(r * 500) / 500;
    const key = (k > 0 && a !== b ? `${a}|${b}|${k}` : a) + (r ? `@${r}` : '') + (curl ? `~${curl.join()}` : '');
    let s = this.made.get(key);
    if (s) return s;
    const A = this.hands.pose(shapeIndex(a as Shape), r, new Float32Array(POSE)), p = mixPose(new Float32Array(POSE), A, this.hands.pose(shapeIndex(b as Shape), r, new Float32Array(POSE)), k);
    if (curl) this.hands.bend(p, curl);
    const { rest, pos, bones, weights, fist, grip } = this.a;
    const turn = rest.map(() => new THREE.Quaternion()), at = rest.map((r) => r.clone());
    for (let j = FINGER; j < rest.length; j++) {
      const up = PARENT[j];
      at[j].sub(rest[up]).applyQuaternion(turn[up]).add(at[up]);
      turn[j].fromArray(p, (j - FINGER) * 4).premultiply(turn[up]);
    }
    const move = (j: number, v: THREE.Vector3) => v.sub(rest[j]).applyQuaternion(turn[j]).add(at[j]);
    const pts = new Float32Array(this.pick.length * 3), v = new THREE.Vector3(), w = new THREE.Vector3(), sum = new THREE.Vector3();
    this.pick.forEach((i, n) => {
      v.fromArray(pos, i * 3);
      if (fist && p[60]) v.addScaledVector(w.fromArray(fist.pos, i * 3), p[60]);
      if (grip && p[61]) v.addScaledVector(w.fromArray(grip.pos, i * 3), p[61]);
      sum.set(0, 0, 0);
      for (let c = 0; c < 4; c++) { const f = weights[i * 4 + c]; if (f > 0) sum.addScaledVector(move(bones[i * 4 + c], w.copy(v)), f); }
      sum.toArray(pts, n * 3);
    });
    const tips: Record<string, THREE.Vector3> = {};
    DIGITS.forEach((d, i) => { tips[d] = move(FINGER + i * 3 + 2, this.a.tips[i].clone()); });
    this.made.set(key, (s = { pts, n: this.pick.length, tips, digit: this.digitOf }));
    return s;
  }
}

const loaded: (Skins | undefined)[] = [];
export function skins(_ctx: Ctx, female: boolean): Skins | null {
  const i = +female;
  if (!loaded[i]) { const A = loadedArms(female); if (A) loaded[i] = new Skins(A.asset, A.hands); }
  return loaded[i] ?? null;
}
