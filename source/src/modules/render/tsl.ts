import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

export type N = any;
export const T: N = TSL;
export const { Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, exp, pow, abs, fract, floor, sin, cos, length, normalize, texture, uv, select, step } = T;

export function unbounded<G extends THREE.BufferGeometry>(g: G): G {
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

export function uf(v = 0): THREE.UniformNode<'float', number> & N { return TSL.uniform(v).setGroup(TSL.renderGroup); }
export function u2(x = 0, y = 0): THREE.UniformNode<'vec2', THREE.Vector2> & N { return TSL.uniform(new THREE.Vector2(x, y)).setGroup(TSL.renderGroup); }
export function u3(x = 0, y = 0, z = 0): THREE.UniformNode<'vec3', THREE.Vector3> & N { return TSL.uniform(new THREE.Vector3(x, y, z)).setGroup(TSL.renderGroup); }
