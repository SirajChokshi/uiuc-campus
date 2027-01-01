
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { park } from './park.ts';

type Any = any;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const T: Any = TSL, W: Any = THREE;

const SLOT = '_uber', PLACE = '_uberPlace';

const BUDGET = 7;

export interface Known {
  family?: string;
  vertexAO?: boolean;
  keepNormal?: boolean;
  gated?: boolean;
  output?: boolean;
  attrs?: string[];
  uv?: number;
  textures?: number;
  lean?: string;
}

export interface Joined {
  key: string;
  light?(model: Any, b: Any): void;
  output?: Any;
  gate?: Any;
}

export interface Options {
  known?(m: THREE.Material): Known | null | undefined;
   
  join?(family: string, members: THREE.Material[], common?: boolean): string | Joined;
  two?(t: THREE.Texture): boolean;
  common?: string;
  ownKind?: boolean;
  lean?: number;
}

const traits: ((m: Any, o: Any) => string)[] = [];
export function shaderTrait(f: (m: Any, o: Any) => string) { traits.push(f); }

const knobs = new Map<string, (m: Any) => boolean>();
export function shaderKnob(name: string, f: (m: Any) => boolean) { knobs.set(name, f); }
export const shaderTraits = (m: Any, o: Any): string => traits.map((f) => f(m, o)).join(';');
export const shaderKnobs = (): ReadonlyMap<string, (m: Any) => boolean> => knobs;
export function knobOf(b: Any, name: string): Any {
  const own = b.context?.shaderKnobs ?? b.material?._knobs;
  if (own) return own[name] ?? null;
  const s = active(b), i = s ? s.knobs.indexOf(name) : -1;
  return i < 0 ? null : uberValue('knobs', 'vec4')['xyzw'[i]];
}

const texel = (r: number, g: number, b: number) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
};
const WHITE = texel(255, 255, 255), FLAT = texel(128, 128, 255);


const refs = new Map<string, Any>();
export function uberValue(name: string, type: string): Any {
  let r = refs.get(name);
  if (!r) refs.set(name, (r = T.materialReference(`${SLOT}.${name}`, type)));
  return r;
}
export function uberTexture(name: string, uv?: Any, base?: Any, tag = ''): Any {
  const id = `${name}#${uv?.id ?? ''}${tag}`;
  let r = refs.get(id);
  if (r) return r;
  r = T.materialReference(`${SLOT}.${name}`, 'texture');
  r.reference = { [SLOT]: { [name]: WHITE } };
  r.setNodeType('texture');
  r.reference = null;
  if (uv) r.node.uvNode = uv;
  else if (base) r.node.getDefaultUV = () => base;
  refs.set(id, r);
  return r;
}
export const uberOf = (m: THREE.Material): Any => (m as Any)[SLOT] ?? null;
export function plainOf(b: Any): Any { return active(b)?.kinds ? uberValue('plain', 'float') : null; }
export const setsSpecular = (b: Any): boolean => !!active(b)?.specular;

function aim(b: Any) {
  for (const r of refs.values()) {
    const v = r.getValueFromReference(b.material);
    if (v !== undefined && v !== null) { r.updateReference(b); r.updateValue(); }
  }
}

const taken = new WeakMap<THREE.Object3D, WeakSet<object>>();
export function releaseShaders(root: THREE.Object3D) {
  const mine = taken.get(root);
  if (!mine) return;
  taken.delete(root);
  for (const r of refs.values()) { const v = r.reference?.[SLOT]; if (v && mine.has(v)) park(r, WHITE); }
}

const num = (v: Any) => (typeof v === 'number' ? T.float(v) : v);
export const pick = (on: Any, a: Any, b: Any): Any => (typeof on === 'boolean' ? num(on ? a : b) : T.mix(num(b), num(a), on));
export function either(on: Any, type: string, a: () => Any, b: () => Any): Any {
  if (typeof on === 'boolean') return num(on ? a() : b());
  return T.Fn(() => {
    const out = T[type](0).toVar();
    T.If(on.greaterThan(0.5), () => { out.assign(a()); }).Else(() => { out.assign(b()); });
    return out;
  })();
}
export function agreed<V>(list: V[], f: (v: V) => unknown): boolean | undefined {
  const first = !!f(list[0]);
  return list.every((v) => !!f(v) === first) ? first : undefined;
}


type Form = 'u8' | 'u16' | 'f32';
const FORMS: Record<Form, { K: Any; top: number }> = { u8: { K: Uint8Array, top: 255 }, u16: { K: Uint16Array, top: 65535 }, f32: { K: Float32Array, top: 0 } };
const RANK: Form[] = ['u8', 'u16', 'f32'];

const formOf = (a: Attr): Form => (!a.normalized || (a as Any).isFloat16BufferAttribute ? 'f32' : a.array instanceof Uint8Array ? 'u8' : a.array instanceof Uint16Array ? 'u16' : 'f32');
const inner = (a: Attr) => (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute === true;
const plainFloat = (a: Attr | undefined, n: number) => !!a && !inner(a) && a.itemSize === n && a.array instanceof Float32Array && !a.normalized;

function fits(a: Attr, form: Form, alpha: boolean) {
  if (formOf(a) !== form || (a as Any).isFloat16BufferAttribute) return false;
  if (a.itemSize !== 4 && (alpha || a.itemSize !== 3 || form === 'f32')) return false;
  if (!inner(a)) return true;
  const i = a as THREE.InterleavedBufferAttribute;
  return i.offset === 0 && i.data.stride === 4;
}

const lasting = new WeakSet<object>();
const blanks = new Map<string, THREE.BufferAttribute>();
function blank(c: Channel, count: number): THREE.BufferAttribute {
  let b = blanks.get(c.name);
  if (!b || b.count < count) {
    const { K, top } = FORMS[c.form], a = new K(Math.max(count, 1024) * c.n);
    if (c.from === 'color') a.fill(top || 1);
    blanks.set(c.name, (b = new THREE.BufferAttribute(a, c.n, top > 0)));
    lasting.add(b);
  }
  return b;
}

function convert(a: Attr, n: number, form: Form): THREE.BufferAttribute {
  const { K, top } = FORMS[form], out = new K(a.count * n);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) {
    const v = c < a.itemSize ? a.getComponent(i, c) : c === 3 ? 1 : 0;
    out[i * n + c] = top ? Math.round(Math.min(1, Math.max(0, v)) * top) : v;
  }
  return new THREE.BufferAttribute(out, n, top > 0);
}

interface Channel { name: string; from: string; n: number; form: Form; alpha: boolean; type: string; node: Any }
const channels = new Map<string, Channel>();
function channel(from: string, n: number, form: Form, alpha = false): Channel {
  const name = `uber_${from.replace(/^_/, '')}_${form}${alpha ? 'a' : ''}`;
  let c = channels.get(name);
  if (!c) {
    const type = n === 2 ? 'vec2' : alpha ? 'vec4' : 'vec3';
    channels.set(name, (c = { name, from, n, form, alpha, type, node: T.attribute(name, type) }));
  }
  return c;
}
function supply(g: THREE.BufferGeometry, c: Channel) {
  if (g.attributes[c.name]) return;
  const a = g.attributes[c.from] as Attr | undefined;
  let out: Attr;
  if (!a) out = blank(c, g.attributes.position.count);
  else if (c.n === 4 ? fits(a, c.form, c.alpha) : plainFloat(a, c.n)) out = a;
  else out = convert(a, c.n, c.form);
  g.setAttribute(c.name, out);
}

const UV0 = channel('uv', 2, 'f32');
const IDENTITY = new THREE.InstancedBufferAttribute(new Float32Array(new THREE.Matrix4().elements), 16);
lasting.add(IDENTITY);


interface Shape {
  key: string; id: number;
  cut: boolean; cull: boolean;
  normal: boolean; data: boolean; spare: number; spareAO: boolean; spareGlow: boolean;
  second: number; tint: Channel | null; extra: Channel[];
  specular: boolean; sheen: boolean; keep: boolean; placed: boolean;
  front: boolean;
  fixed: Partial<Record<Choice, boolean>>;
  gate: Any; out: Any; light: Joined['light'] | null; nodes: Record<string, Any>; knobs: string[]; live: boolean;
  kinds?: boolean;
}

const same = (a: THREE.Texture, b: THREE.Texture) => a === b || (a.source === b.source && a.channel === b.channel && a.wrapS === b.wrapS && a.wrapT === b.wrapT &&
  a.offset.equals(b.offset) && a.repeat.equals(b.repeat) && a.rotation === b.rotation && a.center.equals(b.center) && a.colorSpace === b.colorSpace);
const dataOf = (m: Any): THREE.Texture | null => m.roughnessMap ?? m.metalnessMap ?? null;
const packed = (m: Any) => { const d = dataOf(m); return !!m.aoMap && (!d || same(m.aoMap, d)); };

const CHOICES = {
  map: (e: Member) => e.m.map,
  normal: (e: Member) => e.m.normalMap,
  data: (e: Member) => dataOf(e.m) || e.m.aoMap,
  rough: (e: Member) => e.m.roughnessMap,
  metal: (e: Member) => e.m.metalnessMap,
  aoData: (e: Member) => packed(e.m),
  aoSpare: (e: Member) => e.m.aoMap && !packed(e.m),
  glow0: (e: Member) => e.m.emissiveMap && !(e.m.aoMap && !packed(e.m)),
  glow1: (e: Member) => e.m.emissiveMap && e.m.aoMap && !packed(e.m),
  spare: (e: Member) => spares(e.m) > 0,
  data1: (e: Member) => (dataOf(e.m) ?? e.m.aoMap)?.channel,
  spare01: (e: Member) => ((e.m.aoMap && !packed(e.m) ? e.m.aoMap : e.m.emissiveMap) as THREE.Texture | null)?.channel,
  spare11: (e: Member) => spares(e.m) > 1 && e.m.emissiveMap.channel,
  tint: (e: Member) => e.m.vertexColors,
  vao: (e: Member) => e.k.vertexAO,
  gate: (e: Member) => e.k.gated,
  keep: (e: Member) => e.k.keepNormal,
};
type Choice = keyof typeof CHOICES;

class Values {
  [k: string]: Any;
  m: Any; s: Shape; two: (t: THREE.Texture) => boolean;
  pickA = new THREE.Vector4();
  pickB = new THREE.Vector4();
  pickC = new THREE.Vector4();
  mode = new THREE.Vector4();
  cut = new THREE.Vector2();
  f0 = new THREE.Color(0.04, 0.04, 0.04); f90 = 1;
  gloss = new THREE.Vector3(); glossRough = 0.5;
  knobs = new THREE.Vector4();
  seen: Any[] = [];
  inData: boolean;

  constructor(m: Any, s: Shape, k: Known, two: (t: THREE.Texture) => boolean) {
    this.m = m; this.s = s; this.two = two; this.inData = packed(m);
    this.mode.set(m.vertexColors ? 1 : 0, k.vertexAO ? 1 : 0, k.gated ? 1 : 0, k.keepNormal ? 1 : 0);
    this.cut.set(m.side === THREE.FrontSide ? 1 : 0, m.alphaTest > 0 ? m.alphaTest : -1);
    if (m.isMeshPhysicalMaterial) {
      const f = ((m.ior - 1) / (m.ior + 1)) ** 2, c = m.specularColor, i = m.specularIntensity;
      this.f0.setRGB(Math.min(f * c.r, 1) * i, Math.min(f * c.g, 1) * i, Math.min(f * c.b, 1) * i);
      this.f90 = i;
      if (m.sheen > 0) { this.gloss.set(m.sheenColor.r * m.sheen, m.sheenColor.g * m.sheen, m.sheenColor.b * m.sheen); this.glossRough = Math.min(1, Math.max(0.0001, m.sheenRoughness)); }
    }
    s.knobs.forEach((n, i) => this.knobs.setComponent(i, knobs.get(n)!(m) ? 1 : 0));
    this.sync();
  }

  get map() { return this.m.map ?? WHITE; }
  get normal() { return this.m.normalMap ?? FLAT; }
  get hasData() { return dataOf(this.m) || this.m.aoMap ? 1 : 0; }
  get hasSpare() { this.sync(); return this.s0 === WHITE ? 0 : 1; }
  get data() { return dataOf(this.m) ?? this.m.aoMap ?? WHITE; }
  get spare0() { this.sync(); return this.s0; }
  get spare1() { this.sync(); return this.s1; }
  get a() { this.sync(); const n = this.m.normalMap; this.pickA.w = n && this.two(n) ? 1 : 0; return this.pickA; }
  get b() { this.sync(); return this.pickB; }
  get c() { this.sync(); return this.pickC; }

  sync() {
    const m = this.m, S = this.seen;
    if (S.length && S[0] === m.normalMap && S[1] === m.roughnessMap && S[2] === m.metalnessMap && S[3] === m.aoMap && S[4] === m.emissiveMap && S[5] === m.aoMapIntensity) return;
    S[0] = m.normalMap; S[1] = m.roughnessMap; S[2] = m.metalnessMap; S[3] = m.aoMap; S[4] = m.emissiveMap; S[5] = m.aoMapIntensity;
    const d = dataOf(m), inData = this.inData && !!m.aoMap, ao = m.aoMap && !inData ? m.aoMap : null, glow = m.emissiveMap ?? null;
    this.s0 = ao ?? glow ?? WHITE; this.s1 = (ao && glow) || WHITE;
    const one = (t: THREE.Texture | null) => (t && t.channel ? 1 : 0);
    this.pickA.set(one(d ?? m.aoMap), one(this.s0), one(this.s1), 0);
    this.pickB.set(m.normalMap ? 1 : 0, m.roughnessMap ? 1 : 0, m.metalnessMap ? 1 : 0, inData ? 1 : 0);
    this.pickC.set(ao ? 1 : 0, glow && !ao ? 1 : 0, glow && ao ? 1 : 0, m.aoMap ? m.aoMapIntensity : 0);
  }
}

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
const usable = (t: Any) => t?.isTexture === true && t.type === THREE.UnsignedByteType && !t.isCubeTexture && !t.isData3DTexture && !t.isDataArrayTexture && !t.isVideoTexture &&
  !t.isRenderTargetTexture && !t.isDepthTexture && !(t.minFilter === THREE.NearestFilter && t.magFilter === THREE.NearestFilter) && t.channel <= 1;

function eligible(m: Any, k: Known) {
  if (!m?.isMeshStandardMaterial || m.isNodeMaterial && !m.isMeshStandardNodeMaterial) return false;
  const P = Object.getPrototypeOf(m);
  if (P !== W.MeshStandardMaterial.prototype && P !== W.MeshPhysicalMaterial.prototype && P !== W.MeshStandardNodeMaterial.prototype && P !== W.MeshPhysicalNodeMaterial.prototype) return false;
  if (m.flatShading || m.wireframe || m.alphaHash || m.alphaToCoverage || m.side === THREE.BackSide || m.clippingPlanes || m.lights === false) return false;
  if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) return false;
  if (m.normalMap && m.normalMapType !== THREE.TangentSpaceNormalMap) return false;
  if (m.isMeshPhysicalMaterial && (m.clearcoat > 0 || m.iridescence > 0 || m.anisotropy > 0 || m.transmission > 0 || m.dispersion > 0 || m.retroreflectivity > 0 || m.diffuseRoughness > 0)) return false;
  for (const key of Object.keys(m)) {
    const v = m[key];
    if (!v || key[0] === '_') continue;
    if (v.isTexture) { if (!MAPS.includes(key) || !usable(v)) return false; }
    else if (v.isNode) {
      if (!((key === 'aoNode' && k.vertexAO) || (key === 'normalNode' && k.keepNormal) || (key === 'emissiveNode' && k.gated) || (key === 'outputNode' && k.output))) return false;
    }
  }
  if ((m.map?.channel ?? 0) || (m.normalMap?.channel ?? 0)) return false;
  if (m.roughnessMap && m.metalnessMap && !same(m.roughnessMap, m.metalnessMap)) return false;
  return true;
}

function drawable(o: Any) {
  const g = o.geometry, A = g?.attributes;
  if (!o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || !A || Array.isArray(o.material) || g.isInstancedBufferGeometry) return false;
  if (!plainFloat(A.position, 3) || !plainFloat(A.normal, 3) || A.tangent || Object.keys(g.morphAttributes).length) return false;
  if (o.isInstancedMesh) return !o.instanceColor && !o.morphTexture && o.instanceMatrix.isInstancedBufferAttribute === true && !o.instanceMatrix.isStorageInstancedBufferAttribute && o.instanceMatrix.usage !== THREE.DynamicDrawUsage;
  return !(o.count > 1);
}

function ownKey(m: Any) {
  if (!Object.hasOwn(m, 'customProgramCacheKey') && !Object.hasOwn(m, 'setupLightingModel') && !Object.hasOwn(m, 'setupEnvironment')) return '';
  const held = ['aoNode', 'normalNode', 'emissiveNode', 'outputNode'].filter((k) => m[k]).map((k) => [k, m[k]]);
  for (const [k] of held) m[k] = null;
  try { return String(m.customProgramCacheKey()).replace(/^Mesh(Standard|Physical)NodeMaterial/, ''); } finally { for (const [k, v] of held) m[k] = v; }
}

const STATE = ['transparent', 'blending', 'premultipliedAlpha', 'blendSrc', 'blendDst', 'blendEquation', 'blendSrcAlpha', 'blendDstAlpha', 'blendEquationAlpha', 'colorWrite',
  'depthWrite', 'depthTest', 'depthFunc', 'stencilWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'fog', 'dithering', 'toneMapped'];

function idOf(key: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  const s = `uber|${key}`;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

const twoChannels = (t: THREE.Texture) => (t.format as number) === THREE.RED_GREEN_RGTC2_Format || t.format === THREE.RGFormat || (t.format as number) === THREE.RG11_EAC_Format;

interface Member { m: Any; k: Known; meshes: Any[]; lean?: boolean }

const LEAN = 2;
function leanOf(groups: Map<string, Member[]>, most: number) {
  const found = new Map<string, { key: string; part: string; list: Member[] }>();
  for (const [key, list] of groups) for (const e of list) {
    const { m, k } = e;
    if (k.lean === undefined || k.gated || k.keepNormal || k.output || m.transparent || m.alphaTest > 0 || m.side !== THREE.FrontSide || m.isMeshPhysicalMaterial || spares(m) || e.meshes.some((q) => q.isInstancedMesh)) continue;
    const part = `lean:${k.lean}:${+!!m.normalMap}${+!!(dataOf(m) || m.aoMap)}`, id = `${key}|${part}`;
    const g = found.get(id);
    if (g) g.list.push(e); else found.set(id, { key, part, list: [e] });
  }
  const out = new Map<string, [string, Member[]][]>();
  const best = [...found].filter(([, g]) => g.list.length > 1).sort((a, b) => b[1].list.length - a[1].list.length || (a[0] < b[0] ? 1 : -1)).slice(0, most);
  for (const [, g] of best) {
    if (g.list.length === groups.get(g.key)!.length) continue;
    for (const e of g.list) e.lean = true;
    out.set(g.key, [...(out.get(g.key) ?? []), [g.part, g.list]]);
  }
  return out;
}

export function shareShaders(renderer: unknown, root: THREE.Object3D, o: Options = {}): number {
  if (!install(renderer)) return 0;
  const all = new Map<Any, Member>(), bad = new Set<Any>();
  root.traverse((n) => {
    const mesh = n as Any;
    if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return;
    const m = mesh.material;
    if (bad.has(m)) return;
    if (m[SLOT] && !all.has(m)) { delete m[SLOT]; m.needsUpdate = true; }
    let e = all.get(m);
    if (!e) {
      const said = o.known?.(m), k = said ?? {};
      if (said === null || !eligible(m, k)) { bad.add(m); return; }
      all.set(m, (e = { m, k, meshes: [] }));
    }
    const A = mesh.geometry?.attributes;
    const needs = [...MAPS.map((s) => m[s]?.channel ?? 0), e.k.uv ?? 0];
    if (!drawable(mesh) || needs.some((c) => c && !A[`uv${c}`]) || (e.k.attrs ?? []).some((a) => !A[a]) || ((m.vertexColors || e.k.vertexAO) && !A.color)) { bad.add(m); all.delete(m); return; }
    e.meshes.push(mesh);
  });

  const groups = new Map<string, Member[]>();
  for (const e of all.values()) {
    const m = e.m, cut = m.alphaTest > 0;
    const trait = traits.map((f) => [...new Set(e.meshes.map((q) => f(m, q)))].sort().join('/')).join(';');
    const key = [e.k.family ?? ownKey(m), STATE.map((s) => m[s]).join(','), +!!m.userData?.ownLight, trait, +cut].join('|');
    const g = groups.get(key);
    if (g) g.push(e); else groups.set(key, [e]);
  }

  let n = 0;
  const two = o.two ?? twoChannels;
  const mine = new WeakSet<object>();
  taken.set(root, mine);
  const lean = leanOf(groups, o.lean ?? LEAN);
  for (const [key, list] of groups) for (const [part, members, fixed] of partsOf(list, lean.get(key) ?? [], o.common)) {
    if (!members.length) continue;
    const s = fixed ? commonShape(key, fixed) : shape(`${key}|${part}`, members);
    if (s.extra.length > 1) continue;
    const need = [UV0, ...(s.second ? [channel(`uv${s.second}`, 2, 'f32')] : []), ...(s.tint ? [s.tint] : []), ...s.extra];
    for (const c of need) {
      let most = 0;
      for (const e of members) for (const q of e.meshes) { const A = q.geometry.attributes; if (!A[c.from] && !A[c.name]) most = Math.max(most, A.position.count); }
      if (most) blank(c, most);
    }
    const plain = !members.some((e) => e.m.isNodeMaterial);
    for (const e of members) {
      e.m[SLOT] = new Values(e.m, s, e.k, two);
      mine.add(e.m[SLOT]);
      if (s.kinds) e.m[SLOT].plain = +(o.ownKind ? !e.m.isNodeMaterial : plain);
      e.m.needsUpdate = true;
      for (const q of e.meshes) {
        for (const c of need) supply(q.geometry, c);
        if (s.placed) q[PLACE] = q.isInstancedMesh ? q.instanceMatrix : IDENTITY;
      }
    }
    const family = members[0].k.family;
    if (family !== undefined && o.join) {
      const j = o.join(family, members.map((e) => e.m), !!fixed), J: Joined = typeof j === 'string' ? { key: j } : j;
      s.light = J.light ?? null; s.out = J.output ?? null;
      if (J.gate) s.gate = J.gate;
      s.id = idOf(`${s.key}|${J.key}`);
    }
    n++;
  }
  return n;
}

const spares = (m: Any) => (m.aoMap && !packed(m) ? 1 : 0) + (m.emissiveMap ? 1 : 0);
function split(list: Member[]): [string, Member[]][] {
  const room = Math.max(0, BUDGET - 3 - Math.max(...list.map((e) => e.k.textures ?? 0)));
  const over = list.filter((e) => spares(e.m) > room);
  if (!over.length || over.length === list.length) return [['', list]];
  return [['', list.filter((e) => spares(e.m) <= room)], ['over', over]];
}

function partsOf(list: Member[], lean: [string, Member[]][], common?: string): [string, Member[], Common?][] {
  const form = common !== undefined && list[0].k.family === common ? commonOf(list[0].m) : null;
  if (!form) return [...lean, ...split(list.filter((e) => !e.lean))];
  const fits = list.filter((e) => holds(form, e)), rest = list.filter((e) => !fits.includes(e));
  return [['common', fits, form], ...split(rest)];
}

interface Common { cut: boolean; clear: boolean; spare: number; second: number; specular: boolean; keep: boolean; placed: boolean }
const SOLID: Common = { cut: false, clear: false, spare: 1, second: 1, specular: false, keep: false, placed: true };
const CUT: Common = { cut: true, clear: false, spare: 1, second: 0, specular: true, keep: true, placed: true };
const CLEAR: Common = { cut: false, clear: true, spare: 0, second: 0, specular: true, keep: false, placed: false };

function commonOf(m: Any): Common | null {
  if (m.blending !== THREE.NormalBlending) return null;
  if (m.transparent) return m.alphaTest > 0 ? null : CLEAR;
  return m.alphaTest > 0 ? CUT : SOLID;
}

function holds(f: Common, e: Member) {
  const { m, k } = e;
  if (m.userData?.grass === true || /^(grass|water)$/.test(m.name ?? '')) return false;
  if (k.gated || k.output || k.attrs?.length || (k.uv ?? 0) > f.second || (k.keepNormal && !f.keep)) return false;
  if (spares(m) > f.spare || MAPS.some((s) => (m[s]?.channel ?? 0) > f.second)) return false;
  if (m.isMeshPhysicalMaterial && (!f.specular || m.sheen > 0)) return false;
  return e.meshes.every((q) => {
    const a = q.geometry.attributes.color;
    return (f.placed || !q.isInstancedMesh) && (!a || !(m.vertexColors || k.vertexAO) || formOf(a) === 'u8');
  });
}

function commonShape(key: string, f: Common): Shape {
  const fixed: Shape['fixed'] = { glow1: false, spare11: false, gate: false };
  if (!f.spare) Object.assign(fixed, { spare: false, aoSpare: false, glow0: false, spare01: false });
  if (!f.second) Object.assign(fixed, { data1: false, spare01: false });
  if (!f.keep) fixed.keep = false;
  const s: Shape = {
    key: '', id: 0, cut: f.cut, cull: f.cut, normal: true, data: true,
    spare: f.spare, spareAO: f.spare > 0, spareGlow: f.spare > 0, second: f.second,
    tint: channel('color', 4, 'u8', f.clear || f.cut), extra: [],
    specular: f.specular, sheen: false, fixed, front: false, keep: f.keep, placed: f.placed,
    gate: null, out: null, light: null, nodes: {}, live: false,
    knobs: f.clear ? [] : [...knobs.keys()].slice(0, 4), kinds: !f.clear,
  };
  s.key = `${key}|common|${s.knobs.join()}`;
  s.id = idOf(s.key);
  return s;
}

const shapes = new Map<string, Shape>();
function shape(key: string, list: Member[]): Shape {
  const m0 = list[0].m, any = (f: (e: Member) => unknown) => list.some((e) => !!f(e));
  const clear = !(m0.transparent === false && m0.blending === THREE.NormalBlending), cut = any((e) => e.m.alphaTest > 0);
  const second = Math.max(0, ...list.flatMap((e) => [e.k.uv ?? 0, ...MAPS.map((s) => e.m[s]?.channel ?? 0)]));
  const names = [...new Set(list.flatMap((e) => e.k.attrs ?? []))].sort();
  const fixed: Shape['fixed'] = {};
  for (const c of Object.keys(CHOICES) as Choice[]) { const v = agreed(list, CHOICES[c]); if (v !== undefined) fixed[c] = v; }
  let tint: Channel | null = null;
  if (any((e) => e.m.vertexColors || e.k.vertexAO) || names.includes('color')) {
    let rank = 0;
    for (const e of list) for (const q of e.meshes) { const a = q.geometry.attributes.color; if (a) rank = Math.max(rank, RANK.indexOf(formOf(a))); }
    tint = channel('color', 4, RANK[rank], clear || cut);
  }
  const extra = names.filter((a) => a !== 'color').map((a) => channel(a, 3, 'f32'));
  const s: Shape = {
    key: '', id: 0, cut, cull: cut,
    normal: any((e) => e.m.normalMap), data: any((e) => dataOf(e.m) || e.m.aoMap),
    spare: Math.max(...list.map((e) => spares(e.m))), spareAO: any((e) => e.m.aoMap && !packed(e.m)), spareGlow: any((e) => e.m.emissiveMap),
    second, tint, extra,
    specular: any((e) => e.m.isMeshPhysicalMaterial), sheen: any((e) => e.m.isMeshPhysicalMaterial && e.m.sheen > 0),
    fixed, front: !cut && list.every((e) => e.m.side === THREE.FrontSide),
    keep: any((e) => e.k.keepNormal), placed: any((e) => e.meshes.some((q) => q.isInstancedMesh)),
    gate: list.find((e) => e.k.gated)?.m.emissiveNode ?? null, out: null, light: null, nodes: {},
    live: list[0].k.family === undefined && ownKey(m0) !== '',
    knobs: [...knobs].filter(([, f]) => any((e) => f(e.m)) && any((e) => !f(e.m))).map(([n]) => n).slice(0, 4),
  };
  s.key = [key, +s.cut, +s.normal, +s.data, s.spare, +s.spareAO, +s.spareGlow, s.second, tint?.name, extra.map((c) => c.name).join(), +s.specular, +s.sheen, +s.keep, +s.placed, s.gate?.id ?? '', s.knobs.join(), +s.front, (Object.keys(CHOICES) as Choice[]).map((c) => (fixed[c] === undefined ? '?' : +fixed[c])).join('')].join('|');
  s.id = idOf(s.key);
  const had = shapes.get(s.key);
  if (had) return had;
  if (list[0].k.family === undefined && !s.gate) shapes.set(s.key, s);
  return s;
}


function nodesOf(s: Shape): Record<string, Any> {
  if (s.nodes.color) return s.nodes;
  const N = s.nodes, A = uberValue('a', 'vec4'), B = uberValue('b', 'vec4'), C = uberValue('c', 'vec4'), M = uberValue('mode', 'vec4');
  const is = (c: Choice, v: Any): Any => s.fixed[c] ?? v;
  const ref = (p: string, t: string) => { let r = refs.get(`@${p}`); if (!r) refs.set(`@${p}`, (r = T.materialReference(p, t))); return r; };
  const uv1 = s.second ? channel(`uv${s.second}`, 2, 'f32').node : null;
  const at = (name: string, which: Any) => uberTexture(name, undefined, uv1 ? pick(which, uv1, UV0.node) : UV0.node, `@${uv1 && which !== false ? (which === true ? 'b' : 'm') + s.second : ''}`);
  N.early = [];
  const read = (on: Any, t: Any, none: Any) => { if (on === true) return t; const v = either(on, 'vec4', () => t, () => none).toVar(); N.early.push(v); return v; };
  const map = uberTexture('map', undefined, UV0.node);
  N.color = s.fixed.map === false ? ref('color', 'color') : ref('color', 'color').mul(map);
  const data = s.data ? read(is('data', uberValue('hasData', 'float')), at('data', is('data1', A.x)), T.vec4(1)) : null;
  const s0 = s.spare > 0 ? read(is('spare', uberValue('hasSpare', 'float')), at('spare0', is('spare01', A.y)), T.vec4(1)) : null;
  const s1 = s.spare > 1 ? read(is('glow1', C.z), at('spare1', is('spare11', A.z)), T.vec4(1)) : null;
  N.roughness = data ? ref('roughness', 'float').mul(pick(is('rough', B.y), data.g, T.float(1))) : ref('roughness', 'float');
  N.metalness = data ? ref('metalness', 'float').mul(pick(is('metal', B.z), data.b, T.float(1))) : ref('metalness', 'float');
  let glow = ref('emissive', 'color').mul(ref('emissiveIntensity', 'float'));
  if (s.spareGlow && s0) {
    let g = pick(is('glow0', C.y), s0.rgb, T.vec3(1));
    if (s1) g = pick(is('glow1', C.z), s1.rgb, g);
    glow = glow.mul(g);
  }
  N.emissive = glow;
  let ao: Any = null;
  if (data && (s.fixed.aoData !== false || s.spareAO)) {
    let v = pick(is('aoData', B.w), data.r, T.float(1));
    if (s.spareAO && s0) v = pick(is('aoSpare', C.x), s0.r, v);
    ao = v.sub(1).mul(C.w).add(1);
  }
  if (s.tint && s.fixed.vao !== false) { const v = pick(is('vao', M.y), s.tint.node.x, T.float(1)); ao = ao ? ao.mul(v) : v; }
  N.occludes = !!ao;
  N.ao = ao ?? T.float(1);
  if (s.normal) {
    const t = uberTexture('normal', undefined, UV0.node), scale = ref('normalScale', 'vec2');
    const unpack = (n: Any) => T.vec3(n.xy.mul(scale), pick(A.w, T.sqrt(T.saturate(T.float(1).sub(T.dot(n.xy, n.xy)))), n.z));
    if (s.fixed.normal) N.normal = T.TBNViewMatrix.mul(unpack(t.xyz.mul(2).sub(1).toVar())).normalize();
    else N.normal = T.Fn(() => {
      const G = T.normalView.toVar(), out = T.vec3(G).toVar();
      const q0 = T.positionView.dFdx().toVar(), q1 = T.positionView.dFdy().toVar(), st0 = UV0.node.dFdx().toVar(), st1 = UV0.node.dFdy().toVar();
      T.If(B.x.greaterThan(0.5), () => {
        const p1 = q1.cross(G).toVar(), p0 = G.cross(q0).toVar();
        const X = p1.mul(st0.x).add(p0.mul(st1.x)).toVar(), Y = p1.mul(st0.y).add(p0.mul(st1.y)).toVar();
        const det = X.dot(X).max(Y.dot(Y)).toVar(), k = T.select(det.equal(0), T.float(0), det.inverseSqrt()).mul(s.front ? 1 : T.faceDirection).toVar();
        out.assign(T.mat3(X.mul(k), Y.mul(k), G).mul(unpack(t.xyz.mul(2).sub(1).toVar())).normalize());
      });
      return out;
    })();
  } else N.normal = T.normalView;
  N.tint = is('tint', M.x); N.gate = is('gate', M.z); N.keep = is('keep', M.w);
  return N;
}

function gated(s: Shape): Any {
  const N = nodesOf(s);
  return (N.gated ??= either(N.gate, 'vec3', () => T.vec3(s.gate), () => T.vec3(N.emissive)));
}

const built = (b: Any): Values | null => {
  const v = b.material?.[SLOT];
  return v && b.geometry?.attributes[UV0.name] ? v : null;
};
const active = (b: Any): Shape | null => b.context?.uber ?? null;

function both<R>(m: Any, f: () => R): R {
  const was = m.side;
  m.side = THREE.DoubleSide;
  try { return f(); } finally { m.side = was; }
}

let hooked = false;
const renderers = new WeakSet<object>(), protos = new WeakSet<object>();

function hookKey(proto: Any) {
  if (protos.has(proto)) return;
  protos.add(proto);
  const key = proto.getMaterialCacheKey;
  proto.getMaterialCacheKey = function (this: Any) {
    const v: Values | undefined = this.material[SLOT];
    if (!v || !this.geometry?.attributes[UV0.name] || (v.s.placed && !this.object[PLACE])) return key.call(this);
    return idOf(`${v.s.id}|${this.clippingContextCacheKey}|${this.context.buildKey}|${+!!this.object.receiveShadow}`);
  };
}

function install(r: Any): boolean {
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
    O.createRenderObject = function (...a: Any[]) {
      O.createRenderObject = create;
      const ro = create.apply(this, a);
      hookKey(Object.getPrototypeOf(ro));
      ro.initialCacheKey = ro.getCacheKey();
      return ro;
    };
  }

  const shares = (m: Any, g: Any) => !!m[SLOT] && !!g?.attributes[UV0.name] && m.side !== THREE.BackSide;
  const culls = (m: Any, g: Any) => shares(m, g) && m[SLOT].s.cull;
  const key = be.getRenderCacheKey, prim = pu._getPrimitiveState;
  be.getRenderCacheKey = function (this: Any, ro: Any) { return culls(ro.material, ro.geometry) ? both(ro.material, () => key.call(this, ro)) : key.call(this, ro); };
  pu._getPrimitiveState = function (this: Any, o: Any, g: Any, m: Any) { return culls(m, g) ? both(m, () => prim.call(this, o, g, m)) : prim.call(this, o, g, m); };
  const make = r._nodes._createNodeBuilder;
  r._nodes._createNodeBuilder = function (this: Any, ro: Any, m: Any) {
    if (m[SLOT]?.s.kinds && !m.isNodeMaterial && shares(m, ro.geometry)) m = r.library.fromMaterial(m);
    const b = make.call(this, ro, m);
    if (shares(m, ro.geometry) && !m[SLOT].s.front) { const run = b.build; b.build = function () { return both(m, () => run.call(this)); }; }
    return b;
  };
  const A = G.attributes, drop = A.delete;
  A.delete = function (this: Any, a: Any) { return lasting.has(a) ? null : drop.call(this, a); };
  return true;
}

function hook(): boolean {
  const NM = W.NodeMaterial?.prototype, SM = W.MeshStandardNodeMaterial?.prototype, PM = W.MeshPhysicalNodeMaterial?.prototype, node = T.materialNormal?.constructor?.prototype;
  if (!NM?.build || !SM?.setupVariants || !PM || !node?.setup || !T.referenceAttribute || !T.TBNViewMatrix) return false;
  hooked = true;

  const build = NM.build;
  NM.build = function (this: Any, b: Any) {
    const v = built(b);
    if (!v || (v.s.placed && !b.object[PLACE])) return build.call(this, b);
    const s = v.s, map: Record<string, Any> = { uv: UV0.node };
    if (s.second) map[`uv${s.second}`] = channel(`uv${s.second}`, 2, 'f32').node;
    if (s.tint) map.color = s.tint.node;
    for (const c of s.extra) map[c.from] = c.node;
    b.context.uber = s;
    b.context.getAttribute = (name: string) => map[name] ?? null;
    aim(b);
    const own = Object.hasOwn(this, 'setupLightingModel'), light = this.setupLightingModel, out = this.outputNode;
    this.setupLightingModel = (bb: Any) => { const model = light.call(this, bb); if (model) { if (s.sheen) model.sheen = true; s.light?.(model, bb); } return model; };
    if (s.out) this.outputNode = s.out;
    try { return build.call(this, b); } finally { this.outputNode = out; if (own) this.setupLightingModel = light; else delete this.setupLightingModel; }
  };

  const observe = NM.setupObserver;
  NM.setupObserver = function (this: Any, b: Any) {
    const s = active(b);
    if (!s) return observe.call(this, b);
    const m = b.material, held = ['aoNode', 'normalNode', 'emissiveNode'].filter((k) => m[k]).map((k) => [k, m[k]]);
    for (const [k] of held) m[k] = null;
    try { const o = observe.call(this, b); if (s.live) o.hasNode = true; return o; } finally { for (const [k, v] of held) m[k] = v; }
  };

  const setup = node.setup;
  node.setup = function (this: Any, b: Any) {
    const s = active(b), n = s && b.context.material?.[SLOT] ? nodesOf(s)[this.scope] : undefined;
    return n ?? setup.call(this, b);
  };

  const place = T.referenceAttribute(PLACE, 'mat4');
  const position = NM.setupPosition;
  NM.setupPosition = function (this: Any, b: Any) {
    if (!active(b)?.placed) return position.call(this, b);
    T.positionLocal.assign(place.mul(T.positionLocal).xyz);
    T.normalLocal.assign(T.transformNormal(T.normalLocal, place));
    return T.positionLocal;
  };

  const diffuse = NM.setupDiffuseColor;
  NM.setupDiffuseColor = function (this: Any, b: Any) {
    const s = active(b);
    if (!s) return diffuse.call(this, b);
    const cut = uberValue('cut', 'vec2'), D = T.diffuseColor;
    if (s.cull) T.frontFacing.not().and(cut.x.greaterThan(0.5)).discard();
    for (const v of nodesOf(s).early) v.toStack();
    let c = T.materialColor;
    if (s.tint && s.fixed.tint !== false) c = c.mul(pick(nodesOf(s).tint, T.vec4(s.tint.node), T.vec4(1)));
    D.assign(c);
    D.a.assign(D.a.mul(T.materialOpacity));
    if (s.cut) D.a.lessThanEqual(cut.y).discard();
    if (b.isOpaque()) D.a.assign(1.0);
  };

  const occlusion = NM.setupAmbientOcclusion;
  NM.setupAmbientOcclusion = function (this: Any, b: Any) {
    const s = active(b);
    if (!s) return occlusion.call(this, b);
    const was = this.aoNode;
    this.aoNode = nodesOf(s).occludes ? T.materialAO : null;
    try { return occlusion.call(this, b); } finally { this.aoNode = was; }
  };

  const normal = NM.setupNormal;
  NM.setupNormal = function (this: Any, b: Any) {
    const s = active(b);
    if (!s) return normal.call(this, b);
    return s.keep ? T.materialNormal.mul(pick(nodesOf(s).keep, T.faceDirection, T.float(1))) : T.materialNormal;
  };

  const lighting = NM.setupLighting;
  NM.setupLighting = function (this: Any, b: Any) {
    const s = active(b);
    if (!s) return lighting.call(this, b);
    const was = this.emissiveNode;
    this.emissiveNode = s.gate ? gated(s) : null;
    try { return lighting.call(this, b); } finally { this.emissiveNode = was; }
  };

  const variants = SM.setupVariants;
  const stock = SM.setupSpecular;
  const specular = () => {
    T.specularColor.assign(uberValue('f0', 'color'));
    T.specularColorBlended.assign(T.mix(T.specularColor, T.diffuseColor.rgb, T.metalness));
    T.specularF90.assign(T.mix(uberValue('f90', 'float'), 1.0, T.metalness));
  };
  const mine = function (this: Any, b: Any) {
    const s = active(b)!;
    const own = Object.hasOwn(this, 'setupSpecular'), was = this.setupSpecular;
    this.setupSpecular = s.specular ? specular : stock;
    try { variants.call(this, b); } finally { if (own) this.setupSpecular = was; else delete this.setupSpecular; }
    if (s.sheen) { T.sheen.assign(uberValue('gloss', 'vec3')); T.sheenRoughness.assign(uberValue('glossRough', 'float')); }
  };
  for (const P of [SM, PM]) {
    const was = P.setupVariants;
    P.setupVariants = function (this: Any, b: Any) { return active(b) ? mine.call(this, b) : was.call(this, b); };
  }
  return true;
}
