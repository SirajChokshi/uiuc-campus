import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { carving, type Carve } from '../carve.ts';
import type { Wide } from './walkin-dh-ground-slot.ts';

export const WIDE = /^(world\.(ground|solid|trails|infra|roadwear|decals|bank)|nature:planting:mulch|streetlife\.(slabs|contact))/;

export const widen = <C extends Carve | null>(C: C): C & Wide | Extract<C, null> => { if (C) (C as Wide).wide = WIDE; return C as C & Wide; };

type Draw = (ctx: Ctx, C: Carve) => () => void;
interface Held { C: Carve }
const scenes = new WeakMap<object, { held: Held[]; end: (() => void) | null }>();

export function join(ctx: Ctx, C: Carve, draw: Draw): () => void {
  let S = scenes.get(ctx.scene);
  if (!S) scenes.set(ctx.scene, (S = { held: [], end: null }));
  const s = S, me = { C };
  const again = () => {
    s.end?.(); s.end = null;
    const list = [...new Set(s.held.map((h) => h.C))];
    if (!list.length) return;
    if (list.length === 1) { s.end = draw(ctx, list[0]); return; }
    const all = carving(list.flatMap((c) => c.prisms), list.flatMap((c) => c.zones));
    if (all) s.end = draw(ctx, list.some((c) => (c as Wide).wide) ? widen(all) : all);
  };
  s.held.push(me);
  again();
  return () => {
    const i = s.held.indexOf(me);
    if (i < 0) return;
    s.held.splice(i, 1);
    again();
  };
}

type Attrs = [string, THREE.BufferAttribute][];
type Woven = THREE.InterleavedBufferAttribute;

function copy(a: Woven, to: Float32Array) {
  const A = a.data.array, st = a.data.stride, n = a.itemSize;
  for (let i = 0, k = 0; i < a.count; i++) for (let j = 0; j < n; j++) to[k++] = A[i * st + a.offset + j];
}

export function unweave(g: THREE.BufferGeometry) {
  const all = Object.entries(g.attributes) as unknown as [string, Woven][], pos = g.attributes.position as unknown as Woven | undefined;
  if (!pos?.isInterleavedBufferAttribute || pos.itemSize !== 3 || !(pos.data.array instanceof Float32Array)) return null;
  if (!all.every(([, a]) => a.isInterleavedBufferAttribute && a.data === pos.data) || (pos.data as THREE.InstancedInterleavedBuffer).isInstancedInterleavedBuffer) return null;
  all.sort(([a], [b]) => +(b === 'position') - +(a === 'position'));
  const attrs: Attrs = all.map(([name, a]) => { const to = new Float32Array(a.count * a.itemSize); copy(a, to); return [name, new THREE.BufferAttribute(to, a.itemSize)]; });
  return { buf: pos.data, attrs };
}
export function refill(g: THREE.BufferGeometry, attrs: Attrs) {
  for (const [name, t] of attrs) copy(g.attributes[name] as unknown as Woven, t.array as Float32Array);
}
export function reweave(g: THREE.BufferGeometry, attrs: Attrs, data: number[][], n: number) {
  const st = attrs.reduce((s, [, t]) => s + t.itemSize, 0), buf = new THREE.InterleavedBuffer(new Float32Array(n * st), st), A = buf.array;
  let o = 0;
  attrs.forEach(([name, t], k) => {
    const w = t.itemSize, d = data[k];
    for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) A[i * st + o + j] = d[i * w + j];
    g.setAttribute(name, new THREE.InterleavedBufferAttribute(buf, w, o));
    o += w;
  });
}
