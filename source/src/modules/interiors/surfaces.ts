import { readsSecond } from './hillclimb/mem-inside-occlusion.ts';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Assets } from '../../core/assets.ts';
import type { Business } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import { MATERIAL_KEYS, type BuildingScope, type MaterialLookup, type MaterialsService, type SurfaceInfo } from '../materials/api.ts';
import { fitSigns, signFaces } from './blur/texelfit-signs.ts';
import { forMeshes, remaking, watchedGet, wears } from './ewperf/inbuild-remake.ts';
import type { Weave } from './character.ts';
import { carryFinish, soften } from './v2/finishfix-ceiling.ts';
import { repaired } from './seamless/firstpipes-finish.ts';
import { CLADDING, claddingMaterial } from './v2/finishfix-wood.ts';
import { goodsMaterial, isGoods } from './v2/stock-material.ts';
import { LIGHT_RANGE } from './lightmap.ts';
import { Gain } from './v2/light-shade.ts';
import { GlowShade } from './v2/glow-shade.ts';
import { type Buf, type CoreMat, type Mat, type Mesher } from './mesher.ts';
import type { Site } from './match.ts';
import { INDOOR_BRICK, brickFor, brickMaterial } from './v2/finishfix-brick.ts';
import type { PRoom } from './plan.ts';
import { common, commonAlbedo, commonFill } from './ewperf/variants.ts';
import { Graphs, litAo, litColor, litGain, litMap, wear, type Graph, type Lit } from './seamless/graphs.ts';
import { libraryStandIns, shareLibraryGraph } from './seamless/library-graphs.ts';
import { TenantSurfaces } from './tenant-surfaces.ts';
import { Variants } from './variants.ts';
import { venueSurface, type Need } from './venue.ts';
import { fadesVertices, keepVertexAlpha } from './vertex-alpha.ts';
import { WALL_TILE, bandSpec, wallAliases, type BandSpec } from './wall-finishes.ts';

type Skin = { mat: Mat; tint: boolean };

type N = any;
const T: N = TSL;

const SHARED: Partial<Record<CoreMat, string>> = {
  wood: 'wood', floor_wood: 'floor_wood', floor_tile: 'floor_tile', floor_carpet: 'floor_carpet',
  floor_terrazzo: 'floor_terrazzo', wall_paint: 'wall_paint', ceiling_tile: 'ceiling_tile', concrete: 'concrete',
  brick: 'brick_red', stone: 'limestone', paint: 'paint', fabric: 'fabric',
};

export function lightTexture(data: Uint8Array, w: number, h: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

function authoredSurface(lib: MaterialLookup | undefined, name: string): string | null {
  if (!name || !lib?.info || !lib.resolve || (MATERIAL_KEYS as readonly string[]).includes(name)) return null;
  const core = lib.resolve(name);
  if (!core || core.startsWith('glass') || core === 'water') return null;
  const a = lib.info(name).asset;
  return a && a !== lib.info(core).asset ? a : null;
}

export function pattern(kind: Weave, u: number, v: number) {
  const line = (d: number, w: number) => Math.max(0, Math.min(1, (w - Math.abs(d)) * 60));
  const x = u - 0.5, y = v - 0.5, ax = Math.abs(x), ay = Math.abs(y);
  switch (kind) {
    case 'checker': return (Math.floor(u * 2) + Math.floor(v * 2)) % 2;
    case 'diamond': {
      const d = ax + ay;
      return Math.max(line(d - 0.5, 0.035), line(d - 0.3, 0.015) * 0.6, line(d, 0.09));
    }
    case 'medallion': {
      const r = Math.hypot(x, y), a = Math.atan2(y, x), c = Math.hypot(0.5 - ax, 0.5 - ay);
      return Math.max(line(r - 0.36, 0.02), line(r - (0.2 + 0.07 * Math.cos(a * 8)), 0.025), line(r, 0.07), line(c - 0.16, 0.02) * 0.7, line(c, 0.06));
    }
    case 'damask': {
      const ogee = 0.27 + 0.16 * Math.cos(v * Math.PI * 2), leaf = 0.13 * Math.sin(Math.PI * Math.min(1, Math.max(0, (v - 0.15) / 0.7))) * (0.75 + 0.25 * Math.sin(v * 40));
      return Math.max(line(ax - ogee, 0.025) * 0.8, (leaf > 0.01 ? Math.max(line(ax - leaf, 0.02), line(ax, 0.025)) : 0) * 0.75, line(Math.hypot(0.5 - ax, 0.5 - ay), 0.08) * 0.8);
    }
    default: { const never: never = kind; return never; }
  }
}
const WEAVE_SIZE: Record<Weave, number> = { checker: 1.1, diamond: 0.9, medallion: 1.6, damask: 1 };
const hex6 = (c: number) => c.toString(16).padStart(6, '0');
export const woven = (kind: Weave, a: number, b: number): Mat => `weave:${kind}:${hex6(a)}:${hex6(b)}`;

function weaveTexture(kind: Weave, a: number, b: number) {
  const S = 256, data = new Uint8Array(S * S * 4), A = [(a >> 16) & 255, (a >> 8) & 255, a & 255], B = [(b >> 16) & 255, (b >> 8) & 255, b & 255];
  let s = 7;
  const grain = kind === 'checker' ? 0.05 : 0.16;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const f = pattern(kind, (i + 0.5) / S, (j + 0.5) / S), o = (j * S + i) * 4;
    s = (s * 16807) % 2147483647;
    const n = 1 + ((s / 2147483647) - 0.5) * grain;
    for (let k = 0; k < 3; k++) data[o + k] = Math.min(255, (A[k] + (B[k] - A[k]) * f) * n);
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export class Surfaces {
  private lib: MaterialLookup;
  private cache = new Map<Mat, THREE.Material>();
  readonly light: N = T.texture(lightTexture(new Uint8Array([128, 128, 128, 255]), 1, 1));
  readonly xf: N = T.uniform(new THREE.Vector4(0, 0, 1, 0));
  readonly ext: N = T.uniform(new THREE.Vector4(0, 0, 1, 1));
  private gain = new Gain();
  private glow = new GlowShade();
  readonly floorY: N = T.uniform(0);
  readonly sky: N = T.uniform(new THREE.Color(1, 1, 1));
  private weaves = new Map<Mat, THREE.Texture>();
  sign = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  private signTex: N = T.texture(new THREE.Texture());
  private assets: Assets | undefined;
  constructor(lib: MaterialLookup, assets?: Assets) {
    this.lib = lib; this.assets = assets; this.variants = new Variants(assets?.entries?.values() ?? []);
    this.tenants = new TenantSurfaces(assets?.entries?.values() ?? []); this.walled = wallAliases(assets?.entries?.values() ?? []);
  }

  private variants: Variants;
  private vary = new Map<string, string>();
  variant(need: Need, seed: number): { mat: Mat; tint: boolean } | undefined {
    if (!this.variants.size || need.styled) return undefined;
    const id = this.variants.pick(need.role, [need.given, need.usual], [need.raw ?? '', need.kind], seed);
    const s = id && this.streamed(id);
    if (!id || !s) return undefined;
    const tint = this.assets?.get(id)?.extra?.tintable === true;
    return { mat: `lib:var:${s}${tint ? ':tint' : ''}`, tint };
  }
  private catalogue: Map<string, SurfaceInfo> | undefined;
  private streamed(asset: string) {
    let s = this.vary.get(asset);
    if (s === undefined) {
      const lib = this.lib as Partial<MaterialsService>;
      if (!lib?.surfaces) return undefined;
      this.catalogue ??= new Map(lib.surfaces().flatMap((q): [string, SurfaceInfo][] => (q.asset ? [[q.asset, q]] : [])));
      s = this.catalogue.get(asset)?.id ?? '';
      this.vary.set(asset, s);
    }
    return s || undefined;
  }

  private tenants: TenantSurfaces;
  private walled: Map<string, string[]>;
  private here: { seed: number; sites?: Site[] } | undefined;
  prepare(ctx: Ctx, building: string, rooms: readonly PRoom[], tenant: (id: string) => Business | undefined) {
    brickFor(this, this.lib, ctx, building);
    this.here = { seed: [...building].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7), sites: this.tenants.size ? this.tenants.sites(ctx, building, rooms, tenant) : undefined };
  }
  private choose(r: PRoom, need: Need, here: { seed: number; sites?: Site[] }): Skin | undefined {
    const t = here.sites && this.tenants.pick(here.sites[r.i], r, need), s = t && this.streamed(t.id);
    if (t && s) return { mat: `lib:var:${s}${t.tint ? ':tint' : ''}`, tint: t.tint };
    return this.venue({ ...need, room: undefined }) ?? this.variant(need, here.seed)
      ?? (need.role === 'wall' ? this.wall(need.plain ?? '', need.recolour) : need.role === 'floor' ? this.floorSkin(need.plain ?? '', need.recolour) : undefined);
  }

  floorSkin(name: string, recolour = false): Skin | undefined {
    return this.surface(name, recolour || (/rubber/.test(name) && !!this.lib?.resolve && this.lib.resolve(name) === 'asphalt'));
  }

  wall(name: string, recolour = false): Skin | undefined {
    if (!name || /glass|plaster_ornate/.test(name)) return undefined;
    for (const id of this.walled.get(name) ?? []) {
      const key = this.assets?.get(id)?.extra?.material_key, as = typeof key === 'string' && authoredSurface(this.lib, key) === id ? key : id;
      if (authoredSurface(this.lib, as) === id) return this.surface(as, recolour);
    }
    return this.surface(WALL_TILE(name), recolour) ?? this.surface(name, recolour);
  }

  private bands = new Map<Mat, BandSpec | null>();
  band(k: Mat): BandSpec | undefined {
    if (!k.startsWith('lib:')) return undefined;
    let out = this.bands.get(k);
    if (out === undefined) {
      const key = k.replace(/:tint$/, '').slice(4);
      const own = key.startsWith('own:') ? this.scope?.find(key.slice(4)) : undefined;
      const v = key.startsWith('var:') && this.catalogue ? [...this.catalogue.values()].find((q) => q.id === key.slice(4)) : undefined;
      const info = own ?? v ?? (/^(own|var):/.test(key) ? undefined : this.lib.info(key));
      const e = info?.asset ? this.assets?.get(info.asset) : undefined, x = e?.extra ?? {};
      const names = own ? '' : [v ? '' : key, e?.id, x.material_key, x.variant_of].filter((q) => typeof q === 'string').join(' ').toLowerCase();
      out = (info && bandSpec(names, e, info.tileSize[1], 0) && bandSpec(names, e, info.tileSize[1], info.color.getHex())) || null;
      this.bands.set(k, out);
    }
    return out ?? undefined;
  }

  setSign(t: THREE.Texture) { fitSigns(t); this.signTex.value = t; }
  signStandIn(t: THREE.Texture) { if (!(this.signTex.value as THREE.Texture).image) this.signTex.value = t; }
  private scope: BuildingScope | undefined;
  adopt(scope: BuildingScope | undefined) { this.dropScope(); this.scope = scope; }
  forget() { for (const m of this.cache.values()) m.dispose(); this.cache.clear(); this.bands.clear(); }
  requests(k: Mat) {
    const out: { name: string; variant?: string }[] = [];
    const ask = (name: string, o?: { variant?: number | string }) => { out.push({ name, variant: typeof o?.variant === 'string' ? o.variant : undefined }); return new THREE.MeshStandardNodeMaterial(); };
    const probe: Surfaces = Object.assign(Object.create(this), { lib: { get: ask, clone: ask, resolve: (n: string) => this.lib?.resolve(n), info: (n: string) => this.lib?.info(n) }, scope: undefined, cache: new Map(), weaves: new Map(), graphs: new Graphs() });
    probe.get(k);
    return out;
  }
  private dropScope() {
    this.bands.clear();
    if (!this.scope) return;
    for (const [k, m] of this.cache) if (k.startsWith('lib:own:')) { m.dispose(); this.cache.delete(k); }
    this.scope.release(); this.scope = undefined;
  }
  venue(need: Need): { mat: Mat; tint: boolean } | undefined {
    if (need.room && this.here) return this.choose(need.room, need, this.here);
    const m = this.scope && venueSurface(this.scope, need);
    return m ? { mat: `lib:own:${m.asset}${m.tintable ? ':tint' : ''}`, tint: m.tintable } : undefined;
  }
  release() {
    this.dropScope(); this.here = undefined;
    for (const [k, t] of this.weaves) { t.dispose(); this.cache.get(k)?.dispose(); this.cache.delete(k); }
    this.weaves.clear();
    const blank = lightTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    this.setLight(blank, 0, 0, 1, 0, 0, 0, 1, 1);
    this.signTex.value = blank;
  }
  setLight(t: THREE.Texture, ox: number, oz: number, c: number, s: number, x0: number, z0: number, w: number, h: number, y = 0) {
    this.floorY.value = y;
    this.gain.set(t);
    if (this.light.value !== t) (this.light.value as THREE.Texture).dispose();
    this.light.value = t; this.xf.value.set(ox, oz, c, s); this.ext.value.set(x0, z0, 1 / w, 1 / h);
    this.glow.set(t);
  }

  private graphs = new Graphs();
  private lit(m: THREE.MeshStandardNodeMaterial, g: Graph) {
    m.userData.weather = false; m.vertexColors = false; m.map = m.aoMap = null;
    return wear(m, g);
  }
  private fromLibrary(m: Lit, gain: number, k?: Mat) {
    const shared = shareLibraryGraph(m);
    const base = (m.colorNode ?? null) as N, occ = m.aoNode as N;
    m.litGain = gain;
    if ((shared || (m as { surf?: object }).surf) && carryFinish(m, k)) return this.lit(m, this.graphs.around(base, occ, () => this.graph(repaired(base.mul(litGain())), 0.36, occ)));
    const c = (base ?? T.vec3(1)).mul(gain), soft = k ? soften(k, c, m.color) : c;
    if (soft !== c) return this.lit(m, this.graph(soft, 0.36, occ));
    const make = () => this.graph((base ?? T.vec3(1)).mul(litGain()), 0.36, occ);
    return this.lit(m, base ? this.graphs.around(base, occ, make) : this.graphs.of(occ ? `bare${occ.id}` : 'bare', null, null, make));
  }
  libraryStandIns() { return libraryStandIns().map((m) => this.fromLibrary(m, 1)); }
  private plainLit(m: THREE.MeshStandardNodeMaterial, fill = 0.36, map?: THREE.Texture, span = 1) { return this.lit(common(m, fill, map, span), this.graphs.of('common', null, null, () => this.graph(commonAlbedo(), commonFill(0.36)))); }
  private graph(albedo: N, fill: N = 0.36, occ: N = null, tint: N = T.attribute('color', 'vec3')): Graph {
    const p = T.positionWorld, n = T.normalWorld;
    const q = p.xz.add(n.xz.mul(0.35)).sub(this.xf.xy);
    const loc = T.vec2(q.x.mul(this.xf.z).sub(q.y.mul(this.xf.w)), q.x.mul(this.xf.w).add(q.y.mul(this.xf.z)));
    const uv = loc.sub(this.ext.xy).mul(this.ext.zw);
    const S = this.light.sample(uv), L = S.rgb.mul(LIGHT_RANGE);
    const low = T.smoothstep(0.05, 0.3, p.y.sub(this.floorY)).oneMinus(), open = T.mix(T.float(1), S.a, low);
    const hemi = n.y.mul(0.22).add(0.9).add(n.x.mul(0.08)).add(n.z.mul(-0.04));
    const col = this.glow.at(this.gain.at(albedo.mul(tint).min(1), uv, p.y.sub(this.floorY), this.xf), uv, p.y.sub(this.floorY));
    const ao = T.saturate(T.dot(L, T.vec3(0.36))).mul(open);
    return { color: col.mul(0.55), ao: occ ? ao.mul(occ) : ao, emissive: col.mul(L).mul(hemi).mul(open).mul(fill) };
  }

  get(k: Mat): THREE.Material {
    if (remaking(this)) return watchedGet(k, this.cache.get(k), () => this.make(k));
    return this.make(k);
  }
  remake(k: Mat, old: THREE.Material) { old.dispose(); this.cache.delete(k); this.bands.delete(k); return this.make(k); }
  private make(k: Mat): THREE.Material {
    let m = this.cache.get(k);
    if (m) return m;
    if (k === CLADDING) return this.keep(k, claddingMaterial(this.lib, (c, a, occ) => this.lit(c, this.graph(a, 0.36, occ))));
    if (k.startsWith('lib:')) {
      const tint = k.endsWith(':tint'), key = tint ? k.slice(4, -5) : k.slice(4);
      if (k === INDOOR_BRICK) return this.keep(k, brickMaterial(this.lib, (c, a, occ, tint) => this.lit(c, this.graph(a, 0.36, occ, tint))));
      if (key.startsWith('var:')) {
        const v = this.lib.clone(key.slice(4), tint ? { variant: key.slice(4), color: 0xffffff, vertexColors: true, weather: false } : { variant: key.slice(4), weather: false });
        return this.keep(k, this.fromLibrary(v, tint ? 1 / Math.max(0.05, v.color.r, v.color.g, v.color.b) : 1, k));
      }
      const own = key.startsWith('own:'), lib = (own && this.scope ? this.scope : this.lib).clone(own ? key.slice(4) : key, tint ? { color: 0xffffff, vertexColors: true, weather: false } : { weather: false });
      const gain = tint ? 1 / Math.max(0.05, lib.color.r, lib.color.g, lib.color.b) : 1;
      return this.keep(k, this.fromLibrary(lib, gain, own ? undefined : k));
    }
    if (isGoods(k)) return this.keep(k, goodsMaterial(k, this.weaves, (g, a) => this.lit(g, this.graph(a))));
    if (k.startsWith('weave:')) {
      const [, kind, a, b] = k.split(':') as [string, Weave, string, string], t = weaveTexture(kind, parseInt(a, 16), parseInt(b, 16));
      this.weaves.set(k, t);
      const w: Lit = new THREE.MeshStandardNodeMaterial({ roughness: kind === 'checker' ? 0.3 : 0.95 });
      return this.keep(k, this.plainLit(w, 0.36, t, WEAVE_SIZE[kind]));
    }
    const sh = SHARED[k as CoreMat];
    if (sh) {
      const lib = this.lib?.clone(sh, { color: 0xffffff, vertexColors: true, weather: false });
      if (lib?.colorNode) m = this.fromLibrary(lib, 1 / Math.max(0.05, lib.color.r, lib.color.g, lib.color.b), k);
      else m = this.plainLit(new THREE.MeshStandardNodeMaterial({ roughness: 0.8 }));
    } else if (k === 'metal') m = this.plainLit(new THREE.MeshStandardNodeMaterial({ roughness: 0.38, metalness: 0.7 }), 0.28);
    else if (k === 'gloss') m = this.plainLit(new THREE.MeshStandardNodeMaterial({ roughness: 0.25 }));
    else if (k === 'sky') { const s = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); s.colorNode = T.attribute('color', 'vec3').mul(this.sky); m = s; }
    else if (k === 'glow') m = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.7, 1.7, 1.7), vertexColors: true });
    else if (k === 'glass') m = new THREE.MeshStandardNodeMaterial({ color: 0x8aa0b0, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.16, depthWrite: false });
    else { m = this.plainLit(this.sign); const tex = this.signTex; Object.defineProperty(m, 'litMap', { configurable: true, get: () => tex.value, set() {} }); }
    return this.keep(k, m);
  }
  modelled(src: THREE.Material, common: THREE.Material = src): THREE.Material {
    const o = src as THREE.MeshStandardMaterial, s = common as THREE.MeshStandardMaterial;
    if (!o.isMeshStandardMaterial || o.transparent || o.name.startsWith('emissive_') || o.emissiveMap) return common;
    const m: Lit = new THREE.MeshStandardNodeMaterial({ name: s.name, side: s.side, normalMap: s.normalMap, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap, roughness: s.roughness, metalness: s.metalness });
    m.normalScale.copy(s.normalScale);
    m.litTint = s.color.clone(); m.litMap = s.map ?? null; m.litAo = s.aoMap ?? null;
    const cut = !!s.map && s.alphaTest > 0, faded = fadesVertices(s), second = readsSecond(s);
    if (cut || faded) m.alphaTest = s.alphaTest;
    const shape = `model${cut ? 'c' : ''}${faded ? `f${cut ? '' : s.opacity}` : ''}${s.vertexColors ? 'v' : ''}`;
    return this.lit(m, this.graphs.of(shape, s.map, s.aoMap, () => {
      const c: N = litColor(), tex: N = s.map ? litMap() : null;
      const g = this.graph(tex ? tex.rgb.mul(c) : c, 0.36, s.aoMap ? litAo(second).r : null, s.vertexColors ? T.attribute('color', 'vec3') : T.vec3(1));
      const o = { opacityNode: cut ? tex.a : null, alphaTest: 0 } as unknown as THREE.MeshStandardNodeMaterial;
      keepVertexAlpha(s, o);
      if (o.opacityNode) g.opacity = o.opacityNode;
      return g;
    }, second));
  }
  private keep(k: Mat, m: THREE.Material) { this.cache.set(k, m); return m; }

  private named = new Map<string, { mat: Mat; tint: boolean } | null>();
  private byAsset = new Map<string, string>();
  surface(name: string, recolour = false): { mat: Mat; tint: boolean } | undefined {
    if (!name) return undefined;
    if (recolour) { const s = this.surface(name); return s && { mat: s.tint ? s.mat : `${s.mat}:tint` as Mat, tint: true }; }
    const hit = this.named.get(name);
    if (hit !== undefined) return hit ?? undefined;
    const a = authoredSurface(this.lib, name);
    let out: { mat: Mat; tint: boolean } | null = null;
    if (a) {
      const flag = this.assets?.get(a)?.extra?.tintable, tint = typeof flag === 'boolean' ? flag : /paint|carpet|fabric/.test(name);
      if (!this.byAsset.has(a)) this.byAsset.set(a, name);
      out = { mat: `lib:${this.byAsset.get(a)}${tint ? ':tint' : ''}`, tint };
    }
    this.named.set(name, out);
    return out ?? undefined;
  }

  private plain = new Map<Mat, THREE.Material>();
  loose(k: Mat): THREE.Material {
    if (k === 'glow' || k === 'glass' || isGoods(k)) return this.get(k);
    let m = this.plain.get(k);
    if (!m) {
      const key = SHARED[k as CoreMat], lib = key && this.lib?.get(key, { color: 0xffffff, vertexColors: true, weather: false });
      this.plain.set(k, (m = lib || new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: k === 'gloss' ? 0.25 : 0.5, metalness: k === 'metal' ? 0.7 : 0 })));
    }
    return m;
  }

  meshes(M: Mesher, into: THREE.Object3D, loose = false) {
    for (const [k, b] of M.bufs) {
      if (!b.idx.length) continue;
      const mesh = new THREE.Mesh(geometry(b), loose ? this.loose(k) : remaking(this) ? forMeshes(() => this.get(k)) : this.get(k));
      if (!loose && remaking(this)) wears(k, mesh);
      mesh.matrixAutoUpdate = false; mesh.name = k;
      if (k === 'sign' && !loose) signFaces(mesh.geometry);
      if (k === 'glass') mesh.renderOrder = 2;
      into.add(mesh);
    }
  }
}

function geometry(b: Buf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
  g.computeBoundingSphere();
  return g;
}
