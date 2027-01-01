import * as THREE from 'three/webgpu';
import { place, writeFloats } from './bake.ts';

export interface Soup { pos: Float32Array; idx: Uint32Array }
export interface Anchor { name: string; at: [number, number, number]; yaw: number; extras: Record<string, unknown> }
export interface Shape extends Soup { anchors: Anchor[] }
type Read = (path: string) => Promise<ArrayBuffer>;

interface Acc { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; sparse?: unknown }
interface Mat { name?: string; alphaMode?: string; extensions?: Record<string, unknown> }
interface GNode { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; extras?: Record<string, unknown>; extensions?: Record<string, { attributes?: Record<string, number> }> }
interface Doc {
  extensionsRequired?: string[]; scene?: number; scenes?: { nodes?: number[] }[]; nodes?: GNode[];
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; extensions?: Record<string, unknown> }[] }[];
  materials?: Mat[]; accessors?: Acc[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: Record<string, unknown> }[];
  buffers?: { uri?: string; byteLength: number }[];
}

export const isCollider = (n = '') => /^(collider|collision)/i.test(n);
export const isShadowNode = (n = '') => /^(shadow(proxy|_proxy)?([_\s.0-9]|$))/i.test(n);
export const isNoShadow = (n = '') => /^no_?shadow/i.test(n);

const COMP: Record<number, [number, (v: DataView, o: number) => number, number]> = {
  5120: [1, (v, o) => v.getInt8(o), 127], 5121: [1, (v, o) => v.getUint8(o), 255], 5122: [2, (v, o) => v.getInt16(o, true), 32767],
  5123: [2, (v, o) => v.getUint16(o, true), 65535], 5125: [4, (v, o) => v.getUint32(o, true), 0], 5126: [4, (v, o) => v.getFloat32(o, true), 0],
};
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function resolve(file: string, uri: string) {
  const parts = file.split('/').slice(0, -1);
  for (const p of decodeURIComponent(uri).split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return parts.join('/');
}

export async function readShape(path: string, read: Read, mode: 'solid' | 'cast'): Promise<Shape | null> {
  const data = await read(path), head = new DataView(data);
  let doc: Doc, bin: ArrayBuffer | null = null;
  if (data.byteLength >= 20 && head.getUint32(0, true) === 0x46546c67) {
    const len = head.getUint32(12, true);
    doc = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, len)));
    const at = 20 + len;
    if (at + 8 <= data.byteLength && head.getUint32(at + 4, true) === 0x004e4942) bin = data.slice(at + 8, at + 8 + head.getUint32(at, true));
  } else doc = JSON.parse(new TextDecoder().decode(data));
  if (doc.extensionsRequired?.some((x) => /draco|meshopt/i.test(x)) || doc.accessors?.some((a) => a.sparse)) return null;
  const bufs = await Promise.all((doc.buffers ?? []).map(async (b) => {
    if (!b.uri) return bin;
    if (b.uri.startsWith('data:')) return (await fetch(b.uri)).arrayBuffer();
    return read(resolve(path, b.uri));
  }));
  const views = bufs.map((b) => (b ? new DataView(b) : null));
  const cache = new Map<number, Float64Array>();
  const get = (i: number) => {
    let out = cache.get(i);
    if (out) return out;
    const a = doc.accessors![i], n = SIZE[a.type], [bytes, f, scale] = COMP[a.componentType], bv = a.bufferView === undefined ? undefined : doc.bufferViews![a.bufferView];
    out = new Float64Array(a.count * n);
    const v = bv && views[bv.buffer];
    if (bv && v) {
      const stride = bv.byteStride || bytes * n, o = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), k = a.normalized && scale ? 1 / scale : 1;
      for (let j = 0; j < a.count; j++) for (let c = 0; c < n; c++) out[j * n + c] = f(v, o + j * stride + c * bytes) * k;
    }
    cache.set(i, out);
    return out;
  };

  const chunks: { p: Float64Array; i: ArrayLike<number> | null; m: THREE.Matrix4 }[] = [], anchors: Anchor[] = [];
  const nodes = doc.nodes ?? [];
  const walk = (i: number, parent: THREE.Matrix4, skip: boolean) => {
    const n = nodes[i];
    if (!n) return;
    const local = n.matrix ? new THREE.Matrix4().fromArray(n.matrix) : new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation ?? [0, 0, 0]) as [number, number, number]), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1]) as [number, number, number, number]), new THREE.Vector3(...(n.scale ?? [1, 1, 1]) as [number, number, number]));
    const m = parent.clone().multiply(local), name = n.name ?? '';
    if (name.startsWith('anchor_')) {
      const e = m.elements;
      anchors.push({ name, at: [e[12], e[13], e[14]], yaw: Math.atan2(e[8], e[10]), extras: n.extras ?? {} });
    }
    skip ||= mode === 'cast' && (isCollider(name) || isNoShadow(name) || isShadowNode(name));
    const mesh = n.mesh === undefined || skip ? undefined : doc.meshes?.[n.mesh];
    if (mesh) {
      const inst = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
      const places: THREE.Matrix4[] = [];
      if (inst) {
        const T = inst.TRANSLATION !== undefined ? get(inst.TRANSLATION) : null, R = inst.ROTATION !== undefined ? get(inst.ROTATION) : null, S = inst.SCALE !== undefined ? get(inst.SCALE) : null;
        const count = doc.accessors![Object.values(inst)[0]].count;
        for (let k = 0; k < count; k++) places.push(m.clone().multiply(new THREE.Matrix4().compose(T ? new THREE.Vector3().fromArray(T, k * 3) : new THREE.Vector3(), R ? new THREE.Quaternion().fromArray(R, k * 4) : new THREE.Quaternion(), S ? new THREE.Vector3().fromArray(S, k * 3) : new THREE.Vector3(1, 1, 1))));
      } else places.push(m);
      for (const p of mesh.primitives) {
        if ((p.mode ?? 4) !== 4 || p.attributes.POSITION === undefined) continue;
        const mat = p.material === undefined ? undefined : doc.materials?.[p.material];
        if (mode === 'cast' && mat && (mat.alphaMode === 'BLEND' || mat.extensions?.KHR_materials_transmission)) continue;
        if (mode === 'cast' && mat?.alphaMode === 'MASK') continue;
        const pos = get(p.attributes.POSITION), idx = p.indices === undefined ? null : get(p.indices);
        for (const q of places) chunks.push({ p: pos, i: idx, m: q });
      }
    }
    for (const c of n.children ?? []) walk(c, m, skip);
  };
  for (const i of (doc.scenes?.[doc.scene ?? 0]?.nodes ?? [])) walk(i, new THREE.Matrix4(), false);
  return { ...soup(chunks), anchors };
}

export function soup(chunks: { p: ArrayLike<number>; i: ArrayLike<number> | null; m?: THREE.Matrix4 }[]): Soup {
  let nv = 0, ni = 0;
  for (const c of chunks) { nv += c.p.length / 3; ni += Math.floor((c.i ? c.i.length : c.p.length / 3) / 3) * 3; }
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0, clean = true;
  for (const c of chunks) {
    const count = c.p.length / 3, flip = !!c.m && c.m.determinant() < 0, P = c.p, e = c.m?.elements, top = ov + count;
    if (c.m && P instanceof Float32Array) { pos.set(P, ov * 3); place(pos, ov * 3, count, c.m); }
    else if (e) {
      const e0 = e[0], e1 = e[1], e2 = e[2], e3 = e[3], e4 = e[4], e5 = e[5], e6 = e[6], e7 = e[7], e8 = e[8], e9 = e[9], e10 = e[10], e11 = e[11], e12 = e[12], e13 = e[13], e14 = e[14], e15 = e[15];
      for (let j = 0, o = ov * 3; j < count * 3; j += 3, o += 3) {
        const x = P[j], y = P[j + 1], z = P[j + 2], w = 1 / (e3 * x + e7 * y + e11 * z + e15);
        pos[o] = (e0 * x + e4 * y + e8 * z + e12) * w; pos[o + 1] = (e1 * x + e5 * y + e9 * z + e13) * w; pos[o + 2] = (e2 * x + e6 * y + e10 * z + e14) * w;
      }
    } else for (let j = 0; j < count * 3; j++) pos[ov * 3 + j] = P[j];
    let sum = 0;
    for (let j = ov * 3, end = top * 3; j < end; j++) sum += pos[j];
    const sound = Number.isFinite(sum), I = c.i, n = I ? I.length : count;
    clean &&= sound;
    if (sound && !flip && I instanceof Uint16Array) {
      for (let j = 0; j + 2 < n; j += 3) {
        const a = I[j], b = I[j + 1], d = I[j + 2];
        if (a === b || b === d || a === d || a >= count || b >= count || d >= count) continue;
        idx[oi] = a + ov; idx[oi + 1] = b + ov; idx[oi + 2] = d + ov; oi += 3;
      }
      ov += count; continue;
    }
    for (let j = 0; j + 2 < n; j += 3) {
      const a = ov + (I ? I[j] : j), b = ov + (I ? I[j + 1] : j + 1), d = ov + (I ? I[j + 2] : j + 2);
      if (a === b || b === d || a === d || a >= top || b >= top || d >= top) continue;
      if ((!sound || !clean) && (!finite(pos, a) || !finite(pos, b) || !finite(pos, d))) continue;
      idx[oi++] = a; idx[oi++] = flip ? d : b; idx[oi++] = flip ? b : d;
    }
    ov += count;
  }
  if (!clean) for (let j = 0; j < pos.length; j++) if (!Number.isFinite(pos[j])) pos[j] = 0;
  return { pos, idx: oi === idx.length ? idx : idx.slice(0, oi) };
}
const finite = (p: Float32Array, i: number) => Number.isFinite(p[i * 3] + p[i * 3 + 1] + p[i * 3 + 2]);

export function shapeOf(root: THREE.Object3D, keep: (m: THREE.Mesh) => boolean): Soup {
  root.updateMatrixWorld(true);
  const chunks: { p: Float32Array; i: ArrayLike<number> | null; m: THREE.Matrix4 }[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh || !mesh.geometry?.attributes.position || !keep(mesh)) return;
    const a = mesh.geometry.attributes.position as THREE.BufferAttribute;
    let p = a.array as Float32Array;
    if (!(a.isBufferAttribute && p instanceof Float32Array && a.itemSize === 3 && p.length === a.count * 3)) writeFloats(a, 3, (p = new Float32Array(a.count * 3)), 0);
    const i = mesh.geometry.index ? (mesh.geometry.index.array as ArrayLike<number>) : null;
    if (mesh.isInstancedMesh) for (let k = 0; k < mesh.count; k++) { const m = new THREE.Matrix4(); mesh.getMatrixAt(k, m); chunks.push({ p, i, m: m.premultiply(mesh.matrixWorld) }); }
    else chunks.push({ p, i, m: mesh.matrixWorld.clone() });
  });
  return soup(chunks);
}

export function anchorsOf(root: THREE.Object3D): Anchor[] {
  const out: Anchor[] = [], p = new THREE.Vector3(), d = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.name.startsWith('anchor_')) return;
    o.getWorldPosition(p); d.set(0, 0, -1).transformDirection(o.matrixWorld);
    out.push({ name: o.name, at: [p.x, p.y, p.z], yaw: Math.atan2(-d.x, -d.z), extras: o.userData ?? {} });
  });
  return out;
}

export function boxOf(pos: Float32Array) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
  }
  return new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
}
