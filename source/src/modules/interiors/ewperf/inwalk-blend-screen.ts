
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { aheadOf } from '../../../core/prepare-ahead.ts';

type N = any;
const T: N = TSL;

export interface Screen {
  keep(draw: () => void): boolean | void;
  over(share: number, depth: number, alone?: boolean): boolean | void;
  slide?(x: number, z: number, y?: number): void;
  shift?(m: THREE.Matrix4): void;
  lift?(y: number): void;
  warm(): void;
  free(): void;
}

const plane = new THREE.Matrix4();

export function carry(out: THREE.Matrix4, cam: THREE.PerspectiveCamera, kept: THREE.Matrix4, depth: number) {
  const e = cam.projectionMatrix.elements;
  const z = (e[14] - e[10] * depth) / (e[15] - e[11] * depth);
  plane.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, z, 0, 0, 0, 1);
  return out.multiplyMatrices(kept, cam.matrixWorld).multiply(cam.projectionMatrixInverse).multiply(plane);
}

export class Kept implements Screen {
  private r: THREE.WebGPURenderer;
  private cam: THREE.PerspectiveCamera;
  private target: THREE.RenderTarget;
  private quad: THREE.QuadMesh;
  private u: N = T.uniform(new THREE.Vector3(1, 0, 1));
  private move: N = T.uniform(new THREE.Matrix4());
  private seen = new THREE.Matrix4();
  private moved = new THREE.Matrix4();
  private by = new THREE.Matrix4();
  private size = new THREE.Vector2();
  private warmed = false;

  constructor(r: THREE.WebGPURenderer, cam: THREE.PerspectiveCamera) {
    this.r = r; this.cam = cam;
    const t = (this.target = new THREE.RenderTarget(4, 4, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false }));
    t.texture.name = 'inwalk.blend'; t.texture.colorSpace = THREE.NoColorSpace;
    t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    const pic = T.texture(t.texture), U = this.u;
    const m = new THREE.NodeMaterial();
    m.name = 'inwalk.blend'; m.depthTest = m.depthWrite = false; m.transparent = true;
    m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor;
    m.fragmentNode = T.Fn(() => {
      const st = T.uv();
      const c = this.move.mul(T.vec4(st.x.mul(2).sub(1), st.y.mul(-2).add(1), 0, 1)).toVar();
      const q = c.xy.div(T.max(c.w, 1e-3)).mul(T.vec2(0.5, -0.5)).add(0.5).toVar();
      const edge = T.min(T.min(q.x, q.x.oneMinus()), T.min(q.y, q.y.oneMinus()));
      const inside = T.max(U.z, T.smoothstep(-0.06, 0, edge).mul(T.step(1e-3, c.w)));
      const mid = T.length(st.sub(0.5).mul(T.vec2(1.3, 1))).mul(1.2).oneMinus().clamp(0, 1);
      const share = U.x.mul(U.y.add(1)).sub(U.y.mul(mid)).clamp(0, 1);
      return T.vec4(pic.sample(q.clamp(0, 1)).rgb, share.mul(inside));
    })();
    this.quad = new THREE.QuadMesh(m);
    this.quad.name = 'inwalk.blend';
  }

  keep(draw: () => void) {
    const r = this.r, { x, y } = r.getDrawingBufferSize(this.size), prev = r.getRenderTarget();
    if (this.target.width !== x || this.target.height !== y) this.target.setSize(x, y);
    r.setRenderTarget(this.target);
    try { draw(); } finally { r.setRenderTarget(prev); }
    this.cam.updateMatrixWorld();
    this.seen.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse);
    this.moved.copy(this.seen);
    this.move.value.identity();
    this.u.value.set(1, 0, 1);
    this.paint(true);
  }

  slide(x: number, z: number, y = 0) { this.moved.multiplyMatrices(this.seen, this.by.makeTranslation(-x, -y, -z)); }
  shift(m: THREE.Matrix4) { this.seen.multiply(this.by.copy(m).invert()); this.moved.copy(this.seen); }
  lift(y: number) { this.seen.multiply(this.by.makeTranslation(0, -y, 0)); this.moved.multiply(this.by); }

  over(share: number, depth: number, alone = false) {
    this.cam.updateMatrixWorld();
    carry(this.move.value, this.cam, this.moved, depth);
    this.u.value.set(share, 0.5, alone ? 1 : 0);
    this.paint(alone);
  }

  warm() {
    if (this.warmed) return;
    this.warmed = true;
    aheadOf(this.r)?.prepare({ roots: [], passes: ['view'], rehearse: [() => this.paint(false)], seconds: 0 });
  }

  private paint(clear: boolean) {
    const r = this.r, tm = r.toneMapping, cs = r.outputColorSpace, mrt = r.getMRT(), xr = r.xr.enabled, auto = r.autoClear, dither = r.dithering;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.ColorManagement.workingColorSpace; r.dithering = false;
    r.xr.enabled = false; r.setMRT(null); r.autoClear = clear;
    try { this.quad.render(r); } finally {
      r.toneMapping = tm; r.outputColorSpace = cs; r.dithering = dither; r.xr.enabled = xr; r.setMRT(mrt); r.autoClear = auto;
    }
  }

  free() { if (this.target.width > 4) this.target.setSize(4, 4); }
}
