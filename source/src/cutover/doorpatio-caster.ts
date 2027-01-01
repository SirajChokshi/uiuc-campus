

import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Any } from './api.ts';

export interface Caster { pos: Float32Array; idx: Uint32Array;   push: number }
type Read = (path: string) => Promise<ArrayBuffer>;
type Pick = 'solid' | 'cast' | 'proxy';

const HEAVY = 25000;
const MOST = 120000;

const isCollider = (n: string) => /^(collider|collision)/i.test(n);
const isShadowNode = (n: string) => /^(shadow(proxy|_proxy)?([_\s.0-9]|$))/i.test(n);
const isNoShadow = (n: string) => /^no_?shadow/i.test(n);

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

const local = (t?: ArrayLike<number>, r?: ArrayLike<number>, s?: ArrayLike<number>, k = 0) => new Matrix4().compose(
  t ? new Vector3().fromArray(t, k * 3) : new Vector3(), r ? new Quaternion().fromArray(r, k * 4) : new Quaternion(), s ? new Vector3().fromArray(s, k * 3) : new Vector3(1, 1, 1));

export async function shapeIn(path: string, read: Read, pick: Pick): Promise<{ pos: Float32Array; idx: Uint32Array } | null> {
  const data = await read(path), head = new DataView(data);
  let doc: Any, bin: ArrayBuffer | null = null;
  if (data.byteLength >= 20 && head.getUint32(0, true) === 0x46546c67) {
    const len = head.getUint32(12, true), at = 20 + len;
    doc = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, len)));
    if (at + 8 <= data.byteLength && head.getUint32(at + 4, true) === 0x004e4942) bin = data.slice(at + 8, at + 8 + head.getUint32(at, true));
  } else doc = JSON.parse(new TextDecoder().decode(data));
  if (doc.extensionsRequired?.some((x: string) => /draco|meshopt/i.test(x)) || doc.accessors?.some((a: Any) => a.sparse)) return null;

  const parts: { p: Any; at: Matrix4 }[] = [];
  const walk = (i: number, up: Matrix4, inside: boolean) => {
    const n = doc.nodes?.[i];
    if (!n) return;
    const name: string = n.name ?? '', mesh = n.mesh === undefined ? null : doc.meshes?.[n.mesh];
    if (pick === 'cast' && (isCollider(name) || isNoShadow(name) || isShadowNode(name))) return;
    inside ||= isShadowNode(name);
    const m = up.clone().multiply(n.matrix ? new Matrix4().fromArray(n.matrix) : local(n.translation, n.rotation, n.scale));
    if (mesh && (pick !== 'proxy' || inside)) for (const p of mesh.primitives as Any[]) {
      if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION === undefined) continue;
      const mat = p.material === undefined ? null : doc.materials?.[p.material];
      if (pick === 'cast' && mat && (mat.alphaMode === 'BLEND' || mat.alphaMode === 'MASK' || mat.extensions?.KHR_materials_transmission)) continue;
      parts.push({ p: { ...p, inst: n.extensions?.EXT_mesh_gpu_instancing?.attributes }, at: m });
    }
    for (const c of n.children ?? []) walk(c, m, inside);
  };
  for (const i of doc.scenes?.[doc.scene ?? 0]?.nodes ?? []) walk(i, new Matrix4(), false);
  if (!parts.length) return { pos: new Float32Array(0), idx: new Uint32Array(0) };

  const views = await Promise.all((doc.buffers ?? []).map(async (b: Any) => {
    const buf = !b.uri ? bin : b.uri.startsWith('data:') ? await (await fetch(b.uri)).arrayBuffer() : await read(resolve(path, b.uri));
    return buf && new DataView(buf);
  }));
  const get = (i: number): Float64Array => {
    const a = doc.accessors[i], n = SIZE[a.type], [bytes, f, scale] = COMP[a.componentType], bv = a.bufferView === undefined ? null : doc.bufferViews[a.bufferView];
    const out = new Float64Array(a.count * n), v: DataView | null = bv && views[bv.buffer];
    if (!v) return out;
    const stride = bv.byteStride || bytes * n, o = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), k = a.normalized && scale ? 1 / scale : 1;
    for (let j = 0; j < a.count; j++) for (let c = 0; c < n; c++) out[j * n + c] = f(v, o + j * stride + c * bytes) * k;
    return out;
  };

  const chunks: { P: Float64Array; I: Float64Array | null; m: Matrix4 }[] = [];
  for (const { p, at } of parts) {
    const P = get(p.attributes.POSITION), I = p.indices === undefined ? null : get(p.indices), q = p.inst;
    if (!q) { chunks.push({ P, I, m: at }); continue; }
    const of = (k: string) => (q[k] === undefined ? undefined : get(q[k])), T = of('TRANSLATION'), R = of('ROTATION'), S = of('SCALE');
    const count = doc.accessors[Object.values(q)[0] as number].count;
    for (let k = 0; k < count; k++) chunks.push({ P, I, m: at.clone().multiply(local(T, R, S, k)) });
  }
  const pos = new Float32Array(chunks.reduce((n, c) => n + c.P.length, 0));
  const idx = new Uint32Array(chunks.reduce((n, c) => n + (c.I ? c.I.length : c.P.length / 3), 0));
  let nv = 0, ni = 0;
  const v = new Vector3();
  for (const { P, I, m } of chunks) {
    const count = P.length / 3, n = I ? I.length : count;
    for (let j = 0; j < count; j++) {
      v.fromArray(P, j * 3).applyMatrix4(m);
      if (!Number.isFinite(v.x + v.y + v.z)) v.set(0, 0, 0);
      v.toArray(pos, (nv + j) * 3);
    }
    for (let j = 0; j + 2 < n; j += 3) {
      const a = I ? I[j] : j, b = I ? I[j + 1] : j + 1, c = I ? I[j + 2] : j + 2;
      if (a === b || b === c || a === c || a >= count || b >= count || c >= count) continue;
      idx[ni++] = nv + a; idx[ni++] = nv + b; idx[ni++] = nv + c;
    }
    nv += count;
  }
  return { pos, idx: ni === idx.length ? idx : idx.slice(0, ni) };
}

export async function casterOf(e: Any, read: Read, open: <T>(path: string, load: (at: string, read: Read) => Promise<T>) => Promise<T> = (p, f) => f(p, read)): Promise<Caster | null> {
  const spec = e?.extra?.hero, o = spec?.origin, mode = spec?.shadow ?? 'auto';
  if (!Array.isArray(o) || o.length < 3 || !o.every(Number.isFinite) || mode === 'none') return null;
  const seen = new Set<number>();
  let lods: Any[] = (Array.isArray(e.lods) ? e.lods : []).filter((l: Any) => typeof l?.path === 'string' && l.path && Number.isFinite(l.level))
    .sort((a: Any, b: Any) => a.level - b.level).filter((l: Any) => !seen.has(l.level) && !!seen.add(l.level));
  if (!lods.length) lods = [{ level: 0, path: e.path }];
  const fine = lods[0].triangles > 0 ? lods[0].triangles : Infinity;
  const take = async (path: string, pick: Pick, push: number): Promise<Caster | null> => {
    const s = await open(path, (at, get) => shapeIn(at, get, pick));
    if (!s?.idx.length) return null;
    for (let i = 0; i < s.pos.length; i++) s.pos[i] += o[i % 3];
    return { ...s, push };
  };
  if (mode === 'auto' && e.maps?.shadow) {
    const c = await take(e.maps.shadow, 'solid', 0.3).catch(() => null);
    if (c) return c;
  } else if (mode !== 'self' && lods.length > 1 && (mode !== 'auto' || fine >= HEAVY)) {
    const c = await take(lods[1].path, 'cast', 0.3);
    if (c && c.idx.length / 3 < fine) return c;
  }
  const l = lods.find((q) => !(q.triangles > MOST));
  if (!l) return null;
  if (mode === 'auto' && !e.maps?.shadow) {
    const c = await take(l.path, 'proxy', 0.25);
    if (c) return c;
  }
  return take(l.path, 'cast', 0);
}
