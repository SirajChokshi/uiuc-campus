
import * as THREE from 'three/webgpu';
import { rankOf } from '../../../core/prepare-ahead.ts';

export const WHOLE = 150;
export const MOST = 120, LEAST = 50;
const NEAR = 5, FAR = 50;
const AHEAD = 16;
const SAMPLES = 64;
const SMALL = 0.0004;
const RAYS = 96;

interface Walls { v: ArrayLike<number>; i: ArrayLike<number> }

export function sight(W: Walls, x: number, y: number, z: number, far = FAR): Float32Array {
  const out = new Float32Array(RAYS).fill(far), { v, i } = W, step = (2 * Math.PI) / RAYS;
  const dx = new Float32Array(RAYS), dz = new Float32Array(RAYS);
  for (let r = 0; r < RAYS; r++) { dx[r] = Math.cos(r * step); dz[r] = Math.sin(r * step); }
  const p = new Float64Array(4);
  let n = 0;
  const cut = (P: number, Q: number) => { const t = (y - v[P + 1]) / (v[Q + 1] - v[P + 1]); p[n++] = v[P] + (v[Q] - v[P]) * t - x; p[n++] = v[P + 2] + (v[Q + 2] - v[P + 2]) * t - z; };
  for (let k = 0; k + 2 < i.length; k += 3) {
    const A = i[k] * 3, B = i[k + 1] * 3, C = i[k + 2] * 3;
    const a = v[A + 1] > y, b = v[B + 1] > y, c = v[C + 1] > y;
    if (a === b && b === c) continue;
    n = 0;
    if (a !== b) cut(A, B); if (b !== c) cut(B, C); if (c !== a) cut(C, A);
    const ex = p[2] - p[0], ez = p[3] - p[1];
    if (ex * ex + ez * ez < 0.04) continue;
    if (Math.min(p[0], p[2]) > far || Math.max(p[0], p[2]) < -far || Math.min(p[1], p[3]) > far || Math.max(p[1], p[3]) < -far) continue;
    let t0 = Math.atan2(p[1], p[0]); const t1 = Math.atan2(p[3], p[2]);
    let span = t1 - t0;
    if (span > Math.PI) span -= 2 * Math.PI; else if (span < -Math.PI) span += 2 * Math.PI;
    if (span < 0) { t0 = t1; span = -span; }
    for (let q = Math.ceil(t0 / step); q * step <= t0 + span; q++) {
      const r = ((q % RAYS) + RAYS) % RAYS, den = dx[r] * ez - dz[r] * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (p[0] * ez - p[1] * ex) / den;
      if (t > 0.3 && t < out[r]) out[r] = t;
    }
  }
  return out;
}

const STEP = (2 * Math.PI) / RAYS;
const rayAt = (ox: number, oz: number) => ((Math.round(Math.atan2(oz, ox) / STEP) % RAYS) + RAYS) % RAYS;

export function inSight(R: Float32Array, x: number, z: number, cx: number, cz: number, rad: number) {
  const ox = cx - x, oz = cz - z, d = Math.hypot(ox, oz);
  if (d - rad < NEAR) return true;
  if (d - rad > FAR) return false;
  const mid = Math.atan2(oz, ox), half = Math.asin(Math.min(1, rad / d));
  for (let q = Math.floor((mid - half) / STEP); q <= Math.ceil((mid + half) / STEP); q++) if (R[((q % RAYS) + RAYS) % RAYS] + 1 >= d - rad) return true;
  return false;
}

export interface Order { first: THREE.Mesh[]; later: THREE.Mesh[];   weights?: Map<THREE.Object3D, number> }

export interface Entry {
  eye: THREE.Vector3; look: THREE.Vector3;
  walls: Walls | null;
  floor: number; top: number;
  wide?: number;
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), BOX = new THREE.Box3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
const t3 = new Float64Array(9);

class Gaze {
  x: number; y: number; z: number; lx: number; lz: number; wide: number; floor: number; top: number; R: Float32Array | null;
  constructor(E: Entry) {
    this.lx = E.look.x; this.lz = E.look.z; this.wide = E.wide ?? 0; this.floor = E.floor - 0.4; this.top = E.top + 0.4;
    this.x = E.eye.x + this.lx; this.y = E.eye.y; this.z = E.eye.z + this.lz;
    this.R = E.walls?.i?.length ? sight(E.walls, this.x, this.y + 0.3, this.z) : null;
  }
  at(px: number, py: number, pz: number, r: number) {
    const ox = px - this.x, oz = pz - this.z, d = Math.sqrt(ox * ox + oz * oz), gap = d - r;
    if (gap > FAR) return 0;
    const k = py + r < this.floor || py - r > this.top ? 0.15 : 1;
    if (gap < NEAR) return k;
    const go = ox * this.lx + oz * this.lz, R = this.R;
    if (R && !(go > -r && go - r < AHEAD && Math.abs(oz * this.lx - ox * this.lz) - r < 2 + this.wide + Math.max(0, go) * 0.7)) {
      const q = rayAt(ox, oz), reach = Math.max(R[q], R[(q + 1) % RAYS], R[(q + RAYS - 1) % RAYS]);
      if (reach + 1 < gap && !(r > 1 && inSight(R, this.x, this.z, px, pz, r))) return 0;
    }
    return k * (0.35 + 0.65 * Math.max(0, go / d));
  }
}

function corner(P: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, raw: Float32Array | null, i: number, e: number[], o: number) {
  const x = raw ? raw[i * 3] : P.getX(i), y = raw ? raw[i * 3 + 1] : P.getY(i), z = raw ? raw[i * 3 + 2] : P.getZ(i);
  t3[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; t3[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t3[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
}

function weight(m: THREE.Mesh, G: Gaze): number {
  const g = m.geometry as THREE.InstancedBufferGeometry, im = m as THREE.InstancedMesh, inst = !!im.isInstancedMesh;
  if (!m.frustumCulled || g.isInstancedBufferGeometry || (m as THREE.SkinnedMesh).isSkinnedMesh || m.userData.walkinRest) return Infinity;
  const P = g.attributes.position, idx = g.index, read = !!P.array?.length && (!idx || !!idx.array?.length);
  if (!g.boundingBox) { if (!read) return 1; g.computeBoundingBox(); }
  if (inst) { if (!im.boundingBox) im.computeBoundingBox(); BOX.copy(im.boundingBox!).applyMatrix4(m.matrixWorld); } else BOX.copy(g.boundingBox!).applyMatrix4(m.matrixWorld);
  const c = BOX.getCenter(A), rad = BOX.getSize(B).length() / 2;
  if (Math.hypot(c.x - G.x, c.z - G.z) - rad > FAR) return 0;
  const n = Math.floor((idx ? idx.count : P.count) / 3), copies = inst ? im.count : 1;
  if (!read || !n) { const d = Math.max(1, Math.hypot(c.x - G.x, c.y - G.y, c.z - G.z)); return (G.at(c.x, c.y, c.z, rad) * rad * rad) / (d * d); }
  const many = Math.min(copies, 16), take = Math.min(n, inst ? Math.max(4, Math.floor(SAMPLES / many)) : SAMPLES), stride = n / take;
  const raw = P.array instanceof Float32Array && P.itemSize === 3 && !P.normalized && !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? P.array : null, ix = idx?.array;
  let sum = 0;
  for (let q = 0; q < many; q++) {
    if (inst) { im.getMatrixAt(Math.floor((q * copies) / many), I); M.multiplyMatrices(m.matrixWorld, I); } else M.copy(m.matrixWorld);
    const e = M.elements;
    for (let t = 0; t < take; t++) {
      const i = 3 * Math.min(n - 1, Math.floor((t + ((t * 0.618) % 1)) * stride));
      corner(P, raw, ix ? ix[i] : i, e, 0); corner(P, raw, ix ? ix[i + 1] : i + 1, e, 3); corner(P, raw, ix ? ix[i + 2] : i + 2, e, 6);
      const ux = t3[3] - t3[0], uy = t3[4] - t3[1], uz = t3[5] - t3[2], vx = t3[6] - t3[0], vy = t3[7] - t3[1], vz = t3[8] - t3[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, area = Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
      if (!(area > 0) || area === Infinity) continue;
      const r = Math.sqrt(area), cx = (t3[0] + t3[3] + t3[6]) / 3, cy = (t3[1] + t3[4] + t3[7]) / 3, cz = (t3[2] + t3[5] + t3[8]) / 3;
      let px = cx, py = cy, pz = cz, d2 = (cx - G.x) ** 2 + (cy - G.y) ** 2 + (cz - G.z) ** 2;
      if (r > 2) for (let k = 0; k < 9; k += 3) {
        const e2 = (t3[k] - G.x) ** 2 + (t3[k + 1] - G.y) ** 2 + (t3[k + 2] - G.z) ** 2;
        if (e2 < d2) { d2 = e2; px = (t3[k] + cx) / 2; py = (t3[k + 1] + cy) / 2; pz = (t3[k + 2] + cz) / 2; }
      }
      const k = G.at(px, py, pz, Math.min(r, 6));
      if (k > 0) sum += k * Math.min(2, area / Math.max(1, d2));
    }
  }
  return (sum * stride * copies) / many;
}

export function weights(meshes: readonly THREE.Mesh[], E: Entry): Map<THREE.Object3D, number> {
  const G = new Gaze(E), out = new Map<THREE.Object3D, number>();
  for (const m of meshes) {
    const mat = m.material as THREE.Material;
    const w = weight(m, G);
    out.set(m, w !== w ? 0 : w * (mat && !Array.isArray(mat) && mat.transparent ? 0.5 : 1));
  }
  return out;
}

export function order(meshes: readonly THREE.Mesh[], E: Entry): Order {
  const list = meshes.map((m) => ({ m, k: rankOf(m, E.eye, E.look) })).sort((a, b) => a.k - b.k).map((q) => q.m);
  if (list.length <= WHOLE) return { first: list, later: [] };
  const W = weights(list, E), ranked = [...list].sort((a, b) => W.get(b)! - W.get(a)! || 0);
  let n = 0;
  while (n < ranked.length) { const w = W.get(ranked[n])!; if (w !== Infinity && (n >= MOST || (w < SMALL && n >= LEAST))) break; n++; }
  if (ranked.length - n < 20) return { first: list, later: [], weights: W };
  const first = new Set(ranked.slice(0, n));
  return { first: list.filter((m) => first.has(m)), later: ranked.slice(n), weights: W };
}
