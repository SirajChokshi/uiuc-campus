
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Glows } from '../glow.ts';
import type { P3 } from '../mesh.ts';

type N = any;
const { mix, smoothstep, step } = TSL as N;

export const EASED = 512;
const FROM = 0.05, FULL = 0.65;
export const HEAD = 0.5, STROBE = 0.4;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const easing = (night: number) => smooth(FROM, FULL, night);

export function lensEase(mask: N, night: N): { head: THREE.Node<'float'>; strobe: THREE.Node<'float'> } {
  const k = step(EASED - 0.5, mask).mul(smoothstep(FROM, FULL, night));
  return { head: mix(1, HEAD, k), strobe: mix(1, STROBE, k) };
}

const RED = [1, 0.08, 0.06], BLUE = [0.1, 0.3, 1];
const p = new THREE.Vector3();

export function strobeGlow(g: Glows, beacon: P3, left: boolean, blue: boolean, body: THREE.Matrix4, ground: THREE.Matrix4, cam: THREE.Quaternion, night: number, dist: number) {
  const [r, gg, b] = blue ? BLUE : RED, z = beacon[2], k = easing(night);
  const near = k * (1 - smooth(30, 80, dist)), a = lerp(1, 0.65, near), w = 0.1 + night * lerp(0.3, 0.1, k);
  p.set(left ? -0.4 : 0.4, beacon[1], z).applyMatrix4(body);
  g.flare(p, cam, lerp(2.4, 1.9, near), r * a, gg * a, b * a);
  g.pool(ground, left ? -2.5 : 2.5, z, lerp(12, 10, k), r * w, gg * w, b * w);
}
