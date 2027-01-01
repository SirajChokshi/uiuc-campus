import * as THREE from 'three/webgpu';

type Any = any;
const W: Any = THREE;
const ObjP: Any = W.Object3D?.prototype, DrawP: Any = W.StandardDrawingPipeline?.prototype, LightP: Any = W.LightsNode?.prototype;
const before = ObjP?.onBeforeRender, after = ObjP?.onAfterRender, lightKey = LightP?.getCacheKey, lightOwn = LightP?.customCacheKey;
const MOST = 12, LATER = 30;

const NO_LIGHTS = Object.freeze([]);

class Kept {
  o: Any; mat: Any; cam: Any; target: Any; depth: number;
  ro: Any = null; retry = 0; misses = 0;
  ready: Any = null; gpu: Any = null; fresh = true;
  ctx: Any; ref: Any; refData: Any; lights: Any; list: Any; clip: Any; items: Any[] = [];
  pipe: Any; project: Any; lighting: Any; lit: Any; shadows: Any; shadowType: Any; transmitted: Any; node: Any; nodeVersion: Any; receive: Any;
  geo: Any; geoData: Any; attrs: Any; names: string[] = []; parts: Any[] = [];
  tdata: Any = null; texs: Any = null; outs: Any[] = []; outData: Any[] = []; outVersion: number[] = [];
  w = 0; h = 0; format: Any; type: Any; samples: Any; deep: Any; stencil: Any; ownDepth: Any; depthTex: Any; space: Any; canvas: Any; ratio = 1;
  constructor(o: Any, mat: Any, cam: Any, target: Any, depth: number) { this.o = o; this.mat = mat; this.cam = cam; this.target = target; this.depth = depth; }
}

class Draw {
  ro: Any; plan: Any; slot: Any; state: Any; alive = true;
  constructor(ro: Any, plan: Any, slot: Any, state: Any) { this.ro = ro; this.plan = plan; this.slot = slot; this.state = state; }
}

function frameOf(ctx: Any, v: Any, s: Any, test: Any, k: number, w: number, h: number) {
  const V = ctx.viewportValue, S = ctx.scissorValue;
  V.x = Math.floor(v.x * k); V.y = Math.floor(v.y * k); V.z = Math.floor(v.z * k) >> 0; V.w = Math.floor(v.w * k) >> 0;
  V.minDepth = v.minDepth === undefined ? 0 : v.minDepth; V.maxDepth = v.maxDepth === undefined ? 1 : v.maxDepth;
  const x = Math.max(0, Math.floor(s.x * k)), y = Math.max(0, Math.floor(s.y * k));
  let sw = Math.max(0, Math.floor(s.z * k) >> 0), sh = Math.max(0, Math.floor(s.w * k) >> 0);
  if (x + sw > w) sw = Math.max(w - x, 0);
  if (y + sh > h) sh = Math.max(h - y, 0);
  S.x = x; S.y = y; S.z = sw; S.w = sh;
  ctx.viewport = !(V.x === 0 && V.y === 0 && V.z === w && V.w === h);
  ctx.scissor = test && !(x === 0 && y === 0 && sw === w && sh === h);
}
const plainQuad = (o: Any, m: Any, cam: Any) => o.visible !== false && m.visible && o.children.length === 0 && (o.layers.mask & cam.layers.mask) !== 0 &&
  o.onBeforeRender === before && o.onAfterRender === after && o.occlusionTest !== true && m.transparent !== true && !(m.transmission > 0) &&
  !m.transmissionNode?.isNode && !m.backdropNode?.isNode && m.wireframe !== true;
const bare = (s: Any, d: Any) => s.background === null && !s.backgroundNode && s.environment === null && !s.environmentNode && s.fog === null && !s.fogNode &&
  s.overrideMaterial === null && s.onBeforeRender === before && s.onAfterRender === after && !d.backgroundNode && !d.environmentNode && !d.fogNode;

function samePipeline(D: Draw, K: Kept, r: Any) {
  const ro = D.ro, d = D.state, m = K.mat, p = K.ready;
  return p !== null && ro.pipeline === p && D.slot.pipeline === p && K.gpu.pipeline != null &&
    d.materialVersion === m.version && d.geometryVersion === ro.geometryVersion && d.side === m.side && d.transparent === m.transparent && m.wireframe !== true &&
    d.depthWrite === m.depthWrite && d.colorWrite === m.colorWrite && d.depthTest === m.depthTest && d.depthFunc === m.depthFunc &&
    d.blending === m.blending && d.premultipliedAlpha === m.premultipliedAlpha && d.alphaToCoverage === m.alphaToCoverage &&
    d.polygonOffset === m.polygonOffset && d.polygonOffsetFactor === m.polygonOffsetFactor && d.polygonOffsetUnits === m.polygonOffsetUnits &&
    d.blendSrc === m.blendSrc && d.blendDst === m.blendDst && d.blendEquation === m.blendEquation &&
    d.blendSrcAlpha === m.blendSrcAlpha && d.blendDstAlpha === m.blendDstAlpha && d.blendEquationAlpha === m.blendEquationAlpha &&
    d.stencilWrite === m.stencilWrite && d.stencilFunc === m.stencilFunc && d.stencilFail === m.stencilFail && d.stencilZFail === m.stencilZFail &&
    d.stencilZPass === m.stencilZPass && d.stencilFuncMask === m.stencilFuncMask && d.stencilWriteMask === m.stencilWriteMask &&
    d.clippingContextCacheKey === ro.clippingContextCacheKey && d.colorSpace === (K.target !== null ? K.outs[0].colorSpace : r.outputColorSpace) &&
    d.frontFaceCW === (K.o.matrixWorld.determinantAffine() < 0);
}

export interface KeptPasses {
  drawn: number;
  draw(o: Any, mat: Any, ref: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any): boolean;
}

export function keepPasses(r: Any, host: { enabled: boolean }, make: (ro: Any) => Any, refresh: (plan: Any, ro: Any) => void): KeptPasses | null {
  const be = r.backend, { _nodes: nodes, _textures: maps, _geometries: geos, _pipelines: pipes, _objects: objects, _renderContexts: ctxs, _renderLists: lists, _background: back, info } = r;
  const stock = r._renderScene, renderObject = r.renderObject, inspector = r._inspector;
  if (be?.isWebGPUBackend !== true || be.compatibilityMode || typeof stock !== 'function' || typeof before !== 'function' || typeof DrawP?.isCulled !== 'function' ||
    typeof lightKey !== 'function' || !objects?._chainMaps || !(maps?.data instanceof WeakMap) || !(geos?.data instanceof WeakMap) || !(nodes?.data instanceof WeakMap) ||
    !(lists?._activeLists instanceof Set) || typeof back?.update !== 'function' || !Array.isArray(info?._calls) || typeof r._callDepth !== 'number' ||
    !ctxs?._renderContexts || !W.InspectorBase || Object.getPrototypeOf(inspector ?? {}) !== W.InspectorBase.prototype) return null;
  const frame = nodes.nodeFrame, kept = new WeakMap<object, Kept[]>();
  let open: Kept | null = null, seen: Any = null, watching: Any = null;

  const eligible = (o: Any, cam: Any, viaFrame: boolean | undefined) => host.enabled && o.material?.isMaterial === true && cam === o.camera &&
    r._isDeviceLost !== true && r._mrt === null && !r._renderObjectFunction && r._activeCubeFace === 0 && r._activeMipmapLevel === 0 &&
    r._outputRenderTarget === null && r._precompilationState == null && r._currentSourceMaterial === null && r._inspector === inspector &&
    r.opaque === true && r.xr.isPresenting !== true && r.shadowMap.type !== THREE.PCFSoftShadowMap && r.backend === be &&
    (r._renderTarget !== null || viaFrame === false || r.needsFrameBufferTarget === false);

  const holds = (K: Kept) => {
    const ro = K.ro, D: Draw = ro._keptDraw, o = K.o, m = K.mat, cam = K.cam, t = K.target, L = r.lighting, S = r.shadowMap, C = r.contextNode;
    if (!D.alive || ro.version !== m.version || o.geometry !== K.geo || ro.attributes !== K.attrs || geos.data.get(K.geo) !== K.geoData) return false;
    if (!plainQuad(o, m, cam) || o.receiveShadow !== K.receive || C.id !== K.node || C.version !== K.nodeVersion) return false;
    if (L !== K.lighting || L.enabled !== K.lit || S.enabled !== K.shadows || S.type !== K.shadowType || S.transmitted !== K.transmitted) return false;
    if (r._drawingPipeline !== K.pipe || K.pipe.project !== K.project || r.renderObject !== renderObject) return false;
    if (K.clip.cacheKey !== ro.clippingContextCacheKey || K.ctx.clippingContext !== K.clip || !bare(K.ref, K.refData)) return false;
    if (cam.coordinateSystem !== r.coordinateSystem || (r.reversedDepthBuffer === true && cam.reversedDepth !== true) || cam.parent !== null) return false;
    const A = K.geo.attributes;
    for (let i = 0; i < K.names.length; i++) if (A[K.names[i]] !== K.parts[i]) return false;
    if (t === null) {
      const c = r._canvasTarget;
      return c === K.canvas && c._pixelRatio === K.ratio && Math.floor(c._width * K.ratio) === K.w && Math.floor(c._height * K.ratio) === K.h &&
        r.depth === K.deep && r.stencil === K.stencil;
    }
    if (maps.data.get(t) !== K.tdata || t.textures !== K.texs || K.texs.length !== K.outs.length - (K.depthTex ? 1 : 0) || t.samples !== K.samples ||
      t.depthBuffer !== K.deep || t.stencilBuffer !== K.stencil || t.depthTexture !== K.ownDepth) return false;
    const f = K.outs[0], img = f.image;
    if (f.format !== K.format || f.type !== K.type || f.colorSpace !== K.space || img.width !== K.w || img.height !== K.h || img.depth > 1) return false;
    for (let i = 0; i < K.outs.length; i++) {
      const x = K.outs[i];
      if (x.version !== K.outVersion[i] || maps.data.get(x) !== K.outData[i] || (i < K.texs.length && K.texs[i] !== x)) return false;
    }
    const z = K.depthTex;
    return z === null || z.renderTarget !== t || (z.image.width === K.w && z.image.height === K.h);
  };

  const adopt = (K: Kept, D: Draw) => {
    const d = D.state, p = D.slot.pipeline;
    K.ready = null;
    if (p && d.material === K.mat && d.primitiveTopology === 'triangle-list' && d.stripIndexFormat === undefined && p === D.ro.pipeline) { K.ready = p; K.gpu = be.get(p); }
  };
  const choose = (K: Kept, D: Draw) => {
    pipes.updateForRender(D.ro);
    if (!pipes.isReady(D.ro)) { K.ready = null; return false; }
    adopt(K, D);
    return true;
  };

  const learn = (K: Kept, ctx: Any, ref: Any, lights: Any, clip: Any) => {
    const { o, mat, cam, target: t } = K, L = r.lighting, S = r.shadowMap, pipe = r._drawingPipeline;
    K.ro = null;
    if (!ctx || ctx.mrt !== null || ctx.fullscreenPass !== true || ctx.camera !== cam || !clip || clip !== ctx.clippingContext) return false;
    if (!plainQuad(o, mat, cam) || pipe.begin !== DrawP.begin || pipe.isCulled !== DrawP.isCulled || cam.parent !== null || cam.isArrayCamera) return false;
    if (Object.getPrototypeOf(lights) !== LightP || lights.getCacheKey !== lightKey || lights.customCacheKey !== lightOwn || lights._lights.length !== 0) return false;
    const refData = nodes.get(ref);
    if (!bare(ref, refData)) return false;
    const ro = objects._chainMaps['null']?.get([o, mat, ctx, lights]);
    if (!ro || ro.scene !== ref || ro.bundle !== null || ro._sourceMaterial !== null || !ro.attributes || ro.version !== mat.version || ro.needsGeometryUpdate) return false;
    if (!ro._nodeBuilderState || ro._nodeBuilderState.nodeAttributes.some((a: Any) => a.node?.attribute) || !pipes.has(ro) || !pipes.isReady(ro)) return false;
    const list = lists.get(o, cam, L), item = list.opaque[0];
    if (list.lightsNode !== lights || list.opaque.length !== 1 || list.transparent.length || list.bundles.length || item.object !== o || item.material !== mat) return false;
    let D: Draw | undefined = ro._keptDraw;
    if (D === undefined) {
      const plan = make(ro);
      if (!plan) return false;
      const made = (D = ro._keptDraw = new Draw(ro, plan, pipes.get(ro), be.get(ro))), gone = ro.onDispose;
      ro.onDispose = () => { made.alive = false; gone(); };
    }
    K.ready = null;

    K.w = ctx.width; K.h = ctx.height; K.deep = ctx.depth; K.stencil = ctx.stencil;
    K.outs = []; K.outData = []; K.outVersion = [];
    if (t === null) {
      K.canvas = r._canvasTarget; K.ratio = K.canvas._pixelRatio;
    } else {
      const tdata = maps.data.get(t), f = t.textures[0];
      if (!tdata || tdata.initialized !== true || ctx.renderTarget !== t || !f || f.isCubeTexture || t.isCubeRenderTarget || t.isRenderTarget3D || t.isXRRenderTarget ||
        f.images || !f.image || f.image.image || t.depth !== 1 || (t.depthBuffer === true && tdata.depthInitialized !== true)) return false;
      K.ratio = 1;
      K.tdata = tdata; K.texs = t.textures; K.format = f.format; K.type = f.type; K.space = f.colorSpace; K.samples = t.samples;
      K.ownDepth = t.depthTexture; K.depthTex = tdata.depthTexture ?? null;
      for (const x of K.depthTex ? [...t.textures, K.depthTex] : t.textures) {
        const xd = maps.data.get(x);
        if (xd?.initialized !== true || xd.version !== x.version || be.get(x).externalTexture === true) return false;
        K.outs.push(x); K.outData.push(xd); K.outVersion.push(x.version);
      }
    }
    K.ctx = ctx; K.ref = ref; K.refData = refData; K.lights = lights; K.list = list; K.clip = clip;
    K.items = [{ ...item }];
    K.pipe = pipe; K.project = pipe.project; K.lighting = L; K.lit = L.enabled; K.shadows = S.enabled; K.shadowType = S.type; K.transmitted = S.transmitted;
    K.node = r.contextNode.id; K.nodeVersion = r.contextNode.version; K.receive = o.receiveShadow;
    K.geo = ro.geometry; K.geoData = geos.data.get(K.geo); K.attrs = ro.attributes;
    K.names = Object.keys(ro.attributesId); K.parts = K.names.map((n) => K.geo.attributes[n]);
    K.ro = ro; K.fresh = true;
    return true;
  };

  const run = (K: Kept) => {
    const { o, cam, ctx, target: t, pipe, list, lights, clip } = K, L = K.lighting;
    const wasId = frame.renderId, wasCtx = r._currentRenderContext, wasFn = r._currentRenderObjectFunction, wasHandle = r._handleObjectFunction, wasBundle = r._currentRenderBundle;
    r._currentRenderBundle = null;
    L.beginRender(o);
    r._callDepth++;
    r._currentRenderContext = ctx;
    r._currentRenderObjectFunction = renderObject;
    r._handleObjectFunction = r._renderObjectDirect;
    info.calls++; info.render.calls++; info.render.frameCalls++;
    info.beginRender(o, cam, t, 0, 0);
    frame.renderId = info.calls;
    if (be.timestampQueryPool != null) be.updateTimeStampUID(ctx);

    if (o.matrixWorldAutoUpdate === true) o.updateMatrixWorld();
    if (cam.matrixWorldAutoUpdate === true) cam.updateMatrixWorld();
    const w = K.w, h = K.h;
    if (t !== null) frameOf(ctx, t.viewport, t.scissor, t.scissorTest, 1, w, h);
    else frameOf(ctx, K.canvas._viewport, K.canvas._scissor, K.canvas._scissorTest, K.ratio, w, h);
    ctx.clearDepthValue = r.getClearDepth(); ctx.clearStencilValue = r.getClearStencil();
    clip.updateGlobal(K.ref, cam);
    pipe.begin(cam, ctx);
    lists.update(frame.frameId);
    list.frameId = lists._frameId;
    lists._activeLists.add(list);
    lights.setLights(K.lit ? list.lightsArray : NO_LIGHTS);
    const shown = pipe.isCulled(o, cam) === false;

    if (t !== null) {
      ctx.sampleCount = K.samples === 0 ? 1 : K.samples;
      ctx.textures = K.texs; ctx.depthTexture = K.depthTex; ctx.renderTarget = t;
    } else { ctx.textures = null; ctx.depthTexture = null; }
    ctx.width = w; ctx.height = h; ctx.depth = K.deep; ctx.stencil = K.stencil;
    ctx.activeCubeFace = 0; ctx.activeMipmapLevel = 0; ctx.occlusionQueryCount = 0; ctx.fullscreenPass = true;
    back.update(K.ref, list, ctx);
    ctx.camera = cam;
    be.beginRender(ctx);
    if (shown) {
      const outer = open;
      open = K;
      r._renderObjects(K.items, cam, K.ref, lights);
      open = outer;
    }
    be.finishRender(ctx);

    frame.renderId = wasId;
    r._currentRenderContext = wasCtx; r._currentRenderObjectFunction = wasFn; r._handleObjectFunction = wasHandle; r._currentRenderBundle = wasBundle;
    L.finishRender(o);
    r._callDepth--;
    info.finishRender();
    return ctx;
  };

  r._renderScene = function (o: Any, cam: Any, viaFrame?: boolean) {
    if (o.isQuadMesh !== true || !eligible(o, cam, viaFrame)) return stock.call(r, o, cam, viaFrame);
    const mat = o.material, t = r._renderTarget, depth = r._callDepth;
    let all = kept.get(mat), K: Kept | undefined;
    if (all !== undefined) for (let i = 0; i < all.length; i++) { const k = all[i]; if (k.target === t && k.o === o && k.depth === depth) { K = k; break; } }
    if (K !== undefined) {
      if (K.ro !== null) { if (holds(K)) return run(K); }
      else if (frame.frameId < K.retry) return stock.call(r, o, cam, viaFrame);
    } else {
      if (all === undefined) kept.set(mat, (all = []));
      for (let i = all.length - 1; i >= 0; i--) { const k = all[i]; if (k.tdata !== null && maps.data.get(k.target) !== k.tdata) all.splice(i, 1); }
      if (all.length >= MOST) all.shift();
      all.push((K = new Kept(o, mat, cam, t, depth)));
    }
    const outer = watching, outerSeen = seen;
    watching = K; seen = null;
    const ctx = stock.call(r, o, cam, viaFrame), got = seen as Any;
    watching = outer; seen = outerSeen;
    K.ro = null;
    if (got !== null && got.ctx === ctx && learn(K, ctx, got.ref, got.lights, got.clip) && ++K.misses <= 3) return ctx;
    K.ro = null; K.misses = 0; K.retry = frame.frameId + LATER;
    return ctx;
  };

  const api: KeptPasses = {
    drawn: 0,
    draw(o, mat, ref, cam, lights, group, clip, pass) {
      const K = open;
      if (K !== null && K.o === o && K.mat === mat && K.cam === cam && K.ref === ref && K.lights === lights && K.clip === clip && group === null && pass === null &&
        r._currentRenderContext === K.ctx && r._currentSourceMaterial === null) {
        open = null;
        const ro = K.ro, D: Draw = ro._keptDraw;
        if (!D.alive || ro.version !== mat.version) return false;
        ro.camera = cam; ro.clippingContext = clip;
        if (K.fresh) {
          if (ro.needsUpdate) { K.ro = null; K.retry = frame.frameId + LATER; return false; }
          K.fresh = false;
        }
        K.misses = 0;
        ro.drawRange = o.geometry.drawRange; ro.group = null;
        refresh(D.plan, ro);
        if (samePipeline(D, K, r) || choose(K, D)) be.draw(ro, info);
        api.drawn++;
        return true;
      }
      const Q = watching;
      if (Q !== null && Q.o === o && Q.mat === mat && group === null && pass === null) seen = { ctx: r._currentRenderContext, ref, lights, clip };
      return false;
    },
  };
  return (r._keptPasses = api);
}
