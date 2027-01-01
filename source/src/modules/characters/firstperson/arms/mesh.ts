import * as THREE from 'three/webgpu';
import type { Sleeve } from '../body/sleeve.ts';
import { FINGER, LOWER, type ArmAsset } from './asset.ts';
import { B_UPPER, PER, rebind } from './bones.ts';
import { formOfMesh } from './relief3d.ts';
import type { Profile } from './profile.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp01((v - lo) / (hi - lo)); return t * t * (3 - 2 * t); };
export const MORPH = 0.02;
const DOME = 4;

export interface Skin {
  count: number; pos: Float32Array; nrm: Float32Array; uv: Float32Array;
  bones: Uint8Array; weights: Float32Array;
  mask: Float32Array;
  flush: Float32Array;
  form: Float32Array;
  index: Uint32Array;
  morph: Float32Array | null;
}

export function prepareSkin(a: ArmAsset, P: Profile, upper: number): Skin {
  const n0 = a.pos.length / 3, fore = a.rest[LOWER].z;
  const key = (i: number) => `${Math.round(a.pos[i * 3] * 5000)},${Math.round(a.pos[i * 3 + 1] * 5000)},${Math.round(a.pos[i * 3 + 2] * 5000)}`;
  const weld = new Map<string, number>(), id = new Int32Array(n0).fill(-1);
  const near = (i: number) => a.pos[i * 3 + 2] > P.end - 0.06;
  for (let i = 0; i < n0; i++) if (near(i)) { const k = key(i); let w = weld.get(k); if (w === undefined) weld.set(k, (w = i)); id[i] = w; }
  const edges = new Map<string, [number, number, number]>();
  for (let t = 0; t < a.index.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = a.index[t + k], j = a.index[t + ((k + 1) % 3)];
    if (id[i] < 0 || id[j] < 0) continue;
    const e = id[i] < id[j] ? `${id[i]}_${id[j]}` : `${id[j]}_${id[i]}`, h = edges.get(e);
    if (h) h[2]++; else edges.set(e, [i, j, 1]);
  }
  const rim = [...edges.values()].filter((e) => e[2] === 1);
  const top = Math.max(fore + upper + 0.02, P.end), RINGS = rim.length >= 6 ? (top - P.end > 0.03 ? 6 : 1) + DOME : 0;
  const rimVerts: number[] = [], slot = new Map<number, number>();
  if (RINGS) for (const [i, j] of rim) for (const v of [i, j]) if (!slot.has(id[v])) { slot.set(id[v], rimVerts.length); rimVerts.push(v); }
  const R = rimVerts.length, n = n0 + R * (RINGS + (RINGS ? 1 : 0));

  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), bones = new Uint8Array(n * 4), weights = new Float32Array(n * 4), mask = new Float32Array(n * 4), flushed = new Float32Array(n);
  pos.set(a.pos); nrm.set(a.nrm); uv.set(a.uv);
  const acc = new Float32Array(PER);
  for (let i = 0; i < n0; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    rebind(z, fore, a.bones, a.weights, i * 4, acc, bones, weights);
    let fing = 0, tip = 0, d = 0;
    for (let c = 0; c < 4; c++) {
      const j = a.bones[i * 4 + c] - FINGER, w = a.weights[i * 4 + c];
      if (j >= 0) { fing += w; if (j % 3 === 2) { tip += w; d = Math.floor(j / 3); } }
    }
    const palm = smooth(0.1, -0.6, nrm[i * 3 + 1]) * smooth(0.12, -0.02, z);
    let flush = 0;
    if (z < -0.05) for (let f = 0; f < 5; f++) {
      for (let j = 0; j < 4; j++) {
        const q = j < 3 ? a.rest[FINGER + f * 3 + j] : a.tips[f];
        if (f === 4 && j === 0) continue;
        const dd = (x - q.x) ** 2 + (y - q.y) ** 2 + (z - q.z) ** 2, w = j === 3 ? 0.0005 : j === 0 ? 0.00022 : 0.00012;
        flush = Math.max(flush, Math.exp(-dd / w) * (j === 3 ? 1 : j === 0 ? 0.8 : 0.55));
      }
    }
    flushed[i] = flush;
    if (a.mask) { mask[i * 4] = a.mask[i * 4]; mask[i * 4 + 1] = a.mask[i * 4 + 1]; mask[i * 4 + 2] = a.mask[i * 4 + 2]; }
    else {
      let nail = 0;
      if (tip > 0.5) {
        const b = a.rest[FINGER + d * 3 + 2], e = a.tips[d], ax = e.x - b.x, ay = e.y - b.y, az = e.z - b.z, L = Math.hypot(ax, ay, az) || 1;
        const t = ((x - b.x) * ax + (y - b.y) * ay + (z - b.z) * az) / (L * L);
        const up = d === 4 ? nrm[i * 3 + 1] * 0.6 - nrm[i * 3] * 0.8 : nrm[i * 3 + 1];
        nail = smooth(0.3, 0.45, t) * smooth(1.05, 0.95, t) * smooth(0.45, 0.7, up);
      }
      mask[i * 4] = nail;
      mask[i * 4 + 1] = 0.12 + 0.6 * fing + 0.2 * tip;
      mask[i * 4 + 2] = 0;
    }
    mask[i * 4 + 3] = palm;
  }

  const index = new Uint32Array(a.index.length + (RINGS ? rim.length * 6 * RINGS : 0));
  index.set(a.index);
  if (RINGS) {
    const pick = rimVerts[0];
    const z0 = P.end - 0.02;
    for (let r = 0; r <= RINGS; r++) for (let k = 0; k < R; k++) {
      const s = rimVerts[k], o = n0 + r * R + k, f = Math.min(1, r / (RINGS - DOME)), dome = (Math.max(0, r - RINGS + DOME) / DOME) * (Math.PI / 2);
      const cx = P.at(z0, 0), cy = P.at(z0, 1), dx = pos[s * 3] - cx, dy = pos[s * 3 + 1] - cy, t = Math.atan2(dy, dx), r0 = Math.hypot(dx, dy);
      const z = pos[s * 3 + 2] + (top - pos[s * 3 + 2]) * f;
      const rx = P.at(z, 2), ry = P.at(z, 3), e = (rx * ry) / Math.hypot(ry * Math.cos(t), rx * Math.sin(t));
      const rad = (r0 + (Math.max(e, r0) - r0) * smooth(0, 0.5, f)) * Math.max(0.02, Math.cos(dome));
      pos[o * 3] = P.at(z, 0) * f + cx * (1 - f) + Math.cos(t) * rad; pos[o * 3 + 1] = P.at(z, 1) * f + cy * (1 - f) + Math.sin(t) * rad; pos[o * 3 + 2] = z + 0.04 * Math.sin(dome);
      if (!r) pos.set(pos.subarray(s * 3, s * 3 + 3), o * 3);
      nrm[o * 3] = r ? Math.cos(t) * Math.cos(dome) : nrm[s * 3]; nrm[o * 3 + 1] = r ? Math.sin(t) * Math.cos(dome) : nrm[s * 3 + 1]; nrm[o * 3 + 2] = r ? Math.sin(dome) : nrm[s * 3 + 2];
      uv[o * 2] = a.uv[pick * 2] + 0.004 * Math.cos(t); uv[o * 2 + 1] = a.uv[pick * 2 + 1] + 0.004 * Math.sin(t) + f * 0.004;
      for (let c = 0; c < 4; c++) { bones[o * 4 + c] = bones[s * 4 + c]; weights[o * 4 + c] = weights[s * 4 + c]; }
      if (z > fore + 0.06) { bones.fill(B_UPPER, o * 4, o * 4 + 4); weights.set([1, 0, 0, 0], o * 4); }
      mask[o * 4 + 1] = 0.1;
    }
    let q = a.index.length;
    for (const [i, j] of rim) for (let r = 0; r < RINGS; r++) {
      const A = n0 + r * R + slot.get(id[i])!, B = n0 + r * R + slot.get(id[j])!;
      index[q++] = B; index[q++] = A; index[q++] = A + R; index[q++] = B; index[q++] = A + R; index[q++] = B + R;
    }
  }

  let morph: Float32Array | null = null;
  if (a.fist || a.grip) {
    const M = (morph = new Float32Array(n * 12));
    [a.fist, a.grip].forEach((m, k) => {
      if (!m) return;
      for (let i = 0; i < n0; i++) for (let c = 0; c < 3; c++) { M[i * 12 + k * 6 + c] = m.pos[i * 3 + c]; M[i * 12 + k * 6 + 3 + c] = m.nrm ? m.nrm[i * 3 + c] : 0; }
    });
  }
  return { count: n, pos, nrm, uv, bones, weights, mask, flush: flushed, form: formOfMesh(a), index, morph };
}

const byte = (v: number) => Math.round(clamp01(v) * 255);
const short = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);

export function buildGeometry(s: Skin, sleeve: Sleeve | null, under = Infinity) {
  const per = s.count + (sleeve?.count ?? 0), n = per * 2, Z = s.pos;
  const F = new Float32Array(n * 8), B = new Uint8Array(n * 16), M = s.morph ? new Int16Array(n * 12) : null;
  const put = (o: number, side: number, src: { pos: Float32Array; nrm: Float32Array; uv: Float32Array; bones: Uint8Array; weights: Float32Array }, i: number, mask: Float32Array, cloth: number) => {
    const k = side ? 1 : -1, f = o * 8, b = o * 16;
    F[f] = src.pos[i * 3] * k; F[f + 1] = src.pos[i * 3 + 1]; F[f + 2] = src.pos[i * 3 + 2];
    F[f + 3] = src.nrm[i * 3] * k; F[f + 4] = src.nrm[i * 3 + 1]; F[f + 5] = src.nrm[i * 3 + 2];
    F[f + 6] = cloth && !side ? src.uv[i * 2] + 0.137 : src.uv[i * 2]; F[f + 7] = src.uv[i * 2 + 1];
    let sum = 0;
    for (let c = 0; c < 4; c++) {
      B[b + c] = src.bones[i * 4 + c] + side * PER + (cloth ? 64 : 0);
      const w = byte(src.weights[i * 4 + c]); B[b + 4 + c] = w; sum += w;
      B[b + 8 + c] = byte(mask[i * 4 + c]);
    }
    B[b + 12] = cloth ? 0 : byte(s.flush[i]);
    for (let c = 0; c < 2; c++) B[b + 13 + c] = byte(cloth ? 0.5 : s.form[i * 2 + c] ?? 0.5);
    B[b + 4] = Math.max(0, Math.min(255, B[b + 4] + 255 - sum));
  };
  const idx: number[] = [];
  const hidden = sleeve ? sleeve.end + 0.05 : under;
  for (const side of [0, 1]) {
    const base = side * per;
    for (let i = 0; i < s.count; i++) {
      put(base + i, side, s, i, s.mask, 0);
      if (M) for (let c = 0; c < 12; c++) {
        const v = s.morph![i * 12 + c] * (c % 3 === 0 && !side ? -1 : 1);
        M[(base + i) * 12 + c] = short(v / (c % 6 < 3 ? MORPH : 2));
      }
    }
    const tri = (I: Uint32Array, off: number, cut: boolean) => {
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2];
        if (cut && Math.min(Z[a * 3 + 2], Z[b * 3 + 2], Z[c * 3 + 2]) > hidden) continue;
        if (side) idx.push(off + a, off + b, off + c); else idx.push(off + a, off + c, off + b);
      }
    };
    tri(s.index, base, true);
    if (sleeve) {
      for (let i = 0; i < sleeve.count; i++) put(base + s.count + i, side, sleeve, i, sleeve.info, 1);
      tri(sleeve.index, base + s.count, false);
    }
  }
  const g = new THREE.BufferGeometry();
  const fb = new THREE.InterleavedBuffer(F, 8), bb = new THREE.InterleavedBuffer(B, 16);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(fb, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(fb, 3, 3));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(fb, 2, 6));
  g.setAttribute('aBones', new THREE.InterleavedBufferAttribute(bb, 4, 0, true));
  g.setAttribute('aWeights', new THREE.InterleavedBufferAttribute(bb, 4, 4, true));
  g.setAttribute('aMask', new THREE.InterleavedBufferAttribute(bb, 4, 8, true));
  g.setAttribute('aFlush', new THREE.InterleavedBufferAttribute(bb, 4, 12, true));
  if (M) {
    const mb = new THREE.InterleavedBuffer(M, 12);
    for (let i = 0; i < 3; i++) g.setAttribute(`aMorph${i}`, new THREE.InterleavedBufferAttribute(mb, 4, i * 4, true));
  }
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(idx) : Uint32Array.from(idx), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2));
  return g;
}
