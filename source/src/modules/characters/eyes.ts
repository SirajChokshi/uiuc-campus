import * as THREE from 'three/webgpu';
import { flat, type Attr } from './surface-read.ts';
import { SURF } from './roles.ts';

export interface EyeFrame {
  c: THREE.Vector3;
  r: number;
}

export const IRIS = 0.44;

export function fitEyes(points: ArrayLike<number>, irises?: ArrayLike<number>): (EyeFrame | null)[] {
  const ball = [new THREE.Box3(), new THREE.Box3()], disc = [new THREE.Box3(), new THREE.Box3()], v = new THREE.Vector3();
  for (let i = 0; i < points.length; i += 3) ball[points[i] > 0 ? 1 : 0].expandByPoint(v.fromArray(points, i));
  if (irises) for (let i = 0; i < irises.length; i += 3) disc[irises[i] > 0 ? 1 : 0].expandByPoint(v.fromArray(irises, i));
  return ball.map((b, s) => {
    b.union(disc[s]);
    if (b.isEmpty()) return null;
    const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), d = disc[s];
    const dr = d.isEmpty() ? 0 : (d.max.x - d.min.x) / 2;
    const r = THREE.MathUtils.clamp(Math.max(Math.max(size.x, size.y) / 2, dr / IRIS), 0.009, 0.02);
    if (!d.isEmpty()) { c.x = (d.min.x + d.max.x) / 2; c.y = (d.min.y + d.max.y) / 2; }
    if (size.z < r * 1.8) c.z = b.min.z + r - (size.x < r * 1.5 ? 0.003 : 0);
    return { c, r };
  });
}

export function eyePoints(geo: THREE.BufferGeometry, into: number[]) {
  const P = flat(geo.attributes.position as Attr, 3), S = geo.attributes.aSurf.array;
  for (let i = 0; i < P.length / 3; i++) if (S[i * 4] === SURF.eye) into.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  return into;
}

export function placeEyes(geo: THREE.BufferGeometry, eyes: (EyeFrame | null)[], iris = IRIS) {
  const P = flat(geo.attributes.position as Attr, 3), a = geo.attributes.aSurf, S = a.array as Float32Array;
  let any = false;
  for (let i = 0; i < a.count; i++) {
    if (S[i * 4] !== SURF.eye) continue;
    const e = eyes[P[i * 3] > 0 ? 1 : 0];
    if (!e) { S[i * 4 + 1] = 2; S[i * 4 + 3] = 2; continue; }
    S[i * 4 + 1] = (P[i * 3] - e.c.x) / e.r; S[i * 4 + 3] = (P[i * 3 + 1] - e.c.y) / e.r;
    let k = Math.hypot(S[i * 4 + 1], S[i * 4 + 3]);
    if (iris !== IRIS && k > 1e-4 && k < 1) {
      const to = k < iris ? (k / iris) * IRIS : IRIS + ((k - iris) / (1 - iris)) * (1 - IRIS);
      S[i * 4 + 1] *= to / k; S[i * 4 + 3] *= to / k; k = to;
    }
    if (P[i * 3 + 2] > e.c.z && k < 1) { S[i * 4 + 1] = k > 1e-3 ? S[i * 4 + 1] / k : 1; S[i * 4 + 3] = k > 1e-3 ? S[i * 4 + 3] / k : 0; }
    any = true;
  }
  geo.userData.eyes = any;
  return any;
}

export const lidShade = (x: number, y: number) => THREE.MathUtils.clamp(0.95 - Math.max(0, y + 0.04) * 1.9 - Math.max(0, Math.abs(x) - 0.5) * 1.1, 0.3, 1);

export function layOutEyes(geo: THREE.BufferGeometry) {
  const S = geo.attributes.aSurf.array, uv = new Float32Array((S.length / 4) * 2);
  for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = 0.5 + S[i * 4 + 1] * 0.45; uv[i * 2 + 1] = 0.5 + S[i * 4 + 3] * 0.45; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

const sm = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
export const sampled = (t: THREE.DataTexture): THREE.DataTexture => Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: true, needsUpdate: true });
const irises = new Map<number, THREE.DataTexture>();
export function plainIris(tint: THREE.Color): THREE.DataTexture {
  const key = tint.getHex(), had = irises.get(key);
  if (had) return had;
  const N = 128, px = new Uint8Array(N * N * 4), base = [tint.r, tint.g, tint.b].map((c) => c * 0.6), c = new THREE.Color();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N - 0.5) / 0.45, y = ((j + 0.5) / N - 0.5) / 0.45, d = Math.hypot(x, y) / IRIS, ang = Math.atan2(y, x);
    const fib = Math.sin(ang * 47 + Math.sin(ang * 13 + d * 6) * 2) * 0.5 + Math.sin(ang * 83 - d * 9) * 0.3;
    const k = lerp(fib * 0.18 + lerp(1.25, 0.85, Math.min(d, 1)), 0.18, sm(d, 0.72, 1)) * (0.03 + 0.97 * sm(d, 0.3, 0.38));
    const edge = sm(d, 0.95, 1.08), far = sm(d, 1.5, 2.2);
    const [r, g, b] = base.map((v, n) => lerp(v * k, lerp([0.62, 0.58, 0.55][n], [0.5, 0.33, 0.3][n], far), edge));
    c.setRGB(r, g, b).convertLinearToSRGB();
    px.set([c.r * 255, c.g * 255, c.b * 255, 255].map((v) => Math.min(255, v)), (j * N + i) * 4);
  }
  const t = new THREE.DataTexture(px, N, N);
  t.colorSpace = THREE.SRGBColorSpace; sampled(t); irises.set(key, t);
  return t;
}
