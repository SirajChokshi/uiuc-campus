import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { blockTexture } from './blocks.ts';
import { fetchFile, lean, outline, type LeanRelief, type Outline } from './gltf.ts';
import { authoredOpen } from './crown.ts';
import { mips, sizeFor, type Mip, type Pixels, type Recipe } from './pixels.ts';
import { Pool } from './pool.ts';
import { Patience, together } from './recover.ts';
import type { BakePart } from './impostor.ts';
import type { PlantKind, Use } from './layout.ts';
import { SPECIES, matchSpecies, speciesIndex } from './species.ts';
import { LEAF, judge, offSeason, regreen } from './realism/seasonal.ts';
import { hauntOf, isLocal, type Haunt } from './realism/sctrees-area.ts';
import { SMALL, allFit, shrunk, type AtlasUse } from './realism/sctrees-atlas.ts';
import { cavityGain, occlusionOf, type Relief as ReliefRecipe } from './realism/sctrees-pixels.ts';
import { imageSize, sharperAt } from './realism/sctrees-size.ts';
import { planClose } from './climb/closeup/plan.ts';
import { Users, coverLeft, letGo as freeSpare, spareLater } from './hillclimb/mem-nat-pixels.ts';
import { borrowPixels, coverFor, disown, remember, shown } from './realism/sctrees-lean/keep.ts';

export interface Part {
  geo: THREE.BufferGeometry; map: THREE.Texture; leaf: boolean; cutout: boolean;
  keepNormal: boolean;
  relief?: { map: THREE.Texture; rough: boolean; gain?: number };
}

export interface CloseLook { tex: number; relief: number; leaf?: number; bark?: number }
export interface CloseSource {
  entry: AssetEntry;
  enrich(now: Part[], look: CloseLook, how: SliceOpts): Promise<Part[] | null>;
  adopt?: (parts: Part[]) => void;
}

export interface Authored {
  id: string;
  name: string;
  lods: Part[][];
  between?: Part[];
  height: number;
  radius: number;
  size: THREE.Vector3;
  trunk?: number;
  weight: number;
  species: string;
  tags: string;
  words: string;
  slices?: Slices;
  haunt?: Haunt;
  close?: CloseSource;
}

export interface Slices {
  kind: string;
  tris: number[];
  fine: boolean;
  tex: number;
  farTex?: number;
  load(half: Half, how?: SliceOpts): Promise<Authored>;
  expect?(look: Record<Half, SliceOpts>): void;
}
export type Half = 'coarse' | 'fine';
export interface SliceOpts {
  tex?: number;
  free?: (() => void)[];
  read?: (path: string) => Promise<Blob>;
}

export type Role = { kind: 'tree'; sp: number } | { kind: Exclude<PlantKind, 'bed'> } | null;

const text = (...w: unknown[]) => w.flat().filter((x) => typeof x === 'string').join(' ').toLowerCase().replace(/_/g, ' ');
const words = (e: AssetEntry) => text(e.id, e.name, e.subcategory, e.extra?.species, e.extra?.common_name, e.extra?.scientific_name, e.extra?.genus, e.tags);
const walls = (e: AssetEntry) => /wall/i.test(`${e.id} ${e.extra?.placement ?? ''}`);

const SET_ASIDE = new Set(['veg_tree_ginkgo_film']);
export const setAside = (e: AssetEntry) => !!e.extra?.set_aside || SET_ASIDE.has(e.id);

export function classify(e: AssetEntry): Role {
  if (e.category !== 'vegetation' || !/\.(glb|gltf)$/i.test(e.path ?? '')) return null;
  const sub = (e.subcategory ?? '').toLowerCase().replace(/_/g, ' '), key = text(sub, e.id);
  if (/\b(stump|log|dead|decal|impostor|billboard|indoor|potted|houseplant|rock|boulder|mushroom|stakes?)\b/.test(key)) return null;
  const h = e.scale?.size_m?.[1] ?? 0, tree = /\btrees?\b/.test(sub);
  if (/crop/.test(sub)) return { kind: 'crop' };
  if (/ground ?cover|litter/.test(sub)) {
    if (/snow/.test(key)) return { kind: 'snow' };
    if (/leaf|leaves|litter/.test(key)) return { kind: 'leaves' };
    return { kind: walls(e) ? 'ivy' : 'cover' };
  }
  if (!tree) {
    if (/prairie|meadow|fallow/.test(key)) return { kind: 'prairie' };
    if (/hedge/.test(key)) return { kind: 'hedge' };
    if (/shrub|bush/.test(sub)) return h > 3.6 ? null : { kind: 'shrub' };
    if (/flower|bloom|perennial|annual|tulip|marigold|chrysanthemum/.test(key)) return { kind: 'flowers' };
    if (/ornamental.?grass|fountain.?grass|miscanthus|tall.?grass|prairie|switchgrass|reed/.test(key)) return { kind: 'grasses' };
    if (/grass/.test(sub) && /tuft/.test(key)) return { kind: 'tuft' };
    if (/grass|lawn|weed|clover|ground.?cover|fern|crop|corn/.test(key)) return null;
    if (/shrub|bush|boxwood|yew|juniper/.test(key)) return { kind: 'shrub' };
  }
  if (tree || /tree|conifer/.test(key) || (h > 3.5 && matchSpecies(words(e)) >= 0)) {
    if (/sapling|seedling/.test(key)) return null;
    let sp = matchSpecies(text(e.id, e.name, e.extra?.scientific_name, e.extra?.species));
    const cls = SPECIES.findIndex((s) => s.id === e.extra?.nature_class);
    if (sp < 0) sp = cls >= 0 ? cls : matchSpecies(words(e));
    return { kind: 'tree', sp };
  }
  return null;
}

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;
export function textureOf(levels: Mip[], aniso = 4) {
  const [{ data, width, height }] = levels, t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  if (levels.length > 1) { t.mipmaps = levels as unknown as THREE.CompressedTextureMipmap[]; t.generateMipmaps = false; } else t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso; t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

interface Image { src: string | THREE.Texture; wrap: [THREE.Wrapping, THREE.Wrapping] }
interface Mat { name: string; cut: boolean; cutoff: number; extras: Record<string, unknown>; image?: Image; relief?: LeanRelief }
const wraps = (t: THREE.Texture): Image['wrap'] => [t.wrapS, t.wrapT];
const source = new WeakMap<THREE.Texture, Pixels>();
export const partPixels = (t: THREE.Texture) => source.get(t);
export const forgetPixels = (t: THREE.Texture) => { source.delete(t); };
const reading = new WeakMap<object, (() => void)[]>();
const spares = new WeakMap<object, THREE.Texture[]>();
export function settleHalf(a: Authored, letGo: boolean) {
  for (const end of reading.get(a) ?? []) end();
  reading.delete(a);
  if (letGo) for (const p of [...a.lods, a.between ?? []].flat()) shown(p.map);
  if (letGo) for (const t of spares.get(a) ?? []) freeSpare(t);
  spares.delete(a);
}

async function encode(t: THREE.Texture, max: number) {
  const img = t.image as CanvasImageSource & { width: number; height: number };
  const c = new OffscreenCanvas(sizeFor(img.width, max), sizeFor(img.height, max)), g = c.getContext('2d')!;
  if (t.flipY) { g.translate(0, c.height); g.scale(1, -1); }
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.convertToBlob();
}

const occlusion = new WeakMap<THREE.Texture, Pixels>(), greened = new WeakSet<THREE.Texture>();
const shared = new WeakMap<THREE.Texture, string>();
export const shareKey = (t: THREE.Texture): string | THREE.Texture => shared.get(t) ?? t;
const liveKey = (img: Image, r: Recipe) => `live|${JSON.stringify(r)}|${img.wrap}`;

class Textures {
  private pool: Pool;
  private assets: Assets;
  private bySrc = new Map<unknown, Map<string, Promise<THREE.Texture>>>();
  private byContent = new Map<string, THREE.Texture>();
  private patience = new Patience();
  private live = new Map<string, { tex: Promise<THREE.Texture>; n: number }>();
  packer?: THREE.WebGPURenderer;
  readonly users = new Users();
  constructor(pool: Pool, assets: Assets) { this.pool = pool; this.assets = assets; }

  async hold(img: Image, r: Recipe, how: SliceOpts): Promise<THREE.Texture | null> {
    if (typeof img.src !== 'string') return this.get(img, r);
    const key = liveKey(img, r), at = `${img.src}|${key}`;
    let h = this.live.get(at);
    if (!h) this.live.set(at, (h = { tex: this.make(img, r, key, how.read), n: 0 }));
    const mine = h;
    let tex: THREE.Texture;
    mine.n++;
    const leave = () => { if (!--mine.n && this.live.get(at) === mine) { this.live.delete(at); return true; } return false; };
    try { tex = await mine.tex; } catch (err) {
      leave();
      if (this.patience.again(img.src, err, mine)) throw err;
      console.warn('nature: texture skipped', err);
      return null;
    }
    this.patience.done(img.src);
    shared.set(tex, at);
    const reads = reading.get(how);
    if (reads) {
      try { const end = await borrowPixels(tex); if (end) { reads.push(end); how.free?.push(end); } } catch (err) { if (leave()) { drop(tex); tex.dispose(); } throw err; }
      if (this.packer) (spares.get(how) ?? spares.set(how, []).get(how)!).push(tex);
    } else disown(tex);
    how.free?.push(() => {
      if (!leave()) return;
      drop(tex);
      tex.dispose();
    });
    return tex;
  }

  private async make(img: Image, r: Recipe, key: string, read?: (path: string) => Promise<Blob>) {
    const file = typeof img.src === 'string' ? await (read ? read(img.src) : fetchFile(this.assets, img.src)) : await encode(img.src, r.max);
    const packer = key.startsWith('live|') ? this.packer : undefined;
    const sole = !!packer && typeof img.src === 'string' && this.users.sole(`${img.src}|${key}`);
    const { id, levels, blocks, cover } = await this.pool.run({ type: 'image', buf: await file.arrayBuffer(), recipe: r, ...(packer && { pack: true }), ...(sole && r.cut !== undefined && { cover: true }) });
    const same = id && this.byContent.get(id + key);
    if (same) return same;
    const aniso = r.cut === undefined ? 2 : 4, tex = packer && blocks ? blockTexture(packer, blocks, aniso) : textureOf(levels, aniso);
    [tex.wrapS, tex.wrapT] = img.wrap;
    source.set(tex, { w: levels[0].width, h: levels[0].height, data: levels[0].data });
    if (sole && blocks) spareLater(tex, source, r.cut !== undefined, cover);
    const path = img.src;
    if (typeof path === 'string' && key.startsWith('live|')) remember(tex, source, r.cut === undefined ? undefined : async () => {
      const [m] = (await this.pool.run({ type: 'image', buf: await (await fetchFile(this.assets, path)).arrayBuffer(), recipe: r })).levels;
      return { w: m.width, h: m.height, data: m.data };
    });
    if (id && !key.startsWith('live|')) this.byContent.set(id + key, tex);
    return tex;
  }

  async relief(s: LeanRelief, r: ReliefRecipe, how: SliceOpts): Promise<THREE.Texture | null> {
    const at = `live|relief|${JSON.stringify(r)}|${s.clamp}|${s.bump}|${s.ao}|${s.rough}`;
    const bytes = async (q?: string) => (q ? (await (how.read ? how.read(q) : fetchFile(this.assets, q))).arrayBuffer() : undefined);
    const make = async () => {
      const [bump, ao] = await Promise.all([bytes(s.bump), bytes(s.ao)]), rough = s.rough === s.ao ? ao : await bytes(s.rough);
      const { levels, blocks, open } = await this.pool.run({ type: 'relief', recipe: r, bump, ao, rough, ...(this.packer && { pack: true }) });
      const tex = this.packer && blocks ? blockTexture(this.packer, blocks, 4) : textureOf(levels, 4);
      tex.colorSpace = THREE.NoColorSpace;
      [tex.wrapS, tex.wrapT] = s.clamp.map((c) => (c ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping));
      if (s.ao) occlusion.set(tex, open ?? occlusionOf(levels[0]));
      return tex;
    };
    let h = this.live.get(at);
    if (!h) this.live.set(at, (h = { tex: make(), n: 0 }));
    const mine = h;
    mine.n++;
    const leave = () => { if (!--mine.n && this.live.get(at) === mine) { this.live.delete(at); return true; } return false; };
    try {
      const tex = await mine.tex;
      this.patience.done(at);
      shared.set(tex, at);
      how.free?.push(() => { if (leave()) tex.dispose(); });
      return tex;
    } catch (err) { leave(); if (this.patience.again(at, err, mine)) throw err; console.warn('nature: relief skipped', err); return null; }
  }

  get(img: Image, r: Recipe): Promise<THREE.Texture | null> {
    const at = typeof img.src === 'string' ? img.src : (img.src.source as { data?: unknown }).data ?? img.src, key = `${JSON.stringify(r)}|${img.wrap}`;
    let m = this.bySrc.get(at);
    if (!m) this.bySrc.set(at, (m = new Map()));
    let t = m.get(key);
    if (!t) m.set(key, (t = this.make(img, r, key)));
    return t.catch((err) => { console.warn('nature: texture skipped', err); return null; });
  }
}

type Arr = ArrayLike<number>;
interface Raw { pos: Arr; nor: Arr; uv: Arr; col: Arr; idx: Arr; mat: Mat; wood?: Set<number>; open?: Arr }
interface Grow { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[]; mat: Mat; open?: number[] }

function collect(root: THREE.Object3D): Raw[] {
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, Grow>(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material)) return;
    let src = m.geometry;
    if (!src.attributes.position) return;
    if (!src.attributes.normal) { src = src.clone(); src.computeVertexNormals(); }
    const { position: P, normal: N, uv: U, color: C, _openness: O } = src.attributes;
    let r = byMat.get(m.material);
    const sm = m.material as THREE.MeshStandardMaterial;
    if (!r) byMat.set(sm, (r = { pos: [], nor: [], uv: [], col: [], idx: [], mat: { name: sm.name, cut: sm.alphaTest > 0 || sm.transparent, cutoff: sm.alphaTest || 0.5, extras: sm.userData ?? {}, image: sm.map ? { src: sm.map, wrap: wraps(sm.map) } : undefined } }));
    const base = r.pos.length / 3, c = sm.color ?? new THREE.Color(1, 1, 1);
    nm.getNormalMatrix(m.matrixWorld);
    if (!O) delete r.open; else if (!base) r.open = [];
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); r.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); r.nor.push(v.x, v.y, v.z);
      r.uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      r.open?.push(O.getX(i));
      if (C) r.col.push(C.getX(i) * c.r, C.getY(i) * c.g, C.getZ(i) * c.b); else r.col.push(c.r, c.g, c.b);
    }
    if (src.index) for (let i = 0; i < src.index.count; i++) r.idx.push(base + src.index.getX(i));
    else for (let i = 0; i < P.count; i++) r.idx.push(base + i);
  });
  return [...byMat.values()];
}

async function read(assets: Assets, e: AssetEntry, level: number, strict = false): Promise<Raw[]> {
  const parts = await lean(assets, e, level, strict);
  if (!parts) { const g = await assets.gltf(e.id, level); return g ? collect(g.scene).filter((x) => x.idx.length) : []; }
  const wrap = (c: boolean) => (c ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping);
  return parts.filter((p) => p.idx.length).map(({ mat, ...p }) => {
    const col = p.col ?? new Float32Array(p.pos.length).fill(1);
    for (let i = 0; i < col.length; i += 3) { col[i] *= mat.color[0]; col[i + 1] *= mat.color[1]; col[i + 2] *= mat.color[2]; }
    return { ...p, col, mat: { ...mat, image: mat.image ? { src: mat.image, wrap: [wrap(mat.clamp[0]), wrap(mat.clamp[1])] } : undefined } };
  });
}

function islands(r: Raw) {
  const n = r.pos.length / 3, parent = new Int32Array(n).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let t = 0; t < r.idx.length; t += 3) { const a = find(r.idx[t]); parent[find(r.idx[t + 1])] = a; parent[find(r.idx[t + 2])] = a; }
  const groups = new Map<number, number[]>();
  for (let t = 0; t < r.idx.length; t += 3) {
    const g = find(r.idx[t]), l = groups.get(g);
    if (l) l.push(t); else groups.set(g, [t]);
  }
  return groups;
}

function thin(r: Raw, keep: number): Raw {
  const groups = islands(r);
  if (groups.size < 24) return r;
  const out: Grow = { pos: [], nor: [], uv: [], col: [], idx: [], mat: r.mat, ...(r.open && { open: [] }) };
  const grow = Math.min(1.9, Math.pow(1 / keep, 0.42));
  let acc = 0.5;
  for (const tris of groups.values()) {
    acc += keep;
    if (acc < 1) continue;
    acc -= 1;
    const verts = [...new Set(tris.flatMap((t) => [r.idx[t], r.idx[t + 1], r.idx[t + 2]]))], map = new Map<number, number>();
    let cx = 0, cy = 0, cz = 0;
    for (const i of verts) { cx += r.pos[i * 3]; cy += r.pos[i * 3 + 1]; cz += r.pos[i * 3 + 2]; }
    cx /= verts.length; cy /= verts.length; cz /= verts.length;
    for (const i of verts) {
      map.set(i, out.pos.length / 3);
      out.pos.push(cx + (r.pos[i * 3] - cx) * grow, cy + (r.pos[i * 3 + 1] - cy) * grow, cz + (r.pos[i * 3 + 2] - cz) * grow);
      out.nor.push(r.nor[i * 3], r.nor[i * 3 + 1], r.nor[i * 3 + 2]);
      out.uv.push(r.uv[i * 2], r.uv[i * 2 + 1]);
      out.col.push(r.col[i * 3], r.col[i * 3 + 1], r.col[i * 3 + 2]);
      out.open?.push(r.open![i]);
    }
    for (const t of tris) out.idx.push(map.get(r.idx[t])!, map.get(r.idx[t + 1])!, map.get(r.idx[t + 2])!);
  }
  return out;
}

function rows(r: Raw, gap: number, row: number, len: number): Raw {
  const out: Grow = { pos: [], nor: [], uv: [], col: [], idx: [], mat: r.mat }, n = Math.max(1, Math.floor(len / gap));
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const a = i * 2.4 + j, c = Math.cos(a), s = Math.sin(a), ox = ((i + 0.5 + j * 0.4) / n - 0.6) * len, oz = (j - 0.5) * row, base = out.pos.length / 3;
    for (let k = 0; k < r.pos.length; k += 3) {
      const x = r.pos[k], z = r.pos[k + 2], u = r.nor[k], w = r.nor[k + 2];
      out.pos.push(ox + x * c + z * s, r.pos[k + 1], oz - x * s + z * c);
      out.nor.push(u * c + w * s, r.nor[k + 1], -u * s + w * c);
    }
    for (let k = 0; k < r.uv.length; k++) out.uv.push(r.uv[k]);
    for (let k = 0; k < r.col.length; k++) out.col.push(r.col[k]);
    for (let k = 0; k < r.idx.length; k++) out.idx.push(base + r.idx[k]);
  }
  return out;
}

const isLeaf = (m: Mat) => m.extras.foliage === true || /leaf|leaves|foliage|^core$|needle|canopy|frond|tint|petal|flower|blossom|grass/i.test(m.name) || (m.cut && !/bark|branch|twig|trunk|wood/i.test(m.name));

function findWood(r: Raw, px: Pixels) {
  const wood = (r.wood = new Set<number>()), { uv, idx } = r;
  for (const tris of islands(r).values()) {
    const verts = new Set<number>();
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const i = idx[t + k];
      verts.add(i);
      u0 = Math.min(u0, uv[i * 2]); u1 = Math.max(u1, uv[i * 2]); v0 = Math.min(v0, uv[i * 2 + 1]); v1 = Math.max(v1, uv[i * 2 + 1]);
    }
    let solid = true;
    for (let a = 0; a < 12 && solid; a++) for (let b = 0; b < 12 && solid; b++) {
      const x = Math.min(px.w - 1, Math.max(0, ((u0 + ((a + 0.5) / 12) * (u1 - u0)) * px.w) | 0)), y = Math.min(px.h - 1, Math.max(0, ((v0 + ((b + 0.5) / 12) * (v1 - v0)) * px.h) | 0));
      solid = px.data[(y * px.w + x) * 4 + 3] > 127;
    }
    if (solid) for (const i of verts) wood.add(i);
  }
}

function build(r: Raw, map: THREE.Texture, h: number, swayK: number): Part {
  const n = r.pos.length / 3, tint = new Float32Array(n * 4), leaf = isLeaf(r.mat), cutout = r.mat.cut;
  const amp = Math.min(1.5, h / 12) * swayK;
  for (let i = 0; i < n; i++) {
    const x = r.pos[i * 3], y = Math.max(0, r.pos[i * 3 + 1]) / h, z = r.pos[i * 3 + 2];
    const s = swayK ? (Math.pow(Math.min(1.2, y), 1.6) * 0.35 + Math.min(0.6, Math.hypot(x, z) / h) * 0.45 + (leaf ? 0.1 : 0)) * amp + 0.001 : 0.0001;
    tint[i * 4] = r.col[i * 3]; tint[i * 4 + 1] = r.col[i * 3 + 1]; tint[i * 4 + 2] = r.col[i * 3 + 2]; tint[i * 4 + 3] = leaf && !r.wood?.has(i) ? s : -s;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(r.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(r.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(r.uv, 2));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
  if (leaf && r.open?.length === n) authoredOpen.set(g.attributes.position, Float32Array.from(r.open));
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? Uint32Array.from(r.idx) : Uint16Array.from(r.idx), 1));
  g.computeBoundingBox();
  const keep = r.mat.extras.keep_backface_normal ?? r.mat.extras.two_sided_geometry;
  return { geo: g, map, leaf, cutout, keepNormal: keep === undefined ? isLeaf(r.mat) : !!keep };
}

type Seasons = { default?: string } & Record<string, { visible?: boolean; replace?: Record<string, string> } | string | null | undefined>;
const OTHER = ['winter', 'autumn', 'spring'];
const seasonsOf = (e: AssetEntry) => (typeof e.extra?.seasons === 'object' ? e.extra.seasons as Seasons | null : null) ?? {};
const seasonOf = (e: AssetEntry, s: string) => { const v = seasonsOf(e)[s]; return v && typeof v === 'object' ? v : undefined; };
const SUFFIX = /(?:^|_)(spring|autumn|fall|winter|snowy)(?=_|$)/;
const only = (e: AssetEntry) => [e.extra?.seasonal_only ?? e.extra?.season].flat().filter((s): s is string => typeof s === 'string' && !!s && !/^(any|all|neutral|none|default|year.?round)$/i.test(s));

function summerSwap(e: AssetEntry): Record<string, string> {
  const own = seasonsOf(e).default;
  if (own === undefined || own === 'summer') return {};
  const out: Record<string, string> = {};
  for (const [m, k] of Object.entries(seasonOf(e, 'summer')?.replace ?? {})) if (typeof e.maps?.[k] === 'string') out[m] = e.maps[k];
  return out;
}

export function outOfSeason(e: AssetEntry): string | null {
  const own = only(e);
  if (own.length) return own.some((s) => !offSeason(s)) ? null : offSeason(own[0]);
  if (Object.keys(summerSwap(e)).length) return null;
  const d = seasonsOf(e).default;
  return offSeason(d) ?? (d || e.extra?.hifi === true ? null : offSeason(SUFFIX.exec(e.id.toLowerCase())?.[1]));
}

export function inSummer(all: AssetEntry[]): { list: AssetEntry[]; spare: AssetEntry[] } {
  const byId = new Map(all.map((e) => [e.id, e])), gone = new Set<string>();
  for (const e of all) {
    for (const s of OTHER) {
      const v = byId.get(String(e.extra?.[`${s}_asset`] ?? ''));
      if (v && v !== e && (v.extra?.variant_of === e.id || seasonOf(e, s)?.visible === false)) gone.add(v.id);
    }
    const twin = e.id.toLowerCase().replace(SUFFIX, ''), t = twin !== e.id.toLowerCase() ? byId.get(twin) : undefined;
    if (t) gone.add(e.id);
  }
  const list: AssetEntry[] = [], spare: AssetEntry[] = [];
  for (const e of all) {
    if (gone.has(e.id)) continue;
    const kind = classify(e)?.kind;
    if (kind === 'leaves' || kind === 'snow') continue;
    const off = outOfSeason(e), hidden = seasonOf(e, 'summer')?.visible === false;
    if (!off && !hidden) list.push(e);
    else if (kind === 'tree' && off !== 'winter') spare.push(e);
  }
  return { list, spare };
}

export interface LoadOpts {
  near: number; mid: number; tex: number;
  stream?: boolean;
  skip?: Skip;
  onTree?: (a: Authored) => void;
  packer?: THREE.WebGPURenderer;
  local?: boolean;
  close?: boolean;
  perClass?: number;
}

export function solidLevels(e: AssetEntry): number[] {
  const levels = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level);
  if (!levels.length) return [0];
  const far = String(e.extra?.far_lod ?? ''), isCard = /impost|billboard|crossed/i.test(far);
  const card = isCard ? Number(/lod\s*(\d)/i.exec(far)?.[1] ?? levels[levels.length - 1].level) : NaN;
  const flat = (classify(e)?.kind ?? 'tree') === 'tree' ? 100 : 0;
  return levels.filter((l, i) => i === 0 || (l.level !== card && !/impost|billboard/i.test(l.path!) && (l.triangles ?? 1e9) > flat)).map((l) => l.level);
}

export function pickLevels(e: AssetEntry, o: { near: number; mid: number }): number[] {
  const solid = solidLevels(e), tris = (l: number) => e.lods?.find((x) => x.level === l)?.triangles ?? 0;
  const lastNear = Math.max(0, solid.length - 2);
  let first = solid.findIndex((l) => tris(l) <= o.near);
  if (first < 0 || first > lastNear) first = lastNear;
  return first < solid.length - 1 ? [solid[first], solid[solid.length - 1]] : [solid[first]];
}

const STEP = 14000;
export function stepOf(e: AssetEntry, solid: number[], near: number, far: number) {
  const tris = (l: number) => e.lods?.find((x) => x.level === l)?.triangles ?? 0, mid = solid.filter((l) => l > near && l < far);
  return mid.length > 1 && tris(mid[0]) > STEP ? mid.find((l) => tris(l) <= STEP) ?? mid[mid.length - 1] : mid[0];
}

function imageAt(assets: Assets, path: string | undefined, like?: Image): Image | undefined {
  return path && typeof assets.fetch === 'function' ? { src: path, wrap: like?.wrap ?? [THREE.RepeatWrapping, THREE.RepeatWrapping] } : undefined;
}

const toSrgb = (v: number) => Math.min(1, Math.max(0, v)) ** (1 / 2.2);

function leafMask(r: Raw, px: Pixels) {
  const G = 128, m = new Uint8Array(G * G), { uv, idx } = r, at = (u: number) => u - Math.floor(u);
  for (let t = 0; t < idx.length; t += 3) {
    const v = r.wood?.has(idx[t]) ? 2 : 1;
    let u0 = 9, v0 = 9, u1 = -9, v1 = -9;
    for (let k = 0; k < 3; k++) { const i = idx[t + k] * 2, u = uv[i], w = uv[i + 1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w); }
    const x0 = Math.floor(at(u0) * G), y0 = Math.floor(at(v0) * G), nx = Math.min(G, Math.ceil((u1 - u0) * G) + 1), ny = Math.min(G, Math.ceil((v1 - v0) * G) + 1);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const o = ((y0 + y) % G) * G + ((x0 + x) % G); if (m[o] !== 2) m[o] = v; }
  }
  const out = new Uint8Array(px.w * px.h);
  for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) out[y * px.w + x] = m[((y * G) / px.h | 0) * G + ((x * G) / px.w | 0)] === 1 ? 1 : 0;
  return out;
}
const wrapAt = (i: number, n: number) => Math.min(n - 1, ((i >= 0 && i < 1 ? i : i - Math.floor(i)) * n) | 0);

function sample(r: Raw, px: Pixels | undefined, out: number[]) {
  const { uv, idx, col } = r, stride = Math.max(1, Math.floor(idx.length / 3 / 600)) * 3;
  for (let t = 0; t < idx.length; t += stride) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (r.wood?.has(a)) continue;
    for (const [p, q] of [[0.6, 0.2], [0.2, 0.6], [0.2, 0.2], [0.33, 0.33]]) {
      let R = 255, G = 255, B = 255;
      if (px) {
        const w = 1 - p - q, o = (wrapAt(uv[a * 2 + 1] * p + uv[b * 2 + 1] * q + uv[c * 2 + 1] * w, px.h) * px.w + wrapAt(uv[a * 2] * p + uv[b * 2] * q + uv[c * 2] * w, px.w)) * 4;
        if (px.data[o + 3] < 128) continue;
        R = px.data[o]; G = px.data[o + 1]; B = px.data[o + 2];
      }
      out.push(R * toSrgb(col[a * 3]), G * toSrgb(col[a * 3 + 1]), B * toSrgb(col[a * 3 + 2]));
    }
  }
}

const regrown = new WeakMap<THREE.Texture, THREE.Texture>();
function drop(t: THREE.Texture) {
  const g = regrown.get(t);
  if (g) { regrown.delete(t); drop(g); }
  source.delete(t); t.dispose();
}
const bare = (rs: Raw[]) => rs.every((r) => !r.mat.cut && /bark|trunk|wood|branch|twig|stem/i.test(r.mat.name));
function greenUp(raws: Raw[][], maps: Map<Mat, THREE.Texture>, evergreen: boolean, tree: boolean, half?: { at: { green?: boolean }; free: (() => void)[] }): boolean {
  const near = raws[0].filter((r) => isLeaf(r.mat)), seen: number[] = [];
  for (const r of near) sample(r, source.get(maps.get(r.mat)!), seen);
  if (!near.length) return !!half || !(tree && bare(raws[0]));
  const look = judge(seen);
  const least = half && tree && raws[0].length === 1 ? 0.25 : 0.45;
  const turn = half?.at.green ?? !(look.cells < 20 || look.green >= least || evergreen || (look.sat < 0.08 && !near.some((r) => source.has(maps.get(r.mat)!))));
  if (half) half.at.green = turn;
  if (!turn) return true;
  for (const rs of raws) for (const r of rs) {
    if (!isLeaf(r.mat)) continue;
    const tex = maps.get(r.mat)!, px = source.get(tex), own: number[] = [];
    sample(r, px, own);
    const l = judge(own);
    const col = r.col as Float32Array | number[];
    for (let i = 0; i < col.length; i += 3) {
      if (r.wood?.has(i / 3)) continue;
      const hi = Math.max(col[i], col[i + 1], col[i + 2]);
      if (px) { if (hi > Math.min(col[i], col[i + 1], col[i + 2]) * 1.1) col[i] = col[i + 1] = col[i + 2] = hi; }
      else { col[i] = LEAF[0]; col[i + 1] = LEAF[1]; col[i + 2] = LEAF[2]; }
    }
    if (!px || l.green > 0.85) continue;
    let next = r.wood?.size ? undefined : regrown.get(tex);
    if (!next) {
      const mask = r.wood?.size ? leafMask(r, px) : undefined;
      let sum = 0, n = 0;
      for (let i = 0; i < px.data.length; i += 12) if (px.data[i + 3] > 127 && (!mask || mask[i >> 2])) { sum += 0.3 * (px.data[i] / 255) ** 2.2 + 0.59 * (px.data[i + 1] / 255) ** 2.2 + 0.11 * (px.data[i + 2] / 255) ** 2.2; n++; }
      const made = { w: px.w, h: px.h, data: regreen(px.data, n ? sum / n : 0.08, mask, look.green < 0.2) };
      next = textureOf(mips(made, Math.max(1, Math.min(px.w, px.h) / 2), r.mat.cut), tex.anisotropy);
      next.wrapS = tex.wrapS; next.wrapT = tex.wrapT;
      source.set(next, made); greened.add(next);
      if (!mask) regrown.set(tex, next);
      else { const own = next; half?.free.push(() => drop(own)); }
    }
    maps.set(r.mat, next);
  }
  return true;
}

class Whole extends Error {}

function shaped(parts: Outline[]): Raw[] {
  const wrap = (c: boolean) => (c ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping);
  return parts.filter((p) => p.tris).map(({ min, max, tris, mat }) => ({
    pos: [...min, ...max], nor: [], uv: [], col: [], idx: { length: tris * 3 } as Arr,
    mat: { ...mat, image: mat.image ? { src: mat.image, wrap: [wrap(mat.clamp[0]), wrap(mat.clamp[1])] } : undefined },
  }));
}
async function shape(assets: Assets, e: AssetEntry, level: number): Promise<Raw[]> {
  const parts = await outline(assets, e, level, true).catch(async () => { await new Promise((ok) => setTimeout(ok, 1000)); return outline(assets, e, level); });
  if (!parts) throw new Whole();
  return shaped(parts);
}
const through = (assets: Assets, get?: (path: string) => Promise<Blob>): Assets => (get ? { fetch: async (path: string) => new Response(await get(path)) } as unknown as Assets : assets);

interface Slice { only?: Half; how: SliceOpts; levels?: number[]; bounds?: { h: number; size: THREE.Vector3;   green?: boolean } }

async function load(assets: Assets, textures: Textures, e: AssetEntry, o: LoadOpts, kind: string, slice?: Slice): Promise<Authored | null> {
  const raws: Raw[][] = [], levels: number[] = [], [first, far] = pickLevels(e, o), solid = solidLevels(e);
  const half = slice?.only, how = slice?.how ?? {}, sketch = !!slice && !half, from = through(assets, how.read);
  const got = new Map<number, Promise<Raw[]>>();
  const get = (l: number) => { let p = got.get(l); if (!p) got.set(l, (p = sketch ? shape(assets, e, l) : read(from, e, l, !!half))); return p; };
  const between = kind === 'tree' && far !== undefined ? stepOf(e, solid, first, far) : undefined;
  for (const l of slice?.levels ?? [first, far, between]) if (l !== undefined) get(l).catch(() => {});
  const fetchLevel = async (l: number, cards = false) => {
    const r = await get(l);
    if (!cards && raws.length && r.length && r.every((x) => /impost|billboard/i.test(x.mat.name))) return false;
    if (r.length) { raws.push(r); levels.push(l); }
    return true;
  };
  const x = (e.extra ?? {}) as Record<string, unknown>;
  const swap = summerSwap(e);
  const cutout = (cut: number, tex = how.tex): Recipe => ({ max: tex ?? o.tex, cut, most: 4, calm: kind === 'tree' || kind === 'ivy' });
  const recipeOf = (m: Mat, tex = how.tex): Recipe => (m.cut ? cutout(m.cutoff, tex) : { max: kind === 'tree' && o.near > 8000 ? Math.min(512, tex ?? 512) : 256 });
  if (half) {
    for (const l of slice!.levels!) await fetchLevel(l, true);
    if (levels.length < slice!.levels!.length) throw new Error(`${e.id}: level missing`);
  } else {
    await fetchLevel(first);
    for (const l of [...solid].reverse()) if (far === undefined || l <= first || (l <= far && (await fetchLevel(l, kind === 'crop')))) break;
    if (sketch && (!raws.length || levels[0] !== first)) throw new Whole();
  }
  if (sketch && kind === 'tree' && bare(raws[0])) return null;
  if (!raws.length) return null;
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (const r of raws[0]) for (let i = 0; i < r.pos.length; i += 3) box.expandByPoint(v.set(r.pos[i], r.pos[i + 1], r.pos[i + 2]));
  const core = raws[0].find((r) => r.mat.name === 'core');
  if (core) { box.makeEmpty(); for (let i = 0; i < core.pos.length; i += 3) box.expandByPoint(v.set(core.pos[i], core.pos[i + 1], core.pos[i + 2])); }
  const size = box.getSize(v), h = slice?.bounds?.h ?? box.max.y;
  const num = (k: string) => (typeof x[k] === 'number' ? (x[k] as number) : 0);
  if (core) { const f = (v: number, o: number) => (v > o * 1.8 ? v : v * 1.2); size.set(f(size.x, size.z), h * 1.1, f(size.z, size.x)); }
  if (!(h > 0.03) || !Number.isFinite(size.x)) return null;
  if (num('segment_length_m') && size.x >= size.z) size.x = num('segment_length_m');
  if (Array.isArray(x.tile_m)) { size.x = Number(x.tile_m[0]) || size.x; size.z = Number(x.tile_m[1]) || size.z; }
  if (slice?.bounds) size.copy(slice.bounds.size);
  const field = kind === 'crop' && !Array.isArray(x.tile_m);

  const mid = !half && kind === 'tree' && raws.length > 1 ? stepOf(e, solid, levels[0], levels[1]) : undefined;
  if (mid !== undefined) await fetchLevel(mid);
  const last = raws[Math.min(1, raws.length - 1)], total = last.reduce((n, r) => n + r.idx.length / 3, 0);
  const maps = new Map<Mat, THREE.Texture>();
  const swapKey = seasonOf(e, 'summer')?.replace ?? {};
  const take = (i: Image, r: Recipe) => (half ? textures.hold(i, r, how) : textures.get(i, r));
  const prepare = async (m: Mat, l: number) => {
    const recipe = recipeOf(m);
    const swapped = imageAt(assets, swap[m.name] && (e.lods?.find((q) => q.level === levels[l])?.maps?.[swapKey[m.name]] ?? swap[m.name]), m.image);
    const tex = (swapped && (await take(swapped, recipe))) || (m.image && (await take(m.image, recipe))) || white;
    maps.set(m, tex);
    return m.cut ? source.get(tex) : undefined;
  };
  if (!sketch) await together(raws.map(async (rs, l) => {
    await together(rs.map(async (r) => { const px = await prepare(r.mat, l); if (px && kind === 'tree' && rs.length === 1) findWood(r, px); }));
  }));
  if (!sketch && (kind === 'tree' || kind === 'ivy')) {
    const role = classify(e), sp = role?.kind === 'tree' ? SPECIES[role.sp] : undefined;
    const evergreen = x.evergreen === true || (x.deciduous !== true && !!sp?.evergreen && !/larch|larix/.test(words(e)));
    if (!greenUp(raws, maps, evergreen, kind === 'tree', half && { at: slice!.bounds!, free: how.free! })) return null;
  }
  const wind = (x.wind as { sway?: number } | undefined)?.sway;
  const still = /^(snow|leaves|cover|ivy)$/.test(kind), swayK = still ? 0 : typeof wind === 'number' ? 0.4 + wind * 1.2 : 1;
  const make = (rs: Raw[]) => rs.map((r) => build(r, maps.get(r.mat)!, h, swayK));
  const lods = [sketch || half === 'coarse' ? [] : make(raws[0])];
  const leafTris = last.filter((r) => isLeaf(r.mat)).reduce((n, r) => n + r.idx.length / 3, 0);
  const keep = total > o.mid * 1.3 && leafTris ? Math.min(1, Math.max(0.3, (o.mid - (total - leafTris) * 0.5) / leafTris)) : 0;
  if (sketch || half === 'fine') lods.push([]);
  else if (keep) lods.push(make(last.map((r) => (isLeaf(r.mat) ? thin(r, keep) : r))));
  else lods.push(raws.length > 1 || half ? make(last) : lods[0]);

  if (field) {
    const row = num('row_spacing_m') || 0.76, gap = Math.max(0.5, num('plant_spacing_m'), size.x);
    if (!sketch) for (let l = 0; l < 2; l++) lods[l] = make(last.map((r) => rows(thin(r, 0.5), gap, row, 2.5)));
    size.set(2.5, h, row * 2);
  }
  let slices: Slices | undefined, close: CloseSource | undefined;
  if (o.close && !half && kind === 'tree' && e.extra?.hifi === true) {
    const seen = raws[0].map((r) => r.mat);
    close = {
      entry: e,
      async enrich(now, look, opt) {
        if (now.length !== seen.length) return null;
        const via = through(assets, opt.read);
        let gained = false;
        const parts = await together(seen.map(async (m, i) => {
          const p = now[i], img = p.map.image as { width: number; height: number }, held = Math.max(img.width, img.height);
          const src = m.image?.src, was = m.cut ? (held > 1 ? Math.min(o.tex, held) : o.tex) : 512;
          const plain = typeof src === 'string' && !swap[m.name] && !greened.has(p.map) && held > 1;
          let map: THREE.Texture | null = null;
          const tex = m.cut ? look.tex : look.bark ?? look.tex;
          if (plain && tex > was && sharperAt(imageSize(new Uint8Array(await (await fetchFile(via, src)).arrayBuffer())), was, tex))
            map = await textures.hold(m.image!, m.cut ? { ...cutout(m.cutoff), max: tex } : { max: tex }, opt);
          const r = m.relief, rel = r && (await textures.relief(r, { max: m.cut ? look.leaf ?? look.relief : look.relief, scale: r.scale, ao: r.aoK, rough: r.rough ? r.roughK ?? 1 : undefined }, opt));
          if (!map && !rel) return p;
          gained = true;
          const out: Part = { ...p, geo: borrow(p.geo), map: map ?? p.map };
          if (rel) {
            const open = p.leaf ? occlusion.get(rel) : undefined, { position, uv, tint } = p.geo.attributes;
            out.relief = { map: rel, rough: !!r!.rough, gain: open ? cavityGain(open, { pos: position.array, uv: uv.array, tint: tint.array, idx: p.geo.index!.array }, p.cutout ? coverFor(out.map, source) ?? coverLeft(out.map) : null) : 1 };
          }
          return out;
        }));
        return gained ? parts : null;
      },
    };
    planClose(close, seen, o.tex, swap);
  }
  if (sketch) {
    const bounds = { h, size: size.clone() }, count = (rs: Raw[]) => rs.reduce((n, r) => n + r.idx.length / 3, 0);
    const near = levels.slice(2).concat(levels[0]).reverse(), far1 = levels[Math.min(1, levels.length - 1)];
    slices = {
      kind, tex: o.tex, fine: levels.length > 1 && !field,
      tris: [count(raws[0]), total - leafTris * (1 - (keep || 1)), raws[2] ? count(raws[2]) : 0],
      load: async (only, how = {}) => {
        const free = (how = { ...how, free: how.free ?? [] }).free!, reads: (() => void)[] = [];
        reading.set(how, reads);
        try { const a = (await load(assets, textures, e, o, kind, { only, how, bounds, levels: only === 'fine' ? near : [far1] }))!; if (reads.length) reading.set(a, reads); const left = spares.get(how); if (left) spares.set(a, left); return a; } catch (err) { for (const f of free.splice(0)) f(); throw err; }
      },
    };
    if (textures.packer) {
      const mats = raws.map((rs) => rs.map((r) => r.mat));
      slices.expect = (look) => mats.forEach((ms, l) => {
        const side: Half = l === 1 || mats.length < 2 ? 'coarse' : 'fine';
        for (const m of ms) {
          const swapped = imageAt(assets, swap[m.name] && (e.lods?.find((q) => q.level === levels[l])?.maps?.[swapKey[m.name]] ?? swap[m.name]), m.image);
          for (const img of [swapped, m.image]) if (img) textures.users.add(`${e.id}:${side}`, `${img.src}|${liveKey(img, recipeOf(m, look[side].tex))}`);
        }
      });
    }
  }
  const c = e.collider as (AssetEntry['collider'] & { parts?: { type: string; radius?: number }[] }) | undefined;
  const trunk = num('trunk_radius_m') || (c?.type === 'cylinder' || c?.type === 'capsule' ? c.radius : c?.parts?.find((p) => p.radius)?.radius);
  return {
    id: e.id, name: (x.common_name as string) ?? e.name ?? e.id, lods, between: sketch ? undefined : (half ? raws[1] : raws[2]) && make(raws[half ? 1 : 2]), height: h,
    radius: num('crown_radius_m') || Math.max(size.x, size.z) / 2, size, trunk, weight: num('abundance_weight') || 0.02,
    species: String(x.species ?? x.scientific_name ?? ''), tags: text(e.id), words: text(e.id, e.name, x.scientific_name),
    ...(slices && { slices }),
    ...(close && { close }),
  };
}

function borrow(g: THREE.BufferGeometry) {
  const b = new THREE.BufferGeometry();
  for (const k in g.attributes) b.setAttribute(k, g.attributes[k]);
  b.setIndex(g.index); b.boundingBox = g.boundingBox; Object.assign(b.userData, g.userData);
  return b;
}

export interface Library {
  trees: Map<number, Authored[]>;
  local?: Authored[];
  plants: Map<string, Authored[]>;
}

const speciesKey = (e: AssetEntry) => String(e.extra?.species ?? e.id);

export function choose<T extends { e: AssetEntry; w: number }>(list: T[], cap: number, isTree = true): T[] {
  const species = (c: T) => speciesKey(c.e), size = (c: T) => c.e.scale?.size_m?.[1] ?? 1;
  const total = new Map<string, number>();
  for (const c of list) total.set(species(c), (total.get(species(c)) ?? 0) + c.w);
  const share = (c: T) => total.get(species(c))!;
  const sorted = [...list].sort((a, b) => share(b) - share(a) || b.w - a.w || size(b) - size(a) || a.e.id.localeCompare(b.e.id));
  const chosen = sorted.slice(0, 1);
  while (chosen.length < cap && chosen.length < sorted.length) {
    const score = (c: T) => {
      const gap = Math.min(...chosen.map((d) => Math.abs(Math.log(size(c) / size(d)))));
      return chosen.some((d) => species(d) === species(c)) ? c.w * 0.15 * (1 + (isTree ? gap * 3 : 0)) : share(c) * (1 + (isTree ? gap * 3 : 0));
    };
    chosen.push(sorted.filter((c) => !chosen.includes(c)).reduce((a, b) => (score(b) > score(a) ? b : a)));
  }
  return chosen;
}

const CAP: Partial<Record<PlantKind, number>> = { flowers: 6, grasses: 4, prairie: 5, shrub: 4, hedge: 2, crop: 2, tuft: 1 };

export const USES: Record<Use, RegExp[]> = {
  evergreen: [/yew|juniper/, /boxwood|holly/],
  round: [/boxwood/, /yew/],
  accent: [/hydrangea|viburnum|lilac/, /yew/],
  bloom: [/marigold|begonia|salvia/, /ageratum/],
  border: [/hosta|daylily|liriope/],
  shade: [/hosta|fern/],
  native: [/coneflower/, /susan|rudbeckia/],
};

interface Cand { e: AssetEntry; kind: string; w: number }

export const beside = new WeakMap<Assets, (load: (skip: Skip, again?: boolean) => Promise<Library>) => Promise<Library>>();
export type Skip = (kind: string) => boolean;
export function besideOn(from: Assets, view: Assets) { const f = beside.get(from); if (f) { beside.delete(from); beside.set(view, f); } return view; }

function atlasUse(assets: Assets, trees: { e: AssetEntry; w: number }[], o: LoadOpts) {
  return Promise.all(trees.map(async ({ e, w }): Promise<AtlasUse<AssetEntry>> => {
    const [first, far] = pickLevels(e, o), mid = far === undefined ? undefined : stepOf(e, solidLevels(e), first, far), swap = summerSwap(e);
    const parts = (await Promise.all([first, mid].map((l) => (l === undefined ? [] : outline(assets, e, l))))).flat();
    return { tree: e, w, files: parts.flatMap((p) => { const f = p ? (p.mat.cut && (swap[p.mat.name] || p.mat.image)) || undefined : `#${e.id}`; return f ? [f] : []; }) };
  }));
}

export async function loadLibrary(assets: Assets, o: LoadOpts, perSpecies: number, pool = new Pool()): Promise<Library> {
  const other = beside.get(assets);
  if (other && !o.skip) { beside.delete(assets); return other((skip, again) => loadLibrary(assets, { ...o, skip, onTree: again ? undefined : o.onTree }, perSpecies, pool)); }
  const lib: Library = { trees: new Map(), plants: new Map() };
  const groups = new Map<string, Cand[]>(), spare = new Map<string, Cand[]>(), local: AssetEntry[] = [];
  const all = assets.find('vegetation').filter((e) => {
    const r = !setAside(e) && classify(e);
    if (!r || o.skip?.(r.kind)) return false;
    if (r.kind !== 'tree' || !isLocal(e)) return true;
    local.push(e);
    return false;
  });
  const keyOf = (role: NonNullable<Role>) => (role.kind === 'tree' ? String(role.sp >= 0 ? role.sp : speciesIndex('maple')) : role.kind as string);
  const add = (into: Map<string, Cand[]>, e: AssetEntry) => {
    const role = classify(e)!, k = keyOf(role);
    let w = typeof e.extra?.abundance_weight === 'number' ? e.extra.abundance_weight : 0.02;
    if (only(e).length) w *= 3;
    if (role.kind === 'crop' && !e.extra?.tile_m) w *= 0.1;
    if (/hosta|boxwood|_yew/.test(e.id)) w *= 2;
    if (role.kind !== 'tree' && role.kind !== 'ivy' && (e.scale?.size_m?.[1] ?? 1) > 2.5) w *= 0.3;
    into.set(k, [...(into.get(k) ?? []), { e, kind: role.kind, w }]);
  };
  const picks = inSummer(all);
  for (const e of picks.list) add(groups, e);
  for (const e of picks.spare) add(spare, e);
  for (const [k, l] of spare) if (!groups.has(k)) { groups.set(k, l); spare.delete(k); }
  const sets: { k: string; kind: string; list: Cand[]; chosen: Cand[] }[] = [];
  for (const [k, found] of groups) {
    const kind = found[0].kind, isTree = kind === 'tree';
    let list = found.some((c) => c.e.extra?.hifi) ? found.map((c) => (c.e.extra?.hifi ? { ...c, w: c.w * 4 } : c)) : found;
    const sci = (c: Cand) => c.e.extra?.scientific_name ?? c.e.id;
    if (kind === 'crop') list = [...list].sort((a, b) => b.w - a.w).filter((c, i, l) => l.findIndex((d) => sci(d) === sci(c)) === i);
    const most = CAP[kind as PlantKind] ?? 2;
    sets.push({ k, kind, list, chosen: choose(list, isTree ? o.perClass ?? perSpecies : perSpecies > 2 ? most : Math.ceil(most / 2), isTree) });
  }
  const nearby = o.local ? inSummer(local).list : [];
  const standing = [...sets.flatMap((s) => (s.kind === 'tree' ? s.chosen : [])), ...nearby.map((e) => ({ e, w: 1 }))];
  const less = allFit(standing.length, o.tex) ? new Set<AssetEntry>() : shrunk(await atlasUse(assets, standing, o), o.tex);
  const textures = new Textures(pool, assets);
  if (o.stream) textures.packer = o.packer;
  const tree = (e: AssetEntry) => {
    const whole = () => load(assets, textures, e, less.has(e) ? { ...o, tex: SMALL } : o, 'tree');
    return o.stream ? load(assets, textures, e, o, 'tree', { how: {} }).then((a) => { if (a?.slices && less.has(e)) a.slices.farTex = SMALL / 2; return a; })
      .catch((err) => { if (err instanceof Whole) return whole(); throw err; }) : whole();
  };
  const heroes = o.local ? Promise.all(nearby.map((e) => tree(e)
    .then((a) => { if (a) { a.haunt = hauntOf(e, Number(keyOf(classify(e)!))); o.onTree?.(a); } return a; })
    .catch((err) => { console.warn(`nature: asset ${e.id}`, err); return null; }))).then((l) => { lib.local = l.filter((a): a is Authored => !!a); }) : null;
  sets.sort((a, b) => Number(b.kind === 'tree') - Number(a.kind === 'tree'));
  await Promise.all(sets.map(async ({ k, kind, list, chosen }) => {
    const isTree = kind === 'tree';
    const opt: LoadOpts = { ...o, near: o.near / (kind === 'crop' ? 30 : 6), mid: o.mid / 4, tex: Math.min(o.tex, o.near > 8000 && /shrub|hedge|flowers|crop/.test(kind) ? 512 : 256) };
    const whole = (c: Cand) => load(assets, textures, c.e, opt, kind);
    const one = (c: Cand) => (isTree ? tree(c.e) : o.stream ? load(assets, textures, c.e, opt, kind, { how: {} }).catch((err) => { if (err instanceof Whole) return whole(c); throw err; }) : whole(c)).then((a) => { if (a && isTree) o.onTree?.(a); return a; }).catch((err) => { console.warn(`nature: asset ${c.e.id}`, err); return null; });
    let r = await Promise.all(chosen.map(one));
    if (isTree && !r.some(Boolean)) {
      const rest = [...list.filter((c) => !chosen.includes(c)), ...(spare.get(k) ?? [])];
      chosen = rest.length ? choose(rest, 1) : []; list = chosen;
      r = await Promise.all(chosen.map(one));
    }
    const ok = r.filter((a): a is Authored => !!a);
    if (!ok.length) return;
    if (!isTree) { lib.plants.set(k, ok); return; }
    r.forEach((a, i) => {
      if (!a) return;
      const mine = speciesKey(chosen[i].e);
      a.weight = list.filter((c) => speciesKey(c.e) === mine).reduce((n, c) => n + c.w, 0) / r.filter((b, j) => b && speciesKey(chosen[j].e) === mine).length;
    });
    lib.trees.set(Number(k), ok);
  }));
  await heroes;
  return lib;
}

export function bakeParts(parts: Pick<Part, 'geo' | 'cutout'>[], px: (i: number) => Pixels | null): BakePart[] {
  return parts.map(({ geo: g, cutout }, i) => {
    const a = (k: string) => g.attributes[k].array as Float32Array;
    return { pos: a('position'), nor: a('normal'), uv: a('uv'), tint: a('tint'), crown: a('crown'), idx: Uint32Array.from(g.index!.array), px: px(i), cutout };
  });
}
