import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import { FADE } from '../../characters/seamless/firstpipes-body.ts';

type N = any;
const T: N = TSL;

const AROUND = 0.7, PROUD = 0.04;

export function depthOf(ctx: Ctx): THREE.DepthTexture | null {
  const pass = (ctx.services.env as N)?.host?.post?.graph?.pass, t = pass?.renderTarget;
  const d = t?.depthTexture as THREE.DepthTexture | undefined;
  return d?.isDepthTexture && !(t.samples > 0) && t.width > 4 ? d : null;
}

export class Mask {
  readonly target = new THREE.RenderTarget(4, 4, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
  private r: N;
  private depth: N;
  private quad: THREE.QuadMesh;
  private toDoor: N = T.uniform(new THREE.Matrix4());
  private body: N = T.uniform(new THREE.Vector4());
  private inv = new THREE.Matrix4();

  constructor(r: THREE.WebGPURenderer, depth: THREE.DepthTexture) {
    this.r = r;
    this.target.texture.name = 'walkin.swing.mask';
    this.depth = T.texture(depth);
    const m = new THREE.NodeMaterial(); m.name = 'walkin.swing.mask'; m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending;
    m.fragmentNode = T.Fn(() => {
      const st = T.uv().toVar(), raw = this.depth.sample(st).level(0).r;
      const q = this.toDoor.mul(T.vec4(st.x.mul(2).sub(1), st.y.mul(-2).add(1), raw, 1)).toVar();
      const p = q.xyz.div(q.w).toVar(), b = this.body;
      const off = T.length(p.xz.sub(b.xz)), up = p.y.sub(b.y);
      const onBody = T.step(off, AROUND).mul(T.step(0.04, up)).mul(T.step(up, 2.3)).mul(T.step(PROUD, p.z)).mul(b.w);
      return T.vec4(onBody, 0, 0, 1);
    })();
    this.quad = new THREE.QuadMesh(m);
  }

  async prepare() {
    if (!this.r.backend?.isWebGPUBackend) return;
    const m = this.quad.material as N;
    let lent: N = null;
    this.quad.render({ render: () => { lent = m.vertexNode; } } as N);
    m.vertexNode = lent;
    await this.paint(() => this.r.compileAsync(this.quad, this.quad.camera));
  }

  draw(depth: THREE.DepthTexture, cam: THREE.PerspectiveCamera, local: THREE.Matrix4, feet: THREE.Vector3 | null) {
    const img = depth.image as { width: number; height: number }, w = Math.max(4, img.width), h = Math.max(4, img.height);
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.depth.value = depth;
    const M = this.toDoor.value as THREE.Matrix4;
    M.multiplyMatrices(local, cam.matrixWorld).multiply(cam.projectionMatrixInverse);
    if (this.r.coordinateSystem !== THREE.WebGPUCoordinateSystem && !this.r.reversedDepthBuffer) M.multiply(this.inv.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, -1, 0, 0, 0, 1));
    if (feet) this.body.value.set(feet.x, feet.y, feet.z, 1); else this.body.value.set(0, 0, 0, 0);
    this.paint(() => this.quad.render(this.r));
  }

  private paint<R>(f: () => R): R {
    const r = this.r, prev = r.getRenderTarget(), mrt = r.getMRT(), xr = r.xr.enabled, tm = r.toneMapping, cs = r.outputColorSpace;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.ColorManagement.workingColorSpace;
    r.xr.enabled = false; r.setMRT(null); r.setRenderTarget(this.target);
    try { return f(); } finally { r.setRenderTarget(prev); r.xr.enabled = xr; r.setMRT(mrt); r.toneMapping = tm; r.outputColorSpace = cs; }
  }

  free() { if (this.target.width > 4) this.target.setSize(4, 4); }
}

const thinned: [THREE.Object3D, number][] = [];
const solid = (o: THREE.Object3D) => { const v = o.userData[FADE] as number | undefined; if (v !== undefined && v < 1) { thinned.push([o, v]); o.userData[FADE] = 1; } };

export function whole(body: THREE.Object3D | undefined, draw: () => void) {
  if (!body?.visible) { draw(); return; }
  body.traverseVisible(solid);
  try { draw(); } finally { for (const [o, v] of thinned) o.userData[FADE] = v; thinned.length = 0; }
}
