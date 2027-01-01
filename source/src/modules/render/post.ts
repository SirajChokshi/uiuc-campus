import * as THREE from 'three/webgpu';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { Replay } from './budget/replay/replay.ts';
import { attachBuffers, type Feature, type GBuffer, type Graph, type Stage } from './features.ts';
import { easeBloomEdges } from './lightpop/edge-glow.ts';
import type { Preset } from './quality.ts';
import { Screen, makeOcclusionU, makeReflectionU, occlusion, reflections } from './screen.ts';
import { T, Fn, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, length, uv, uf, u3, type N } from './tsl.ts';

function directSMAA(ldr: N): N {
  const s: N = smaa(ldr), quad = new THREE.QuadMesh(new THREE.NodeMaterial()), size = new THREE.Vector2(), state = {};
  const edges: THREE.RenderTarget = s._renderTargetEdges, weights: THREE.RenderTarget = s._renderTargetWeights;
  edges.texture.type = weights.texture.type = THREE.UnsignedByteType;
  edges.texture.format = THREE.RGFormat;
  s.updateBefore = ({ renderer }: N) => {
    const R: N = THREE.RendererUtils, { x, y } = renderer.getDrawingBufferSize(size);
    R.resetRendererState(renderer, state);
    s._invSize.value.set(1 / x, 1 / y);
    const pass = (t: THREE.RenderTarget, m: THREE.Material) => { t.setSize(x, y); renderer.setRenderTarget(t); quad.material = m; quad.render(renderer); };
    pass(edges, s._materialEdges);
    pass(weights, s._materialWeights);
    R.restoreRendererState(renderer, state);
  };
  const setup = s.setup.bind(s);
  s.setup = (b: N) => { setup(b); return s._materialBlend.fragmentNode; };
  return s;
}

export class Post {
  readonly u = {
    exposure: uf(1), ao: uf(1), aoPower: uf(1.25), saturation: uf(1), contrast: uf(1.06), calm: uf(0.1),
    shadowTint: u3(0.97, 1, 1.04), highTint: u3(1.03, 1, 0.97), vignette: uf(0.22),
    bloom: uf(0.25), threshold: uf(1.4), lift: uf(0), edgeEase: uf(0),
  };
  readonly reproj: N = T.uniform(new THREE.Matrix4());
  readonly graph: Graph;
  bloom: N = null;
  readonly occ = makeOcclusionU();
  readonly refl = makeReflectionU();
  private pipeline: THREE.RenderPipeline;
  replay: Replay | null | undefined = null;
  private draw = () => this.pipeline.render();
  private chain = () => { if (this.replay) this.replay.run(this.draw); else this.pipeline.render(); };
  private targets: ReturnType<NonNullable<Feature['targets']>['attach']> = null;
  private size = new THREE.Vector2();
  private renderer: THREE.WebGPURenderer;
  private camera: THREE.PerspectiveCamera;
  private screen: Screen;
  private ssr: ReturnType<typeof reflections> | null = null;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, q: Preset, noise: THREE.Texture, fx: Feature[] = [], needs: Set<GBuffer> = new Set()) {
    this.renderer = renderer; this.camera = camera;
    const u = this.u;
    const gone = new Set<Stage>(fx.flatMap((f) => f.replaces ?? []));
    const scenePass = T.pass(scene, camera, { samples: gone.has('msaa') || needs.size ? 0 : q.msaa });
    const raw = scenePass.getTextureNode('output'), depth = scenePass.getTextureNode('depth');
    const S = (this.screen = new Screen(depth, renderer));
    const reproj = this.reproj;
    const layers = new Map<N, { rgb: N; root: N }>();
    const layerOf = (n: N) => layers.get(n?.getBase?.());
    const keeper = fx.find((f) => f.targets)?.targets;
    const bake = (rgb: N, src: N, root: N = src): N => {
      const n = T.rtt(Fn(() => vec4(T.safeHalfFloat(vec4(rgb, 0)).rgb, keeper ? keeper.side(src, root) : root.sample(uv()).a))(), null, null, { type: THREE.HalfFloatType, depthBuffer: false });
      keeper?.note(n, src, root);
      return n;
    };
    const g: Graph = (this.graph = {
      pass: scenePass, raw, depth, S, u, buf: attachBuffers(scenePass, needs, renderer),
      sunlit: (st: N = uv()) => saturate(raw.sample(st).a.oneMinus()).mul(T.step(this.refl.on, 0.01)),
      reproject: (p: N) => {
        const c = reproj.mul(vec4(p, 1)).toVar();
        const st = c.xy.div(max(c.w, 1e-4)).mul(vec2(0.5, -0.5)).add(0.5).toVar();
        return vec3(st, T.step(0, c.w).mul(T.step(0, st.x)).mul(T.step(st.x, 1)).mul(T.step(0, st.y)).mul(T.step(st.y, 1)));
      },
      bake: (rgb: N, src: N) => bake(rgb, src),
      layer: (rgb: N, src: N) => {
        const root = layerOf(src)?.root ?? src, n = bake(rgb, src, root);
        layers.set(n, { rgb, root });
        return n;
      },
      here: (src: N) => { const l = layerOf(src); return l ? vec4(T.safeHalfFloat(vec4(l.rgb, 0)).rgb, keeper ? keeper.side(src, l.root) : l.root.a).toVar() : vec4(src).toVar(); },
    });
    let color = raw;
    for (const f of fx) if (f.pre) color = f.pre(color, g);
    const occ = q.ao && !gone.has('ao') ? occlusion(S, this.occ, q.ao.scale, q.ao.slices, q.ao.steps, q.ao.rays) : null;
    if (q.ao && q.ssr && !gone.has('ssr')) this.ssr = reflections(S, color, this.refl, noise, q.ssr.scale, q.ssr.steps);
    const ssr = this.ssr?.node;
    const legacy = (hdr: N, src: N) => {
      if (occ) {
        const o = occ.rg.toVar();
        const sunlit = saturate(src.a.oneMinus()).mul(T.step(this.refl.on, 0.01)).toVar();
        const spare = smoothstep(1, 3, T.luminance(hdr).mul(u.exposure)).oneMinus();
        const a = T.pow(max(o.r, 0.02), u.aoPower);
        hdr.mulAssign(mix(float(1), a, u.ao.mul(spare).mul(sunlit.mul(0.55).oneMinus())));
        hdr.mulAssign(o.g.oneMinus().mul(sunlit).oneMinus());
      }
      if (ssr) hdr.assign(max(hdr.add(ssr.rgb.mul(T.step(0.01, this.refl.on)).mul(saturate(src.a.oneMinus().mul(4)))), 0));
    };
    const grader = fx.findLast((f) => f.grade);
    let inline = true;
    if (grader || fx.some((f) => f.scene || f.resolve)) {
      inline = false;
      if (occ || ssr) { const base = color; color = g.bake(Fn(() => { const src = T.safeHalfFloat(base).toVar(), hdr = src.rgb.toVar(); legacy(hdr, src); return hdr; })(), base); }
      for (const f of fx) if (f.scene) color = f.scene(color, g);
      for (const f of fx) if (f.resolve) color = f.resolve(color, g);
    }
    const final = color;

    let glow: N = null, built: N = null;
    const bloomer = fx.findLast((f) => f.bloom);
    if (bloomer) glow = bloomer.bloom!(vec4(T.safeHalfFloat(final).rgb.mul(u.exposure), 1), g);
    else if (q.bloom && !gone.has('bloom')) {
      const b: N = bloom(vec4(min(T.safeHalfFloat(color).rgb.mul(u.exposure), vec3(24)), 1), u.bloom, 0.55, u.threshold);
      b.smoothWidth.value = 0.8;
      b.setResolutionScale(q.bloom);
      easeBloomEdges(b, u.edgeEase);
      built = b;
      glow = b.rgb;
      this.bloom = b;
    }

    if (grader && fx.some((f) => f.expose)) g.expose = (lit, src, share) => { for (const f of fx) f.expose?.(lit, src, g, share); };
    const graded = grader ? vec4(saturate(grader.grade!(final, glow, g)), 1) : Fn(() => {      const src = T.safeHalfFloat(final).toVar();
      const hdr = src.rgb.toVar();
      if (inline) legacy(hdr, src);
      const lit = hdr.mul(u.exposure).toVar();
      for (const f of fx) f.expose?.(lit, final, g);
      if (glow) lit.addAssign(glow);
      const vig = length(uv().sub(0.5).mul(vec2(1, 0.8)));
      lit.mulAssign(mix(float(1), smoothstep(0.35, 0.85, vig).oneMinus(), u.vignette));
      const l0 = T.luminance(lit).toVar();
      lit.mulAssign(u.lift.div(l0.mul(14).add(1)).add(1));
      const l1 = T.luminance(lit);
      const vivid = saturate(max(lit.r, max(lit.g, lit.b)).sub(min(lit.r, min(lit.g, lit.b))).div(max(l1, 1e-3)).mul(0.5));
      lit.assign(mix(lit, vec3(l1), u.calm.mul(vivid).add(smoothstep(2, 10, l1).mul(0.35))));
      const c = saturate(T.sRGBTransferOETF(T.toneMapping(THREE.ACESFilmicToneMapping, 1, lit))).toVar();

      const l = T.luminance(c).toVar();
      c.mulAssign(mix(u.shadowTint, u.highTint, smoothstep(0.1, 0.8, l)));
      c.assign(saturate(mix(vec3(l), c, u.saturation)));
      c.assign(mix(c, c.mul(c).mul(c.mul(-2).add(3)), u.contrast.sub(1).mul(4)));
      const dither = T.interleavedGradientNoise(T.screenCoordinate).sub(0.5).div(255);
      return vec4(c.add(dither), 1);
    })();
    const ldr = T.rtt(graded, null, null, { type: THREE.UnsignedByteType, depthBuffer: false });

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = (fx.findLast((f) => f.aa)?.aa!(ldr, g) ?? (q.aa === 'smaa' ? directSMAA(ldr) : fxaa(ldr))) as N;
    this.targets = keeper?.attach(g, renderer) ?? null;
    const aa: N = this.pipeline.outputNode;
    if (aa?._renderTargetWeights) this.targets?.offer(aa, [aa._renderTargetWeights], false);
    if (built) this.targets?.offer(built, [built._renderTargetBright, built._renderTargetsHorizontal[0], built._renderTargetsVertical[0]]);
  }

  render() {
    this.renderer.getDrawingBufferSize(this.size);
    this.screen.set(this.camera, this.size.x, this.size.y);
    this.ssr?.enable(this.refl.on.value > 0.01);
    if (this.replay === undefined) this.replay = Replay.attach(this.renderer);
    if (this.targets) this.targets.run(this.chain); else this.chain();
  }
}
