import { markRows } from '../../../core/gpu-upload.ts';
import * as THREE from 'three/webgpu';
import { mixGreets } from '../animcrowd/greetrows.ts';
import { coverRow } from '../animcrowd/rainpose.ts';
import { floatTex, ROW } from '../material.ts';
import type { Animator } from '../motion.ts';
import { NB } from '../rig.ts';
import { TINT_ROW, type Tinting } from '../tint.ts';

const W = NB * 8;
export const TINT_AT = NB * 2;
export const SHAPE_AT = TINT_AT + 6;
export const PARTS_AT = SHAPE_AT + 1, PART_TEXELS = 4;

const tmp = new Float32Array(W), mixed = new Float32Array(8);

function lerpBone(out: Float32Array, o: number, a: Float32Array, i: number, b: Float32Array, j: number, k: number) {
  const s = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3] < 0 ? -k : k, r = 1 - k;
  const x = a[i] * r + b[j] * s, y = a[i + 1] * r + b[j + 1] * s, z = a[i + 2] * r + b[j + 2] * s, w = a[i + 3] * r + b[j + 3] * s;
  const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
  out[o + 4] = a[i + 4] + (b[j + 4] - a[i + 4]) * k; out[o + 5] = a[i + 5] + (b[j + 5] - a[i + 5]) * k; out[o + 6] = a[i + 6] + (b[j + 6] - a[i + 6]) * k;
}

const blend = { rowA: 0, rowB: 0, mix: 0 };
export function between(a: Animator): { rowA: number; rowB: number; mix: number } {
  const g = a.gaits;
  if (!g || !a.moving || a.held || a.mix > 0 || g.k < 0.02 || g.k > 0.98) return a;
  blend.rowA = g.a.start + a.phase * g.a.frames; blend.rowB = g.b.start + a.phase * g.b.frames; blend.mix = g.k;
  return blend;
}

const bases = new WeakMap<Tinting, THREE.Color[]>();

export class Poses {
  readonly data: Float32Array;
  readonly tex: THREE.DataTexture;
  readonly rows: number;
  used = 0;
  private src: Float32Array;
  readonly stride: number;

  constructor(src: Float32Array, rows: number, levels = 0) {
    this.src = src; this.rows = rows;
    this.stride = (levels ? PARTS_AT + levels * PART_TEXELS : TINT_AT + 4) * 4;
    this.data = new Float32Array(rows * this.stride);
    for (let r = 0; r < rows; r++) this.data[r * this.stride + TINT_AT * 4 + 3] = -1;
    this.tex = floatTex(this.data, this.stride / 4, rows);
  }
  get full() { return this.used >= this.rows; }

  of(an: Animator, exact = true, gait = false) { return coverRow(an, this.sample(an, exact, gait)); }
  private sample(an: Animator, exact: boolean, gait: boolean) {
    if (mixGreets(this.src, an.rowA, an.rowB, an.mix, tmp, 0, exact)) return tmp;
    if (!exact) { const n = Math.round(an.mix > 0 && an.mix < 0.5 ? an.rowA : an.rowB) * W; tmp.set(this.src.subarray(n, n + W)); return tmp; }
    const a = gait ? between(an) : an, A = Math.floor(a.rowA) * W, fa = a.rowA - Math.floor(a.rowA);
    if (a.mix <= 0.001) { for (let i = 0; i < W; i += 8) lerpBone(tmp, i, this.src, A + i, this.src, A + W + i, fa); return tmp; }
    const nb = Math.floor(a.rowB), f = a.rowB - nb, B = nb * W;
    for (let i = 0; i < W; i += 8) {
      lerpBone(tmp, i, this.src, A + i, this.src, A + W + i, fa);
      lerpBone(mixed, 0, this.src, B + i, this.src, B + W + i, f);
      lerpBone(tmp, i, tmp, i, mixed, 0, a.mix);
    }
    return tmp;
  }

  put(pose: Float32Array, o: number, x: number, y: number, z: number, q: THREE.Quaternion, size: number) {
    const row = this.used++, d = this.data, { x: qx, y: qy, z: qz, w: qw } = q;
    for (let i = 0, k = row * this.stride; i < W; i += 8, k += 8) {
      const j = o + i, ax = pose[j], ay = pose[j + 1], az = pose[j + 2], aw = pose[j + 3], vx = pose[j + 4] * size, vy = pose[j + 5] * size, vz = pose[j + 6] * size;
      d[k] = qw * ax + qx * aw + qy * az - qz * ay; d[k + 1] = qw * ay + qy * aw + qz * ax - qx * az;
      d[k + 2] = qw * az + qz * aw + qx * ay - qy * ax; d[k + 3] = qw * aw - qx * ax - qy * ay - qz * az;
      const cx = 2 * (qy * vz - qz * vy), cy = 2 * (qz * vx - qx * vz), cz = 2 * (qx * vy - qy * vx);
      d[k + 4] = x + vx + qw * cx + qy * cz - qz * cy; d[k + 5] = y + vy + qw * cy + qz * cx - qx * cz; d[k + 6] = z + vz + qw * cz + qx * cy - qy * cx;
      d[k + 7] = size;
    }
    return row;
  }

  tint(row: number, tint: Tinting | null, people: Float32Array, slot: number) {
    const d = this.data, o = row * this.stride + (TINT_AT + 1) * 4;
    d[o + 3] = d[o + 7] = d[o + 11] = -1;
    if (!tint) return;
    let base = bases.get(tint);
    if (!base) bases.set(tint, (base = tint.channels.map((c) => new THREE.Color(c.base))));
    for (let n = 0; n < tint.channels.length; n++) {
      const c = tint.channels[n], i = (slot * ROW + TINT_ROW[c.garment]) * 4, b = base[n], r = people[i], g = people[i + 1], bl = people[i + 2];
      if (Math.abs(r - b.r) + Math.abs(g - b.g) + Math.abs(bl - b.b) < 0.003) continue;
      const k = o + c.i * 4;
      d[k] = r / c.lum; d[k + 1] = g / c.lum; d[k + 2] = bl / c.lum; d[k + 3] = 3 * c.lum;
    }
  }

  flush() { if (this.used) markRows(this.tex, 0, this.used); this.used = 0; }
}
