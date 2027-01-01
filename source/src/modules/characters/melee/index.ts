import type * as THREE from 'three/webgpu';
import type { Assets } from '../../../core/assets.ts';
import type { Ground, Live } from '../live.ts';
import type { Roster } from '../roster.ts';
import type { BrawlPose } from './api.ts';
import { Library } from './library.ts';
import { Poser } from './poser.ts';

const libs = new WeakMap<Roster, Library>();
const posers = new WeakMap<object, Poser>();
let assets: Assets | null = null;
let count = 0, used = false;

export function brawlAssets(a: Assets | null) { assets = a; }

export function brawlOf(R: Roster, o: THREE.Object3D): BrawlPose {
  let p = posers.get(o);
  if (p) return p;
  let L = libs.get(R);
  if (!L) libs.set(R, (L = new Library(R.joints, (n) => R.clips.clips.get(n)?.clip, assets)));
  void L.load();
  const at = { x: 0, y: 0, z: 0, yaw: 0 };
  p = new Poser(L, () => {
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements;
    at.x = e[12]; at.y = e[13]; at.z = e[14]; at.yaw = Math.atan2(e[8], e[10]);
    return at;
  }, (count++ * 0.37) % 1);
  posers.set(o, p); used = true;
  return p;
}

export function brawlPose(o: THREE.Object3D, live: Live, dt: number, at: THREE.Vector3, yaw: number, size: number, ground: Ground | null) {
  if (!used) return;
  const p = posers.get(o);
  if (!p) return;
  if (p.idle) { p.rest(); return; }
  if (dt > 0) live.yaw -= live.yaw * (1 - Math.exp((p.clip ? -25 : -10) * Math.min(dt, 0.1)));
  p.apply(live.rig, dt, at.x, at.y, at.z, yaw + live.yaw, size, ground);
}

export function brawlStirred(o: THREE.Object3D) {
  if (!used) return false;
  const p = posers.get(o);
  return !!p && (p.stance !== 'none' || !!p.clip);
}
