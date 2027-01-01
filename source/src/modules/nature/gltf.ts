import type { AssetEntry, Assets } from '../../core/assets.ts';
import { resolveUri } from '../../core/packs.ts';
import { passOn, within } from '../../core/together.ts';
import { passing } from './recover.ts';

export interface LeanPart {
  pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint16Array | Uint32Array;
  col?: Float32Array;
  open?: Float32Array;
  mat: { name: string; cut: boolean; cutoff: number; color: number[]; extras: Record<string, unknown>; image?: string; clamp: [boolean, boolean]; relief?: LeanRelief };
}
export interface LeanRelief { bump?: string; scale: number; ao?: string; aoK?: number; rough?: string; roughK?: number; clamp: [boolean, boolean] }
export interface Outline { min: number[]; max: number[]; tris: number; mat: LeanPart['mat'] }

type Json = any;

export async function fetchFile(assets: Assets, path: string) {
  const r = await assets.fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r;
}

const CT: Record<number, any> = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array };
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3 };

function check(j: Json, i: number, type: string) {
  const a = j.accessors[i], v = j.bufferViews?.[a?.bufferView], C = CT[a?.componentType], n = SIZE[type];
  if (!v || !C || a.type !== type || a.sparse || a.normalized || (type !== 'SCALAR') !== (C === Float32Array)) throw new Error('unsupported accessor');
  return { a, v, C, n };
}

const TINT: Record<number, [any, number]> = { 5126: [Float32Array, 1], 5123: [Uint16Array, 65535], 5121: [Uint8Array, 255] };

function checkTint(j: Json, i: number, count: number) {
  const a = j.accessors[i], v = j.bufferViews?.[a?.bufferView], [C, one] = TINT[a?.componentType] ?? [], n = a?.type === 'VEC4' ? 4 : 3;
  if (!v || !C || a.sparse || a.count !== count || (a.type !== 'VEC3' && a.type !== 'VEC4') || (C === Float32Array) === !!a.normalized) throw new Error('unsupported colour');
  return { a, v, C, one, n };
}

function opennessOf(j: Json, i: number | undefined, count: number, bufs: ArrayBuffer[]) {
  const a = i === undefined ? undefined : j.accessors[i], v = j.bufferViews?.[a?.bufferView], [C, one] = TINT[a?.componentType] ?? [];
  if (!v || !C || a.sparse || a.count !== count || a.type !== 'SCALAR' || (C === Float32Array) === !!a.normalized) return undefined;
  const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), buf = bufs[v.buffer];
  if (!buf || at % C.BYTES_PER_ELEMENT || at + count * C.BYTES_PER_ELEMENT > buf.byteLength) return undefined;
  const src = new C(buf, at, count);
  return Float32Array.from(src, (x: number) => x / one);
}

class Unread { e: unknown; constructor(e: unknown) { this.e = e; } }
const fetchFor = (assets: Assets, path: string, strict: boolean) => (strict ? fetchFile(assets, path).catch((e) => { throw passing(e) ? new Unread(e) : e; }) : fetchFile(assets, path));
const unread = (err: unknown) => { if (err instanceof Unread) throw err.e; return null; };

const pathAt = (e: AssetEntry, lod: number) => e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path;
async function describe(assets: Assets, e: AssetEntry, lod: number, path: string, strict: boolean) {
  if (!path.endsWith('.gltf') || !assets.fetch) return null;
  const at = (u: string) => resolveUri(path, u);
  const j: Json = await (await fetchFor(assets, path, strict)).json();
  const nodes: Json[] = j.nodes ?? [];
  if (!nodes.length || j.extensionsRequired?.length || j.scenes?.[0]?.nodes?.length !== nodes.length || nodes.some((n) => n.mesh === undefined || n.matrix || n.translation || n.rotation || n.scale || n.children)) return null;
  if ((j.bufferViews ?? []).some((v: Json) => v.byteStride) || j.buffers.some((b: Json) => !b.uri || b.uri.startsWith('data:'))) return null;
  return { at, j, nodes };
}

function reliefOf(j: Json, m: Json, at: (u: string) => string): LeanRelief | undefined {
  let clamp: [boolean, boolean] | undefined;
  const file = (ref: Json): string | undefined => {
    const tex = j.textures?.[ref?.index], img = j.images?.[tex?.source], smp = j.samplers?.[tex?.sampler] ?? {};
    if (!ref || !img?.uri || img.uri.startsWith('data:') || ref.extensions || ref.texCoord || smp.wrapS === 33648 || smp.wrapT === 33648) return undefined;
    clamp ??= [smp.wrapS === 33071, smp.wrapT === 33071];
    return at(img.uri);
  };
  const pbr = m.pbrMetallicRoughness ?? {}, bump = file(m.normalTexture), ao = file(m.occlusionTexture), rough = file(pbr.metallicRoughnessTexture);
  if (!bump && !ao && !rough) return undefined;
  return { bump, scale: m.normalTexture?.scale ?? 1, ao, aoK: m.occlusionTexture?.strength ?? 1, rough, roughK: pbr.roughnessFactor ?? 1, clamp: clamp! };
}

function materials(j: Json, at: (u: string) => string) {
  return (j.materials ?? []).map((m: Json): LeanPart['mat'] => {
    const pbr = m.pbrMetallicRoughness ?? {}, ref = pbr.baseColorTexture, tex = j.textures?.[ref?.index], img = j.images?.[tex?.source], smp = j.samplers?.[tex?.sampler] ?? {};
    if (ref && (!img?.uri || ref.extensions || ref.texCoord || smp.wrapS === 33648 || smp.wrapT === 33648)) throw new Error('unsupported texture');
    const relief = reliefOf(j, m, at);
    return {
      ...(relief && { relief }),
      name: m.name ?? '', cut: m.alphaMode === 'MASK' || m.alphaMode === 'BLEND', cutoff: m.alphaMode === 'MASK' ? m.alphaCutoff ?? 0.5 : 0.5,
      color: pbr.baseColorFactor ?? [1, 1, 1], extras: m.extras ?? {}, image: ref && at(img.uri), clamp: [smp.wrapS === 33071, smp.wrapT === 33071],
    };
  }) as LeanPart['mat'][];
}

export function outline(assets: Assets, e: AssetEntry, lod: number, strict = false): Promise<Outline[] | null> {
  return within(pathAt(e, lod), (path) => outlineAt(assets, e, lod, path, strict)).catch(unread);
}

async function outlineAt(assets: Assets, e: AssetEntry, lod: number, path: string, strict: boolean): Promise<Outline[] | null> {
  try {
    const d = await describe(assets, e, lod, path, strict);
    if (!d) return null;
    const { j, at } = d, mats = materials(j, at), out: Outline[] = [];
    for (const n of d.nodes) for (const p of j.meshes[n.mesh].primitives) {
      const mat = mats[p.material];
      if (!mat || (p.mode ?? 4) !== 4 || p.targets || p.indices === undefined || out.some((o) => o.mat === mat)) return null;
      const { a } = check(j, p.attributes.POSITION, 'VEC3'), idx = check(j, p.indices, 'SCALAR').a;
      check(j, p.attributes.NORMAL, 'VEC3'); check(j, p.attributes.TEXCOORD_0, 'VEC2');
      if (p.attributes.COLOR_0 !== undefined) checkTint(j, p.attributes.COLOR_0, a.count);
      if (a.min?.length !== 3 || a.max?.length !== 3) return null;
      out.push({ min: a.min.map(Math.fround), max: a.max.map(Math.fround), tris: idx.count / 3, mat });
    }
    return out;
  } catch (err) { if (err instanceof Unread || passOn(err)) throw err; return null; }
}

export function lean(assets: Assets, e: AssetEntry, lod: number, strict = false): Promise<LeanPart[] | null> {
  return within(pathAt(e, lod), (path, uses) => leanAt(assets, e, lod, path, uses, strict)).catch(unread);
}

async function leanAt(assets: Assets, e: AssetEntry, lod: number, path: string, uses: (file: string) => void, strict: boolean): Promise<LeanPart[] | null> {
  try {
    const d = await describe(assets, e, lod, path, strict);
    if (!d) return null;
    const { j, at } = d;
    const bufs = await Promise.all(j.buffers.map(async (b: Json) => { uses(at(b.uri)); return (await fetchFor(assets, at(b.uri), strict)).arrayBuffer(); }));
    const read = (i: number, type: string): any => {
      const { a, v, C, n } = check(j, i, type);
      return new C(bufs[v.buffer], (v.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * n);
    };
    const tintOf = (i: number, count: number) => {
      const { a, v, C, one, n } = checkTint(j, i, count), src = new C(bufs[v.buffer], (v.byteOffset ?? 0) + (a.byteOffset ?? 0), count * n), out = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) for (let c = 0; c < 3; c++) out[k * 3 + c] = src[k * n + c] / one;
      return out;
    };
    const mats = materials(j, at);
    const out: LeanPart[] = [];
    for (const n of d.nodes) for (const p of j.meshes[n.mesh].primitives) {
      const mat = mats[p.material];
      if (!mat || (p.mode ?? 4) !== 4 || p.targets || p.indices === undefined || out.some((o) => o.mat === mat)) return null;
      const pos = read(p.attributes.POSITION, 'VEC3');
      const open = opennessOf(j, p.attributes._OPENNESS, pos.length / 3, bufs);
      out.push({ ...(open && { open }), ...(p.attributes.COLOR_0 !== undefined && { col: tintOf(p.attributes.COLOR_0, pos.length / 3) }), pos, nor: read(p.attributes.NORMAL, 'VEC3'), uv: read(p.attributes.TEXCOORD_0, 'VEC2'), idx: read(p.indices, 'SCALAR'), mat });
    }
    return out;
  } catch (err) { if (err instanceof Unread || passOn(err)) throw err; return null; }
}
