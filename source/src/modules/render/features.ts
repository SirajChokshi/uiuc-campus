import * as THREE from 'three/webgpu';
import type { Building } from '../../core/data.ts';
import { isTwin } from '../../core/early-twin.ts';
import { plainOf } from '../../core/seamless/uber.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { EnvService, EnvUniforms } from './api.ts';
import type { Atmosphere, RGB } from './atmosphere.ts';
import type { InteriorVolume } from './interior.ts';
import type { LampPool } from './lamps.ts';
import type { Post } from './post.ts';
import type { Preset } from './quality.ts';
import type { Screen } from './screen.ts';
import type { Sky } from './sky.ts';
import type { makeSun } from './sun.ts';
import { T, Fn, vec4, type N } from './tsl.ts';
import type { WeatherParams } from './weather.ts';

export interface LightState {
  hour: number;
  weather: WeatherParams;
  night: number;
  deck: number;
  direct: RGB;
  keyDir: THREE.Vector3;
  skyLight: RGB;
  ambient: number;
  fog: RGB;
  ground: RGB;
  lampLevel: number;
  indoors: boolean;
  shell: boolean;
  open?: boolean;
  adapted?: number;
  building: Building | null;
  fast: boolean;
}

export interface Frame {
  dt: number;
  index: number;
  width: number;
  height: number;
  snap: boolean;
  groundY: number;
  prevViewProj: THREE.Matrix4;
}

export interface Host {
  ctx: Ctx;
  env: EnvService & { readonly uniforms: EnvUniforms };
  quality: Quality;
  capture: boolean;
  webgpu: boolean;
  preset: Preset;
  atmo: Atmosphere;
  sky: Sky;
  sun: ReturnType<typeof makeSun>;
  lamps: LampPool;
  room: InteriorVolume;
  noise: THREE.Texture;
  state: LightState;
  envStale?: boolean;
  post: Post;
  shared: Record<string, N>;
}

export type GBuffer =
  | 'normal'
  | 'albedo'
  | 'indirect';

export type Stage = 'ao' | 'ssr' | 'bloom' | 'msaa';

export interface Graph {
  pass: N;
  raw: N;
  depth: N;
  S: Screen;
  buf: Partial<Record<GBuffer, N>>;
  sunlit(st?: N): N;
  reproject(viewPos: N): N;
  bake(rgb: N, src: N): N;
  layer(rgb: N, src: N): N;
  here(src: N): N;
  u: Post['u'];
  expose?(lit: N, src: N, share: N): void;
}

export interface Feature {
  replaces?: Stage[];

   
  surface?(b: N, model: N): void;
  shade?(b: N, model: N): boolean;
  ambient?(b: N, model: N): void;
  ambientFinal?(b: N, model: N): void;
  sunlight?(b: N, color: N): N;
  lit?(b: N, model: N): void;
  lights?: N[];
  fog?(b: N, current: N, src: N, inside: N): N;

   
  pre?(color: N, g: Graph): N;
  scene?(color: N, g: Graph): N;
  resolve?(color: N, g: Graph): N;
  expose?(lit: N, src: N, g: Graph, share?: N): void;
  bloom?(hdr: N, g: Graph): N;
  grade?(color: N, glow: N | null, g: Graph): N;
  aa?(ldr: N, g: Graph): N;

  targets?: {
    side(src: N, root: N): N; note(node: N, src: N, root: N): void;
    attach(g: Graph, renderer: THREE.WebGPURenderer): { run(draw: () => void): void; offer(by: N, targets: N[], late?: boolean): void } | null;
  };

  start?(): void;
  solve?(s: LightState): void;
  update?(dt: number): void;
  bakeEnv?(): void;
  preRender?(f: Frame): void;
  postRender?(f: Frame): void;
}

export interface FeatureDef {
  name: string;
  order: number;
  on?: Quality[];
  needs?: GBuffer[];
  create(h: Host): Feature | null | void;
}

export const defineFeature = (f: FeatureDef) => f;

const blended = (m: N) => m.blending !== THREE.NoBlending && (m.blending !== THREE.NormalBlending || m.transparent !== false) || m.transmission > 0;
let patched = false, recording = false;
const REC: Record<string, N> = { normal: T.property('vec4', 'envGbNormal'), albedo: T.property('vec4', 'envGbAlbedo'), indirect: T.property('vec4', 'envGbIndirect') };

export const PLAIN_TAG = 0.125;
export const plainLit = (m: N): boolean => !!m.isMeshStandardMaterial && !m.isMeshStandardNodeMaterial && !m.lightMap;

export function ownLight(b: N, model: N): boolean {
  const m = b.material;
  return m.userData?.ownLight === true || !!m.lightMap || !!m.lightMapNode || Object.hasOwn(model, 'indirect');
}

export function recordSurface(b: N) {
  if (!recording) return;
  const R = b.context.reflectedLight;
  REC.normal.assign(vec4(T.normalView, T.roughness));
  REC.albedo.assign(vec4(T.diffuseColor.rgb, T.metalness));
  REC.indirect.assign(vec4(R.indirectDiffuse.add(R.indirectSpecular), b.context.envOwnLight ? 0.5 : b.context.envWritten ?? 1));
}

export function attachBuffers(pass: N, needs: Set<GBuffer>, renderer: THREE.WebGPURenderer): Partial<Record<GBuffer, N>> {
  const out: Partial<Record<GBuffer, N>> = {};
  if (!needs.size) return out;
  recording = true;
  const Blend: N = (THREE as N).BlendMode;
  const keep = new Blend(THREE.CustomBlending), none = new Blend(THREE.NoBlending);
  keep.blendSrc = keep.blendSrcAlpha = THREE.ZeroFactor;
  keep.blendDst = keep.blendDstAlpha = THREE.OneFactor;


  let keepNow = false;
  const backend = (renderer as N).backend, target = pass.renderTarget.textures;
  if (backend.state?.setMRTBlending) {
    const st = backend.state, orig = st.setMRTBlending;
    st.setMRTBlending = (textures: N, mrt: N, m: N) => { keepNow = textures === target && blended(m); try { return orig.call(st, textures, mrt, m); } finally { keepNow = false; } };
  } else if (backend.pipelineUtils?.createRenderPipeline) {
    const pu = backend.pipelineUtils, orig = pu.createRenderPipeline;
    pu.createRenderPipeline = (ro: N, promises: N) => { keepNow = (ro.context.textures === target || isTwin(ro.context.textures)) && blended(ro.material); try { return orig.call(pu, ro, promises); } finally { keepNow = false; } };
  }

  const outs: Record<string, N> = { output: T.output };
  for (const n of needs) {
    outs[n] = Fn((b: N) => {
      const m = b.material;
      if (blended(m) || m.fragmentNode) return vec4(0);
      const plain = plainOf(b);
      if (plain) return T.select(plain.greaterThan(0.5), n === 'indirect' ? vec4(0, 0, 0, PLAIN_TAG) : vec4(0), REC[n]);
      if (n === 'indirect' && plainLit(m)) return vec4(0, 0, 0, PLAIN_TAG);
      return m.isMeshStandardNodeMaterial && m.lights ? REC[n] : vec4(0);
    })();
  }
  const mrt = T.mrt(outs);
  const base = Object.getPrototypeOf(mrt).getBlendMode;
  const mine = { ...mrt.blendModes };
  mrt.getBlendMode = function (name: string) { return name !== 'output' && needs.has(name as GBuffer) ? (keepNow ? keep : none) : (mine[name] ?? base.call(this, name)); };
  for (const n of needs) {
    mrt.setClearColor(n, 0x000000, 0);
    const t: THREE.Texture = pass.getTexture(n);
    if (n === 'albedo') { t.type = THREE.UnsignedByteType; }
    t.minFilter = t.magFilter = THREE.NearestFilter;
    out[n] = pass.getTextureNode(n);
  }
  pass.setMRT(mrt);

  if (!patched) {
    patched = true;
    const proto = THREE.NodeMaterial.prototype as N, orig = proto.setupOutput;
    proto.setupOutput = function (b: N, node: N) {
      const r = orig.call(this, b, node), rt = b.renderer.getRenderTarget();
      if (this.fragmentNode === null || !rt || rt.textures.length < 2 || r.isOutputStructNode) return r;
      const o: Record<string, N> = {};
      rt.textures.forEach((t: THREE.Texture, i: number) => { o[t.name] = i ? vec4(0) : r; });
      return T.mrt(o);
    };
  }
  return out;
}
