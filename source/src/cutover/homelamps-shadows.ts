import * as THREE from 'three/webgpu';
import { Screen } from '../modules/render/screen.ts';
import { T, Fn, type N } from '../modules/render/tsl.ts';
import type { Any } from './api.ts';



export class HomeLampShadows {
  private r: Any;
  private target: THREE.RenderTarget;
  private out: THREE.RenderTarget;
  private screen: Screen;
  private quad: THREE.QuadMesh;
  private state: N = {};

  constructor(r: THREE.WebGPURenderer, target: THREE.RenderTarget, use: { shade(res: N, g: N): void }) {
    this.r = r; this.target = target;
    const S = (this.screen = new Screen(T.texture(target.depthTexture), r));
    const color = T.texture(target.texture);
    this.out = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
    this.out.texture.name = 'homelamps.shadows';
    const m = new THREE.NodeMaterial();
    m.name = 'homelamps.shadows'; m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending;
    m.fragmentNode = Fn(() => {
      const c = color.load(T.ivec2(T.screenCoordinate.xy)).toVar(), res = c.rgb.toVar();
      use.shade(res, { S, buf: {} });
      return T.vec4(res, c.a);
    })();
    this.quad = new THREE.QuadMesh(m);
  }

  draw(cam: THREE.PerspectiveCamera) {
    const r = this.r, { width, height } = this.target, U = THREE.RendererUtils as N;
    if (this.out.width !== width || this.out.height !== height) this.out.setSize(width, height);
    this.screen.set(cam, width, height);
    U.resetRendererState(r, this.state);
    try {
      r.setRenderTarget(this.out);
      this.quad.render(r);
      r.copyTextureToTexture(this.out.texture, this.target.texture);
    } finally { U.restoreRendererState(r, this.state); }
  }
}
