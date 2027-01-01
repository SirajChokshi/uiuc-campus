
import type * as THREE from 'three/webgpu';

export interface ComingIn {
  building: string;
  group: THREE.Object3D; model: THREE.Object3D;
  level: number; floorY: number;
  x: number; z: number;
}

type Taker = (c: ComingIn) => boolean | void;
const takers = new WeakMap<object, Taker[]>();

export function onComingIn(ctx: object, f: Taker) {
  let l = takers.get(ctx);
  if (!l) takers.set(ctx, (l = []));
  l.push(f);
}

export function comingIn(ctx: object, c: ComingIn) {
  const l = takers.get(ctx);
  if (!l) return;
  for (const f of l) {
    try { if (f(c)) return; } catch (e) { console.warn('[entry]', e); l.splice(l.indexOf(f), 1); return; }
  }
}
