
import * as THREE from 'three/webgpu';
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry } from './assets.ts';
import { away, canGoAway } from './away.ts';
import type { Demand } from './texel-fit.ts';

type Obj = Record<string, any>;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

const WORTH = 20000;
const PATIENCE = 8000;
const TURN = 4;

interface Copy { array: THREE.TypedArray; size: number; norm: boolean; stride?: number; offset?: number }
export interface TexelJob { json: Obj; entry: AssetEntry; files: string[]; attrs: [number, Copy][] }

const pause = () => new Promise<void>((r) => setTimeout(r, 0));
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v : []);

function wanted(g: Obj) {
  const ids = new Set<number>();
  let tris = 0;
  for (const m of list(g.meshes)) for (const p of list(m?.primitives)) {
    const A: Obj = p?.attributes ?? {};
    if (p?.material === undefined || A.POSITION === undefined) continue;
    ids.add(A.POSITION);
    if (p.indices !== undefined) ids.add(p.indices);
    for (const k in A) if (k.startsWith('TEXCOORD_')) ids.add(A[k]);
    tris += (Number(g.accessors?.[p.indices ?? A.POSITION]?.count) || 0) / 3;
  }
  for (const n of list(g.nodes)) for (const i of Object.values(n?.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {})) ids.add(i as number);
  return { ids: [...ids], tris };
}

export async function measureAway(parser: GLTFParser, e: AssetEntry, files: string[]): Promise<(Demand | null)[] | null> {
  if (!canGoAway()) return null;
  try {
    const g = parser.json as Obj, { ids, tris } = wanted(g);
    if (tris < WORTH) return null;
    const got = await Promise.all(ids.map((i) => parser.getDependency('accessor', i) as Promise<Attr>));
    const where = new Map<THREE.TypedArray, number>();
    let size = 0;
    for (const a of got) {
      const arr = a.array as THREE.TypedArray;
      if (!ArrayBuffer.isView(arr) || (a as unknown as { isFloat16BufferAttribute?: boolean }).isFloat16BufferAttribute) return null;
      if (!where.has(arr)) { where.set(arr, size); size += (arr.byteLength + 7) & ~7; }
    }
    const buffer = new ArrayBuffer(size), bytes = new Uint8Array(buffer), copies = new Map<THREE.TypedArray, THREE.TypedArray>();
    let since = performance.now();
    for (const [arr, at] of where) {
      if (performance.now() - since > TURN) { await pause(); since = performance.now(); }
      bytes.set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), at);
      copies.set(arr, new (arr.constructor as Float32ArrayConstructor)(buffer, at, arr.length));
    }
    const attrs = got.map((a, k): [number, Copy] => {
      const ib = a as THREE.InterleavedBufferAttribute, array = copies.get(a.array as THREE.TypedArray)!;
      return [ids[k], { array, size: a.itemSize, norm: a.normalized, ...(ib.isInterleavedBufferAttribute && { stride: ib.data.stride, offset: ib.offset }) }];
    });
    const { scenes, nodes, meshes, materials, textures, images } = g, x = (e.extra ?? {}) as Obj;
    const job: TexelJob = {
      json: { scenes, nodes, meshes, materials, textures, images },
      entry: { id: e.id, maps: e.maps, lods: e.lods?.map((l) => ({ maps: l.maps })), extra: { hifi: x.hifi, placement: x.placement, collision: x.collision, floors: x.floors, rooms: x.rooms } } as unknown as AssetEntry,
      files, attrs,
    };
    return await away<TexelJob, (Demand | null)[]>(() => new Worker(new URL('./texel-worker.ts', import.meta.url), { type: 'module' }), job, `textures of ${e.id}`, PATIENCE, [buffer]);
  } catch { return null; }
}

export function parserOf({ json, attrs }: TexelJob): GLTFParser {
  const all = new Map<number, Attr>(attrs.map(([i, c]) => [i, c.stride === undefined
    ? new THREE.BufferAttribute(c.array, c.size, c.norm)
    : new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(c.array, c.stride), c.size, c.offset!, c.norm)]));
  return {
    json,
    getDependency: (_: string, i: number) => { const a = all.get(i); return a ? Promise.resolve(a) : Promise.reject(new Error(`accessor ${i} missing`)); },
  } as unknown as GLTFParser;
}
