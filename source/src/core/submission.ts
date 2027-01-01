import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { keepPasses } from './hillclimb/frame/pass-kept.ts';
import { DrawChecks, type Known } from './draw-checks.ts';
import { GpuUpload } from './gpu-upload.ts';
import { keepBindingKeys, Uploads } from './uploads.ts';
import { shareArrays } from './hillclimb/frame/sub-arrays.ts';
import { encoder, Records } from './hillclimb/frame/sub-encode.ts';

type Any = any;
const W: Any = THREE, T: Any = TSL;
const NodeP: Any = W.Node?.prototype, RefP: Any = W.ReferenceNode?.prototype, MatRefP: Any = W.MaterialReferenceNode?.prototype;
const TexP: Any = W.TextureNode?.prototype, UniP: Any = W.UniformNode?.prototype;
const refUpdate = RefP?.update, refValue = RefP?.updateValue, refRead = RefP?.getValueFromReference;
const refOf = RefP?.updateReference, matRefOf = MatRefP?.updateReference;
const texAccess = TexP && Object.getOwnPropertyDescriptor(TexP, 'value');
const DYNAMIC = THREE.DynamicDrawUsage;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);


const flipped = new WeakMap<object, Any>(), transformed = new WeakMap<object, Any>();
let learning = false;

function learnBuiltins() {
  if (learning || !TexP || typeof TexP.getBase !== 'function') return;
  learning = true;
  const flip = TexP._getFlipYUniform, uv = TexP.getTransformedUV;
  if (typeof flip === 'function') TexP._getFlipYUniform = function () { const u = flip.call(this); if (u?.isUniformNode) flipped.set(u, this.getBase()); return u; };
  if (typeof uv === 'function' && typeof T.textureMatrix === 'function') TexP.getTransformedUV = function (n: Any) {
    const out = uv.call(this, n), base = this.getBase(), u = T.textureMatrix(base);
    if (u?.isUniformNode) transformed.set(u, base);
    return out;
  };
}

function keeper(n: Any) {
  for (let i = 0; n && texAccess && i < 16; i++) {
    let p: Any = n, d: PropertyDescriptor | undefined;
    while (p && !(d = Object.getOwnPropertyDescriptor(p, 'value'))) p = Object.getPrototypeOf(p);
    if (d?.get !== texAccess.get || d?.set !== texAccess.set) return null;
    if (!n.referenceNode) return n;
    n = n.referenceNode;
  }
  return null;
}

type How = 'call' | 'read' | 'flip' | 'uv' | 'normal' | 'inverse' | 'env' | 'turn';
interface Input { how: How; node: Any; out: Any; of: 'fixed' | 'object' | 'material'; at: Any; path: string[] }

const input = (how: How, node: Any, out: Any = node, at: Any = null): Input => ({ how, node, out, of: 'fixed', at, path: [] });

function identify(n: Any): Input {
  if (n === T.modelNormalMatrix) return input('normal', n);
  if (n === T.modelWorldMatrixInverse) return input('inverse', n);
  if (n === T.materialEnvIntensity) return input('env', n);
  if (n === T.materialEnvRotation) return input('turn', n);
  const f = flipped.get(n); if (f) return keeper(f) ? input('flip', n, n, keeper(f)) : input('call', n);
  const m = transformed.get(n); if (m) return keeper(m) ? input('uv', n, n, keeper(m)) : input('call', n);
  const proto = Object.getPrototypeOf(n);
  if (W.ModelNode && proto === W.ModelNode.prototype && n.scope === 'worldMatrix' && n.uniformNode && !has(n, 'update') && !has(n, 'updateReference'))
    return { how: 'read', node: n, out: n.uniformNode, of: 'object', at: null, path: ['matrixWorld'] };
  if ((proto === MatRefP || proto === RefP) && n.update === refUpdate && n.updateValue === refValue && n.getValueFromReference === refRead && n.updateReference === (proto === MatRefP ? matRefOf : refOf) &&
    n.node && n.count === null && Array.isArray(n.properties) && n.properties.length) {
    const inner = Object.getPrototypeOf(n.node);
    if (inner !== UniP && !(inner === TexP && !n.node.referenceNode)) return input('call', n);
    const at = proto === MatRefP ? n.material : n.object;
    return { how: 'read', node: n, out: n.node, of: at !== null ? 'fixed' : proto === MatRefP ? 'material' : 'object', at, path: n.properties };
  }
  return input('call', n);
}

const onceForAll = (n: Any, type: string) => (type === 'render' || type === 'frame') && n.updateReference === NodeP.updateReference;

class Shader {
  inputs: Input[] = [];
  known = new Map<Any, Input>();
  once: Any[] = []; each: Any[] = []; before: Any[] = []; beforeEach: Any[] = [];
  onceAt = -1; beforeAt = -1; traced = true;
  onceSeen: Any[] = []; beforeSeen: Any[] = [];
}

function study(st: Any): Shader | null {
  if (st.updateAfterNodes.length) return null;
  const sh = new Shader(), writers = new Map<Any, number>();
  const all = st.updateBeforeNodes.every((n: Any) => n.getUpdateBeforeType === NodeP.getUpdateBeforeType && onceForAll(n, n.updateBeforeType));
  if (all) sh.before = st.updateBeforeNodes; else sh.beforeEach = st.updateBeforeNodes;
  for (const n of st.updateNodes) {
    if (n.getUpdateType !== NodeP.getUpdateType) return null;
    if (n.updateType === 'object') {
      if (W.UniformGroupNode && Object.getPrototypeOf(n) === W.UniformGroupNode.prototype && !has(n, 'update')) continue;
      const i = identify(n);
      sh.inputs.push(i);
      writers.set(i.out, (writers.get(i.out) ?? 0) + 1);
    } else if (onceForAll(n, n.updateType)) sh.once.push(n);
    else if (n.updateType === 'render' || n.updateType === 'frame') sh.each.push(n);
    else return null;
  }
  const watched = new Set([...sh.once, ...sh.each].map((n) => n._textureNode && keeper(n._textureNode)));
  for (const i of sh.inputs) if (i.how !== 'call' && writers.get(i.out) === 1 && !watched.has(i.out)) sh.known.set(i.out, i);
  return sh;
}


const F1 = 0, INT = 1, V2 = 2, V3 = 3, V4 = 4, RGB = 5, M3 = 6, M4 = 7;

function layout(u: Any) {
  const t: string = u.nodeUniform.type ?? '', whole = t === 'int' || t === 'uint' || t.startsWith('ivec') || t.startsWith('uvec');
  if (u.isNumberUniform) return whole ? INT : F1;
  if (whole) return -1;
  return u.isVector2Uniform ? V2 : u.isVector3Uniform ? V3 : u.isVector4Uniform ? V4 : u.isColorUniform ? RGB : u.isMatrix3Uniform ? M3 : u.isMatrix4Uniform ? M4 : -1;
}

class Source {
  from: Any; key: string; rest: string[] | null;
  constructor(from: Any, key = 'value', rest: string[] | null = null) { this.from = from; this.key = key; this.rest = rest; }
  get() { let v = this.from[this.key]; if (this.rest !== null) for (let i = 0; i < this.rest.length; i++) v = v[this.rest[i]]; return v; }
}

class Slot {
  lay: number; off: number; u: Any; from: Any; key: string; src: Source;
  how: How = 'read';
  memo: Float64Array | null = null; seen: Any = null; order: Any = '';
  constructor(lay: number, u: Any, src: Source) { this.lay = lay; this.off = u.offset; this.u = u; this.src = src; this.from = src.from; this.key = src.key; }
}

class Tex {
  b: Any; from: Any; key: string; src: Source; keeper: Any;
  twin: Any = null;
  constructor(b: Any, src: Source, k: Any) { this.b = b; this.src = src; this.from = src.from; this.key = src.key; this.keeper = k; }
}

class Pack {
  bg: Any;
  ub: Any = null; a: Any[] = [];
  nums: Slot[] = []; vals: Slot[] = []; deep: Slot[] = []; made: Slot[] = []; flips: Slot[] = []; odd: Any[] = [];
  tex: Tex[] = []; deepTex: Tex[] = []; bufs: Any[] = [];
  fixedTex: Tex[] = [];
  stock = false;
  shared: Any = null; at = -1;
  marks: Any[] = [];
  constructor(bg: Any) { this.bg = bg; }
}

function store(p: Pack, s: Slot, v: Any) {
  const ub = p.ub, b: Float32Array = ub._buffer ?? ub.buffer, a = p.a, o = s.off;
  switch (s.lay) {
    case F1: b[o] = a[o] = v; break;
    case INT: ub._getBufferForType(s.u.nodeUniform.type)[o] = a[o] = v; break;
    case V2: b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; break;
    case V3: b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; b[o + 2] = a[o + 2] = v.z; break;
    case V4: b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; b[o + 2] = a[o + 2] = v.z; b[o + 3] = a[o + 3] = v.w; break;
    case RGB: b[o] = a[o] = v.r; b[o + 1] = a[o + 1] = v.g; b[o + 2] = a[o + 2] = v.b; break;
    case M3: for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) b[o + c * 4 + r] = a[o + c * 4 + r] = v.elements[c * 3 + r]; break;
    default: for (let i = 0; i < 16; i++) b[o + i] = a[o + i] = v.elements[i];
  }
  ub.addUniformUpdateRange(s.u);
  return true;
}

function same16(a: ArrayLike<number>, o: number, e: ArrayLike<number>) {
  return a[o + 12] === e[12] && a[o + 14] === e[14] && a[o + 13] === e[13] && a[o + 2] === e[2] && a[o] === e[0] && a[o + 5] === e[5] &&
    a[o + 1] === e[1] && a[o + 6] === e[6] && a[o + 8] === e[8] && a[o + 9] === e[9] && a[o + 10] === e[10] && a[o + 4] === e[4] &&
    a[o + 3] === e[3] && a[o + 7] === e[7] && a[o + 11] === e[11] && a[o + 15] === e[15];
}

function sync(p: Pack, s: Slot, v: Any) {
  const a = p.a, o = s.off;
  switch (s.lay) {
    case M4: if (same16(a, o, v.elements)) return false; break;
    case F1: case INT: if (a[o] === v) return false; break;
    case RGB: if (a[o] === v.r && a[o + 1] === v.g && a[o + 2] === v.b) return false; break;
    case M3: {
      const e = v.elements;
      if (a[o] === e[0] && a[o + 8] === e[6] && a[o + 9] === e[7] && a[o + 5] === e[4] && a[o + 1] === e[1] && a[o + 4] === e[3] && a[o + 2] === e[2] && a[o + 6] === e[5] && a[o + 10] === e[8]) return false;
      break;
    }
    case V2: if (a[o] === v.x && a[o + 1] === v.y) return false; break;
    case V3: if (a[o] === v.x && a[o + 1] === v.y && a[o + 2] === v.z) return false; break;
    default: if (a[o] === v.x && a[o + 1] === v.y && a[o + 2] === v.z && a[o + 3] === v.w) return false;
  }
  return store(p, s, v);
}

const flips = (t: Any) => (t.flipY === true && t.image instanceof ImageBitmap) || t.isRenderTargetTexture === true || t.isFramebufferTexture === true || t.isDepthTexture === true;
const m3 = new THREE.Matrix3(), m4 = new THREE.Matrix4();

function compute(p: Pack, s: Slot, ro: Any): boolean {
  let k = s.memo;
  switch (s.how) {
    case 'env': { const m = ro.material, v = m.envMap ? m.envMapIntensity : ro.scene.environmentIntensity; return p.a[s.off] === v ? false : store(p, s, v); }
    case 'uv': {
      const t = s.src.rest === null ? s.from[s.key] : s.src.get();
      if (t.matrixAutoUpdate !== true) { s.seen = null; return sync(p, s, t.matrix); }
      k ??= s.memo = new Float64Array(7);
      const O = t.offset, R = t.repeat, C = t.center;
      if (s.seen === t && k[0] === O.x && k[1] === O.y && k[2] === R.x && k[3] === R.y && k[4] === t.rotation && k[5] === C.x && k[6] === C.y) return false;
      s.seen = t; k[0] = O.x; k[1] = O.y; k[2] = R.x; k[3] = R.y; k[4] = t.rotation; k[5] = C.x; k[6] = C.y;
      t.updateMatrix();
      return sync(p, s, t.matrix);
    }
    case 'normal': case 'inverse': {
      const w = ro.object.matrixWorld, e = w.elements;
      k ??= s.memo = new Float64Array(16).fill(NaN);
      if (same16(k, 0, e)) return false;
      for (let i = 0; i < 16; i++) k[i] = e[i];
      return sync(p, s, s.how === 'normal' ? m3.getNormalMatrix(w) : m4.copy(w).invert());
    }
    default: {
      const m = ro.material, sc = ro.scene, sky = sc.environment !== null || (sc.environmentNode && sc.environmentNode.isNode);
      const r = sky && m.envMap === null ? sc.environmentRotation : m.envMapRotation;
      k ??= s.memo = new Float64Array(3);
      if (!r) { if (s.order === '-') return false; s.order = '-'; return sync(p, s, m4.identity()); }
      if (s.order === r.order && k[0] === r.x && k[1] === r.y && k[2] === r.z) return false;
      s.order = r.order; k[0] = r.x; k[1] = r.y; k[2] = r.z;
      return sync(p, s, m4.makeRotationFromEuler(r).transpose());
    }
  }
}


const FITS: Partial<Record<How, number>> = { flip: INT, uv: M3, normal: M3, inverse: M4, env: F1, turn: M4 };

class Plan {
  ro: Any; sh: Shader; packs: Pack[] = [];
  calls: Any[] = [];
  direct: Input[] = [];
  attrs: Any = null; index: Any = null; disposed = -1;
  bufs: Any[] = []; sent: Any[] = [];
  pipe: Any = null; ready: Any = null; readyFor: Any = null; ok = true; traced = false;
  flow: Any[] = []; flowSent: Any[] = [];
  rec: Records | null = null;
  constructor(ro: Any, sh: Shader) { this.ro = ro; this.sh = sh; }
}

function fill(p: Pack, type: string, P: Plan | null = null, used = new Set<Input>()) {
  const known = P?.sh.known ?? new Map<Any, Input>();
  const find = (n: Any, plain: Source) => {
    const i = known.get(n);
    if (!i) return plain;
    if (i.how !== 'read') { P!.ok = false; return plain; }
    used.add(i);
    const ro = P!.ro;
    return new Source(i.of === 'fixed' ? i.at : i.of === 'object' ? ro.object : ro.material, i.path[0], i.path.length > 1 ? i.path.slice(1) : null);
  };
  const texSource = (k: Any) => find(k, new Source(k, '_value'));
  const refuse = () => { p.stock = true; if (P && known.size) P.ok = false; return p; };
  for (const b of p.bg.bindings) {
    if (b.groupNode?.updateType !== type || b.isStorageBuffer || (p.shared && b.groupNode !== p.shared)) return refuse();
    if (b.isNodeUniformsGroup && !p.ub && Array.isArray(b.uniforms)) {
      p.ub = b; p.a = b.values;
      for (const u of b.uniforms) {
        const n = u.nodeUniform?.node, lay = n ? layout(u) : -1, i = known.get(n);
        if (lay < 0) { if (i) P!.ok = false; p.odd.push(u); continue; }
        if (i && i.how !== 'read') {
          if (FITS[i.how] !== lay) { P!.ok = false; continue; }
          used.add(i);
          const s = new Slot(lay, u, i.at ? texSource(i.at) : new Source(n));
          s.how = i.how;
          (i.how === 'flip' ? p.flips : p.made).push(s);
        } else {
          const s = new Slot(lay, u, find(n, new Source(n)));
          (s.src.rest ? p.deep : lay === F1 ? p.nums : p.vals).push(s);
        }
      }
    } else if (b.isNodeUniformBuffer) { if (known.has(b.nodeUniform)) P!.ok = false; p.bufs.push(b); }
    else if (b.isSampler && b.textureNode && '_texture' in b && b.texture?.isStorageTexture !== true && !p.shared) {
      const k = keeper(b.textureNode), t = new Tex(b, k ? texSource(k) : new Source(b.textureNode), k);
      const list = t.src.rest ? p.deepTex : k && t.key === '_value' && t.from === k ? p.fixedTex : p.tex;
      const other = list.find((q) => k && q.from === t.from && q.key === t.key && q.twin === null && String(q.src.rest) === String(t.src.rest));
      if (other) other.twin = b; else list.push(t);
    } else return refuse();
  }
  return p;
}

const sharedPacks = new WeakMap<object, Pack>();
function sharedPack(bg: Any, life: object): Pack | null {
  const g = bg.bindings[0]?.groupNode;
  if (g?.shared !== true || (g.updateType !== 'render' && g.updateType !== 'frame')) return null;
  let p = sharedPacks.get(life);
  if (!p) { p = new Pack(bg); p.shared = g; sharedPacks.set(life, fill(p, g.updateType)); }
  return p;
}

function plan(ro: Any, sh: Shader, life: (bg: Any) => object): Plan {
  let P = new Plan(ro, sh);
  const used = new Set<Input>(), list: Any[] = ro._bindings;
  P.packs = list.map((bg) => sharedPack(bg, life(bg)) ?? fill(new Pack(bg), 'object', P, used));
  if (!sh.traced) {
    P = new Plan(ro, sh); P.calls = sh.inputs.map((i) => i.node);
    P.packs = list.map((bg) => sharedPack(bg, life(bg)) ?? fill(new Pack(bg), 'object'));
    return P;
  }
  if (!P.ok) { sh.traced = false; return plan(ro, sh, life); }
  for (const i of sh.inputs) {
    if (used.has(i)) P.direct.push(i);
    else if (sh.known.get(i.out) !== i || i.out.isTextureNode) P.calls.push(i.node);
  }
  return P;
}


export class Submission {
  enabled = true;
  planned = 0;
  uploads?: Uploads;
  readonly textureUploads: GpuUpload;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene) {
    const r: Any = renderer, { _nodes: nodes, _bindings: binds, _geometries: geos, _pipelines: pipes, _objects: objects, backend } = r;
    this.textureUploads = new GpuUpload(renderer);
    const attrs = geos?.attributes, direct = r._renderObjectDirect;
    if (!NodeP || !RefP || !MatRefP || !TexP || !UniP || typeof nodes?.nodeFrame?._getMaps !== 'function' || typeof binds?._update !== 'function' || typeof attrs?.disposeVersion !== 'number' ||
      !(geos.attributeCall instanceof WeakMap) || typeof pipes?.isReady !== 'function' || typeof objects?.get !== 'function' || typeof direct !== 'function' || r._handleObjectFunction !== direct || typeof nodes.updateGroup !== 'function') return;
    learnBuiltins();
    const checks = DrawChecks.attach(r, scene);
    if (checks) checks.live = () => this.enabled;
    const uploads = (this.uploads = new Uploads(backend));
    keepBindingKeys(backend);
    shareArrays(r);
    const shaders = new WeakMap<object, Shader | null>(), self = this, frame = nodes.nodeFrame;

    const aim = (ro: Any) => { frame.renderer = ro.renderer; frame.scene = ro.scene; frame.object = ro.object; frame.camera = ro.camera; frame.material = ro.material; frame.compute = null; };

    const track = (P: Plan) => {
      const ro = P.ro, g = ro.geometry;
      P.attrs = ro.attributes; P.index = g.index; P.disposed = attrs.disposeVersion;
      P.bufs.length = P.sent.length = P.flow.length = P.flowSent.length = 0;
      if (!P.attrs || g.indirect !== null || ro.material.wireframe === true) { P.traced = false; return; }
      P.traced = true; P.rec = null;
      for (const a of g.index ? [...P.attrs, g.index] : P.attrs) {
        const b = backend.getBufferAttribute(a);
        if (a.isStorageBufferAttribute || a.isStorageInstancedBufferAttribute || b.isGLBufferAttribute || !attrs.has(b)) { P.traced = false; return; }
        const [B, S] = b.usage === DYNAMIC ? [P.flow, P.flowSent] : [P.bufs, P.sent];
        if (!B.includes(b)) { B.push(b); S.push(attrs.get(b)); }
      }
    };

    const freedAny = (P: Plan) => {
      if (!P.traced || !(attrs.data instanceof WeakMap)) return true;
      for (let i = 0; i < P.bufs.length; i++) if (attrs.data.get(P.bufs[i]) !== P.sent[i]) return true;
      for (let i = 0; i < P.flow.length; i++) if (attrs.data.get(P.flow[i]) !== P.flowSent[i]) return true;
      P.disposed = attrs.disposeVersion;
      return false;
    };

    const geometry = (P: Plan, ro: Any) => {
      if (P.attrs !== ro.attributes || P.index !== ro.geometry.index || (P.disposed !== attrs.disposeVersion && freedAny(P))) { geos.updateForRender(ro); track(P); return; }
      if (!P.traced) { geos.updateForRender(ro); return; }
      const B = P.bufs, S = P.sent;
      for (let i = 0; i < B.length; i++) if (S[i].version < B[i].version || B[i].usage === DYNAMIC) { geos.updateForRender(ro); P.disposed = -1; break; }
      for (let i = 0; i < P.flow.length; i++) {
        const b = P.flow[i];
        if (uploads.head(b, copies(ro, b), r.info.render.calls)) { P.flowSent[i].version = b.version; continue; }
        geos.updateAttribute(b, b === ro.geometry.index ? 2 : 1);
      }
      if (P.disposed === -1) track(P);
    };
    const copies = (ro: Any, b: Any) => {
      if (!(b.isInstancedBufferAttribute || b.isInstancedInterleavedBuffer) || b.meshPerAttribute !== 1) return Infinity;
      const o = ro.object, n = o.isInstancedMesh === true ? o.count : ro.geometry.isInstancedBufferGeometry === true ? ro.geometry.instanceCount : 0;
      return n >= 0 ? n : Infinity;
    };

    const uniforms = (p: Pack, ro: Any) => {
      let dirty = false;
      const a = p.a, N = p.nums, V = p.vals, D = p.deep, M = p.made, L = p.flips, O = p.odd;
      for (let i = 0; i < N.length; i++) { const s = N[i], v = s.from[s.key]; if (a[s.off] !== v) dirty = store(p, s, v); }
      for (let i = 0; i < V.length; i++) { const s = V[i]; if (sync(p, s, s.from[s.key])) dirty = true; }
      for (let i = 0; i < D.length; i++) if (sync(p, D[i], D[i].src.get())) dirty = true;
      for (let i = 0; i < M.length; i++) if (compute(p, M[i], ro)) dirty = true;
      for (let i = 0; i < L.length; i++) {
        const s = L[i], t = s.src.rest === null ? s.from[s.key] : s.src.get();
        if (s.seen === t && s.order === t.version) continue;
        s.seen = t; s.order = t.version;
        if (sync(p, s, flips(t))) dirty = true;
      }
      for (let i = 0; i < O.length; i++) if (p.ub.updateByType(O[i]) === true) dirty = true;
      if (dirty) { backend.updateBinding(p.ub); p.ub.clearUpdateRanges(); }
    };

    const buffers = (p: Pack) => {
      for (let i = 0; i < p.bufs.length; i++) {
        const b = p.bufs[i];
        backend.updateBinding(b);
        if (b.updateRanges.length > 0) b.clearUpdateRanges();
      }
    };

    const stale = (t: Tex, v: Any) => { const b = t.b, c = t.twin; return b._texture !== v || b.version !== v.version || (c !== null && (c._texture !== v || c.version !== v.version)); };
    const maps = binds.textures, canRenew = typeof maps?.updateSampler === 'function' && typeof maps.updateTexture === 'function';
    const renew = (b: Any, v: Any, bg: Any) => {
      if (b._texture !== v) return false;
      const was = b.version;
      if (was === v.version) return true;
      if (was === -1) return false;
      b.version = v.version;
      if (b.isSampledTexture === true) {
        const d = maps.get(v);
        if (maps.updateTexture(v) === b.generation) { d.bindGroups?.add(bg); binds.get(bg).textures?.add(v); return true; }
      } else if (maps.updateSampler(b) === b.samplerKey) return true;
      b.version = was;
      return false;
    };
    const current = (p: Pack, X: Tex[], from: number) => {
      if (!canRenew) return false;
      for (let i = from; i < X.length; i++) {
        const t = X[i], v = t.src.get();
        if (!renew(t.b, v, p.bg) || (t.twin !== null && !renew(t.twin, v, p.bg))) return false;
      }
      return true;
    };
    const drift = (X: Tex[], fixed: boolean) => {
      for (let i = 0; i < X.length; i++) {
        const t = X[i], b = t.b, c = t.twin, v = fixed ? t.from._value : t.from[t.key];
        if (b._texture !== v || b.version !== v.version || (c !== null && (c._texture !== v || c.version !== v.version))) return i;
      }
      return -1;
    };

    const groups = typeof nodes.groupsData?.get === 'function' ? nodes.groupsData : null;
    const bind = (P: Plan, p: Pack, ro: Any) => {
      if (p.shared !== null && !p.stock) {
        const v = p.shared.version;
        if (p.at === v) return;
        const L = p.bg.bindings, M = p.marks;
        for (let i = 0; i < L.length; i++) {
          const b = L[i], m = M[i];
          if (m !== undefined) { if (m.version === p.shared.version) continue; m.version = p.shared.version; }
          else {
            const go = nodes.updateGroup(b) !== false;
            if (groups) M[i] = groups.get([p.shared, b]);
            if (!go) continue;
          }
          if (b === p.ub) uniforms(p, ro);
          else { backend.updateBinding(b); if (b.updateRanges.length > 0) b.clearUpdateRanges(); }
        }
        p.at = v;
        return;
      }
      if (!p.stock) {
        const F = p.fixedTex, X = p.tex, Y = p.deepTex;
        let i = drift(F, true);
        if ((i < 0 || current(p, F, i)) && (X.length === 0 || (i = drift(X, false)) < 0 || current(p, X, i)) &&
          (Y.length === 0 || !Y.some((t) => stale(t, t.src.get())) || current(p, Y, 0))) {
          if (p.ub !== null) uniforms(p, ro);
          if (p.bufs.length !== 0) buffers(p);
          return;
        }
        for (const t of [...F, ...X, ...Y]) if (t.keeper !== null) t.keeper._value = t.src.get();
        if (P.direct.length) settle(P, ro);
        binds._update(p.bg, ro._bindings);
        for (const s of p.made) { s.memo = null; s.seen = null; s.order = ''; }
        for (const s of p.flips) s.seen = null;
        return;
      }
      binds._update(p.bg, ro._bindings);
    };

    function settle(P: Plan, ro: Any) {
      aim(ro);
      for (const i of P.direct) { i.node.updateReference(frame); i.node.update(frame); }
    }

    const refresh = (P: Plan, ro: Any) => {
      const sh = P.sh, id = frame.renderId;
      aim(ro);
      if (sh.before.length !== 0 && sh.beforeAt !== id) {
        let done = true;
        const rid = frame.renderId;
        const N = sh.before, M = sh.beforeSeen;
        for (let i = 0; i < N.length; i++) {
          const n = N[i], m = M[i] ?? (M[i] = frame._getMaps(frame.updateBeforeMap, n));
          if (n.updateBeforeType === 'frame' ? m.frameId === frame.frameId : (m.renderId === frame.renderId && m.renderId === rid)) continue;
          frame.updateBeforeNode(n);
          aim(ro);
          if (n.updateBeforeType === 'frame' ? m.frameId !== frame.frameId : m.renderId !== rid) done = false;
        }
        if (done) sh.beforeAt = id;
      } else if (sh.beforeEach.length !== 0) for (let i = 0; i < sh.beforeEach.length; i++) { aim(ro); frame.updateBeforeNode(sh.beforeEach[i]); }
      geometry(P, ro);
      if (sh.onceAt !== id) {
        let done = true;
        const N = sh.once, M = sh.onceSeen;
        for (let i = 0; i < N.length; i++) {
          const n = N[i], m = M[i] ?? (M[i] = frame._getMaps(frame.updateMap, n));
          if (n.updateType === 'frame' ? m.frameId === frame.frameId : m.renderId === frame.renderId) continue;
          frame.updateNode(n);
          if (n.updateType === 'frame' ? m.frameId !== frame.frameId : m.renderId !== frame.renderId) done = false;
        }
        if (done) sh.onceAt = id;
      }
      for (let i = 0; i < sh.each.length; i++) frame.updateNode(sh.each[i]);
      const C = P.calls;
      for (let i = 0; i < C.length; i++) { const n = C[i]; n.updateReference(frame); n.update(frame); }
      const K = P.packs;
      for (let i = 0; i < K.length; i++) { const p = K[i]; if (p.shared === null || p.stock || p.at !== p.shared.version) bind(P, p, ro); }
    };

    const passes = keepPasses(r, this, (ro) => make(ro), refresh);
    const life = (bg: Any): object => binds.get(bg);
    const make = (ro: Any): Plan | null | undefined => {
      const st = ro._nodeBuilderState, mon = ro._monitor;
      if (!st || !mon) return undefined;
      if (mon.hasNode !== true && mon.hasAnimation !== true && ro.object.planDraw !== true) return null;
      if (!ro.attributes || !ro._bindings || ro.bundle !== null || binds.get(ro).initialized !== true) return undefined;
      let sh = shaders.get(st);
      if (sh === undefined) shaders.set(st, (sh = Array.isArray(st.updateNodes) ? study(st) : null));
      if (!sh) return null;
      const P = plan(ro, sh, life);
      track(P);
      P.pipe = pipes.get(ro);
      self.planned++;
      return P;
    };

    const stable = backend.isWebGLBackend === true, encode = encoder(backend);
    r._renderObjectDirect = r._handleObjectFunction = function (object: Any, material: Any, s: Any, camera: Any, lights: Any, group: Any, clip: Any, passId: Any) {
      if (s !== scene || !self.enabled || r._currentRenderBundle !== null) { if (passes?.draw(object, material, s, camera, lights, group, clip, passId)) return; direct.call(r, object, material, s, camera, lights, group, clip, passId); return; }
      let h: Known | null = null, ro: Any;
      if (checks !== null) {
        h = checks.take(object, material, lights, passId) ?? checks.find(object, material, camera, lights, clip, passId);
        ro = h !== null ? h.ro : objects.get(object, material, s, camera, lights, r._currentRenderContext, clip, passId);
        if (h === null && ro._plan != null) h = checks.learn(ro, passId);
      } else ro = objects.get(object, material, s, camera, lights, r._currentRenderContext, clip, passId);
      const P: Plan | null | undefined = ro._plan;
      if (P == null) {
        direct.call(r, object, material, s, camera, lights, group, clip, passId);
        if (P === undefined && objects._renderObjects?.has(ro) !== false) { const q = make(ro); if (q !== undefined) ro._plan = q; }
        return;
      }
      ro.drawRange = object.geometry.drawRange;
      ro.group = group;
      refresh(P, ro);
      if (stable && P.ready !== null && P.readyFor === P.pipe.pipeline && P.ready.pipeline != null) { backend.draw(ro, r.info); return; }
      if (h !== null && checks!.samePipeline(h, P.pipe, r.info.calls)) {
        if (encode !== null && P.traced && P.disposed === attrs.disposeVersion) encode(P.rec ?? (P.rec = new Records(backend, ro)), h, ro, r.info); else backend.draw(ro, r.info);
        return;
      }
      pipes.updateForRender(ro);
      if (pipes.isReady(ro)) {
        if (h !== null) checks!.learnPipeline(h, P.pipe);
        if (stable && ro.pipeline && P.pipe.pipeline === ro.pipeline) { P.readyFor = ro.pipeline; P.ready = backend.get(ro.pipeline); }
        backend.draw(ro, r.info);
      }
    };
  }
}
