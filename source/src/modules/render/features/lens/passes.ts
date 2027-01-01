import * as THREE from 'three/webgpu';
import { T, type N } from '../../tsl.ts';

const R: N = THREE;
const quad = new THREE.QuadMesh(new THREE.NodeMaterial());
const size = new THREE.Vector2();
let saved: N = {};

export function target(name: string, format: THREE.PixelFormat = THREE.RGBAFormat): THREE.RenderTarget {
  const t = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, format, depthBuffer: false, generateMipmaps: false });
  t.texture.name = name;
  return t;
}

export function material(name: string, frag: N, ctx: N): THREE.NodeMaterial {
  const m = new THREE.NodeMaterial();
  m.name = name; m.fragmentNode = frag; m.contextNode = ctx;
  return m;
}

export function draw(r: THREE.WebGPURenderer, m: THREE.NodeMaterial, t: THREE.RenderTarget) {
  r.setRenderTarget(t);
  quad.material = m; quad.name = m.name;
  quad.render(r);
}

function producer(tex: N): N {
  if (tex.isPassTextureNode) return tex.passNode;
  if (tex.isRTTNode) return tex.getBase?.() ?? tex;
  return null;
}

class Chain extends (THREE.Node as N) {
  lensOut: N;
  lensIn: N;
  lensBuild: (ctx: N) => void;
  lensRun: (r: THREE.WebGPURenderer, w: number, h: number, canSkip: boolean) => THREE.Texture;
  lensReady = false;
  lensPrimed = false;

  constructor(lensIn: N, first: THREE.Texture, lensBuild: (ctx: N) => void, lensRun: Chain['lensRun']) {
    super('vec4');
    this.lensIn = lensIn; this.lensBuild = lensBuild; this.lensRun = lensRun;
    this.lensOut = T.passTexture(this, first);
    this.lensOut.mergeable = false;
    this.updateBeforeType = R.NodeUpdateType.FRAME;
  }

  isCacheable() { return false; }

  setup(b: N) {
    if (!this.lensReady) { this.lensReady = true; this.lensBuild(T.context(b.getSharedContext())); }
    return this.lensOut;
  }

  updateBefore(frame: N) {
    const r: THREE.WebGPURenderer = frame.renderer;
    const up = this.lensPrimed ? producer(this.lensIn) : null;
    if (up) frame.updateBeforeNode(up);
    saved = R.RendererUtils.resetRendererState(r, saved);
    r.getDrawingBufferSize(size);
    this.lensOut.value = this.lensRun(r, Math.max(1, size.x), Math.max(1, size.y), !!up);
    R.RendererUtils.restoreRendererState(r, saved);
    this.lensPrimed = true;
  }
}

export function chain(input: N, first: THREE.Texture, build: (ctx: N) => void, run: Chain['lensRun']): N {
  return new Chain(input, first, build, run).lensOut;
}
