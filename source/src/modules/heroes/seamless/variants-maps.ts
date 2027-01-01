

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { shaderKnobs, shaderTraits } from '../../../core/seamless/uber.ts';
import { writeFloats } from '../bake.ts';


type N = any;
const T: N = TSL, W: N = THREE;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

const SLOT = '_maps';
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
const TWO = new Set<number>([THREE.RGFormat, THREE.RED_GREEN_RGTC2_Format, THREE.RG11_EAC_Format]);


export interface Family {
  key: string;
  slots: readonly string[];
}
const families = new WeakMap<object, Family>();
export function shareFamily<G>(node: G, family: Family): G {
  if (node) families.set(node as object, family);
  return node;
}


const plainBuf = (a: Attr | undefined, K: unknown, n: number, norm: boolean): a is THREE.BufferAttribute =>
  !!a && (a as THREE.BufferAttribute).isBufferAttribute === true && !(a as N).isFloat16BufferAttribute && !(a as N).isInstancedBufferAttribute && a.itemSize === n && a.array instanceof (K as N) && a.normalized === norm;
const floats = (a: Attr | undefined, n: number): a is THREE.BufferAttribute => plainBuf(a, Float32Array, n, false);
const bytes = (a: Attr | undefined) => plainBuf(a, Uint8Array, 4, true);
const shorts = (a: Attr | undefined, n: number) => plainBuf(a, Uint16Array, n, true);

function read(a: Attr, n: number, fill = 0): Float32Array {
  const out = new Float32Array(a.count * n);
  if (fill) out.fill(fill);
  writeFloats(a, n, out, 0);
  return out;
}

const lasting = new WeakSet<object>();
const blanks = new Map<string, THREE.BufferAttribute>();
function blank(name: string, count: number, make: (n: number) => THREE.BufferAttribute): THREE.BufferAttribute {
  let b = blanks.get(name);
  if (!b || b.count < count) {
    let n = 4096;
    while (n < count) n *= 2;
    blanks.set(name, (b = make(n)));
    lasting.add(b);
  }
  return b;
}
const UV = 'mapsUv', UV1 = 'mapsUv1', TINT = 'mapsTint', FINE = 'mapsFine';
const blankUv = (n: number) => blank(UV, n, (k) => new THREE.BufferAttribute(new Float32Array(k * 2), 2));
const blankUv1 = (n: number) => blank(UV1, n, (k) => new THREE.BufferAttribute(new Uint16Array(k * 2), 2, true));
const blankTint = (n: number) => blank(TINT, n, (k) => new THREE.BufferAttribute(new Uint8Array(k * 4).fill(255), 4, true));
const blankFine = (n: number) => blank(FINE, n, (k) => new THREE.BufferAttribute(new Uint8Array(k * 4).fill(128), 4, true));

export const mapsStats = { shared: 0, left: 0, bytes: 0, ms: 0, why: {} as Record<string, number> };

function split(a: Attr, alpha: boolean): [THREE.BufferAttribute, THREE.BufferAttribute] | null {
  const f = read(a, 4, 1), hi = new Uint8Array(f.length), lo = new Uint8Array(f.length).fill(128);
  for (let i = 0; i < f.length; i++) {
    const v = !alpha && (i & 3) === 3 ? 1 : f[i];
    if (!(v >= 0 && v <= 1)) return null;
    const x = v * 255, b = Math.round(x);
    hi[i] = b;
    lo[i] = Math.max(0, Math.min(255, 128 + Math.round((x - b) * 64)));
  }
  mapsStats.bytes += f.length * 2;
  return [new THREE.BufferAttribute(hi, 4, true), new THREE.BufferAttribute(lo, 4, true)];
}

function second(a: Attr): THREE.BufferAttribute | null {
  if (shorts(a, 2)) return a;
  const f = read(a, 2), out = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const v = f[i];
    if (!(v >= 0 && v <= 1)) return null;
    out[i] = Math.round(v * 65535);
  }
  mapsStats.bytes += out.byteLength;
  return new THREE.BufferAttribute(out, 2, true);
}


function texel(r: number, g: number, b: number) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.name = 'hero-neutral'; t.needsUpdate = true;
  return t;
}
let fills: { white: THREE.Texture; flat: THREE.Texture } | undefined;
const neutral = () => (fills ??= { white: texel(255, 255, 255), flat: texel(128, 128, 255) });

const same = (a: THREE.Texture, b: THREE.Texture) => a === b || (a.source === b.source && a.channel === b.channel && a.wrapS === b.wrapS && a.wrapT === b.wrapT &&
  a.colorSpace === b.colorSpace && a.magFilter === b.magFilter && a.minFilter === b.minFilter && a.flipY === b.flipY && a.anisotropy === b.anisotropy);
const dataOf = (m: N): THREE.Texture | null => m.roughnessMap ?? m.metalnessMap ?? null;

class Values {
  cls: Cls; m: N;
  packed: boolean;
  on = new THREE.Vector4();
  mode = new THREE.Vector4();
  gainV = new THREE.Vector4(); biasV = new THREE.Vector4();
  misc = new THREE.Vector4();
  spec = new THREE.Vector4(0.04, 0.04, 0.04, 1);
  seen: unknown[] = [];
  constructor(m: N, cls: Cls, packed: boolean) {
    this.m = m; this.cls = cls; this.packed = packed;
    cls.knobs.forEach((k, i) => this.misc.setComponent(i, shaderKnobs().get(k)!(m) ? 1 : 0));
    this.misc.z = m.side === THREE.FrontSide ? 1 : 0;
    this.sync();
  }
  get map() { return this.m.map ?? neutral().white; }
  get normal() { return this.m.normalMap ?? neutral().flat; }
  get data() { return dataOf(this.m) ?? (this.packed ? this.m.aoMap : null) ?? neutral().white; }
  get ao() { return (!this.packed && this.m.aoMap) || neutral().white; }
  get glow() { return this.m.emissiveMap ?? neutral().white; }
  get a() { this.sync(); return this.on; }
  get b() { this.sync(); return this.mode; }
  get gain() { this.sync(); return this.gainV; }
  get bias() { this.sync(); return this.biasV; }
  get c() { this.misc.w = this.m.alphaTest; return this.misc; }
  get f0() {
    const m = this.m;
    if (m.isMeshPhysicalMaterial) {
      const f = ((m.ior - 1) / (m.ior + 1)) ** 2, c = m.specularColor, i = m.specularIntensity;
      this.spec.set(Math.min(f * c.r, 1) * i, Math.min(f * c.g, 1) * i, Math.min(f * c.b, 1) * i, i);
    }
    return this.spec;
  }
  sync() {
    const m = this.m, S = this.seen, e = m.emissive, lit = e.r + e.g + e.b !== 0 && m.emissiveIntensity !== 0;
    if (S[0] === m.map && S[1] === m.normalMap && S[2] === m.roughnessMap && S[3] === m.metalnessMap && S[4] === m.aoMap && S[5] === m.emissiveMap &&
      S[6] === m.roughness && S[7] === m.metalness && S[8] === m.aoMapIntensity && S[9] === lit && S[10] === m.normalMap?.format) return;
    S[0] = m.map; S[1] = m.normalMap; S[2] = m.roughnessMap; S[3] = m.metalnessMap; S[4] = m.aoMap; S[5] = m.emissiveMap;
    S[6] = m.roughness; S[7] = m.metalness; S[8] = m.aoMapIntensity; S[9] = lit; S[10] = m.normalMap?.format;
    const k = m.aoMap ? m.aoMapIntensity : 0, kd = this.packed ? k : 0, ko = this.packed ? 0 : k;
    const r = m.roughness, g = m.metalness;
    this.gainV.set(kd, m.roughnessMap ? r : 0, m.metalnessMap ? g : 0, ko);
    this.biasV.set(1 - kd, m.roughnessMap ? 0 : r, m.metalnessMap ? 0 : g, 1 - ko);
    this.on.set(m.map ? 1 : 0, m.normalMap ? 1 : 0, kd !== 0 || (m.roughnessMap && r !== 0) || (m.metalnessMap && g !== 0) ? 1 : 0, ko !== 0 ? 1 : 0);
    this.mode.set(m.normalMap && TWO.has(m.normalMap.format) ? 1 : 0, !this.packed && m.aoMap?.channel ? 1 : 0, m.emissiveMap?.channel ? 1 : 0, m.emissiveMap && lit ? 1 : 0);
  }
}


interface Cls {
  key: string; id: number;
  clear: boolean; cut: boolean; spec: boolean; knobs: string[];
  family: Family | null;
  graphs: Record<string, N>;
  nodes: Record<string, N> | null;
}
const classes = new Map<string, Cls>();

function idOf(key: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  const s = `hero-maps|${key}`;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

const refs = new Map<string, N>();
function ref(path: string, type: string): N {
  let r = refs.get(path);
  if (!r) refs.set(path, (r = T.materialReference(path, type)));
  return r;
}
const val = (k: string) => ref(`${SLOT}.${k}`, 'vec4');
function tex(k: string, uv: N): N {
  const id = `${k}@${uv.id}`;
  let r = refs.get(id);
  if (!r) {
    r = T.materialReference(`${SLOT}.${k}`, 'texture');
    r.reference = { [SLOT]: { [k]: neutral().white } };
    r.setNodeType('texture');
    r.reference = null;
    r.node.uvNode = uv;
    refs.set(id, r);
  }
  return r;
}
const uv0 = T.attribute(UV, 'vec2'), uv1 = T.attribute(UV1, 'vec2'), tint = T.attribute(TINT, 'vec4'), fine = T.attribute(FINE, 'vec4');
const is = (v: N) => v.greaterThan(0.5);
const pickUv = (v: N) => T.mix(uv0, uv1, v);

const when = (on: N, type: string, none: N, make: () => N): N => T.Fn(() => {
  const out = T[type](none).toVar();
  T.If(is(on), () => { out.assign(make()); });
  return out;
})();

let picks: { ao: N; glow: N; tint: N } | undefined;

function nodesOf(c: Cls): Record<string, N> {
  if (c.nodes) return c.nodes;
  picks ??= { ao: pickUv(val('b').y), glow: pickUv(val('b').z), tint: T.varying(fine.mul(1 / 64).add(tint.sub(128 / 255 / 64)), 'v_mapsTint') };
  const A = val('a'), B = val('b'), G = val('gain'), O = val('bias');
  const n: Record<string, N> = { early: [] };
  const early = (v: N) => { n.early.push(v); return v; };
  const colour = when(A.x, 'vec4', T.vec4(1), () => tex('map', uv0));
  n.tint = picks.tint;
  n.color = T.vec4(ref('color', 'color'), 1).mul(colour);
  if (c.family) early(colour);
  const glow = ref('emissive', 'color').mul(ref('emissiveIntensity', 'float'));
  n.emissive = when(B.w, 'vec3', glow, () => glow.mul(tex('glow', picks!.glow).rgb));
  if (c.family) early(n.emissive);
  const d = early(when(A.z, 'vec3', O.xyz, () => tex('data', uv0).rgb.mul(G.xyz).add(O.xyz)));
  n.roughness = d.y; n.metalness = d.z;
  n.ao = when(A.w, 'float', d.x, () => tex('ao', picks!.ao).r.mul(G.w).add(O.w));
  n.normal = T.Fn(() => {
    const out = T.vec3(T.normalView).toVar();
    T.If(is(A.y), () => {
      const t = tex('normal', uv0).xyz.mul(2).sub(1).toVar();
      const z = T.mix(t.z, T.sqrt(T.saturate(T.float(1).sub(T.dot(t.xy, t.xy)))), B.x);
      out.assign(T.TBNViewMatrix.mul(T.vec3(t.xy.mul(ref('normalScale', 'vec2')), z)).normalize());
    });
    return out;
  })();
  n.knobs = Object.fromEntries(c.knobs.map((k, i) => [k, val('c')['xy'[i]]]));
  return (c.nodes = n);
}


const IDENT = new THREE.Matrix3();
function usable(t: N) {
  if (t.isTexture !== true || t.type !== THREE.UnsignedByteType || t.mapping !== THREE.UVMapping || t.channel > 3) return false;
  if (t.isCubeTexture || t.isData3DTexture || t.isDataArrayTexture || t.isCompressedArrayTexture || t.isVideoTexture || t.isRenderTargetTexture || t.isDepthTexture || t.isFramebufferTexture || t.isStorageTexture || t.isExternalTexture) return false;
  if (t.minFilter === THREE.NearestFilter && t.magFilter === THREE.NearestFilter) return false;
  if (t.matrixAutoUpdate) t.updateMatrix();
  return t.matrix.equals(IDENT);
}

const KINDS = new Set<unknown>([W.MeshStandardMaterial, W.MeshPhysicalMaterial, W.MeshStandardNodeMaterial, W.MeshPhysicalNodeMaterial]);
const APART = /^(water|grass|world\..*)$/;
const STATE = ['transparent', 'blending', 'premultipliedAlpha', 'blendSrc', 'blendDst', 'blendEquation', 'blendSrcAlpha', 'blendDstAlpha', 'blendEquationAlpha', 'colorWrite',
  'depthWrite', 'depthTest', 'depthFunc', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'fog', 'dithering', 'toneMapped'];

function judge(m: N): string | { family: Family | null } {
  let family: Family | null = null;
  if (m.isNodeMaterial) for (const k of Object.keys(m)) { const v = m[k]; if (v?.isNode && (family = families.get(v) ?? null)) break; }
  if (!KINDS.has(m.constructor)) return 'class';
  if (m.flatShading || m.wireframe || m.alphaHash || m.alphaToCoverage || m.stencilWrite || m.clippingPlanes || m.lights === false || m.side === THREE.BackSide) return 'state';
  if (m.normalMapType !== THREE.TangentSpaceNormalMap) return 'state';
  if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) return 'twopass';
  if (m.transparent && m.alphaTest > 0) return 'state';
  if (m.userData?.ownLight || m.userData?.grass || m.userData?.weather === 'moving' || APART.test(m.name)) return 'apart';
  if (m.isMeshPhysicalMaterial && (m.clearcoat > 0 || m.sheen > 0 || m.iridescence > 0 || m.anisotropy > 0 || m.transmission > 0 || m.dispersion > 0 || m.retroreflectivity > 0 || m.diffuseRoughness > 0)) return 'physical';
  const nodes: string[] = [];
  for (const k of Object.keys(m)) {
    const v = m[k];
    if (!v || k[0] === '_') continue;
    if (typeof v === 'function') return 'custom';
    if (v.isTexture) { if (!MAPS.includes(k)) return 'map'; if (!usable(v)) return 'texture'; }
    else if (v.isNode) { nodes.push(k); }
  }
  if (nodes.length && (!family || nodes.some((k) => !family!.slots.includes(k)))) return 'graph';
  if (family && family.slots.some((k) => !m[k])) return 'graph';
  if ((m.map?.channel ?? 0) || (m.normalMap?.channel ?? 0) || (m.roughnessMap?.channel ?? 0) || (m.metalnessMap?.channel ?? 0)) return 'uv';
  if (m.roughnessMap && m.metalnessMap && !same(m.roughnessMap, m.metalnessMap)) return 'data';
  return { family };
}

function classOf(m: N, o: N, family: Family | null): Cls {
  const clear = !!m.transparent, cut = m.alphaTest > 0;
  const side = cut ? 2 : m.side;
  const spec = clear || !!m.isMeshPhysicalMaterial;
  const trait = shaderTraits(m, o);
  const knobs = clear || trait.includes('skip') ? [] : [...shaderKnobs().keys()].slice(0, 2);
  const graphs: Record<string, N> = {};
  for (const k of family?.slots ?? []) graphs[k] = m[k];
  const key = [m.isNodeMaterial ? 'node' : 'plain', family ? `${family.key}:${Object.values(graphs).map((g) => g.id).join(',')}` : '', STATE.map((s) => m[s]).join(','), side, +cut, +spec, trait, knobs.join()].join('|');
  let c = classes.get(key);
  if (!c) classes.set(key, (c = { key, id: idOf(key), clear, cut, spec, knobs, family, graphs, nodes: null }));
  return c;
}

const uvName = (ch: number) => (ch ? `uv${ch}` : 'uv');

function supply(o: N, m: N, c: Cls): Record<string, Attr> | string {
  const g = o.geometry, A = g.attributes, n = A.position.count, out: Record<string, Attr> = {};
  const needs0 = MAPS.some((k) => m[k] && !m[k].channel);
  if (needs0 && !floats(A.uv, 2)) return 'uv0';
  out[UV] = floats(A.uv, 2) ? A.uv : blankUv(n);
  const a = m.aoMap?.channel ?? 0, e = m.emissiveMap?.channel ?? 0;
  if (a && e && a !== e) return 'uv2';
  const ch = a || e;
  if (ch) {
    const src = A[uvName(ch)], s = src?.itemSize === 2 ? second(src) : null;
    if (!s) return 'uv1';
    out[UV1] = s;
  } else out[UV1] = blankUv1(n);
  const col = m.vertexColors ? A.color : undefined;
  if (!col) { out[TINT] = blankTint(n); out[FINE] = blankFine(n); }
  else if (bytes(col)) { out[TINT] = col; out[FINE] = blankFine(n); }
  else {
    const s = col.itemSize >= 3 ? split(col, c.clear || c.cut) : null;
    if (!s) return 'color';
    [out[TINT], out[FINE]] = s;
  }
  return out;
}

function drawable(o: N) {
  const g = o.geometry, A = g?.attributes;
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.isBatchedMesh && !(o.count > 1) && !!A && !g.isInstancedBufferGeometry &&
    floats(A.position, 3) && floats(A.normal, 3) && !A.tangent && !Object.keys(g.morphAttributes).length && !o.userData?.placements;
}

export function shareMaps(root: THREE.Object3D, own?: ReadonlySet<THREE.Material>): number {
  if (!on) return 0;
  const t0 = performance.now();
  const users = new Map<N, N[]>(), geos = new Map<N, number>();
  for (const o of root.children as N[]) {
    if (o.geometry) geos.set(o.geometry, (geos.get(o.geometry) ?? 0) + 1);
    if (!o.material || Array.isArray(o.material) || (own && !own.has(o.material))) continue;
    const l = users.get(o.material);
    if (l) l.push(o); else users.set(o.material, [o]);
  }
  let n = 0;
  const leave = (why: string) => { mapsStats.left++; mapsStats.why[why] = (mapsStats.why[why] ?? 0) + 1; };
  for (const [m, list] of users) {
    if (m[SLOT]) continue;
    const j = judge(m);
    if (typeof j === 'string') { leave(j); continue; }
    if (!list.every((o) => drawable(o) && geos.get(o.geometry) === 1)) { leave('mesh'); continue; }
    const c = classOf(m, list[0], j.family);
    if (list.some((o) => classOf(m, o, j.family) !== c)) { leave('mixed'); continue; }
    const d = dataOf(m), packed = !!m.aoMap && !m.aoMap.channel && (!d || same(m.aoMap, d));
    const parts = list.map((o) => supply(o, m, c));
    const bad = parts.find((p) => typeof p === 'string') as string | undefined;
    if (bad) { leave(bad); continue; }
    list.forEach((o, i) => { for (const [k, a] of Object.entries(parts[i] as Record<string, Attr>)) o.geometry.setAttribute(k, a); });
    m[SLOT] = new Values(m, c, packed);
    m.needsUpdate = true;
    n++;
  }
  mapsStats.shared += n;
  mapsStats.ms += performance.now() - t0;
  return n;
}

export const mapsClass = (m: THREE.Material): string => (m as N)[SLOT]?.cls.key ?? '';


let on = false, hooked = false;
const renderers = new WeakSet<object>(), protos = new WeakSet<object>();
const of = (m: N, g: N): Values | null => (m?.[SLOT] && g?.attributes[UV] ? m[SLOT] : null);
const active = (b: N): Cls | null => b.context?.heroMaps ?? null;

function both<R>(m: N, f: () => R): R {
  const was = m.side;
  m.side = THREE.DoubleSide;
  try { return f(); } finally { m.side = was; }
}

function hookKey(proto: N) {
  if (protos.has(proto)) return;
  protos.add(proto);
  const key = proto.getMaterialCacheKey;
  proto.getMaterialCacheKey = function (this: N) {
    const v = of(this.material, this.geometry);
    return v ? idOf(`${v.cls.id}|${this.clippingContextCacheKey}|${this.context.buildKey}|${+!!this.object.receiveShadow}`) : key.call(this);
  };
}

export function installMaps(r: N): boolean {
  if (r?.backend?.isWebGPUBackend !== true) return false;
  if (renderers.has(r)) return true;
  const O = r._objects, be = r.backend, pu = be.pipelineUtils, G = r._geometries;
  if (typeof O?.createRenderObject !== 'function' || typeof be.getRenderCacheKey !== 'function' || typeof pu?._getPrimitiveState !== 'function' || typeof G?.attributes?.delete !== 'function' || typeof r._nodes?._createNodeBuilder !== 'function') return false;
  if (!hooked && !hook()) return false;
  renderers.add(r);
  const first = O._renderObjects?.values?.().next?.().value;
  if (first) hookKey(Object.getPrototypeOf(first));
  else {
    const create = O.createRenderObject;
    O.createRenderObject = function (...a: N[]) {
      O.createRenderObject = create;
      const ro = create.apply(this, a);
      hookKey(Object.getPrototypeOf(ro));
      ro.initialCacheKey = ro.getCacheKey();
      return ro;
    };
  }
  const culls = (m: N, g: N) => !!of(m, g)?.cls.cut;
  const key = be.getRenderCacheKey, prim = pu._getPrimitiveState;
  be.getRenderCacheKey = function (this: N, ro: N) { return culls(ro.material, ro.geometry) ? both(ro.material, () => key.call(this, ro)) : key.call(this, ro); };
  pu._getPrimitiveState = function (this: N, o: N, g: N, m: N) { return culls(m, g) ? both(m, () => prim.call(this, o, g, m)) : prim.call(this, o, g, m); };
  const make = r._nodes._createNodeBuilder;
  r._nodes._createNodeBuilder = function (this: N, ro: N, m: N) {
    const b = make.call(this, ro, m);
    if (culls(m, ro.geometry)) { const run = b.build; b.build = function () { return both(m, () => run.call(this)); }; }
    return b;
  };
  const A = G.attributes, drop = A.delete;
  A.delete = function (this: N, a: N) { return lasting.has(a) ? null : drop.call(this, a); };
  return (on = true);
}

function lend<R>(o: N, fields: Record<string, N>, f: () => R): R {
  const was = Object.keys(fields).map((k) => [k, Object.hasOwn(o, k), o[k]] as const);
  Object.assign(o, fields);
  try { return f(); } finally { for (const [k, own, v] of was) { if (own) o[k] = v; else delete o[k]; } }
}

function hook(): boolean {
  const NM = W.NodeMaterial?.prototype, SM = W.MeshStandardNodeMaterial?.prototype, PM = W.MeshPhysicalNodeMaterial?.prototype, node = T.materialNormal?.constructor?.prototype;
  if (!NM?.build || !SM?.setupVariants || !PM || !node?.setup || !T.TBNViewMatrix) return false;
  hooked = true;

  const build = NM.build;
  NM.build = function (this: N, b: N) {
    const v = of(b.material, b.geometry);
    if (!v) return build.call(this, b);
    const c = v.cls, n = nodesOf(c);
    b.context.heroMaps = c;
    b.context.shaderKnobs = n.knobs;
    b.context.getAttribute = (name: string) => (name === 'uv' ? uv0 : name === 'uv1' ? uv1 : null);
    for (const r of refs.values()) { r.updateReference(b); r.updateValue(); }
    return lend(this, c.graphs, () => build.call(this, b));
  };

  const setup = node.setup;
  node.setup = function (this: N, b: N) {
    const c = active(b);
    return (c && b.context.material?.[SLOT] && nodesOf(c)[this.scope]) || setup.call(this, b);
  };

  const diffuse = NM.setupDiffuseColor;
  NM.setupDiffuseColor = function (this: N, b: N) {
    const c = active(b);
    if (!c) return diffuse.call(this, b);
    const n = nodesOf(c), D = T.diffuseColor, C = val('c');
    if (c.cut) T.frontFacing.not().and(is(C.z)).discard();
    for (const v of n.early) v.toStack();
    D.assign((this.colorNode ? T.vec4(this.colorNode) : n.color).mul(n.tint));
    if (c.clear || c.cut) D.a.assign(D.a.mul(this.opacityNode ? T.float(this.opacityNode) : T.materialOpacity));
    if (c.cut) D.a.lessThanEqual(C.w).discard();
    if (b.isOpaque()) D.a.assign(1.0);
    else if (!c.clear && !c.cut) D.a.assign(D.a.mul(T.materialOpacity));
  };

  const occlusion = NM.setupAmbientOcclusion;
  NM.setupAmbientOcclusion = function (this: N, b: N) {
    const c = active(b);
    return c ? lend(this, { aoNode: this.aoNode ?? T.materialAO }, () => occlusion.call(this, b)) : occlusion.call(this, b);
  };

  const variants = SM.setupVariants;
  const specular = () => {
    const s = val('f0');
    T.specularColor.assign(s.xyz);
    T.specularColorBlended.assign(T.mix(T.specularColor, T.diffuseColor.rgb, T.metalness));
    T.specularF90.assign(T.mix(s.w, 1.0, T.metalness));
  };
  for (const P of [SM, PM]) {
    const was = P.setupVariants;
    P.setupVariants = function (this: N, b: N) { return active(b)?.spec ? lend(this, { setupSpecular: specular }, () => variants.call(this, b)) : was.call(this, b); };
  }
  return true;
}
