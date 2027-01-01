import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { FireWorld } from '../layer.ts';

type N = any;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const fin = (v: number | undefined, d: number) => (v !== undefined && Number.isFinite(v) ? v : d);

const M = new THREE.Matrix4(), ball = new THREE.Sphere();

export class Sight {
  private frustum = new THREE.Frustum();
  private on = false;

  update(w: FireWorld) {
    const c = w.ctx.camera as THREE.PerspectiveCamera | undefined;
    this.on = !!c?.isPerspectiveCamera;
    if (!c || !this.on) return;
    c.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
  }

  sees(x: number, y: number, z: number, r: number) {
    if (!this.on) return true;
    ball.center.set(x, y, z); ball.radius = r;
    return this.frustum.intersectsSphere(ball);
  }
}

export function softEdge(soft: N, on: boolean): N {
  if (!on) return (TSL as N).float(1);
  const T: N = TSL;
  const z = T.Fn(({ camera }: N) => T.depthToViewZ(T.viewportDepthTexture(), T.cameraNear, T.cameraFar, camera))();
  return T.positionView.z.sub(z).div(soft).clamp(0, 1);
}
