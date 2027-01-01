
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { Blend, type Rect } from './swap-blend.ts';

type Any = any;
type World = Pick<Ctx, 'renderer' | 'scene' | 'camera'>;

export const FADE_S = 0.8;

export interface Fader {
  readonly on: boolean;
  swap(from: THREE.Object3D, to: THREE.Object3D, o: { seconds: number; done: () => void; always: boolean }): void;
  finish(o: THREE.Object3D): void;
}

export function fadeFor(ctx: World): { fader?: Fader; mix?: Mix | null } {
  return { mix: Mix.of(ctx.renderer) };
}

const box = new THREE.Box3(), part = new THREE.Box3(), vp = new THREE.Matrix4(), v = new THREE.Vector4();

export function cover(items: Any[], cam: THREE.Camera, W: number, H: number): Rect {
  box.makeEmpty();
  for (const { object: o, geometry: g } of items) {
    if (!o.frustumCulled || o.isInstancedMesh || o.isSkinnedMesh || g.isInstancedBufferGeometry) return [0, 0, W, H];
    if (!g.boundingBox) g.computeBoundingBox();
    box.union(part.copy(g.boundingBox).applyMatrix4(o.matrixWorld));
  }
  if (box.isEmpty()) return [0, 0, W, H];
  vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z, 1).applyMatrix4(vp);
    if (v.w < 0.1) return [0, 0, W, H];
    const x = v.x / v.w, y = v.y / v.w;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const pad = 8, L = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * W) - pad), R = Math.min(W, Math.ceil((x1 * 0.5 + 0.5) * W) + pad);
  const T = Math.max(0, Math.floor((0.5 - y1 * 0.5) * H) - pad), B = Math.min(H, Math.ceil((0.5 - y0 * 0.5) * H) + pad);
  return R > L && B > T ? [L, T, R - L, B - T] : [0, 0, W, H];
}

export interface Sides { old: Any[]; next: Any[]; oldClear: Any[]; nextClear: Any[]; drawOld: () => void; drawNext: () => void }

export class Mix {
  private blend: Pick<Blend, 'fits' | 'ready' | 'size' | 'mix' | 'free'>;
  constructor(blend: Mix['blend']) { this.blend = blend; }
  static of(r: Any) { const b = Blend.of(r); return b && new Mix(b); }

  state(rc: Any): 'no' | 'soon' | 'ready' { return !this.blend.fits(rc) ? 'no' : this.blend.ready(rc) ? 'ready' : 'soon'; }

  draw(rc: Any, cam: THREE.Camera, t: number, s: Sides) {
    const k = t * t * (3 - 2 * t), [W, H] = this.blend.size(rc);
    const rect = cover([...s.old, ...s.next, ...s.oldClear, ...s.nextClear], cam, W, H);
    if (k < 0.5) this.blend.mix(rc, rect, k, s.drawNext, s.drawOld); else this.blend.mix(rc, rect, 1 - k, s.drawOld, s.drawNext);
  }

  free() { this.blend.free(); }
}
