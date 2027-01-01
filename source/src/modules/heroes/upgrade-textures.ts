
import * as THREE from 'three/webgpu';
import { fitTexture, imageSize, imageType } from '../../core/assets.ts';
import { mime, resolveUri } from '../../core/packs.ts';
import { sharedEntry } from '../../core/shared-images.ts';
import { textureBytes } from '../../core/stream.ts';
import { imageFile, isSrgb, standIn } from '../../core/ultra-swap.ts';
import type { Ultra } from '../../core/ultra.ts';
import type { Prepared } from './model.ts';
import { singleMB, type Textures } from './textures.ts';
import { breathe } from './upgrade-pace.ts';

type Slots = Record<string, unknown>;
type Mat = THREE.MeshStandardMaterial & { leaf?: unknown; aoMap?: THREE.Texture | null; bakedAo?: THREE.Texture | null };
const isTex = (v: unknown): v is THREE.Texture => !!(v as THREE.Texture | null)?.isTexture;

const imageMB = (t: THREE.Texture) => singleMB(t) ?? textureBytes(t) / 1048576;
const dims = (t: THREE.Texture): [number, number] => { const i = t.image as { width?: number; height?: number } | null; return [i?.width ?? 0, i?.height ?? 0]; };

export class Origins {
  readonly files = new Map<object, string>();
  readonly sizes = new Map<string, [number, number]>();
  readonly encoded = new Map<object, string>();
}

export function noting(T: Textures | undefined, into: Origins, files = true, encoded = false): Textures {
  const dress = async (mats: Iterable<THREE.Material>, far: boolean) => {
    const seen: [Slots, string, string | undefined, string | undefined][] = [];
    for (const m of mats as Iterable<unknown>) for (const [k, t] of Object.entries(m as Slots)) {
      if (!isTex(t)) continue;
      const f = files ? imageFile(t) : undefined, e = encoded ? sharedEntry(t.source)?.key : undefined;
      if (!f && !e) continue;
      seen.push([m as Slots, k, f, e]);
      if (f && !into.sizes.has(f)) into.sizes.set(f, dims(t));
    }
    const end = T ? await T.dress(mats, far) : () => {};
    for (const [m, k, f, e] of seen) {
      const now = m[k];
      if (!isTex(now)) continue;
      if (f) into.files.set(now.source, f);
      if (e) into.encoded.set(now.source, e);
    }
    return end;
  };
  return { dress } as unknown as Textures;
}

const RANK: Record<string, number> = { map: 3, normalMap: 2, emissiveMap: 1.5, aoMap: 0.8, bakedAo: 0.8 };

interface Use { file: string; to: string; rank: number; at: { m: Mat; slot: string; was: THREE.Texture }[] }

export class Sharpened {
  readonly images = new Map<object, number>();
  mb = 0;
  skipped = 0;
  found = 0;
  private worn: { m: Mat; slot: string; was: THREE.Texture; now: THREE.Texture }[] = [];
  private ends: (() => void)[] = [];
  private U: Ultra;
  constructor(U: Ultra) { this.U = U; }

  get count() { return this.worn.length; }
  get textures() { return this.worn.map((w) => w.now); }

  async load(base: Prepared, from: Origins, swaps: Record<string, string>, T: Textures | undefined, room: number, signal: AbortSignal, slow = false) {
    const step = slow ? 1 : 3;
    const uses = new Map<string, Use>(), weight = new Map<Mat, number>();
    for (const c of base.object.children as THREE.Mesh[]) {
      const m = c.material as Mat | undefined;
      if (!c.isMesh || !m || Array.isArray(m)) continue;
      if (!c.geometry.boundingSphere) c.geometry.computeBoundingSphere();
      weight.set(m, (weight.get(m) ?? 0) + (c.geometry.boundingSphere?.radius ?? 1) * c.matrix.getMaxScaleOnAxis());
    }
    for (const [m, w] of weight) {
      for (const [slot, was] of Object.entries(m)) {
        if (!isTex(was)) continue;
        const file = from.files.get(was.source) ?? imageFile(was);
        if (!file || !Object.hasOwn(swaps, file)) continue;
        const [x, y] = from.sizes.get(file) ?? dims(was);
        let u = uses.get(file);
        if (!u) uses.set(file, (u = { file, to: swaps[file], rank: 0, at: [] }));
        u.at.push({ m, slot, was });
        u.rank = Math.max(u.rank, (RANK[slot] ?? 0.5) * Math.sqrt(Math.max(1, x * y) / 1048576) * (1 + Math.min(w, 60) / 30));
      }
    }
    this.found = uses.size;
    const list = [...uses.values()].sort((a, b) => b.rank - a.rank);
    for (let i = 0; i < list.length && !signal.aborted; i += step) {
      if (this.skipped >= 3) { this.skipped += list.length - i; break; }
      if (slow) { await breathe(); if (signal.aborted) break; }
      const got = await Promise.all(list.slice(i, i + step).map((u) => this.one(u, T, signal)));
      for (const g of got) {
        if (!g) continue;
        if (this.mb + g.mb > room) { this.skipped++; g.end(); continue; }
        this.mb += g.mb; this.images.set(g.src, g.mb);
        this.worn.push(...g.worn); this.ends.push(g.end);
      }
    }
  }

  private async one(u: Use, T: Textures | undefined, signal: AbortSignal) {
    const first = u.at[0].was, lease = await this.U.hold(u.to, { as: 'texture', srgb: isSrgb(first), group: 'heroes', signal });
    if (!lease) return null;
    const made: THREE.Texture[] = [], twins = new Map<THREE.Texture, THREE.Texture>();
    const holders = new Map<Mat, Slots>();
    for (const { m, slot, was } of u.at) {
      let t = twins.get(was);
      if (!t) { twins.set(was, (t = standIn(was, lease.value))); t.anisotropy = 8; made.push(t); }
      let h = holders.get(m);
      if (!h) {
        const x = m as unknown as Slots;
        holders.set(m, (h = { transparent: m.transparent, alphaTest: m.alphaTest, alphaHash: m.alphaHash, alphaToCoverage: m.alphaToCoverage, opacityNode: x.opacityNode, maskNode: x.maskNode, leaf: m.leaf }));
      }
      h[slot === 'bakedAo' ? 'aoMap' : slot] = t;
    }
    const at = (s: Use['at'][number]) => holders.get(s.m)![s.slot === 'bakedAo' ? 'aoMap' : s.slot] as THREE.Texture;
    const undress = await T?.dress(holders.values() as unknown as Iterable<THREE.Material>, false);
    const end = () => { undress?.(); for (const t of made.splice(0)) t.dispose(); lease.release(); };
    if (signal.aborted) { end(); return null; }
    const now = at(u.at[0]);
    return { mb: imageMB(now), src: now.source as object, end, worn: u.at.map((s) => ({ ...s, now: at(s) })) };
  }

  wear() { for (const w of this.worn) (w.m as unknown as Slots)[w.slot] = w.now; }

  async wearSlowly(signal: AbortSignal) {
    for (let i = 0; i < this.worn.length && !signal.aborted; i++) {
      const w = this.worn[i];
      (w.m as unknown as Slots)[w.slot] = w.now;
      if (i % 3 === 2) await breathe();
    }
  }

  dispose() {
    for (const w of this.worn.splice(0)) { const s = w.m as unknown as Slots; if (s[w.slot] === w.now) s[w.slot] = w.was; }
    for (const f of this.ends.splice(0)) f();
  }
}

function* slotsIn(root: THREE.Object3D): Generator<[Slots, string, THREE.Texture]> {
  const seen = new Set<unknown>();
  for (const c of root.children as THREE.Mesh[]) {
    const m = c.material as unknown as Slots | undefined;
    if (!m || seen.has(m)) continue;
    seen.add(m);
    for (const k in m) { const t = m[k]; if (isTex(t)) yield [m, k, t]; }
  }
}

export function resized(root: THREE.Object3D, images: Map<object, number>) {
  const done = new Set<object>();
  for (const [, , t] of slotsIn(root)) if (images.has(t.source) && !done.has(t.source)) { done.add(t.source); images.set(t.source, imageMB(t) || images.get(t.source)!); }
}

const stem = (f = '') => f.slice(f.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
const useOf = (t: THREE.Texture, key: string) => `${key.slice(0, key.indexOf('|'))}|${t.format}|${t.type}|${dims(t)}|${t.mipmaps.length}|${t.colorSpace}|${t.channel}|${t.wrapS}|${t.wrapT}|${t.flipY}|${t.rotation}|${t.offset.toArray()}|${t.repeat.toArray()}`;

type Read = (path: string) => Promise<Response>;
const digests = new Map<string, Promise<string | null>>();
function digest(key: string, read: Read) {
  let d = digests.get(key);
  if (!d) {
    const file = key.slice(key.indexOf('|') + 1);
    d = /^\d+(-\d+){4}$/.test(file) ? Promise.resolve(file) : read(file).then(async (r) => {
      if (!r.ok) return null;
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await r.arrayBuffer())), (v) => v.toString(16).padStart(2, '0')).join('');
    }).catch(() => null);
    digests.set(key, d);
    void d.then((v) => { if (!v) digests.delete(key); });
  }
  return d;
}

export async function reuse(p: Prepared, base: Prepared, mine: Origins, theirs: Origins | undefined, read: Read) {
  if (theirs?.encoded.size && globalThis.crypto?.subtle) {
    const known = new Map<string, [THREE.Texture, string][]>(), twin = new Map<THREE.Texture, Promise<THREE.Texture | undefined>>();
    for (const [, , t] of slotsIn(base.object)) {
      const e = base.images.has(t.source) ? theirs.encoded.get(t.source) : undefined;
      if (!e) continue;
      const k = useOf(t, e), l = known.get(k) ?? known.set(k, []).get(k)!;
      if (!l.some(([o]) => o === t)) l.push([t, e]);
    }
    const find = async (e: string, l: [THREE.Texture, string][]) => {
      const [x, ...ys] = await Promise.all([e, ...l.map(([, k]) => k)].map((k) => digest(k, read)));
      return x ? l[ys.indexOf(x)]?.[0] : undefined;
    };
    const slots = [...slotsIn(p.object)];
    for (const [, , t] of slots) {
      const e = twin.has(t) ? undefined : mine.encoded.get(t.source), l = e ? known.get(useOf(t, e)) : undefined;
      if (e && l && !l.some(([o]) => o.source === t.source)) twin.set(t, find(e, l));
    }
    await Promise.all(twin.values());
    for (const [m, slot, t] of slots) {
      const to = await twin.get(t);
      if (to) { m[slot] = to; p.images.delete(t.source); }
    }
  }
  resized(p.object, p.images);
  let mb = 0;
  for (const [i, v] of p.images) if (!base.images.has(i)) mb += v;
  return mb;
}


const SIDE = 48;
const TRIES = 8;

export function alike(a: ArrayLike<number>, b: ArrayLike<number>, side = SIDE) {
  const n = side * side, shift = Math.round(side * 0.27) * (side + 1);
  let here = 0, off = 0;
  for (let i = 0; i < n; i++) {
    const j = ((i + shift) % n) * 4;
    for (let c = 0; c < 4; c++) { const v = a[i * 4 + c]; here += Math.abs(v - b[i * 4 + c]); off += Math.abs(v - b[j + c]); }
  }
  here /= n * 3; off /= n * 3;
  return here < 4 && off > 2 && here < off * 0.3;
}

async function thumb(buf: ArrayBuffer, path: string): Promise<{ px: Uint8ClampedArray; w: number; h: number } | null> {
  const c = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  const img = await createImageBitmap(new Blob([buf], { type: imageType(buf, mime(path)) }));
  const w = img.width, h = img.height;
  c.drawImage(img, 0, 0, SIDE, SIDE);
  img.close();
  return { px: c.getImageData(0, 0, SIDE, SIDE).data, w, h };
}

interface Ref { index: number; texCoord?: number; extensions?: object }
interface GltfDoc {
  images?: { uri?: string }[];
  textures?: { source?: number; extensions?: Record<string, { source?: number }> }[];
  materials?: { name?: string; normalTexture?: Ref; emissiveTexture?: Ref; pbrMetallicRoughness?: { baseColorTexture?: Ref } }[];
}

export function materialImages(doc: GltfDoc, model: string) {
  const file = (r?: Ref) => {
    const t = r && !r.texCoord && !r.extensions ? doc.textures?.[r.index] : undefined;
    const uri = t && doc.images?.[t.extensions?.EXT_texture_webp?.source ?? t.source ?? -1]?.uri;
    return uri && !uri.startsWith('data:') ? resolveUri(model, uri) : '';
  };
  return new Map((doc.materials ?? []).flatMap((m) => (m.name ? [[m.name, { colour: file(m.pbrMetallicRoughness?.baseColorTexture), more: [file(m.emissiveTexture), file(m.normalTexture)] }] as const] : [])));
}

export async function borrow(read: (path: string) => Promise<Response>, U: Ultra, base: string, finer: string, from: Origins, signal: AbortSignal, slow = false) {
  const out: Record<string, string> = {};
  if (typeof OffscreenCanvas === 'undefined') return out;
  const bytes = async (p: string) => { const r = await read(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); };
  const [a, b] = await Promise.all([bytes(base).then((x): GltfDoc => JSON.parse(new TextDecoder().decode(x))).catch(() => null), U.json<GltfDoc>(finer, signal)]);
  if (!a || !b) return out;
  const there = materialImages(b, finer), groups = new Map<string, [string, string][]>();
  for (const [name, m] of materialImages(a, base)) {
    const o = there.get(name);
    if (!o?.colour || !m.colour || !from.sizes.has(m.colour) || groups.has(m.colour)) continue;
    groups.set(m.colour, [[m.colour, o.colour], ...m.more.flatMap((f, i): [string, string][] => (f && o.more[i] && f !== m.colour && from.sizes.has(f) ? [[f, o.more[i]]] : []))]);
  }
  const folder = finer.slice(0, finer.lastIndexOf('/') + 1);
  const order = (g: [string, string][]) => (g[0][1].startsWith(folder) ? 2 : stem(g[0][0]) === stem(g[0][1]) ? 0 : 1);
  const check = async ([f, to]: [string, string]) => {
    const [x, y] = from.sizes.get(f)!;
    try {
      const buf = signal.aborted ? null : await U.bytes(to, signal), big = buf && (await thumb(buf, to));
      if (!big || big.w * big.h < x * y * 1.5 || Math.abs((big.w / big.h) / (x / y) - 1) > 0.03) return false;
      const small = await thumb(await bytes(f), f);
      if (!small || !alike(small.px, big.px)) return false;
      out[f] = to;
      return true;
    } catch { return false; }
  };
  const tries = [...groups.values()].filter(order).sort((p, q) => order(q) - order(p)).slice(0, TRIES);
  const step = slow ? 1 : 3;
  for (let i = 0; i < tries.length && !signal.aborted; i += step) await Promise.all(tries.slice(i, i + step).map(async ([head, ...more]) => { if (await check(head)) for (const m of more) await check(m); }));
  return out;
}


interface SurveyDoc {
  images?: { uri?: string; bufferView?: number }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[];
  textures?: { source?: number; extensions?: Record<string, { source?: number }> }[];
  materials?: { normalTexture?: Ref; occlusionTexture?: Ref; emissiveTexture?: Ref; pbrMetallicRoughness?: { baseColorTexture?: Ref; metallicRoughnessTexture?: Ref } }[];
}
const PER_TEXEL = { colour: 2 / 3, normal: 4 / 3, data: 4 / 3, ao: 2 / 3 };
type Kind = keyof typeof PER_TEXEL;

async function sha(b: ArrayBuffer) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), (v) => v.toString(16).padStart(2, '0')).join(''); }

function docOf(buf: ArrayBuffer): { doc: SurveyDoc; bin?: ArrayBuffer } {
  const v = new DataView(buf);
  if (buf.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) return { doc: JSON.parse(new TextDecoder().decode(buf)) };
  const n = v.getUint32(12, true), doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  const at = 20 + n;
  return { doc, bin: at + 8 <= buf.byteLength ? buf.slice(at + 8, at + 8 + v.getUint32(at, true)) : undefined };
}

export async function survey(read: Read, finer: string, base: Prepared, theirs: Origins | undefined, packed: boolean, signal: AbortSignal, slow = false): Promise<number | null> {
  if (!globalThis.crypto?.subtle) return null;
  const bytes = async (f: string) => { const r = await read(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); };
  try {
    const { doc, bin } = docOf(await bytes(finer));
    const uses = new Map<number, Kind>();
    const note = (r: Ref | undefined, u: Kind) => {
      const t = r && doc.textures?.[r.index], i = t && (t.extensions?.EXT_texture_webp?.source ?? t.source);
      if (i !== undefined && !uses.has(i)) uses.set(i, u);
    };
    for (const m of doc.materials ?? []) {
      note(m.pbrMetallicRoughness?.baseColorTexture, 'colour'); note(m.emissiveTexture, 'colour'); note(m.normalTexture, 'normal');
      note(m.pbrMetallicRoughness?.metallicRoughnessTexture, 'data'); note(m.occlusionTexture, 'ao');
    }
    const known = new Set<string>();
    for (const [s] of base.images) {
      const k = theirs?.encoded.get(s), d = k && !signal.aborted ? await digest(k, read) : null;
      if (d) known.add(d);
    }
    let mb = 0;
    for (const [i, u] of uses) {
      if (signal.aborted) return null;
      if (slow) await breathe();
      const im = doc.images?.[i], view = im?.bufferView !== undefined ? doc.bufferViews?.[im.bufferView] : undefined;
      let b: ArrayBuffer, same: string;
      if (view && bin) {
        b = bin.slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
        same = new Uint32Array(await crypto.subtle.digest('SHA-1', b)).join('-');
      } else if (im?.uri && !im.uri.startsWith('data:')) {
        b = await bytes(resolveUri(finer, im.uri));
        same = await sha(b);
      } else continue;
      if (known.has(same)) continue;
      known.add(same);
      const size = imageSize(new Uint8Array(b, 0, Math.min(b.byteLength, 65536)));
      if (!size) return null;
      const [w, h] = fitTexture(size[0], size[1], packed ? (u === 'data' ? 1024 : 4096) : 2048);
      mb += (w * h * (packed ? PER_TEXEL[u] : 16 / 3)) / 1048576;
    }
    return mb;
  } catch { return null; }
}
