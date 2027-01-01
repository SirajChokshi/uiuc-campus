
import * as THREE from 'three/webgpu';
import { shared, T, type N } from './hifi-reflect.ts';

const LEAST = 6;
const OVERHEAD = 1.8;
export const BOUNCE = { gain: 0.09, full: 0.16 };
const TINT = [1.04, 1, 0.94];

const level = shared(0);
export const bounceDay = (day: number) => { level.value = Math.min(1, Math.max(0, day)); };

export function bounceAt(ny: number, day: number, had: number, seen = 1) {
  const t = Math.min(1, Math.max(0, (-ny - 0.5) / 0.4));
  return BOUNCE.gain * day * t * t * (3 - 2 * t) * Math.min(1, Math.max(0, 1 - had / BOUNCE.full)) * seen;
}

export function occluded(ao: N, alb: N): N {
  const a = alb.mul(2.0404).sub(0.3324), b = alb.mul(-4.7951).add(0.6417), c = alb.mul(2.7552).add(0.6903);
  return T.max(ao.mul(a).add(b).mul(ao).add(c).mul(ao), ao);
}

const NOT = /backdrop|window|interior|room|leaf|leaves|foliage|plant|grass|ivy|tree|shrub|hedge|water/i;
export const bounces = (m: THREE.MeshStandardMaterial) =>
  !m.transparent && !(m.alphaTest > 0) && !m.alphaMap && m.userData?.keep_backface_normal !== true && !(m.metalness > 0.5 && !m.metalnessMap) && !NOT.test(m.name ?? '');

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
export function underside(mesh: THREE.Mesh, M: THREE.Matrix4, floor: number) {
  const g = mesh.geometry, P = g.attributes.position, I = g.index;
  if (!P?.array?.length || (mesh as THREE.InstancedMesh).isInstancedMesh) return 0;
  if (!g.boundingBox) g.computeBoundingBox();
  if (g.boundingBox!.clone().applyMatrix4(M).max.y < floor + OVERHEAD) return 0;
  const n = Math.floor((I ? I.count : P.count) / 3), flip = M.determinant() < 0 ? -1 : 1, low = floor + OVERHEAD;
  const at = (v: THREE.Vector3, k: number) => v.fromBufferAttribute(P, I ? I.getX(k) : k).applyMatrix4(M);
  let sum = 0;
  const raw = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && P.array instanceof Float32Array && P.itemSize === 3 ? P.array : null;
  if (raw) {
    const e = M.elements, X = I?.array, e0 = e[0], e1 = e[1], e2 = e[2], e3 = e[3], e4 = e[4], e5 = e[5], e6 = e[6], e7 = e[7], e8 = e[8], e9 = e[9], e10 = e[10], e11 = e[11], e12 = e[12], e13 = e[13], e14 = e[14], e15 = e[15];
    for (let t = 0; t < n && sum < LEAST; t++) {
      let i = (X ? X[t * 3] : t * 3) * 3, x = raw[i], y = raw[i + 1], z = raw[i + 2], w = 1 / (e3 * x + e7 * y + e11 * z + e15);
      const ay = (e1 * x + e5 * y + e9 * z + e13) * w;
      if (ay < low) continue;
      const ax = (e0 * x + e4 * y + e8 * z + e12) * w, az = (e2 * x + e6 * y + e10 * z + e14) * w;
      i = (X ? X[t * 3 + 1] : t * 3 + 1) * 3; x = raw[i]; y = raw[i + 1]; z = raw[i + 2]; w = 1 / (e3 * x + e7 * y + e11 * z + e15);
      const ux = (e0 * x + e4 * y + e8 * z + e12) * w - ax, uy = (e1 * x + e5 * y + e9 * z + e13) * w - ay, uz = (e2 * x + e6 * y + e10 * z + e14) * w - az;
      i = (X ? X[t * 3 + 2] : t * 3 + 2) * 3; x = raw[i]; y = raw[i + 1]; z = raw[i + 2]; w = 1 / (e3 * x + e7 * y + e11 * z + e15);
      const vx = (e0 * x + e4 * y + e8 * z + e12) * w - ax, vy = (e1 * x + e5 * y + e9 * z + e13) * w - ay, vz = (e2 * x + e6 * y + e10 * z + e14) * w - az;
      const ny = uz * vx - ux * vz;
      if (!(ny * flip < 0)) continue;
      const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 0 && (ny * flip) / l < -0.7) sum += l / 2;
    }
    return sum;
  }
  for (let t = 0; t < n && sum < LEAST; t++) {
    at(A, t * 3); if (A.y < low) continue;
    at(B, t * 3 + 1).sub(A); at(C, t * 3 + 2).sub(A); B.cross(C);
    const l = B.length();
    if (l > 0 && (B.y * flip) / l < -0.7) sum += l / 2;
  }
  return sum;
}

export function overhead<P extends { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>(parts: P[], floor: number, toModel?: THREE.Matrix4) {
  const area = new Map<THREE.Material, number>(), M = new THREE.Matrix4();
  for (const { mesh, mat } of parts) {
    if (!bounces(mat) || (area.get(mat) ?? 0) >= LEAST) continue;
    area.set(mat, (area.get(mat) ?? 0) + underside(mesh, toModel ? M.multiplyMatrices(toModel, mesh.matrixWorld) : mesh.matrixWorld, floor));
  }
  return new Set([...area].filter(([, a]) => a >= LEAST).map(([m]) => m));
}

const bounced = new WeakSet<object>();
export const hasBounce = (m: object) => bounced.has(m);

export function bounce(m: THREE.MeshStandardNodeMaterial) {
  const q: N = m, base = q.setupLightingModel, key = q.customProgramCacheKey;
  bounced.add(m);
  q.customProgramCacheKey = function () { return key.call(this) + '|bounce'; };
  q.setupLightingModel = function (b: N) {
    const model = base.call(this, b);
    bounceOn(model);
    return model;
  };
  return m;
}

export function bounceOn(model: N, share?: N) {
  if (model instanceof THREE.PhysicalLightingModel) {
    const occlude = share ? THREE.PhysicalLightingModel.prototype.ambientOcclusion : model.ambientOcclusion;
    model.ambientOcclusion = (bb: N) => {
      const c = bb.context, D = c.reflectedLight.indirectDiffuse, down = T.smoothstep(0.5, 0.9, T.normalWorldGeometry.y.negate()).mul(share ? level.mul(share) : level).toVar();
      T.If(down.greaterThan(0), () => {
        const alb = T.vec3(T.diffuseContribution).toVar(), seen = T.vec3(occluded(T.saturate(c.ambientOcclusion).toVar(), alb)).toVar();
        const had = T.luminance(D).div(T.max(T.luminance(alb.mul(seen)), 0.02));
        D.addAssign(alb.mul(seen).mul(T.vec3(...TINT)).mul(down.mul(BOUNCE.gain).mul(T.saturate(had.div(BOUNCE.full).oneMinus()))));
      });
      occlude.call(model, bb);
    };
  }
}
