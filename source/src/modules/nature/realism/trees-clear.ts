import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SHARE, USUAL as CLEAR } from '../roadside.ts';
import type { N } from '../shading.ts';
import { worstTrunk, type Stem } from './trees-trunk.ts';

const { float, vec2, mix, max, min, clamp, length, smoothstep, select, uniform, renderGroup, positionWorld, screenCoordinate, interleavedGradientNoise } = TSL as N;


export function crownSpan(parts: { attributes: Record<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute> }[], lift: boolean): THREE.Vector2 {
  const ys: number[] = [];
  let top = 0;
  for (const g of parts) {
    const P = g.attributes.position.array, T = g.attributes.tint.array;
    for (let i = 0; i < P.length / 3; i++) {
      const y = P[i * 3 + 1];
      if (y > top) top = y;
      if (lift && T[i * 4 + 3] > 0) ys.push(y);
    }
  }
  if (!ys.length) return new THREE.Vector2(0, top);
  const sorted = Float32Array.from(ys).sort();
  return new THREE.Vector2(Math.max(0.2, sorted[Math.floor(sorted.length * 0.02)]), top);
}

export function raise(y: N, span: N, scale: N): N {
  const base = max(span.x.mul(scale), 0.01), top = max(span.y.mul(scale), base.add(0.1));
  const to = select(span.x.greaterThan(0), max(base, min(float(CLEAR), top.mul(SHARE))), base);
  const low = y.mul(to.div(base)), high = to.add(y.sub(base).mul(top.sub(to).div(top.sub(base))));
  return select(y.lessThanEqual(0), y, select(y.lessThan(base), low, high));
}

const AIM = 1.1;
const player: N = uniform(new THREE.Vector4()).setGroup(renderGroup);

export function watchPlayer(eye: THREE.Vector3, dir: THREE.Vector3, at: THREE.Vector3 | undefined) {
  const v = player.value as THREE.Vector4;
  if (!at) { v.w = 0; return; }
  const x = at.x - eye.x, y = at.y + AIM - eye.y, z = at.z - eye.z, d = Math.hypot(x, y, z);
  const trailing = d > 1 && d < 14 && (x * dir.x + y * dir.y + z * dir.z) / d > 0.6;
  v.set(at.x, at.y + AIM, at.z, trailing ? d : 0);
}

const stem: N = uniform(new THREE.Vector4()).setGroup(renderGroup);

export function watchTrunks(eye: THREE.Vector3, at: THREE.Vector3 | undefined, near: (x: number, z: number, r: number) => readonly Stem[]) {
  const v = stem.value as THREE.Vector4, d = (player.value as THREE.Vector4).w;
  const hit = at && d > 0 && d < 7.5 ? worstTrunk(eye, at, near((eye.x + at.x) / 2, (eye.z + at.z) / 2, d / 2 + 2)) : null;
  if (hit) v.set(hit.tree.x, hit.tree.y, hit.tree.z, hit.k); else v.w = 0;
}

export const trunkCleared = () => (stem.value as THREE.Vector4).w;

export function inView(eye: N, leaf: N): N {
  const ray = positionWorld.sub(eye), d = length(ray);
  const len = max(player.w, 0.01), dir = player.xyz.sub(eye).div(len), on = smoothstep(0.5, 1, player.w);
  const along = ray.dot(dir), off = length(ray.sub(dir.mul(clamp(along, 0, len))));
  const wide = mix(float(1), float(1.35), clamp(along.div(len), 0, 1));
  const blocking = smoothstep(wide, wide.add(0.5), off).oneMinus().mul(smoothstep(len.add(0.15), len.add(0.6), along).oneMinus()).mul(on);
  const reach = on.mul(0.5).add(1.2), near = smoothstep(reach, reach.add(0.8), d).oneMinus();
  const up = positionWorld.y.sub(stem.y), out = length(positionWorld.xz.sub(stem.xz)), girth = max(up, 0).mul(0.45).add(0.9);
  const wood = smoothstep(girth, girth.add(0.5), out).oneMinus().mul(smoothstep(4.5, 6, up).oneMinus()).mul(stem.w).mul(float(1).sub(leaf));
  return interleavedGradientNoise(vec2(screenCoordinate.y, screenCoordinate.x).add(17)).greaterThanEqual(max(max(near, blocking).mul(leaf), wood)) as N;
}
