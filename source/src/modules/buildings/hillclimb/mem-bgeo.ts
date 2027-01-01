import * as THREE from 'three/webgpu';
import type { Run } from '../../../core/insets.ts';
import type { CastRun } from '../casters.ts';
import { holdsHost } from '../realism/fvl/bold-light/hosts.ts';
import { attachWear } from '../realism/weathering.ts';
import type { Owned, Packed, Slice } from '../scene.ts';

export type Indices = Uint16Array | Uint32Array;

const NARROW = 0xffff;

export const indicesFor = (n: number, nv: number): Indices => (nv <= NARROW ? new Uint16Array(n) : new Uint32Array(n));

export function narrow(idx: Indices, nv: number): Indices {
  if (nv > NARROW || idx instanceof Uint16Array) return idx;
  const out = new Uint16Array(idx.length);
  out.set(idx);
  return out;
}

const twins = new WeakMap<THREE.BufferAttribute, THREE.BufferAttribute>();
const parted = new WeakMap<THREE.BufferAttribute, THREE.BufferAttribute>();

export function compactIndices(mesh: THREE.Mesh, slices: Owned, cast: CastRun[], runs: readonly Run[] | undefined): CastRun[] {
  const g = mesh.geometry, own = g.index!, src = own.array as Indices;
  const caster = mesh.children.find((c) => c.name === 'caster') as THREE.Mesh | undefined, twin = caster?.geometry.index;
  if (!caster || !twin) { own.array = narrow(src, g.attributes.position.count); return cast; }
  const nv = Math.max(g.attributes.position.count, caster.geometry.attributes.position.count);
  const list = narrow(twin.array as Indices, nv);
  twin.array = list;
  if (!alike(src, list, slices, cast, runs ?? [])) { own.array = narrow(src, nv); return cast; }
  own.array = list.subarray(0, src.length);
  twins.set(own, twin);
  return cast.filter((c) => c.run.start >= src.length);
}

function alike(src: Indices, list: Indices, slices: Owned, cast: CastRun[], runs: readonly Run[]) {
  const n = src.length;
  if (!n || list.length < n) return false;
  let last = 0;
  for (const [, s] of slices) {
    if (s.end === s.start) continue;
    if (s.start < last) return false;
    last = s.end;
    const c = s.cast?.[0];
    if (!c || c.start !== s.start || c.end !== s.end) return false;
  }
  const head = cast.filter((c) => c.run.start < n);
  let followed = 0;
  for (const r of runs) {
    const s = slices.find(([, q]) => q.start <= r.start && r.end <= q.end)?.[1];
    if (!s) continue;
    if (!head.some((c) => c.run.cut === r.cut && c.run.start === r.start && c.run.end === r.end && c.s === s.cast![0])) return false;
    followed++;
  }
  return followed === head.length;
}

export function echo(attr: THREE.BufferAttribute, start: number, end: number) {
  const twin = twins.get(attr);
  if (twin) { twin.addUpdateRange(start, end - start); twin.needsUpdate = true; }
}

export function mirrored(s: Slice, c: Slice) {
  if (c.start !== s.start || twins.get(s.attr) !== c.attr) return false;
  c.saved = s.saved;
  return true;
}

export function part(attr: THREE.BufferAttribute) {
  const twin = twins.get(attr);
  if (!twin) return;
  twin.array = (twin.array as Indices).slice();
  twins.delete(attr);
  parted.set(attr, twin);
}

export function partedTwin(s: Slice) {
  const twin = parted.get(s.attr), c = s.cast?.[0];
  return twin && c?.attr === twin && c.start === s.start ? c : undefined;
}

interface GpuBuffer { destroy(): void }
interface Owner {
  backend: { isWebGPUBackend?: boolean; has(b: THREE.InterleavedBuffer): boolean; get(b: THREE.InterleavedBuffer): { buffer?: GpuBuffer }; delete?(b: THREE.InterleavedBuffer): void; createAttribute?(b: THREE.InterleavedBuffer): void };
  _geometries?: { has(g: THREE.BufferGeometry): boolean; initGeometry?(g: THREE.BufferGeometry): void; updateAttribute?(b: THREE.InterleavedBuffer, type: number): void };
}
const VERTEX = 1, WEAR = ['aWear', 'aWear2'];
const LEAST = 1 << 15;
const NOTHING = new Int16Array(0), KEPT: GpuBuffer = { destroy() {} };
type Wear = (g: THREE.BufferGeometry, spans?: Packed['spans']) => void;
let shared: Wear = (g) => attachWear(g);
export const shareWear = (r: THREE.WebGPURenderer | undefined) => { shared = evenWear(r); };
export const farWear = () => shared;

export function evenWear(renderer: THREE.WebGPURenderer | undefined): Wear {
  const r = renderer as unknown as Owner | undefined, G = r?._geometries, be = r?.backend;
  if (!be?.isWebGPUBackend || typeof be.get !== 'function' || typeof be.delete !== 'function' || typeof be.createAttribute !== 'function' || typeof G?.initGeometry !== 'function' || typeof G.updateAttribute !== 'function') return (g) => attachWear(g);
  const upload = G.updateAttribute.bind(G), init = G.initGeometry.bind(G);
  const users = new Set<THREE.InterleavedBuffer>();
  let gpu: GpuBuffer | undefined, room = 0;

  const even = (n: number) => {
    const tmp = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(0), 3);
    (at as { count: number }).count = n;
    tmp.setAttribute('position', at);
    attachWear(tmp);
    return tmp;
  };
  const grow = (n: number) => {
    const size = Math.max(LEAST, Math.ceil(n * 1.5)), b = (even(size).attributes.aWear as THREE.InterleavedBufferAttribute).data;
    be.createAttribute!(b);
    const next = be.get(b).buffer;
    be.delete!(b);
    if (!next) return false;
    for (const u of users) if (be.has(u)) be.get(u).buffer = next;
    gpu?.destroy();
    gpu = next; room = size;
    return true;
  };

  return (g, spans) => {
    const n = g.attributes.position.count, one = even(1);
    const like = (one.attributes.aWear as THREE.InterleavedBufferAttribute | undefined)?.data;
    if (!like) return;
    if (!n || G.has(g) || (spans && holdsHost(spans)) || (n > room && !grow(n))) { attachWear(g); return; }
    const b = new THREE.InterleavedBuffer(NOTHING, like.stride);
    (b as { count: number }).count = n;
    for (const name of WEAR) {
      const a = one.attributes[name] as THREE.InterleavedBufferAttribute;
      g.setAttribute(name, new THREE.InterleavedBufferAttribute(b, a.itemSize, a.offset, a.normalized));
    }
    users.add(b);
    const end = () => {
      g.removeEventListener('dispose', end);
      if (be.has(b)) be.get(b).buffer = KEPT;
      users.delete(b);
    };
    g.addEventListener('dispose', end);
    init(g);
    be.get(b).buffer = gpu;
    upload(b, VERTEX);
  };
}
