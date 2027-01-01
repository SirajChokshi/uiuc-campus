import * as THREE from 'three/webgpu';
import { recordPlainAlbedo } from '../lamp-albedo.ts';
import type { Host } from '../features.ts';
import { BLADES, LEAVES, readTag } from '../features/ao/tag.ts';
import { GREEN, MOST, muteAt } from '../features/nightgreen/mute.ts';
import { LateDraws } from './gpu-lcache-late.ts';
import { T, If, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, normalize, unbounded, type N } from '../tsl.ts';

const shared = (v: N): N => T.uniform(v).setGroup(T.renderGroup);

export class LocalResolve {
  on = false;
  nodes: N[] = [];
  clear: ((p: N, eye: N) => N) | null = null;
  readonly stats = { resolves: 0, late: 0 };
  private mute = shared(0);
  private size = shared(new THREE.Vector2(1, 1));
  private toLamps = shared(new THREE.Matrix4());
  private fromLamps = shared(new THREE.Matrix4());
  private h: Host;
  private r: N;
  private ctx: N;
  private direct: N;
  private mesh: N = null;
  private tex: N[] = [];
  private warmed = false;
  private late: LateDraws;
  private owed: N = null;
  private mrt: N = null;
  private owedDraws: (() => void) | null = null;

  static usable(r: N) {
    const be = r.backend;
    return !!be?.isWebGPUBackend && !be.compatibilityMode && typeof be._resetRenderContextData === 'function' && typeof r._renderObjects === 'function' && typeof r._renderContexts?.get === 'function' && LateDraws.usable(r);
  }

  constructor(h: Host) {
    this.h = h; this.r = h.ctx.renderer;
    this.late = new LateDraws(this.r);
    this.hook(h.ctx.scene);
    this.direct = Object.getPrototypeOf(this.r)._renderObjectDirect;
    const like = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.ctx = this.r._renderContexts.get(like, null, 65, null);
    Object.assign(this.ctx, { sampleCount: 1, depth: false, stencil: false, clearColor: false });
  }

  update() { this.mute.value = muteAt(this.h.state.night); }

  attach(pass: N) {
    const r = this.r, be = r.backend, mrt = pass.getMRT?.(), scene = this.h.ctx.scene, self = this;
    recordPlainAlbedo(pass);
    const rt = pass.renderTarget;
    this.tex = [rt.textures[1], rt.textures[2], rt.textures[3], rt.depthTexture].map((t: N) => { const n = T.texture(t); n.mergeable = false; return n; });
    this.mesh = this.quad();
    this.mrt = mrt;
    const clear = r._renderTransparents, copy = be.copyFramebufferToTexture, begin = be.beginRender, finish = be.finishRender;
    const lightsOf = (rc: N) => r._renderLists.get(scene, rc.camera, r.lighting).lightsNode;
    const flush = (rc: N) => { if (rc && self.owed === rc) self.resolve(rc, rc.camera, lightsOf(rc), rc.clippingContext); };
    be.beginRender = function (rc: N) {
      begin.call(this, rc);
      if (self.on && rc.mrt === mrt && rc.textures?.length === 4 && rc.depthTexture && r._precompilationState == null && !scene.overrideMaterial && r._currentRenderObjectFunction === r.renderObject) self.owed = rc;
    };
    r._renderTransparents = function (items: N[], twice: N[], cam: N, s: N, lights: N) { flush(r._currentRenderContext); return clear.call(this, items, twice, cam, s, lights); };
    be.finishRender = function (rc: N) { flush(rc); return finish.call(this, rc); };
    be.copyFramebufferToTexture = function (t: N, rc: N, rect: N) {
      if (!t.isDepthTexture) flush(rc);
      return copy.call(this, t, rc, rect);
    };
  }

  private hook(scene: N) {
    const r = this.r, self = this, list = r._renderObjects, L = this.late;
    r._renderObjects = function (items: N[], cam: N, s: N, lights: N, id: N = null) {
      const rc = r._currentRenderContext, mrt = self.mrt;
      if (mrt === null || id !== null || s !== scene || !rc || rc.mrt !== mrt || r._precompilationState != null || scene.overrideMaterial
        || r._currentRenderObjectFunction !== r.renderObject || (!self.on && self.warmed) || items !== r._renderLists.get(s, cam, r.lighting).opaque) return list.call(this, items, cam, s, lights, id);
      const clip = items[0]?.clippingContext ?? rc.clippingContext;
      if (self.owed !== rc) {
        const out = list.call(this, items, cam, s, lights, id);
        if (!self.warmed && rc.textures?.length === 4) self.warm(rc, cam, lights, clip);
        return out;
      }
      const draw = (l: N[]) => list.call(r, l, cam, s, lights, id);
      const rest = () => {
        self.owedDraws = null; L.closed = true;
        if (!L.after.length) return;
        self.stats.late += L.after.length;
        L.watch(rc, lights, true, () => draw(L.after));
      };
      try {
        self.owedDraws = rest;
        L.draw(items, rc, cam, s, lights, draw);
        if (self.owedDraws) {
          self.owedDraws = null;
          if (self.owed === rc) self.resolve(rc, cam, lights, clip);
          rest();
        }
      } finally { self.owedDraws = null; L.clear(); }
    };
  }

  private enter(rc: N) {
    const c = this.ctx, cam: THREE.Camera = rc.camera;
    c.textures = [rc.textures[0]]; c.renderTarget = rc.renderTarget; c.camera = cam;
    c.width = rc.width; c.height = rc.height; c.clippingContext = rc.clippingContext;
    c.viewportValue.copy(rc.viewportValue); c.viewportValue.minDepth = 0; c.viewportValue.maxDepth = 1;
    this.tex[0].value = rc.textures[1]; this.tex[1].value = rc.textures[2]; this.tex[2].value = rc.textures[3]; this.tex[3].value = rc.depthTexture;
    this.size.value.set(rc.width, rc.height);
    const M: THREE.Matrix4 = this.toLamps.value;
    if (cam === this.h.ctx.camera) M.identity(); else M.multiplyMatrices(this.h.ctx.camera.matrixWorldInverse, cam.matrixWorld);
    this.fromLamps.value.copy(M).invert();
  }

  private warm(rc: N, cam: N, lights: N, clip: N) {
    const r = this.r, m = this.mesh;
    this.warmed = true;
    this.enter(rc);
    r._currentRenderContext = this.ctx;
    try {
      const ro = r._objects.get(m, m.material, this.h.ctx.scene, cam, lights, this.ctx, clip, null);
      r._nodes.updateBefore(ro); r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); r._bindings.updateForRender(ro);
      r._pipelines.getForRender(ro, []);
      r._nodes.updateAfter(ro);
    } finally { r._currentRenderContext = rc; }
  }

  private resolve(rc: N, cam: N, lights: N, clip: N) {
    const r = this.r, be = r.backend, d = be.get(rc), desc = d.descriptor, c = this.ctx, cd = be.get(c), m = this.mesh;
    this.owed = null;
    if (!d.currentPass || !desc?.colorAttachments?.[0]) return;
    this.warmed = true;
    this.enter(rc);
    d.currentPass.end(); d.currentPass = null;
    cd.encoder = d.encoder; cd.descriptor = desc; cd.renderBundles = [];
    cd.currentPass = d.encoder.beginRenderPass({ label: 'lcache.local', colorAttachments: [{ view: desc.colorAttachments[0].view, loadOp: 'load', storeOp: 'store' }] });
    be._resetRenderContextData(cd);
    r._currentRenderContext = c;
    try { this.direct.call(r, m, m.material, this.h.ctx.scene, cam, lights, null, clip, null); } finally {
      r._currentRenderContext = rc;
      cd.currentPass.end(); cd.currentPass = null; cd.encoder = null;
      for (const a of desc.colorAttachments) a.loadOp = 'load';
      if (desc.depthStencilAttachment) desc.depthStencilAttachment.depthLoadOp = 'load';
      be._continueTimestampQuery?.(desc);
      d.currentPass = d.encoder.beginRenderPass(desc);
      be._resetRenderContextData(d);
    }
    this.stats.resolves++;
    this.owedDraws?.();
  }

  private quad() {
    const g = unbounded(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const mat: N = new THREE.NodeMaterial();
    mat.name = 'lcache.local'; mat.fog = false; mat.depthTest = mat.depthWrite = false; mat.side = THREE.DoubleSide;
    mat.blending = THREE.CustomBlending; mat.blendEquation = mat.blendEquationAlpha = THREE.AddEquation;
    mat.blendSrc = mat.blendDst = THREE.OneFactor; mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
    mat.customProgramCacheKey = () => 'lcache.local';
    mat.setup = (b: N) => {
      b.addStack();
      const i = float(T.vertexIndex);
      b.stack.outputNode = vec4(T.step(0.5, i).mul(T.step(i, 1.5)).mul(4).sub(1), T.step(1.5, i).mul(4).sub(1), 0, 1);
      b.addFlow('vertex', b.removeStack());
      b.addStack();
      b.stack.outputNode = vec4(this.shade(b), 0);
      b.addFlow('fragment', b.removeStack());
      b.observer = mat.setupObserver(b);
      b.observer.hasNode = true;
    };
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    return mesh;
  }

  private shade(b: N): N {
    const [nb, ab, ib, zb] = this.tex, room = this.h.room;
    const px = T.screenCoordinate.xy.toVar(), at = T.ivec2(px).toVar();
    const a = vec4(ab.load(at)).toVar(), tag = vec4(ib.load(at)).a.toVar();
    If(dot(a, a).lessThanEqual(0).or(tag.greaterThan(0.4).and(tag.lessThan(0.75))), () => { T.Discard(); });
    const view = (q: N, o: N): N => {
      const h = T.cameraProjectionMatrixInverse.mul(vec4(o.div(this.size).mul(vec2(2, -2)).add(vec2(-1, 1)), float(zb.load(q)), 1)).toVar();
      return h.xyz.div(h.w);
    };
    const p = view(at, px).toVar(), V = normalize(p.negate()).toVar();
    const gn = vec4(nb.load(at)).toVar(), n = vec3(gn.xyz).toVar(), rough = float(gn.w).toVar();
    If(dot(n, n).lessThan(0.25), () => {
      const near = (dx: number, dy: number) => view(at.add(T.ivec2(dx, dy)), px.add(vec2(dx, dy))).sub(p).toVar();
      const R = near(1, 0), L = near(-1, 0).negate().toVar(), D = near(0, 1), U = near(0, -1).negate().toVar();
      const x = T.abs(R.z).lessThan(T.abs(L.z)).select(R, L), y = T.abs(D.z).lessThan(T.abs(U.z)).select(D, U);
      n.assign(normalize(T.cross(y, x))); rough.assign(0.8);
    });
    n.assign(normalize(n));
    const kind = readTag(tag, 0).kind, leaf = T.step(T.abs(kind.sub(LEAVES)), 0.5).toVar();
    const alb = a.rgb.mul(a.a.oneMinus()).div(Math.PI).toVar();
    const W = T.cameraWorldMatrix.mul(vec4(p, 1)).xyz.toVar(), up = T.cameraWorldMatrix.mul(vec4(n, 0)).xyz.toVar();
    const inside = float(0).toVar();
    If(room.on.greaterThan(0), () => { inside.assign(room.mask(W.add(up.mul(0.4)))); });
    const green = max(a.g, 0.01).reciprocal(), turf = max(T.step(T.abs(kind.sub(BLADES)), 0.5), smoothstep(0.7, 0.9, up.y));
    const grey = smoothstep(GREEN.red[0], GREEN.red[1], a.g.sub(a.r).mul(green)).mul(smoothstep(GREEN.blue[0], GREEN.blue[1], a.g.sub(a.b).mul(green))).mul(max(leaf, turf)).mul(this.mute).mul(inside.oneMinus());
    alb.mulAssign(min(mix(a.rgb, vec3(T.luminance(a.rgb)), grey).div(max(a.rgb, 1e-3)), MOST));
    const f0 = mix(vec3(0.04), a.rgb, a.a).toVar();
    const al = max(rough, 0.045).pow(2).toVar(), a2 = al.mul(al).toVar(), nv = max(dot(n, V), 1e-3).toVar();
    const down = T.cameraViewMatrix.mul(vec4(0, -1, 0, 0)).xyz.toVar();
    const diff = vec3(0).toVar(), spec = vec3(0).toVar();
    const model = {
      direct: ({ lightDirection, lightColor: C, reflectedLight: R }: N) => {
        If(dot(C, vec3(1)).greaterThan(1e-5), () => {
          const L = this.fromLamps.mul(vec4(lightDirection, 0)).xyz.toVar();
          const nl = dot(n, L).toVar(), NL = saturate(nl).toVar();
          const H = normalize(L.add(V)).toVar(), nh = saturate(dot(n, H)).toVar();
          const vh = saturate(dot(V, H)).toVar(), fr = vh.mul(-5.55473).sub(6.98316).mul(vh).exp2().toVar();
          const F = mix(f0, vec3(1), fr).toVar();
          const q = nh.mul(nh).mul(a2.sub(1)).add(1).toVar();
          const vis = float(0.5 / Math.PI).mul(a2).div(max(q.mul(q).mul(mix(NL.mul(nv).mul(2), NL.add(nv), al)), 1e-6));
          const e = max(max(C.r, C.g), C.b), cap = float(7).div(e.add(7)).mul(mix(1, 0.7, smoothstep(0.1, 0.9, dot(L, down)))).mul(0.9);
          const facing = smoothstep(-0.6, 0.6, nl).toVar(), back = saturate(dot(V, L).negate()).toVar();
          const through = mix(0.6, 1, facing).mul(max(nl.negate().add(0.4), 0).mul(0.6).add(back.mul(back).mul(back).mul(0.8)));
          const crown = cap.mul(NL.mul(mix(0.6, 1, facing)).add(max(nl.add(0.7).div(1.7).sub(NL), 0).mul(0.6)).add(through));
          R.directDiffuse.addAssign(vec3(C).mul(alb).mul(mix(NL.mul(fr.mul(0.96).add(0.04).oneMinus()), crown, leaf)));
          R.directSpecular.addAssign(vec3(C).mul(F).mul(vis.mul(NL).mul(leaf.oneMinus())));
        });
      },
    };
    const c = b.context, keys = ['positionView', 'lightingModel', 'reflectedLight', 'envInside', 'beamNormal'], was = keys.map((k) => c[k]);
    Object.assign(c, { positionView: this.toLamps.mul(vec4(p, 1)).xyz.toVar(), lightingModel: model, reflectedLight: { directDiffuse: diff, directSpecular: spec }, envInside: inside, beamNormal: normalize(this.toLamps.mul(vec4(n, 0)).xyz).toVar() });
    try { for (const l of this.nodes) l.setup(b); } finally { keys.forEach((k, i) => { if (was[i] === undefined) delete c[k]; else c[k] = was[i]; }); }
    const sum = diff.add(min(spec, vec3(64))).toVar();
    if (this.clear) sum.mulAssign(mix(vec3(this.clear(W, T.cameraPosition)), vec3(1), inside));
    return sum;
  }
}
