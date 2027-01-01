
import * as THREE from 'three/webgpu';

type Any = any;

export interface ScenePass { renderTarget: THREE.RenderTarget; getMRT?(): Any; contextNode?: Any; options?: { samples?: number; type?: number } }

const twins = new WeakSet<THREE.Texture[]>();
export const isTwin = (textures: THREE.Texture[]) => twins.has(textures);

export class Twin {
  private r: THREE.WebGPURenderer;
  private pass: ScenePass;
  private at = new THREE.Vector3();
  readonly mrt: Any;

  static of(r: THREE.WebGPURenderer, pass: ScenePass | undefined | null): Twin | null {
    const t = pass?.renderTarget, mrt = pass?.getMRT?.();
    if (!t || !mrt || pass!.contextNode || !(r as Any).backend?.isWebGPUBackend || typeof r.copyTextureToTexture !== 'function') return null;
    if (t.textures.length < 2 || (pass!.options?.samples ?? r.samples) !== 0 || t.texture.type !== THREE.HalfFloatType || (pass!.options?.type ?? t.texture.type) !== t.texture.type) return null;
    return new Twin(r, pass!, mrt);
  }
  private constructor(r: THREE.WebGPURenderer, pass: ScenePass, mrt: Any) { this.r = r; this.pass = pass; this.mrt = mrt; }

  target(w: number, h: number): THREE.RenderTarget {
    const like = this.pass.renderTarget;
    const t = new THREE.RenderTarget(w, h, { type: like.texture.type, format: like.texture.format as THREE.PixelFormat, depthBuffer: like.depthBuffer, stencilBuffer: like.stencilBuffer, samples: 0 });
    t.texture.name = like.texture.name;
    for (const x of like.textures.slice(1)) {
      const c = t.texture.clone();
      c.name = x.name; c.type = x.type; c.format = x.format;
      t.textures.push(c);
    }
    if (like.depthTexture) {
      const d = new THREE.DepthTexture(w, h);
      d.format = like.depthTexture.format;
      d.type = (this.r as Any).reversedDepthBuffer ? THREE.FloatType : like.depthTexture.type;
      (d as Any).isRenderTargetTexture = true;
      t.depthTexture = d;
    }
    twins.add(t.textures);
    return t;
  }

  draw(t: THREE.RenderTarget, scene: THREE.Scene, eye: THREE.Camera) {
    this.r.setRenderTarget(t);
    this.during(() => this.r.render(scene, eye));
  }
  during(draw: () => void) {
    const r = this.r, was = r.getMRT();
    r.setMRT(this.mrt);
    try { draw(); } finally { r.setMRT(was); }
  }

  face(t: THREE.RenderTarget, cube: THREE.CubeRenderTarget, i: number, scene: THREE.Scene, eye: THREE.Camera) {
    this.draw(t, scene, eye);
    this.r.copyTextureToTexture(t.texture, cube.texture, null, this.at.set(0, 0, i));
  }
}
