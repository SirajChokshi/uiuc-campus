import * as THREE from 'three/webgpu';
import type { Body } from '../body.ts';
import { leanMesh } from '../crowds/generated.ts';
import { Shape, buildMesh, type MeshData } from '../mesh.ts';
import { swapMesh } from '../swap.ts';

const LAYOUT: [string, Exclude<keyof MeshData, 'index' | 'parts'>, number][] = [['position', 'pos', 3], ['normal', 'nrm', 3], ['aSkin', 'skin', 4], ['aInfo', 'info', 4],
  ['aFem', 'fem', 3], ['aHeavy', 'heavy', 3], ['aCloth', 'cloth', 3], ['aMusc', 'musc', 3]];
const STRIDE = LAYOUT.reduce((s, l) => s + l[2], 0);

export type Swapped = ReturnType<typeof swapMesh>;
interface Packed { arr: Float32Array; index: Uint32Array; parts: MeshData['parts'] }
export interface Ask { body: Body; crowd: number }
export type Made = { one: Packed } | { crowd: number; mesh: Packed; table: Swapped['table']; height: number };

const laid = new WeakMap<MeshData, Float32Array>();

function pack(d: MeshData): Packed {
  const count = d.pos.length / 3, arr = new Float32Array(count * STRIDE);
  let off = 0;
  for (const [, k, n] of LAYOUT) {
    const a = d[k];
    for (let i = 0; i < count; i++) for (let c = 0; c < n; c++) arr[i * STRIDE + off + c] = a[i * n + c];
    off += n;
  }
  return { arr, index: Uint32Array.from(d.index), parts: d.parts };
}

export function unpack(p: Packed): MeshData {
  const d = { index: Array.from(p.index), parts: p.parts } as MeshData;
  laid.set(d, p.arr);
  return d;
}

export function laidOut(d: MeshData, g: () => THREE.BufferGeometry) {
  const arr = laid.get(d);
  if (!arr) return undefined;
  laid.delete(d);
  const geo = g(), buf = new THREE.InterleavedBuffer(arr, STRIDE);
  let off = 0;
  for (const [name, , n] of LAYOUT) { geo.setAttribute(name, new THREE.InterleavedBufferAttribute(buf, n, off)); off += n; }
  geo.setIndex(d.index); geo.userData.shared = true;
  return geo;
}

const moved = (p: Packed) => [p.arr.buffer, p.index.buffer] as ArrayBuffer[];

export function* make({ body, crowd }: Ask): Generator<[Made, ArrayBuffer[]]> {
  const S = new Shape(body), one = pack(buildMesh(S, 0));
  yield [{ one }, moved(one)];
  if (crowd !== 0 && crowd !== 3) return;
  const s = swapMesh(crowd === 3 ? leanMesh(S, body) : buildMesh(S, 0, false)), mesh = pack(s.mesh);
  yield [{ crowd, mesh, table: s.table, height: s.height }, [...moved(mesh), s.table.buffer as ArrayBuffer]];
}
