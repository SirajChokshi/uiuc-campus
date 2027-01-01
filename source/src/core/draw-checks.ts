import * as THREE from 'three/webgpu';

type Any = any;
const W: Any = THREE;
const fixedAttr = W.BufferAttributeNode?.prototype.getObjectAttribute, refValue = W.ReferenceAttributeNode?.prototype.getValueFromReference;
const refAttr = W.ReferenceAttributeNode?.prototype.getAttribute;

class Held {
  from: Any; key: string; attr: Any;
  constructor(from: Any, key: string, attr: Any) { this.from = from; this.key = key; this.attr = attr; }
}

export class Known {
  ro: Any; ctx: Any; mat: Any; src: Any; lights: Any; pass: Any;
  next: Known | null = null;
  geo: Any = null; attrs: Any = null;
  names: string[] = []; parts: Any[] = []; datas: Any[] = [];
  held: Held[] = [];
  shadow: boolean;
  valid = false; never = false; envKey = NaN; receive = 0; node = -1; nodeVersion = -1;
  state: Any = null; gpu: Any = null; ready: Any = null;
  constructor(ro: Any, pass: Any) {
    this.ro = ro; this.ctx = ro.context; this.mat = ro.material; this.src = ro._sourceMaterial; this.lights = ro.lightsNode; this.pass = pass;
    this.shadow = ro.material.isShadowPassMaterial === true;
  }
}

const linkOf = (o: Any, ctx: Any, mat: Any, src: Any, lights: Any, pass: Any): Known | null => {
  for (let h: Known | null = o._knownDraws ?? null; h !== null; h = h.next) if (h.ctx === ctx && h.mat === mat && h.src === src && h.lights === lights && h.pass === pass) return h;
  return null;
};

export class DrawChecks {
  private r: Any; private scene: Any; private nodes: Any; private be: Any; private frame: Any;
  private id = -1; private envOf: Any = null; private env = NaN;
  private formId = -1; private formOf: Any = null; private samples = 0; private space: Any; private color = ''; private depth: Any;
  private pipes: boolean;
  live = () => true;
  private given: Known | null = null;

  static attach(r: Any, scene: Any): DrawChecks | null {
    const O = r?._objects, N = r?._nodes;
    if (typeof O?.get !== 'function' || !(O._renderObjects instanceof Set) || typeof N?.getCacheKey !== 'function' || !('_currentSourceMaterial' in r) ||
      typeof fixedAttr !== 'function' || typeof refAttr !== 'function' || !r.contextNode) return null;
    return (r._drawChecks = new DrawChecks(r, scene));
  }

  private constructor(r: Any, scene: Any) { this.r = r; this.scene = scene; this.nodes = r._nodes; this.be = r.backend; this.frame = r._nodes.nodeFrame;
    const u = this.be?.utils;
    this.pipes = this.be?.isWebGPUBackend === true && !this.be.compatibilityMode && typeof u?.getCurrentColorFormats === 'function' && typeof u.getCurrentDepthStencilFormat === 'function' &&
      typeof u.getSampleCountRenderContext === 'function' && typeof u.getCurrentColorSpace === 'function';
  }

  private envKey(lights: Any) {
    const id = this.frame.renderId;
    if (id !== this.id || lights !== this.envOf) { this.env = this.nodes.getCacheKey(this.scene, lights); this.id = id; this.envOf = lights; }
    return this.env;
  }

  find(o: Any, mat: Any, camera: Any, lights: Any, clip: Any, pass: Any): Known | null {
    const r = this.r, h = linkOf(o, r._currentRenderContext, mat, r._currentSourceMaterial, lights, pass);
    return h !== null && h.ro.object === o && this.holds(h, o, camera, clip) ? h : null;
  }

  offer(o: Any, mat: Any, camera: Any, lights: Any, clip: Any, pass: Any): Any {
    if (!this.live() || this.r._currentRenderBundle !== null) return null;
    this.given = this.find(o, mat, camera, lights, clip, pass);
    return this.given?.ro ?? null;
  }
  withdraw() { this.given = null; }
  take(o: Any, mat: Any, lights: Any, pass: Any) {
    const h = this.given;
    if (h === null) return null;
    this.given = null;
    return h.valid && h.ro.object === o && h.mat === mat && h.lights === lights && h.pass === pass && h.ctx === this.r._currentRenderContext ? h : null;
  }

  private holds(h: Known, o: Any, camera: Any, clip: Any) {
    const ro = h.ro;
    if (!h.valid || o.geometry !== h.geo || ro.attributes !== h.attrs || ro.version !== h.mat.version) return false;
    if (h.src !== null && ro.sourceMaterialVersion !== h.src.version) return false;
    if (clip !== null && clip.cacheKey !== ro.clippingContextCacheKey) return false;
    if ((o.receiveShadow ? 1 : 0) !== h.receive || camera.isArrayCamera) return false;
    const C = this.r.contextNode;
    if (C.id !== h.node || C.version !== h.nodeVersion) return false;
    if (!h.shadow && this.envKey(h.lights) !== h.envKey) return false;
    const A = h.geo.attributes, N = h.names, P = h.parts, D = h.datas;
    for (let i = 0; i < N.length; i++) { const a = A[N[i]]; if (a !== P[i] || (D[i] !== null && a.data !== D[i])) return false; }
    const H = h.held;
    for (let i = 0; i < H.length; i++) { const k = H[i]; if (k.from[k.key] !== k.attr) return false; }
    ro.camera = camera; ro.clippingContext = clip;
    return true;
  }

  learn(ro: Any, pass: Any): Known | null {
    if (ro.scene !== this.scene || typeof ro.onDispose !== 'function' || ro.bundle !== null) return null;
    let h: Known | undefined = ro._known;
    const o = ro.object;
    if (h === undefined) {
      h = ro._known = new Known(ro, pass);
      const me = h, gone = ro.onDispose;
      ro.onDispose = () => {
        me.valid = false; me.ready = null;
        if (o._knownDraws === me) o._knownDraws = me.next;
        else for (let k: Known | null = o._knownDraws ?? null; k; k = k.next) if (k.next === me) { k.next = me.next; break; }
        me.next = null;
        gone();
      };
      h.next = o._knownDraws ?? null; o._knownDraws = h;
    }
    if (h.never) return null;
    h.valid = this.learnGeometry(h) && this.learnKey(h);
    return h.valid ? h : null;
  }

  private learnKey(h: Known) {
    const ro = h.ro, C = this.r.contextNode;
    if (ro.camera.isArrayCamera || ro.needsUpdate) return false;
    h.envKey = h.shadow ? 0 : this.envKey(h.lights);
    h.receive = ro.object.receiveShadow ? 1 : 0; h.node = C.id; h.nodeVersion = C.version;
    return true;
  }

  private learnGeometry(h: Known) {
    const ro = h.ro, g = ro.geometry, o = ro.object, st = ro._nodeBuilderState;
    const never = () => { h.never = true; return false; };
    if (!ro.attributes || !st || o.geometry !== g || ro.needsGeometryUpdate) return false;
    if (h.geo === g && h.attrs === ro.attributes) return true;
    h.geo = h.attrs = null;
    h.names = Object.keys(ro.attributesId);
    h.parts = h.names.map((n) => g.attributes[n]);
    h.datas = h.parts.map((a) => (a.isInterleavedBufferAttribute ? a.data : null));
    h.held = [];
    for (const { node } of st.nodeAttributes) {
      if (!node || !node.attribute) continue;
      let from: Any, key: string;
      if (node.isReferenceBufferAttributeNode === true) {
        const ref = node.referenceNode;
        if (ref?.getAttribute !== refAttr || ref.getValueFromReference !== refValue || ref.properties?.length !== 1) return never();
        from = ref.object !== null ? ref.object : o; key = ref.properties[0];
      } else if (node.getObjectAttribute === fixedAttr) { from = node; key = 'attribute'; }
      else return never();
      if (!h.held.some((k) => k.from === from && k.key === key)) h.held.push(new Held(from, key, from[key]));
    }
    h.geo = g; h.attrs = ro.attributes;
    return true;
  }

  samePipeline(h: Known, slot: Any, id: number) {
    const ro = h.ro, ready = h.ready;
    if (ready === null || ro.pipeline !== ready || slot.pipeline !== ready || h.gpu.pipeline == null) return false;
    if (this.formId !== id || this.formOf !== h.ctx) this.form(h.ctx, id);
    const d = h.state, m = h.mat;
    return d.side === m.side && d.transparent === m.transparent && d.frontFaceCW === (ro.object.matrixWorld.determinantAffine() < 0) &&
      d.geometryVersion === ro.geometryVersion && d.materialVersion === m.version && m.wireframe !== true &&
      d.depthWrite === m.depthWrite && d.colorWrite === m.colorWrite && d.depthTest === m.depthTest && d.depthFunc === m.depthFunc &&
      d.blending === m.blending && d.premultipliedAlpha === m.premultipliedAlpha && d.alphaToCoverage === m.alphaToCoverage &&
      d.polygonOffset === m.polygonOffset && d.polygonOffsetFactor === m.polygonOffsetFactor && d.polygonOffsetUnits === m.polygonOffsetUnits &&
      d.blendSrc === m.blendSrc && d.blendDst === m.blendDst && d.blendEquation === m.blendEquation &&
      d.blendSrcAlpha === m.blendSrcAlpha && d.blendDstAlpha === m.blendDstAlpha && d.blendEquationAlpha === m.blendEquationAlpha &&
      d.stencilWrite === m.stencilWrite && d.stencilFunc === m.stencilFunc && d.stencilFail === m.stencilFail && d.stencilZFail === m.stencilZFail &&
      d.stencilZPass === m.stencilZPass && d.stencilFuncMask === m.stencilFuncMask && d.stencilWriteMask === m.stencilWriteMask &&
      d.sampleCount === this.samples && d.colorFormat === this.color && d.colorSpace === this.space && d.depthStencilFormat === this.depth &&
      d.clippingContextCacheKey === ro.clippingContextCacheKey;
  }

  private form(ctx: Any, id: number) {
    const u = this.be.utils;
    this.formId = id; this.formOf = ctx;
    this.samples = u.getSampleCountRenderContext(ctx); this.space = u.getCurrentColorSpace(ctx);
    this.color = u.getCurrentColorFormats(ctx).join(); this.depth = u.getCurrentDepthStencilFormat(ctx);
  }

  learnPipeline(h: Known, slot: Any) {
    const ro = h.ro, o = ro.object, d = this.be.get(ro);
    h.ready = null;
    if (!this.pipes || o.isMesh !== true || o.isPoints || o.isLine || o.isLineSegments || d.material !== h.mat || d.primitiveTopology !== 'triangle-list' ||
      d.stripIndexFormat !== undefined || !slot.pipeline || ro.pipeline !== slot.pipeline) return;
    h.state = d; h.gpu = this.be.get(slot.pipeline); h.ready = slot.pipeline;
  }
}
