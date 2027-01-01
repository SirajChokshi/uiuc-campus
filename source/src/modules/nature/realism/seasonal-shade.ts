import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash2 } from '../site.ts';

type N = any;
const { vec2, vec3, fract, texture } = TSL as N;

let noiseTex: THREE.DataTexture | null = null;
export function noise(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const n = 128, d = new Uint8Array(n * n * 4);
  const vn = (x: number, y: number, p: number, s: number) => {
    const fx = (x / n) * p, fy = (y / n) * p, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const h = (q: number, r: number) => hash2(q % p, r % p, s);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  const ch = [new Float32Array(n * n), new Float32Array(n * n), new Float32Array(n * n), new Float32Array(n * n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = y * n + x;
    for (let c = 0; c < 2; c++) ch[c][o] = vn(x, y, 4, c + 3) * 0.55 + vn(x, y, 8, c + 9) * 0.3 + vn(x, y, 16, c + 19) * 0.15;
    ch[2][o] = vn(x, y, 16, 31) * 0.6 + vn(x, y, 32, 32) * 0.4;
    ch[3][o] = vn(x, y, 32, 41) * 0.7 + vn(x, y, 64, 42) * 0.3;
  }
  const order = Array.from({ length: n * n }, (_, i) => i);
  ch.forEach((v, c) => { order.sort((p, q) => v[p] - v[q]); order.forEach((o, i) => (d[o * 4 + c] = (i * 256) / (n * n))); });
  const t = (noiseTex = new THREE.DataTexture(d, n, n));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
const plane = (p: N) => vec2(p.x.add(p.y.mul(0.53)), p.z.sub(p.y.mul(0.71)));

export function sprayTone(K: N, centre: N, seed: N): N {
  const shift = vec2(fract(seed.mul(7.13)), fract(seed.mul(3.71).add(0.37)));
  const a = texture(noise(), plane(K.xyz).mul(0.45).add(shift)).level(0);
  const b = texture(noise(), plane(centre).mul(0.13).add(shift.yx)).level(0);
  const v = a.g.sub(0.5).mul(1.5).add(b.a.sub(0.5).mul(0.8)).add(K.y.mul(0.15));
  return vec3(v.mul(0.07), v.mul(0.03), v.mul(-0.05)).add(1);
}
