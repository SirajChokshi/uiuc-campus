import * as THREE from 'three/webgpu';
import { keepLaid, layAway, type Laid } from '../climb/pose/folds/layout.ts';
import { HEAD, JAW, NB, type Rig } from '../rig.ts';
import type { Layout } from '../kit/layout.ts';
import { fitAway } from '../lanes/mix/fitaway.ts';
import { addSurface, supplyPixels } from '../surface.ts';

export type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Arr = THREE.BufferAttribute['array'];
export interface Sent { array: Arr; size: number; norm: boolean; stride?: number; offset?: number }
export type Px = Uint8ClampedArray | null;
export const NONE = -1, UNSENT = -2;

export interface SentMesh {
  attrs: Record<string, Sent>;
  index: Sent | null;
  map: number[];
  toMesh: Float64Array;
  nm: Float64Array;
  kit?: Layout;
  mat: { name: string; alphaTest: number; transparent: boolean; roughness: number; map: number; roughnessMap: number } | null;
}
export interface Job { M: Float64Array; R: Float64Array; jaw: number; rest: number[]; meshes: SentMesh[]; pixels: Px[]; folds?: boolean }
export interface Posed { pos: Float32Array; nrm: Float32Array; bones: Float32Array; wts: Float32Array; surf?: Float32Array; data?: Record<string, unknown>; folds?: Laid }

export const send = (a: Attr): Sent => {
  const i = a as THREE.InterleavedBufferAttribute;
  return i.isInterleavedBufferAttribute ? { array: i.data.array, size: i.itemSize, norm: i.normalized, stride: i.data.stride, offset: i.offset } : { array: a.array, size: a.itemSize, norm: a.normalized };
};
const take = (s: Sent): Attr => (s.stride === undefined ? new THREE.BufferAttribute(s.array, s.size, s.norm) : new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(s.array, s.stride), s.size, s.offset!, s.norm));
export const flat = (l: { elements: ArrayLike<number> }[], n: number) => { const o = new Float64Array(l.length * n); l.forEach((m, i) => o.set(m.elements, i * n)); return o; };
const m4 = (a: Float64Array) => Array.from({ length: a.length / 16 }, (_, i) => new THREE.Matrix4().fromArray(a, i * 16));
const m3 = (a: Float64Array) => Array.from({ length: a.length / 9 }, (_, i) => new THREE.Matrix3().fromArray(a, i * 9));

function pose(geo: THREE.BufferGeometry, map: number[], toMesh: THREE.Matrix4[], nmj: THREE.Matrix3[], M: THREE.Matrix4[], R: THREE.Matrix3[], jaw: number): Posed {
  const P = geo.attributes.position, N = geo.attributes.normal, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight;
  const n = P.count, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), bones = new Float32Array(n * 4), wts = new Float32Array(n * 4);
  const v = new THREE.Vector3(), nv = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), acc = new Float32Array(NB), pv = new THREE.Vector3(), pn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i); nv.fromBufferAttribute(N, i); acc.fill(0);
    pv.set(0, 0, 0); pn.set(0, 0, 0);
    for (let c = 0; c < 4; c++) {
      const w = SW.getComponent(i, c); if (w <= 0) continue;
      const j = SI.getComponent(i, c), bi = map[j];
      pv.addScaledVector(a.copy(v).applyMatrix4(toMesh[j]).applyMatrix4(M[bi]), w);
      pn.addScaledVector(b.copy(nv).applyMatrix3(nmj[j]).applyMatrix3(R[bi]), w);
      acc[bi] += w;
    }
    pv.toArray(pos, i * 3); pn.normalize().toArray(nrm, i * 3);
    if (acc[JAW] > 0) { acc[HEAD] += acc[JAW] * (1 - jaw); acc[JAW] *= jaw; }
    let sum = 0;
    for (let c = 0; c < 4; c++) {
      let best = 0; for (let q = 1; q < NB; q++) if (acc[q] > acc[best]) best = q;
      bones[i * 4 + c] = best; wts[i * 4 + c] = acc[best]; sum += acc[best]; acc[best] = 0;
    }
    if (sum > 0) for (let c = 0; c < 4; c++) wts[i * 4 + c] /= sum; else wts[i * 4] = 1;
  }
  return { pos, nrm, bones, wts };
}

function fill(out: THREE.BufferGeometry, p: Posed) {
  out.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(p.nrm, 3));
  out.setAttribute('aBones', new THREE.BufferAttribute(p.bones, 4));
  out.setAttribute('aWeights', new THREE.BufferAttribute(p.wts, 4));
}
export function surface(out: THREE.BufferGeometry, p: Posed) {
  out.setAttribute('aSurf', new THREE.BufferAttribute(p.surf!, 4));
  Object.assign(out.userData, p.data);
  keepLaid(out, p.folds);
}

export function run(job: Job): Posed[] {
  try {
    const out = repose(job);
    if (job.meshes.every((s) => s.mat)) fitAway(out.flatMap((p, i) => {
      const s = job.meshes[i];
      return s.mat!.alphaTest > 0 || s.mat!.transparent ? [] : [{ p, index: s.index ? take(s.index) as THREE.BufferAttribute : null, kit: s.kit }];
    }), { rest: Array.from({ length: job.rest.length / 3 }, (_, i) => new THREE.Vector3().fromArray(job.rest, i * 3)) } as Rig);
    return out;
  } finally { supplyPixels(null); }
}

function repose(job: Job): Posed[] {
  const M = m4(job.M), R = m3(job.R), rig = { rest: Array.from({ length: job.rest.length / 3 }, (_, i) => new THREE.Vector3().fromArray(job.rest, i * 3)) } as Rig;
  const maps = job.pixels.map(() => ({}) as THREE.Texture), unsent = {} as THREE.Texture;
  supplyPixels(new Map(maps.map((t, i) => [t, job.pixels[i]])));
  const tex = (i: number) => (i === NONE ? null : maps[i] ?? unsent);
  return job.meshes.map((s) => {
    const src = new THREE.BufferGeometry();
    for (const k in s.attrs) src.setAttribute(k, take(s.attrs[k]));
    if (s.index) src.setIndex(take(s.index) as THREE.BufferAttribute);
    const p = pose(src, s.map, m4(s.toMesh), m3(s.nm), M, R, job.jaw);
    if (s.mat) {
      const out = new THREE.BufferGeometry();
      fill(out, p);
      if (src.attributes.uv) out.setAttribute('uv', src.attributes.uv);
      out.setIndex(src.index);
      addSurface(out, src, { ...s.mat, map: tex(s.mat.map), roughnessMap: tex(s.mat.roughnessMap) } as unknown as THREE.MeshStandardMaterial, rig);
      p.surf = out.attributes.aSurf.array as Float32Array;
      p.data = out.userData;
      if (job.folds) p.folds = layAway(out, rig);
    }
    return p;
  });
}

export const buffers = (l: Posed[]) => l.flatMap((p) => [p.pos, p.nrm, p.bones, p.wts, ...(p.surf ? [p.surf] : []), ...(p.folds ? [p.folds.out] : [])].map((a) => a.buffer as ArrayBuffer));
